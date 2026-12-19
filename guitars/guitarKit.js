import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js";

import { GUITAR_NOTE_COLORS } from "../models/guitarNote.js";
import {
  createStratBodyShape,
  createStratPickguardShape,
} from "../instruments/stratBody.js";

/* =========================================================
   GUITARRA ELÉCTRICA DE ESCENARIO
   6 cuerdas · afinación estándar · 24 trastes.
   Cuerpo cerca de la cámara (z positivo) y mástil hacia el
   fondo (z negativo), inclinada para que el diapasón se lea.
   ========================================================= */

const OPEN_STRINGS = [40, 45, 50, 55, 59, 64]; // E2 A2 D3 G3 B3 E4
const STRING_LABELS = ["E2", "A2", "D3", "G3", "B3", "E4"];

const MIN_MIDI = 40;
const MAX_MIDI = 88;
const FRET_COUNT = 24;

const SCALE_LENGTH = 3.4;

const NUT_Z = -2.15;
const BRIDGE_Z = NUT_Z + SCALE_LENGTH; // 1.25
const BODY_Z = 1.3;
const BODY_TOP_Y = 0.12;

const FRETBOARD_TOP_Y = 0.17;
const STRING_Y = 0.205;
const TARGET_Y = 0.218;

const NUT_SPACING = 0.052;
const BRIDGE_SPACING = 0.085;
const NUT_WIDTH = 0.3;
const BOARD_END_WIDTH = 0.42;
const BOARD_END_Z = NUT_Z + SCALE_LENGTH * 0.9; // 0.91, entra en el cuerpo

const FLASH_POOL_SIZE = 8;

const UNIT_Z = new THREE.Vector3(0, 0, 1);

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function pitchClassOf(midi) {
  return ((Math.round(midi) % 12) + 12) % 12;
}

function fretZ(fret) {
  // Distancias reales de temperamento igual, normalizadas a la escala.
  return NUT_Z + SCALE_LENGTH * (1 - Math.pow(2, -fret / 12));
}

function boardWidth(fret) {
  return NUT_WIDTH + (BOARD_END_WIDTH - NUT_WIDTH) * (fret / FRET_COUNT);
}

function stringXAt(stringIndex, z) {
  const t = clamp((z - NUT_Z) / (BRIDGE_Z - NUT_Z), 0, 1);
  const spacing = NUT_SPACING + (BRIDGE_SPACING - NUT_SPACING) * t;

  return (stringIndex - (OPEN_STRINGS.length - 1) * 0.5) * spacing;
}

function createGlowTexture() {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;

  const ctx = canvas.getContext("2d");
  const center = size / 2;

  const gradient = ctx.createRadialGradient(
    center,
    center,
    0,
    center,
    center,
    center,
  );

  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.16, "rgba(255,255,255,0.6)");
  gradient.addColorStop(0.42, "rgba(255,255,255,0.16)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);

  // Anillo del impacto.
  ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.lineWidth = size * 0.018;
  ctx.beginPath();
  ctx.arc(center, center, size * 0.33, 0, Math.PI * 2);
  ctx.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;

  return texture;
}

