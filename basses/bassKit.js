import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js";

import {
  createStratBodyShape,
  createStratPickguardShape,
} from "../instruments/stratBody.js";

/* =========================================================
   BAJO ELÉCTRICO DE ESCENARIO · 4 CUERDAS · 24 TRASTES
   Afinación estándar: E1 / A1 / D2 / G2.
   El cuerpo queda cerca de la cámara (z positivo) y el
   mástil entra hacia el fondo (z negativo).
   ========================================================= */

export const BASS_NOTE_COLORS = [
  0xff8a1f, // C
  0xff5d5d, // C#
  0xffd166, // D
  0xff9f43, // D#
  0xdcff65, // E
  0x7ce8ff, // F
  0x6ea8ff, // F#
  0x9d98ff, // G
  0xc084fc, // G#
  0xf472b6, // A
  0xfb7185, // A#
  0xf2ede2, // B
];

const MIN_MIDI = 28; // E1
const MAX_MIDI = 67; // G4
const FRET_COUNT = 24;

const STRING_TUNINGS = [28, 33, 38, 43];
const STRING_NAMES = ["E1", "A1", "D2", "G2"];
const STRING_X = [-0.78, -0.26, 0.26, 0.78];
const STRING_RADII = [0.055, 0.045, 0.037, 0.03];

const NUT_Z = -9.4;
const SCALE_LENGTH = 13;
const BRIDGE_Z = NUT_Z + SCALE_LENGTH; // 3.6
const NECK_JOIN_Z = 1.35;

const BODY_TOP_Y = 0.55;
const NECK_TOP_Y = 0.58;
const FRETBOARD_TOP_Y = 0.68;
const FRET_TOP_Y = 0.695;
const STRING_Y = 0.84;
const TARGET_Y = 0.733;
const OPEN_TARGET_OFFSET = 0.5;

const GROUP_Y = 3.4;
const GROUP_Z = 0;
const GROUP_X = 0;
const GROUP_ROLL = -0.42;
const GROUP_SCALE = 0.45;

const FRET_MARKER_FRETS = [3, 5, 7, 9, 12, 15, 17, 19, 21, 24];

function pitchClassOf(midi) {
  return ((Math.round(midi) % 12) + 12) % 12;
}

function getBassNoteColor(midi) {
  return BASS_NOTE_COLORS[pitchClassOf(midi)];
}

function fretZ(fret) {
  return NUT_Z + SCALE_LENGTH * (1 - Math.pow(2, -fret / 12));
}

function neckHalfWidthAt(z) {
  const t = Math.max(0, Math.min(1, (z - NUT_Z) / (NECK_JOIN_Z - NUT_Z)));

  return 0.9 + t * 0.37;
}