export class GuitarKit {
  constructor(scene, options = {}) {
    this.scene = scene;
    this.reducedMotion = options.reducedMotion ?? false;
    this.floorY = options.floorY ?? -1;

    this.minMidi = MIN_MIDI;
    this.maxMidi = MAX_MIDI;
    this.openStrings = [...OPEN_STRINGS];

    this.time = 0;

    this.strings = [];
    this.targetsByString = [];

    this.flashSprites = [];
    this.flashCursor = 0;

    this.geometries = new Set();
    this.materials = new Set();
    this.textures = new Set();

    this.group = new THREE.Group();
    this.group.name = "guitar-kit";
    this.group.visible = false;

    // Cuerpo cerca de la cámara y mástil al fondo, inclinada
    // para que la cara del diapasón mire hacia la cámara.
    // Escala moderada: claramente menor que el bajo, pero con
    // el diapasón y los 24 trastes legibles en escena.
    this.group.position.set(0.55, 3.9, 0);
    const face = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(1, 0, 0),
      Math.PI / 2,
    );
    const roll = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 0, 1),
      -0.42,
    );
    this.group.quaternion.copy(roll).multiply(face);
    this.group.scale.setScalar(1.7);

    this.scene.add(this.group);

    this.tempColor = new THREE.Color();
    this.baseStringColor = new THREE.Color(0xc9d8ec);

    this.createMaterials();
    this.createBody();
    this.createNeck();
    this.createFrets();
    this.createPickupsAndHardware();
    this.createStrings();
    this.createFlashPool();

    this.refreshTargets();
  }

  /* =======================================================
     RECURSOS
     ======================================================= */

  registerGeometry(geometry) {
    this.geometries.add(geometry);
    return geometry;
  }

  registerMaterial(material) {
    this.materials.add(material);
    return material;
  }

  createMaterials() {
    this.bodyMaterial = this.registerMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x9d1d33,
        metalness: 0.4,
        roughness: 0.3,
        emissive: 0x33070f,
        emissiveIntensity: 0.5,
      }),
    );

    this.bodyEdgeMaterial = this.registerMaterial(
      new THREE.LineBasicMaterial({
        color: 0xf2ede2,
        transparent: true,
        opacity: 0.3,
        depthWrite: false,
        toneMapped: false,
      }),
    );

    this.neckMaterial = this.registerMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x5a3120,
        metalness: 0.1,
        roughness: 0.52,
        emissive: 0x120704,
        emissiveIntensity: 0.22,
      }),
    );

    this.fretboardMaterial = this.registerMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x1b1013,
        metalness: 0.16,
        roughness: 0.46,
        emissive: 0x070304,
        emissiveIntensity: 0.2,
      }),
    );

    this.fretMaterial = this.registerMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xf0f4fa,
        metalness: 0.94,
        roughness: 0.14,
        emissive: 0x626a78,
        emissiveIntensity: 0.55,
      }),
    );

    this.chromeMaterial = this.registerMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xd5dbe4,
        metalness: 0.95,
        roughness: 0.2,
        emissive: 0x14151b,
        emissiveIntensity: 0.16,
      }),
    );

    this.darkHardwareMaterial = this.registerMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x101116,
        metalness: 0.7,
        roughness: 0.34,
        emissive: 0x050508,
        emissiveIntensity: 0.18,
      }),
    );

    this.creamMaterial = this.registerMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xf2ede2,
        metalness: 0.08,
        roughness: 0.44,
        emissive: 0x2b2820,
        emissiveIntensity: 0.14,
      }),
    );

    this.markerMaterial = this.registerMaterial(
      new THREE.MeshBasicMaterial({
        color: 0xf2ede2,
        toneMapped: false,
      }),
    );

    this.headstockMaterial = this.registerMaterial(
      new THREE.MeshStandardMaterial({
        color: 0x120d10,
        metalness: 0.5,
        roughness: 0.34,
        emissive: 0x080507,
        emissiveIntensity: 0.2,
      }),
    );

    this.pickguardMaterial = this.registerMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xe8dfce,
        metalness: 0.06,
        roughness: 0.5,
        emissive: 0x26221b,
        emissiveIntensity: 0.13,
        side: THREE.DoubleSide,
      }),
    );

    this.flashTexture = createGlowTexture();
    this.textures.add(this.flashTexture);
  }

  /* =======================================================
     CUERPO CON DOBLE CUTAWAY
     ======================================================= */

  createBody() {
    // Silueta real de Stratocaster normalizada.
    const shape = createStratBodyShape();

    const geometry = this.registerGeometry(
      new THREE.ExtrudeGeometry(shape, {
        depth: 0.22,
        curveSegments: 32,
        bevelEnabled: true,
        bevelThickness: 0.018,
        bevelSize: 0.018,
        bevelSegments: 2,
        steps: 1,
      }),
    );

    geometry.rotateX(Math.PI / 2);

    const body = new THREE.Mesh(geometry, this.bodyMaterial);
    body.position.set(0, BODY_TOP_Y, BODY_Z);
    this.group.add(body);

    this.bodyMesh = body;

    // Filete claro que dibuja la silueta.
    const edgesGeometry = this.registerGeometry(
      new THREE.EdgesGeometry(geometry, 32),
    );

    const edges = new THREE.LineSegments(
      edgesGeometry,
      this.bodyEdgeMaterial,
    );

    edges.position.copy(body.position);
    this.group.add(edges);

    // Golpeador con la forma real de Stratocaster.
    const pickguardGeometry = this.registerGeometry(
      new THREE.ShapeGeometry(createStratPickguardShape(), 48),
    );

    pickguardGeometry.rotateX(Math.PI / 2);

    const pickguard = new THREE.Mesh(
      pickguardGeometry,
      this.pickguardMaterial,
    );

    pickguard.position.set(0, BODY_TOP_Y + 0.03, BODY_Z);
    pickguard.renderOrder = 1;
    this.group.add(pickguard);

    // Placa metálica del encastre del mástil.
    const neckPlate = new THREE.Mesh(
      this.registerGeometry(new THREE.BoxGeometry(0.3, 0.024, 0.11)),
      this.chromeMaterial,
    );

    neckPlate.position.set(0, BODY_TOP_Y + 0.012, 0.42);
    this.group.add(neckPlate);
  }

  /* =======================================================
     MÁSTIL, DIAPASÓN Y CLAVIJERO
     ======================================================= */

  createTaperedSlab({
    widthStart,
    widthEnd,
    length,
    thickness,
    topY,
    zStart,
    material,
  }) {
    const shape = new THREE.Shape();

    shape.moveTo(-widthStart * 0.5, 0);
    shape.lineTo(widthStart * 0.5, 0);
    shape.lineTo(widthEnd * 0.5, length);
    shape.lineTo(-widthEnd * 0.5, length);
    shape.closePath();

    const geometry = this.registerGeometry(
      new THREE.ExtrudeGeometry(shape, {
        depth: thickness,
        bevelEnabled: false,
        steps: 1,
      }),
    );

    // shape.y -> z ; extrusion z -> -y (la cara superior queda en topY).
    geometry.rotateX(Math.PI / 2);

    const mesh = new THREE.Mesh(geometry, material);

    mesh.position.set(0, topY, zStart);
    this.group.add(mesh);

    return mesh;
  }

  createNeck() {
    const neckEnd = BOARD_END_Z + 0.12;
    const neckLength = neckEnd - NUT_Z;

    this.createTaperedSlab({
      widthStart: 0.32,
      widthEnd: 0.46,
      length: neckLength,
      thickness: 0.1,
      topY: 0.145,
      zStart: NUT_Z,
      material: this.neckMaterial,
    });

    const boardLength = BOARD_END_Z - NUT_Z;

    this.createTaperedSlab({
      widthStart: NUT_WIDTH,
      widthEnd: BOARD_END_WIDTH,
      length: boardLength,
      thickness: 0.042,
      topY: FRETBOARD_TOP_Y,
      zStart: NUT_Z,
      material: this.fretboardMaterial,
    });

    // Cejuela.
    const nut = new THREE.Mesh(
      this.registerGeometry(new THREE.BoxGeometry(0.315, 0.026, 0.055)),
      this.creamMaterial,
    );

    nut.position.set(0, FRETBOARD_TOP_Y + 0.011, NUT_Z);
    this.group.add(nut);

    // Clavijero 3 + 3.
    const headstockShape = new THREE.Shape();

    headstockShape.moveTo(-0.135, 0.02);
    headstockShape.lineTo(0.135, 0.02);
    headstockShape.bezierCurveTo(0.165, -0.18, 0.16, -0.38, 0.145, -0.58);
    headstockShape.bezierCurveTo(0.135, -0.72, 0.08, -0.82, 0, -0.84);
    headstockShape.bezierCurveTo(-0.08, -0.82, -0.135, -0.72, -0.145, -0.58);
    headstockShape.bezierCurveTo(-0.16, -0.38, -0.165, -0.18, -0.135, 0.02);
    headstockShape.closePath();

    const headstockGeometry = this.registerGeometry(
      new THREE.ExtrudeGeometry(headstockShape, {
        depth: 0.06,
        curveSegments: 18,
        bevelEnabled: true,
        bevelThickness: 0.008,
        bevelSize: 0.008,
        bevelSegments: 1,
      }),
    );

    headstockGeometry.rotateX(Math.PI / 2);

    const headstock = new THREE.Mesh(
      headstockGeometry,
      this.headstockMaterial,
    );

    headstock.position.set(0, 0.155, NUT_Z);
    this.group.add(headstock);

    // Pequeña placa decorativa en el clavijero.
    const headstockPlate = new THREE.Mesh(
      this.registerGeometry(new THREE.BoxGeometry(0.11, 0.012, 0.16)),
      this.creamMaterial,
    );

    headstockPlate.position.set(0, 0.163, NUT_Z - 0.3);
    this.group.add(headstockPlate);

    const postGeometry = this.registerGeometry(
      new THREE.CylinderGeometry(1, 1, 1, 10),
    );

    const buttonGeometry = this.registerGeometry(
      new THREE.CylinderGeometry(1, 1, 1, 12),
    );

    this.tunerPosts = [];

    const tunerZ = [-2.36, -2.56, -2.76];

    for (const side of [-1, 1]) {
      for (const z of tunerZ) {
        const post = new THREE.Mesh(postGeometry, this.chromeMaterial);

        post.scale.set(0.019, 0.052, 0.019);
        post.position.set(side * 0.142, 0.172, z);
        this.group.add(post);

        const button = new THREE.Mesh(buttonGeometry, this.chromeMaterial);

        // Eje X para las clavijas laterales.
        button.rotation.z = Math.PI / 2;
        button.scale.set(0.032, 0.014, 0.032);
        button.position.set(side * 0.255, 0.172, z);
        this.group.add(button);

        this.tunerPosts.push({ side, z });
      }
    }
  }

  /* =======================================================
     TRASTES Y MARCADORES
     ======================================================= */

  createFrets() {
    const fretGeometry = this.registerGeometry(
      new THREE.BoxGeometry(1, 1, 1),
    );

    for (let fret = 1; fret <= FRET_COUNT; fret += 1) {
      const width = boardWidth(fret) + 0.012;

      const wire = new THREE.Mesh(fretGeometry, this.fretMaterial);

      wire.scale.set(width, 0.016, 0.022);
      wire.position.set(0, FRETBOARD_TOP_Y + 0.004, fretZ(fret));
      this.group.add(wire);
    }

    // Marcadores: simple en 3,5,7,9,15,17,19,21 y doble en 12 y 24.
    const markerGeometry = this.registerGeometry(
      new THREE.CylinderGeometry(1, 1, 1, 16),
    );

    const singleFrets = [3, 5, 7, 9, 15, 17, 19, 21];
    const doubleFrets = [12, 24];

    const addMarker = (fret, x) => {
      const marker = new THREE.Mesh(markerGeometry, this.markerMaterial);

      marker.scale.set(0.035, 0.006, 0.035);
      marker.position.set(
        x,
        FRETBOARD_TOP_Y + 0.005,
        this.getMarkerZ(fret),
      );
      this.group.add(marker);
    };

    for (const fret of singleFrets) {
      addMarker(fret, 0);
    }

    for (const fret of doubleFrets) {
      const offset = 0.074;

      addMarker(fret, -offset);
      addMarker(fret, offset);
    }
  }

  getMarkerZ(fret) {
    // Centro de la casilla del traste, ligeramente antes del alambre.
    const previous = fret > 0 ? fretZ(fret - 1) : NUT_Z;
    const current = fretZ(fret);

    return (previous + current) * 0.5;
  }

  /* =======================================================
     PASTILLAS, PUENTE Y CONTROLES
     ======================================================= */

  createPickupsAndHardware() {
    const pickupGeometry = this.registerGeometry(
      new THREE.BoxGeometry(1, 1, 1),
    );

    const poleGeometry = this.registerGeometry(
      new THREE.CylinderGeometry(1, 1, 1, 8),
    );

    const pickupZ = [0.64, 1.0];

    for (const z of pickupZ) {
      const surround = new THREE.Mesh(
        pickupGeometry,
        this.darkHardwareMaterial,
      );

      surround.scale.set(0.42, 0.03, 0.16);
      surround.position.set(0.02, BODY_TOP_Y + 0.032, z);
      this.group.add(surround);

      const cover = new THREE.Mesh(pickupGeometry, this.chromeMaterial);

      cover.scale.set(0.34, 0.018, 0.125);
      cover.position.set(0.02, BODY_TOP_Y + 0.05, z);
      this.group.add(cover);

      for (let pole = 0; pole < 6; pole += 1) {
        const x = 0.02 + (pole - 2.5) * 0.052;

        const dot = new THREE.Mesh(poleGeometry, this.darkHardwareMaterial);

        dot.scale.set(0.011, 0.012, 0.011);
        dot.position.set(x, BODY_TOP_Y + 0.062, z);
        this.group.add(dot);
      }
    }

    // Puente.
    const bridgeBase = new THREE.Mesh(pickupGeometry, this.chromeMaterial);

    bridgeBase.scale.set(0.52, 0.03, 0.15);
    bridgeBase.position.set(0, BODY_TOP_Y + 0.03, BRIDGE_Z);
    this.group.add(bridgeBase);

    for (let stringIndex = 0; stringIndex < OPEN_STRINGS.length; stringIndex += 1) {
      const saddle = new THREE.Mesh(pickupGeometry, this.chromeMaterial);
      const x = stringXAt(stringIndex, BRIDGE_Z);

      saddle.scale.set(0.058, 0.042, 0.075);
      saddle.position.set(x, BODY_TOP_Y + 0.058, BRIDGE_Z - 0.012);
      this.group.add(saddle);
    }

    const tailpiece = new THREE.Mesh(pickupGeometry, this.chromeMaterial);

    tailpiece.scale.set(0.46, 0.036, 0.075);
    tailpiece.position.set(0, BODY_TOP_Y + 0.04, BRIDGE_Z + 0.18);
    this.group.add(tailpiece);

    // Controles de volumen / tono.
    const knobGeometry = this.registerGeometry(
      new THREE.CylinderGeometry(1, 1, 1, 14),
    );

    const knobConfigs = [
      [0.42, 1.62],
      [0.5, 1.86],
      [0.33, 1.93],
    ];

    for (const [x, z] of knobConfigs) {
      const knob = new THREE.Mesh(knobGeometry, this.creamMaterial);

      knob.scale.set(0.075, 0.05, 0.075);
      knob.position.set(x, BODY_TOP_Y + 0.048, z);
      this.group.add(knob);
    }

    // Selector de pastillas.
    const switchBase = new THREE.Mesh(
      this.registerGeometry(new THREE.CylinderGeometry(1, 1, 1, 12)),
      this.chromeMaterial,
    );

    switchBase.scale.set(0.045, 0.016, 0.045);
    switchBase.position.set(-0.4, BODY_TOP_Y + 0.02, 0.72);
    this.group.add(switchBase);

    const switchTip = new THREE.Mesh(
      this.registerGeometry(new THREE.SphereGeometry(1, 12, 10)),
      this.creamMaterial,
    );

    switchTip.scale.setScalar(0.03);
    switchTip.position.set(-0.4, BODY_TOP_Y + 0.065, 0.72);
    this.group.add(switchTip);
  }

  /* =======================================================
     CUERDAS
     ======================================================= */

  createStrings() {
    const stringGeometry = this.registerGeometry(
      new THREE.BoxGeometry(1, 1, 1),
    );

    const addStringSegment = (x1, z1, x2, z2, thickness, material) => {
      const direction = new THREE.Vector3(x2 - x1, 0, z2 - z1);
      const length = direction.length();

      const mesh = new THREE.Mesh(stringGeometry, material);

      mesh.position.set((x1 + x2) * 0.5, STRING_Y, (z1 + z2) * 0.5);
      mesh.scale.set(thickness, thickness, length);
      mesh.quaternion.setFromUnitVectors(UNIT_Z, direction.normalize());
      this.group.add(mesh);

      return mesh;
    };

    // Los 3 + 3 tiradores del clavijero, simétricos.
    const headstockEnds = [-2.76, -2.56, -2.36, -2.36, -2.56, -2.76];

    for (let stringIndex = 0; stringIndex < OPEN_STRINGS.length; stringIndex += 1) {
      const thickness = 0.0105 - stringIndex * 0.0011;

      const nutX = stringXAt(stringIndex, NUT_Z);
      const bridgeX = stringXAt(stringIndex, BRIDGE_Z);

      const material = this.registerMaterial(
        new THREE.MeshBasicMaterial({
          color: this.baseStringColor.clone(),
          toneMapped: false,
        }),
      );

      const mesh = addStringSegment(
        bridgeX,
        BRIDGE_Z,
        nutX,
        NUT_Z,
        thickness,
        material,
      );

      // Halo aditivo que se enciende al golpear la cuerda.
      const glowMaterial = this.registerMaterial(
        new THREE.MeshBasicMaterial({
          color: 0xffffff,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
        }),
      );

      const glowMesh = addStringSegment(
        bridgeX,
        BRIDGE_Z,
        nutX,
        NUT_Z,
        thickness * 4,
        glowMaterial,
      );

      glowMesh.renderOrder = 2;
      glowMesh.visible = false;

      // Tramo corto sobre el clavijero.
      const postX = Math.sign((stringIndex - 2.5) || 1) * 0.142;
      const postZ = headstockEnds[stringIndex];

      addStringSegment(
        nutX,
        NUT_Z,
        postX,
        postZ,
        thickness * 0.92,
        material,
      );

      this.strings.push({
        index: stringIndex,
        midi: OPEN_STRINGS[stringIndex],
        label: STRING_LABELS[stringIndex],
        mesh,
        glowMesh,
        glowMaterial,
        material,
        baseX: mesh.position.x,
        baseColor: this.baseStringColor.clone(),
        hitColor: new THREE.Color(0xffffff),
        energy: 0,
        flash: 0,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  /* =======================================================
     POOL DE DESTELLOS
     ======================================================= */

  createFlashPool() {
    for (let index = 0; index < FLASH_POOL_SIZE; index += 1) {
      const material = this.registerMaterial(
        new THREE.SpriteMaterial({
          map: this.flashTexture,
          color: 0xffffff,
          transparent: true,
          opacity: 0,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          depthTest: false,
          toneMapped: false,
        }),
      );

      const sprite = new THREE.Sprite(material);

      sprite.scale.set(0.32, 0.32, 1);
      sprite.visible = false;
      sprite.renderOrder = 7;
      sprite.userData.life = 0;
      sprite.userData.baseScale = 0.32;

      this.group.add(sprite);
      this.flashSprites.push(sprite);
    }
  }

  spawnFlash(position, color, strength = 1) {
    const sprite = this.flashSprites[this.flashCursor];
    const baseScale = 0.2 + clamp(strength, 0.4, 2) * 0.08;

    this.flashCursor = (this.flashCursor + 1) % this.flashSprites.length;

    if (!sprite) {
      return;
    }

    this.group.updateMatrixWorld(true);

    const local = position.clone();
    this.group.worldToLocal(local);

    local.y += 0.055;
    local.z += 0.045;

    sprite.position.copy(local);
    sprite.material.color.setHex(color);
    sprite.material.opacity = 0.95;
    sprite.scale.set(baseScale, baseScale, 1);
    sprite.visible = true;
    sprite.userData.life = 1;
    sprite.userData.baseScale = baseScale;
  }

  /* =======================================================
     TARGETS MIDI / CUERDA / TRASTE
     ======================================================= */

  refreshTargets() {
    this.group.updateMatrixWorld(true);

    this.targetsByString = OPEN_STRINGS.map((stringMidi, stringIndex) => {
      const row = [];

      for (let fret = 0; fret <= FRET_COUNT; fret += 1) {
        const z = fretZ(fret);
        const x = stringXAt(stringIndex, z);

        const local = new THREE.Vector3(x, TARGET_Y, z);

        // Pasamos a WORLD SPACE con la matriz real del grupo.
        const world = local.clone();
        this.group.localToWorld(world);

        row.push({
          stringIndex,
          stringMidi,
          stringLabel: STRING_LABELS[stringIndex],
          fret,
          localX: x,
          localZ: z,
          position: world,
        });
      }

      return row;
    });

    return this.targetsByString;
  }

  getTargetFromMidi(midi) {
    const originalMidi = Math.round(Number(midi));

    if (!Number.isFinite(originalMidi)) {
      return null;
    }

    // Plegado por octavas hasta el registro visible de la guitarra.
    let foldedMidi = originalMidi;

    while (foldedMidi < MIN_MIDI) {
      foldedMidi += 12;
    }

    while (foldedMidi > MAX_MIDI) {
      foldedMidi -= 12;
    }

    let bestString = -1;
    let bestFret = Infinity;

    for (let stringIndex = 0; stringIndex < OPEN_STRINGS.length; stringIndex += 1) {
      const fret = foldedMidi - OPEN_STRINGS[stringIndex];

      if (fret < 0 || fret > FRET_COUNT) {
        continue;
      }

      // Menor traste posible; en empate, cuerda de índice más bajo.
      if (fret < bestFret) {
        bestFret = fret;
        bestString = stringIndex;
      }
    }

    if (bestString < 0 || !this.targetsByString[bestString]) {
      return null;
    }

    const base = this.targetsByString[bestString][bestFret];
    const color = GUITAR_NOTE_COLORS[pitchClassOf(foldedMidi)];

    return {
      midi: foldedMidi,
      originalMidi,
      stringIndex: bestString,
      stringMidi: OPEN_STRINGS[bestString],
      stringLabel: STRING_LABELS[bestString],
      fret: bestFret,
      isOpen: bestFret === 0,
      x: base.position.x,
      z: base.position.z,
      localX: base.localX,
      localZ: base.localZ,
      position: base.position,
      color,
    };
  }

  getHitPosition(midi) {
    return this.getTargetFromMidi(midi)?.position ?? null;
  }

  /* =======================================================
     GOLPE
     ======================================================= */

  hit(midi, strength = 1, color = null) {
    const target = this.getTargetFromMidi(midi);

    if (!target) {
      return null;
    }

    const amount = clamp(Number(strength) || 1, 0.15, 2.5);
    const string = this.strings[target.stringIndex];

    if (string) {
      string.energy = Math.min(2.4, string.energy + amount * 0.6);
      string.flash = Math.min(1.8, string.flash + amount * 0.8);
    }

    return target;
  }

  /* =======================================================
     ACTUALIZACIÓN
     ======================================================= */

  update(delta = 0) {
    const step = Math.min(Math.max(delta, 0), 0.1);

    this.time += step;

    for (const string of this.strings) {
      string.energy *= Math.exp(-step * 4.2);
      string.flash *= Math.exp(-step * 6.4);

      if (string.energy < 0.002) {
        string.energy = 0;
      }

      if (string.flash < 0.002) {
        string.flash = 0;
      }

      const vibration = this.reducedMotion
        ? 0
        : Math.sin(this.time * 65 + string.phase) * string.energy * 0.006;

      string.mesh.position.x = string.baseX + vibration;

      if (string.glowMesh) {
        const glowOpacity = Math.min(0.22, string.flash * 0.16);

        string.glowMesh.position.x = string.mesh.position.x;
        string.glowMesh.visible = glowOpacity > 0.003;
        string.glowMaterial.opacity = glowOpacity;
      }

      /*
        Las cuerdas mantienen siempre su color de acero. El color
        de la nota queda sólo en el flash del impacto.
      */
      string.material.color.copy(string.baseColor);
    }

    for (const sprite of this.flashSprites) {
      const life = sprite.userData.life;

      if (life <= 0) {
        if (sprite.visible) {
          sprite.visible = false;
        }

        continue;
      }

      const next = life - step * 2.4;

      if (next <= 0) {
        sprite.userData.life = 0;
        sprite.material.opacity = 0;
        sprite.visible = false;
        continue;
      }

      const progress = 1 - next;
      const scale =
        sprite.userData.baseScale * (1 + progress * 1.05);

      sprite.userData.life = next;
      sprite.material.opacity = Math.pow(next, 1.35) * 0.95;
      sprite.scale.set(scale, scale, 1);
    }
  }

  resetAll() {
    this.time = 0;

    for (const string of this.strings) {
      string.energy = 0;
      string.flash = 0;
      string.mesh.position.x = string.baseX;
      string.material.color.copy(string.baseColor);

      if (string.glowMesh) {
        string.glowMesh.position.x = string.baseX;
        string.glowMesh.visible = false;
        string.glowMaterial.opacity = 0;
      }
    }

    for (const sprite of this.flashSprites) {
      sprite.userData.life = 0;
      sprite.material.opacity = 0;
      sprite.visible = false;
    }

    this.flashCursor = 0;
  }

  setVisible(visible) {
    this.group.visible = Boolean(visible);
  }

  /* =======================================================
     LIMPIEZA
     ======================================================= */

  dispose() {
    this.group.traverse((child) => {
      if (child.geometry) {
        this.geometries.add(child.geometry);
      }

      if (child.material) {
        const list = Array.isArray(child.material)
          ? child.material
          : [child.material];

        for (const material of list) {
          this.materials.add(material);
        }
      }
    });

    for (const geometry of this.geometries) {
      geometry.dispose();
    }

    for (const material of this.materials) {
      material.dispose();
    }

    for (const texture of this.textures) {
      texture.dispose();
    }

    this.scene.remove(this.group);

    this.geometries.clear();
    this.materials.clear();
    this.textures.clear();

    this.strings = [];
    this.targetsByString = [];
    this.flashSprites = [];
    this.flashCursor = 0;
  }
}