function createGlowTexture() {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;

  const ctx = canvas.getContext("2d");
  const gradient = ctx.createRadialGradient(
    size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    size / 2,
  );

  gradient.addColorStop(0, "rgba(255,255,255,0.98)");
  gradient.addColorStop(0.3, "rgba(255,255,255,0.4)");
  gradient.addColorStop(0.7, "rgba(255,255,255,0.08)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;

  return texture;
}

export class BassKit {
  constructor(scene, options = {}) {
    this.scene = scene;
    this.reducedMotion = options.reducedMotion ?? false;
    this.floorY = options.floorY ?? -1;

    this.time = 0;
    this.strings = [];
    this.targets = new Map();
    this.flashes = [];
    this.flashCursor = 0;

    this.geometryCache = new Map();
    this.uniqueGeometries = new Set();

    this.group = new THREE.Group();
    this.group.name = "bass-kit";
    this.group.visible = false;
    /*
      El diapasón queda plano frente a la cámara: rotación X de 90°
      para que la cara superior mire hacia +Z, y un giro en el plano
      de la pantalla para la composición diagonal.
    */
    this.group.position.set(GROUP_X, GROUP_Y, GROUP_Z);
    const face = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(1, 0, 0),
      Math.PI / 2,
    );
    const roll = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 0, 1),
      GROUP_ROLL,
    );
    this.group.quaternion.copy(roll).multiply(face);
    this.group.scale.setScalar(GROUP_SCALE);

    this.scene.add(this.group);

    this.createMaterials();
    this.createBody();
    this.createNeck();
    this.createFretboard();
    this.createHeadstock();
    this.createHardware();
    this.createStrings();
    this.createFlashPool();

    this.group.updateMatrixWorld(true);
    this.buildTargets();
  }

  /* =======================================================
     MATERIALES Y GEOMETRÍAS COMPARTIDAS
     ======================================================= */

  createMaterials() {
    this.bodyMaterial = new THREE.MeshStandardMaterial({
      color: 0x1b100c,
      roughness: 0.5,
      metalness: 0.14,
      emissive: 0x0a0402,
      emissiveIntensity: 0.35,
    });

    this.bodyTopMaterial = new THREE.MeshStandardMaterial({
      color: 0x2c1a11,
      roughness: 0.38,
      metalness: 0.2,
      emissive: 0x120804,
      emissiveIntensity: 0.4,
    });

    this.bodyEdgeMaterial = new THREE.MeshStandardMaterial({
      color: 0x0d0908,
      roughness: 0.62,
      metalness: 0.18,
      emissive: 0x050302,
      emissiveIntensity: 0.25,
    });

    this.pickguardMaterial = new THREE.MeshStandardMaterial({
      color: 0xd8c9a8,
      roughness: 0.48,
      metalness: 0.05,
      emissive: 0x2a2317,
      emissiveIntensity: 0.15,
      side: THREE.DoubleSide,
    });

    this.neckMaterial = new THREE.MeshStandardMaterial({
      color: 0x4d2f1d,
      roughness: 0.58,
      metalness: 0.06,
      emissive: 0x170c05,
      emissiveIntensity: 0.3,
    });

    this.fretboardMaterial = new THREE.MeshStandardMaterial({
      color: 0x0a0809,
      roughness: 0.46,
      metalness: 0.12,
      emissive: 0x030202,
      emissiveIntensity: 0.2,
    });

    this.fretMaterial = new THREE.MeshStandardMaterial({
      color: 0xf0f4fa,
      roughness: 0.14,
      metalness: 0.94,
      emissive: 0x626a78,
      emissiveIntensity: 0.55,
    });

    this.chromeMaterial = new THREE.MeshStandardMaterial({
      color: 0xd5d9df,
      roughness: 0.2,
      metalness: 0.96,
      emissive: 0x15161a,
      emissiveIntensity: 0.2,
    });

    this.darkMetalMaterial = new THREE.MeshStandardMaterial({
      color: 0x111114,
      roughness: 0.34,
      metalness: 0.75,
      emissive: 0x050506,
      emissiveIntensity: 0.2,
    });

    this.goldMaterial = new THREE.MeshStandardMaterial({
      color: 0xc8a34f,
      roughness: 0.24,
      metalness: 0.92,
      emissive: 0x372708,
      emissiveIntensity: 0.4,
    });

    this.stringMaterial = new THREE.MeshStandardMaterial({
      color: 0xd2cdc1,
      roughness: 0.26,
      metalness: 0.9,
      emissive: 0x141312,
      emissiveIntensity: 0.25,
    });

    this.nutMaterial = new THREE.MeshStandardMaterial({
      color: 0xe7dcc4,
      roughness: 0.42,
      metalness: 0.05,
      emissive: 0x372f20,
      emissiveIntensity: 0.2,
    });

    this.inlayMaterial = new THREE.MeshStandardMaterial({
      color: 0xf0e6d2,
      roughness: 0.4,
      metalness: 0.05,
      emissive: 0x6b5a3a,
      emissiveIntensity: 0.45,
    });

    this.bindingMaterial = new THREE.LineBasicMaterial({
      color: 0xc8a34f,
      transparent: true,
      opacity: 0.55,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });

    this.glowTexture = createGlowTexture();
  }

  getBoxGeometry(width, height, depth) {
    const key = `box:${width}:${height}:${depth}`;

    if (!this.geometryCache.has(key)) {
      this.geometryCache.set(
        key,
        new THREE.BoxGeometry(width, height, depth),
      );
    }

    return this.geometryCache.get(key);
  }

  getCylinderGeometry(radiusTop, radiusBottom, height, segments = 12) {
    const key = `cyl:${radiusTop}:${radiusBottom}:${height}:${segments}`;

    if (!this.geometryCache.has(key)) {
      this.geometryCache.set(
        key,
        new THREE.CylinderGeometry(
          radiusTop,
          radiusBottom,
          height,
          segments,
        ),
      );
    }

    return this.geometryCache.get(key);
  }

  getStringGeometry(radius) {
    const key = `string:${radius}`;

    if (!this.geometryCache.has(key)) {
      const geometry = new THREE.CylinderGeometry(
        radius,
        radius,
        BRIDGE_Z - NUT_Z + 0.16,
        8,
      );

      geometry.rotateX(Math.PI / 2);
      this.geometryCache.set(key, geometry);
    }

    return this.geometryCache.get(key);
  }

  addExtrudedShape(shape, depth, material, { bevel = 0 } = {}) {
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: bevel > 0,
      bevelThickness: bevel,
      bevelSize: bevel,
      bevelSegments: 2,
      curveSegments: 32,
      steps: 1,
    });

    // El contorno se define en (x, z); la extrusión pasa a ser grosor en Y.
    geometry.rotateX(Math.PI / 2);

    this.uniqueGeometries.add(geometry);

    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.y = 0;

    return mesh;
  }

  /* =======================================================
     CUERPO
     ======================================================= */

  createBodyShape() {
    /*
      Misma silueta Stratocaster que la guitarra, escalada al
      tamaño del bajo y con otro acabado de madera.
    */
    return createStratBodyShape({
      scaleX: 3.5,
      scaleY: 3.45,
      offsetY: 4.0,
    });
  }

  createBody() {
    const shape = this.createBodyShape();

    // Cuerpo principal con bisel.
    const body = this.addExtrudedShape(shape, 0.5, this.bodyMaterial, {
      bevel: 0.04,
    });

    body.position.y = BODY_TOP_Y - 0.04;
    this.group.add(body);

    // Tapa superior, un poco más clara, para leer la madera.
    const top = this.addExtrudedShape(shape, 0.028, this.bodyTopMaterial, {
      bevel: 0.012,
    });

    top.position.y = BODY_TOP_Y + 0.012;
    this.group.add(top);

    // Canto inferior / refuerzo.
    const back = this.addExtrudedShape(shape, 0.1, this.bodyEdgeMaterial);
    back.position.y = 0.09;
    back.scale.set(0.985, 1, 0.985);
    this.group.add(back);

    // Filete dorado siguiendo el contorno.
    const points = shape
      .getPoints(140)
      .map((point) => new THREE.Vector3(point.x, 0, point.y));

    const bindingGeometry = new THREE.BufferGeometry().setFromPoints(points);

    this.uniqueGeometries.add(bindingGeometry);

    const binding = new THREE.LineLoop(bindingGeometry, this.bindingMaterial);
    binding.position.y = BODY_TOP_Y + 0.03;
    binding.renderOrder = 2;
    this.group.add(binding);

    // Golpeador con la forma real de Stratocaster.
    const pickguardShape = createStratPickguardShape({
      scaleX: 3.5,
      scaleY: 3.45,
      offsetY: 4.0,
    });

    const pickguardGeometry = new THREE.ShapeGeometry(pickguardShape, 48);

    pickguardGeometry.rotateX(Math.PI / 2);
    this.uniqueGeometries.add(pickguardGeometry);

    const pickguard = new THREE.Mesh(
      pickguardGeometry,
      this.pickguardMaterial,
    );

    pickguard.position.set(0, BODY_TOP_Y + 0.032, 0);
    pickguard.renderOrder = 1;
    this.group.add(pickguard);

    // Tornillos del mástil sobre el golpeador.
    for (const x of [-0.5, 0.5]) {
      for (const z of [1.62, 1.9]) {
        const screw = new THREE.Mesh(
          this.getCylinderGeometry(0.032, 0.032, 0.012, 8),
          this.darkMetalMaterial,
        );

        screw.position.set(x, BODY_TOP_Y + 0.05, z);
        this.group.add(screw);
      }
    }
  }

  /* =======================================================
     MÁSTIL
     ======================================================= */

  createNeck() {
    const neckShape = new THREE.Shape();
    const nutWidth = neckHalfWidthAt(NUT_Z);
    const bodyWidth = neckHalfWidthAt(NECK_JOIN_Z);

    neckShape.moveTo(-nutWidth, NUT_Z);
    neckShape.lineTo(-bodyWidth, NECK_JOIN_Z);
    neckShape.lineTo(bodyWidth, NECK_JOIN_Z);
    neckShape.lineTo(nutWidth, NUT_Z);
    neckShape.closePath();

    const neck = this.addExtrudedShape(neckShape, 0.22, this.neckMaterial);

    neck.position.y = NECK_TOP_Y;
    this.group.add(neck);

    // Alma visible en el talón.
    const truss = new THREE.Mesh(
      this.getBoxGeometry(0.055, 0.012, 0.4),
      this.darkMetalMaterial,
    );

    truss.position.set(0, NECK_TOP_Y + 0.008, -0.5);
    this.group.add(truss);
  }

  createFretboard() {
    const startZ = NUT_Z - 0.06;
    const endZ = NECK_JOIN_Z + 0.5;

    const fretboardShape = new THREE.Shape();

    fretboardShape.moveTo(-(neckHalfWidthAt(startZ) + 0.045), startZ);
    fretboardShape.lineTo(-(neckHalfWidthAt(endZ) + 0.045), endZ);
    fretboardShape.lineTo(neckHalfWidthAt(endZ) + 0.045, endZ);
    fretboardShape.lineTo(neckHalfWidthAt(startZ) + 0.045, startZ);
    fretboardShape.closePath();

    const fretboard = this.addExtrudedShape(
      fretboardShape,
      0.1,
      this.fretboardMaterial,
      { bevel: 0.006 },
    );

    fretboard.position.y = FRETBOARD_TOP_Y;
    this.group.add(fretboard);

    // Trastes metálicos.
    for (let fret = 1; fret <= FRET_COUNT; fret += 1) {
      const z = fretZ(fret);
      const width = neckHalfWidthAt(z) * 2 + 0.09;

      const wire = new THREE.Mesh(
        this.getBoxGeometry(width, 0.032, 0.05),
        this.fretMaterial,
      );

      wire.position.set(0, FRET_TOP_Y, z);
      this.group.add(wire);
    }

    // Marcadores de posición.
    for (const fret of FRET_MARKER_FRETS) {
      const z = (fretZ(Math.max(0, fret - 1)) + fretZ(fret)) / 2;
      const isDouble = fret === 12 || fret === 24;

      for (const x of isDouble ? [-0.45, 0.45] : [0]) {
        const inlay = new THREE.Mesh(
          this.getCylinderGeometry(0.068, 0.068, 0.012, 16),
          this.inlayMaterial,
        );

        inlay.position.set(x, FRETBOARD_TOP_Y + 0.016, z);
        this.group.add(inlay);
      }
    }

    // Cejuela.
    const nut = new THREE.Mesh(
      this.getBoxGeometry(neckHalfWidthAt(NUT_Z) * 2 + 0.09, 0.09, 0.1),
      this.nutMaterial,
    );

    nut.position.set(0, FRETBOARD_TOP_Y + 0.06, NUT_Z);
    this.group.add(nut);
  }

  /* =======================================================
     CLAVIJERO
     ======================================================= */

  createHeadstock() {
    const shape = new THREE.Shape();

    shape.moveTo(-0.9, NUT_Z);
    shape.bezierCurveTo(-1.02, -9.75, -1.22, -10.8, -1.08, -11.35);
    shape.lineTo(1.08, -11.35);
    shape.bezierCurveTo(1.22, -10.8, 1.02, -9.75, 0.9, NUT_Z);
    shape.closePath();

    const headstock = this.addExtrudedShape(
      shape,
      0.2,
      this.bodyMaterial,
      { bevel: 0.02 },
    );

    headstock.position.y = 0.58;
    this.group.add(headstock);

    // Tapa del clavijero.
    const capGeometry = new THREE.ShapeGeometry(shape, 28);
    capGeometry.rotateX(Math.PI / 2);
    this.uniqueGeometries.add(capGeometry);

    const cap = new THREE.Mesh(capGeometry, this.bodyTopMaterial);
    cap.position.y = 0.608;
    this.group.add(cap);

    // Clavijas 2 + 2.
    for (const side of [-1, 1]) {
      for (let index = 0; index < 2; index += 1) {
        const z = -9.95 - index * 0.82;
        const x = side * 0.64;

        const post = new THREE.Mesh(
          this.getCylinderGeometry(0.075, 0.075, 0.2, 12),
          this.chromeMaterial,
        );

        post.position.set(x, 0.7, z);
        this.group.add(post);

        const key = new THREE.Mesh(
          this.getBoxGeometry(0.2, 0.06, 0.11),
          this.chromeMaterial,
        );

        key.position.set(side * 0.92, 0.72, z);
        this.group.add(key);
      }
    }

    // Cubierta del alma.
    const cover = new THREE.Mesh(
      this.getBoxGeometry(0.16, 0.014, 0.42),
      this.darkMetalMaterial,
    );

    cover.position.set(0, 0.626, -9.92);
    this.group.add(cover);
  }

  /* =======================================================
     PASTILLAS, PUENTE Y CONTROLES
     ======================================================= */

  createHardware() {
    // Pastillas.
    for (const z of [2.22, 2.98]) {
      const pickup = new THREE.Mesh(
        this.getBoxGeometry(1.86, 0.08, 0.32),
        this.darkMetalMaterial,
      );

      pickup.position.set(0, BODY_TOP_Y + 0.06, z);
      this.group.add(pickup);

      for (const x of STRING_X) {
        const pole = new THREE.Mesh(
          this.getCylinderGeometry(0.038, 0.038, 0.012, 10),
          this.chromeMaterial,
        );

        pole.position.set(x, BODY_TOP_Y + 0.103, z);
        this.group.add(pole);
      }
    }

    // Puente.
    const bridgePlate = new THREE.Mesh(
      this.getBoxGeometry(2.12, 0.05, 0.72),
      this.chromeMaterial,
    );

    bridgePlate.position.set(0, BODY_TOP_Y + 0.045, BRIDGE_Z);
    this.group.add(bridgePlate);

    for (const x of STRING_X) {
      const saddle = new THREE.Mesh(
        this.getBoxGeometry(0.24, 0.07, 0.36),
        this.chromeMaterial,
      );

      saddle.position.set(x, BODY_TOP_Y + 0.072, BRIDGE_Z - 0.04);
      this.group.add(saddle);

      const screw = new THREE.Mesh(
        this.getCylinderGeometry(0.022, 0.022, 0.18, 8),
        this.darkMetalMaterial,
      );

      screw.rotation.x = Math.PI / 2;
      screw.position.set(x, BODY_TOP_Y + 0.09, BRIDGE_Z + 0.44);
      this.group.add(screw);
    }

    // Controles.
    for (const x of [-0.86, -0.3, 0.26]) {
      const knob = new THREE.Mesh(
        this.getCylinderGeometry(0.14, 0.14, 0.09, 20),
        this.goldMaterial,
      );

      knob.position.set(x, BODY_TOP_Y + 0.09, 4.95);
      this.group.add(knob);

      const cap = new THREE.Mesh(
        this.getCylinderGeometry(0.11, 0.11, 0.012, 20),
        this.darkMetalMaterial,
      );

      cap.position.set(x, BODY_TOP_Y + 0.141, 4.95);
      this.group.add(cap);
    }

    // Clavija de correa.
    const strapPin = new THREE.Mesh(
      this.getCylinderGeometry(0.05, 0.05, 0.16, 10),
      this.chromeMaterial,
    );

    strapPin.rotation.z = Math.PI / 2;
    strapPin.position.set(1.87, 0.42, 3.05);
    this.group.add(strapPin);

    // Logo discreto en la tapa, sin texturas externas.
    const badge = new THREE.Mesh(
      this.getBoxGeometry(0.5, 0.012, 0.06),
      this.goldMaterial,
    );

    badge.position.set(0, BODY_TOP_Y + 0.035, 5.45);
    this.group.add(badge);
  }

  /* =======================================================
     CUERDAS
     ======================================================= */

  createStrings() {
    const midZ = (NUT_Z + BRIDGE_Z) / 2;

    for (let index = 0; index < STRING_TUNINGS.length; index += 1) {
      const baseX = STRING_X[index];
      const geometry = this.getStringGeometry(STRING_RADII[index]);

      const stringGroup = new THREE.Group();
      stringGroup.position.set(baseX, STRING_Y, midZ);

      const mesh = new THREE.Mesh(geometry, this.stringMaterial);
      stringGroup.add(mesh);

      const glowMaterial = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });

      const glow = new THREE.Mesh(geometry, glowMaterial);
      glow.scale.set(2.05, 2.05, 1);
      glow.renderOrder = 3;
      stringGroup.add(glow);

      this.group.add(stringGroup);

      this.strings.push({
        index,
        midi: STRING_TUNINGS[index],
        name: STRING_NAMES[index],
        baseX,
        group: stringGroup,
        mesh,
        glow,
        glowMaterial,
        amplitude: 0,
        glowEnergy: 0,
        frequency: 55 + index * 4.5,
        phase: index * 0.9,
      });
    }
  }

  /* =======================================================
     DESTELLOS (POOL)
     ======================================================= */

  createFlashPool() {
    const ringGeometry = new THREE.RingGeometry(0.13, 0.21, 28);

    ringGeometry.rotateX(-Math.PI / 2);
    this.flashRingGeometry = ringGeometry;

    for (let index = 0; index < 10; index += 1) {
      const flashGroup = new THREE.Group();

      const ringMaterial = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });

      const ring = new THREE.Mesh(ringGeometry, ringMaterial);
      ring.renderOrder = 5;
      flashGroup.add(ring);

      const spriteMaterial = new THREE.SpriteMaterial({
        map: this.glowTexture,
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });

      const sprite = new THREE.Sprite(spriteMaterial);
      sprite.position.y = 0.018;
      sprite.renderOrder = 6;
      flashGroup.add(sprite);

      flashGroup.visible = false;
      this.group.add(flashGroup);

      this.flashes.push({
        group: flashGroup,
        ring,
        ringMaterial,
        sprite,
        spriteMaterial,
        life: 0,
        duration: 0.5,
        size: 1,
      });
    }
  }

  /* =======================================================
     MAPEO MIDI -> CUERDA / TRASTE
     ======================================================= */

  findStringAndFret(midi) {
    let best = null;

    for (let index = 0; index < STRING_TUNINGS.length; index += 1) {
      const fret = midi - STRING_TUNINGS[index];

      if (fret < 0 || fret > FRET_COUNT) {
        continue;
      }

      if (
        !best ||
        fret < best.fret ||
        (fret === best.fret && index < best.stringIndex)
      ) {
        best = { stringIndex: index, fret };
      }
    }

    return best;
  }

  buildTargets() {
    for (let midi = MIN_MIDI; midi <= MAX_MIDI; midi += 1) {
      const mapping = this.findStringAndFret(midi);

      if (!mapping) {
        continue;
      }

      const { stringIndex, fret } = mapping;
      const isOpen = fret === 0;
      const z = isOpen ? NUT_Z + OPEN_TARGET_OFFSET : fretZ(fret);

      const localPosition = new THREE.Vector3(
        STRING_X[stringIndex],
        TARGET_Y,
        z,
      );

      const position = localPosition.clone();
      this.group.localToWorld(position);

      this.targets.set(midi, {
        midi,
        stringIndex,
        stringMidi: STRING_TUNINGS[stringIndex],
        stringName: STRING_NAMES[stringIndex],
        fret,
        isOpen,
        x: position.x,
        z: position.z,
        localPosition,
        position,
        color: getBassNoteColor(midi),
        quaternion: this.group.quaternion.clone(),
      });
    }
  }

  getTargetFromMidi(midi) {
    if (
      midi === null ||
      midi === undefined ||
      midi === "" ||
      typeof midi === "boolean"
    ) {
      return null;
    }

    const raw = Number(midi);

    if (!Number.isFinite(raw)) {
      return null;
    }

    let note = Math.round(raw);
    const originalMidi = note;

    while (note < MIN_MIDI) {
      note += 12;
    }

    while (note > MAX_MIDI) {
      note -= 12;
    }

    const base = this.targets.get(note);

    if (!base) {
      return null;
    }

    this.group.updateMatrixWorld();

    const position = base.localPosition.clone();
    this.group.localToWorld(position);

    return {
      ...base,
      midi: note,
      originalMidi,
      x: position.x,
      z: position.z,
      position,
      localPosition: base.localPosition.clone(),
      quaternion: this.group.quaternion.clone(),
    };
  }

  getHitPosition(midi) {
    return this.getTargetFromMidi(midi)?.position ?? null;
  }

  /* =======================================================
     IMPACTO
     ======================================================= */

  spawnFlash(target, strength, color) {
    const flash = this.flashes[this.flashCursor];

    this.flashCursor = (this.flashCursor + 1) % this.flashes.length;

    flash.life = 1;
    flash.duration = 0.42 + Math.min(0.25, strength * 0.08);
    flash.size = 0.7 + Math.min(1.4, strength);

    flash.group.position.copy(target.localPosition);
    flash.group.visible = true;

    flash.ringMaterial.color.setHex(color);
    flash.spriteMaterial.color.setHex(color);
    flash.ringMaterial.opacity = 0.85;
    flash.spriteMaterial.opacity = 0.9;

    flash.ring.scale.setScalar(0.45);
    flash.sprite.scale.setScalar(0.24);
  }

  hit(midi, strength = 1, color = null) {
    const target = this.getTargetFromMidi(midi);

    if (!target) {
      return null;
    }

    const safeStrength = Math.max(0.2, Math.min(2, Number(strength) || 1));
    const string = this.strings[target.stringIndex];

    if (string) {
      string.amplitude = Math.min(
        0.045,
        string.amplitude + 0.008 + safeStrength * 0.01,
      );

      string.glowEnergy = Math.min(1.6, string.glowEnergy + safeStrength);
    }

    return target;
  }

  /* =======================================================
     ACTUALIZACIÓN
     ======================================================= */

  update(delta = 0) {
    this.time += delta;

    const damping = Math.exp(-delta * 3.4);
    const glowDamping = Math.exp(-delta * 2.4);

    for (const string of this.strings) {
      string.amplitude *= damping;
      string.glowEnergy *= glowDamping;

      if (string.amplitude < 0.0006) {
        string.amplitude = 0;
      }

      const vibration = this.reducedMotion
        ? 0
        : Math.sin(this.time * string.frequency + string.phase) *
          string.amplitude;

      string.group.position.x = string.baseX + vibration;
      string.glowMaterial.opacity = Math.min(0.25, string.glowEnergy * 0.18);
    }

    for (const flash of this.flashes) {
      if (flash.life <= 0) {
        continue;
      }

      flash.life -= delta / flash.duration;

      if (flash.life <= 0) {
        flash.life = 0;
        flash.group.visible = false;
        flash.ringMaterial.opacity = 0;
        flash.spriteMaterial.opacity = 0;
        continue;
      }

      const progress = 1 - flash.life;
      const ringScale = (0.45 + progress * 3.1) * flash.size;

      flash.ring.scale.setScalar(ringScale);
      flash.ringMaterial.opacity = flash.life * 0.85;

      const spriteScale = (0.24 + progress * 0.95) * flash.size;

      flash.sprite.scale.setScalar(spriteScale);
      flash.spriteMaterial.opacity = flash.life * flash.life * 0.95;
    }
  }

  resetAll() {
    for (const string of this.strings) {
      string.amplitude = 0;
      string.glowEnergy = 0;
      string.group.position.x = string.baseX;
      string.glowMaterial.opacity = 0;
    }

    for (const flash of this.flashes) {
      flash.life = 0;
      flash.group.visible = false;
      flash.ringMaterial.opacity = 0;
      flash.spriteMaterial.opacity = 0;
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
    const geometries = new Set();
    const materials = new Set();

    this.group.traverse((child) => {
      if (child.geometry) {
        geometries.add(child.geometry);
      }

      const childMaterials = child.material
        ? Array.isArray(child.material)
          ? child.material
          : [child.material]
        : [];

      for (const material of childMaterials) {
        materials.add(material);
      }
    });

    for (const geometry of geometries) {
      geometry.dispose();
    }

    for (const material of materials) {
      material.dispose();
    }

    this.glowTexture?.dispose();

    this.scene.remove(this.group);

    this.geometryCache.clear();
    this.uniqueGeometries.clear();
    this.targets.clear();
    this.strings = [];
    this.flashes = [];
    this.flashRingGeometry = null;
  }
}
