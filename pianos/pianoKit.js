import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js";

import { PIANO_NOTE_COLORS } from "../models/pianoNote.js";

/* =========================================================
   PIANO DE ESCENARIO · 5 OCTAVAS
   Teclado de 61 teclas (C2 – C7).
   ========================================================= */

const MIN_MIDI = 36; // C2
const MAX_MIDI = 96; // C7

const WHITE_KEY_WIDTH = 0.24;
const WHITE_KEY_DEPTH = 1.42;
const WHITE_KEY_HEIGHT = 0.1;
const KEY_STEP = 0.255;

const BLACK_KEY_WIDTH = 0.148;
const BLACK_KEY_DEPTH = 0.9;
const BLACK_KEY_HEIGHT = 0.12;

const WHITE_KEY_CENTER_Z = 0.36;
const BLACK_KEY_CENTER_Z = 0.07;

const WHITE_KEY_CENTER_Y = 0.56;
const BLACK_KEY_CENTER_Y = 0.67;

const BLACK_PITCH_CLASSES = new Set([1, 3, 6, 8, 10]);

function pitchClassOf(midi) {
  return ((midi % 12) + 12) % 12;
}

function isBlackMidi(midi) {
  return BLACK_PITCH_CLASSES.has(pitchClassOf(midi));
}

function createBrandTexture() {
  const width = 1024;
  const height = 256;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");

  ctx.clearRect(0, 0, width, height);

  ctx.fillStyle = "rgba(242, 237, 226, 0.92)";
  ctx.font = "700 118px 'Space Grotesk', Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.letterSpacing = "12px";
  ctx.fillText("PULSE", width / 2, height * 0.42);

  ctx.fillStyle = "rgba(216, 255, 74, 0.9)";
  ctx.fillRect(width / 2 - 190, height * 0.63, 380, 4);

  ctx.fillStyle = "rgba(242, 237, 226, 0.5)";
  ctx.font = "500 34px 'Space Grotesk', Arial, sans-serif";
  ctx.letterSpacing = "14px";
  ctx.fillText("FIVE OCTAVES", width / 2, height * 0.8);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;

  return texture;
}

export class PianoKit {
  constructor(scene, options = {}) {
    this.scene = scene;
    this.reducedMotion = options.reducedMotion ?? false;
    this.floorY = options.floorY ?? -1;

    this.keys = [];
    this.keysByMidi = new Map();

    this.group = new THREE.Group();
    this.group.name = "piano-kit";
    this.group.visible = false;

    this.scene.add(this.group);

    this.createMaterials();
    this.createBody();
    this.createKeys();
  }

  /* =======================================================
     MATERIALES
     ======================================================= */

  createMaterials() {
    this.bodyMaterial = new THREE.MeshStandardMaterial({
      color: 0x0c0c10,
      roughness: 0.4,
      metalness: 0.52,
      emissive: 0x050507,
      emissiveIntensity: 0.24,
    });

    this.bodySoftMaterial = new THREE.MeshStandardMaterial({
      color: 0x17171d,
      roughness: 0.62,
      metalness: 0.28,
      emissive: 0x08080a,
      emissiveIntensity: 0.2,
    });

    this.trimMaterial = new THREE.MeshStandardMaterial({
      color: 0xc8a34f,
      metalness: 0.92,
      roughness: 0.24,
      emissive: 0x3a2a0c,
      emissiveIntensity: 0.35,
    });

    this.chromeMaterial = new THREE.MeshStandardMaterial({
      color: 0xd8dde5,
      metalness: 0.95,
      roughness: 0.2,
      emissive: 0x151518,
      emissiveIntensity: 0.16,
    });

    this.whiteKeyMaterial = new THREE.MeshStandardMaterial({
      color: 0xf3ecdd,
      roughness: 0.48,
      metalness: 0.04,
      emissive: 0x2d271d,
      emissiveIntensity: 0.16,
    });

    this.blackKeyMaterial = new THREE.MeshStandardMaterial({
      color: 0x111116,
      roughness: 0.33,
      metalness: 0.42,
      emissive: 0x050506,
      emissiveIntensity: 0.2,
    });

    this.feltMaterial = new THREE.MeshStandardMaterial({
      color: 0xff8a1f,
      roughness: 0.7,
      metalness: 0.05,
      emissive: 0xff8a1f,
      emissiveIntensity: 0.5,
    });

    this.markerMaterial = new THREE.MeshBasicMaterial({
      color: 0xd8b45a,
      toneMapped: false,
    });

    this.ledMaterial = new THREE.MeshBasicMaterial({
      color: 0xd8ff4a,
      transparent: true,
      opacity: 0.62,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });

    this.brandTexture = createBrandTexture();

    this.brandMaterial = new THREE.MeshBasicMaterial({
      map: this.brandTexture,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
  }

  /* =======================================================
     CUERPO
     ======================================================= */

  createBody() {
    const body = new THREE.Mesh(
      new THREE.BoxGeometry(10.5, 0.62, 2),
      this.bodyMaterial,
    );
    body.position.set(0, 0.16, -0.15);
    this.group.add(body);

    // Bandeja del teclado
    const keybed = new THREE.Mesh(
      new THREE.BoxGeometry(10.6, 0.08, 1.55),
      this.bodySoftMaterial,
    );
    keybed.position.set(0, 0.47, 0.35);
    this.group.add(keybed);

    // Panel trasero
    const backboard = new THREE.Mesh(
      new THREE.BoxGeometry(10.5, 1.55, 0.16),
      this.bodyMaterial,
    );
    backboard.position.set(0, 1.17, -1.05);
    this.group.add(backboard);

    // Tapa superior
    const top = new THREE.Mesh(
      new THREE.BoxGeometry(10.62, 0.07, 1.2),
      this.bodySoftMaterial,
    );
    top.position.set(0, 1.96, -0.55);
    this.group.add(top);

    // Filete de luz superior
    const led = new THREE.Mesh(
      new THREE.BoxGeometry(9.9, 0.018, 0.025),
      this.ledMaterial,
    );
    led.position.set(0, 1.79, -0.96);
    this.group.add(led);

    // Fieltro sobre las teclas
    const felt = new THREE.Mesh(
      new THREE.BoxGeometry(10.25, 0.026, 0.12),
      this.feltMaterial,
    );
    felt.position.set(0, 0.517, -0.37);
    this.group.add(felt);

    // Bloques laterales
    for (const side of [-1, 1]) {
      const cheek = new THREE.Mesh(
        new THREE.BoxGeometry(0.2, 0.2, 1.55),
        this.bodyMaterial,
      );
      cheek.position.set(side * 5.22, 0.56, 0.36);
      this.group.add(cheek);

      const cheekTrim = new THREE.Mesh(
        new THREE.BoxGeometry(0.22, 0.022, 1.57),
        this.trimMaterial,
      );
      cheekTrim.position.set(side * 5.22, 0.667, 0.36);
      this.group.add(cheekTrim);
    }

    // Patas
    const legHeight = -0.15 - this.floorY;
    const legGeometry = new THREE.CylinderGeometry(0.062, 0.052, legHeight, 10);

    for (const x of [-4.35, 4.35]) {
      for (const z of [-0.62, 0.62]) {
        const leg = new THREE.Mesh(legGeometry, this.chromeMaterial);
        leg.position.set(x, this.floorY + legHeight / 2, z);
        this.group.add(leg);
      }
    }

    // Travesaño trasero
    const brace = new THREE.Mesh(
      new THREE.BoxGeometry(9, 0.07, 0.09),
      this.bodySoftMaterial,
    );
    brace.position.set(0, this.floorY + 0.28, -0.62);
    this.group.add(brace);

    // Logotipo frontal
    const brand = new THREE.Mesh(
      new THREE.PlaneGeometry(2.5, 0.625),
      this.brandMaterial,
    );
    brand.position.set(0, 0.15, 0.86);
    this.group.add(brand);

    // Emblema en el panel trasero
    const emblem = new THREE.Mesh(
      new THREE.PlaneGeometry(3, 0.75),
      this.brandMaterial,
    );
    emblem.position.set(0, 1.38, -0.965);
    this.group.add(emblem);

    // Línea dorada del panel
    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(9.9, 0.014, 0.02),
      this.trimMaterial,
    );
    trim.position.set(0, 1.72, -0.96);
    this.group.add(trim);

    // Pedal de sustain decorativo
    const pedalRod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.025, 0.5, 8),
      this.chromeMaterial,
    );
    pedalRod.position.set(0, this.floorY + 0.55, 0.32);
    this.group.add(pedalRod);

    const pedal = new THREE.Mesh(
      new THREE.BoxGeometry(0.3, 0.07, 0.17),
      this.trimMaterial,
    );
    pedal.position.set(0, this.floorY + 0.3, 0.55);
    pedal.rotation.x = -0.18;
    this.group.add(pedal);
  }

  /* =======================================================
     TECLAS
     ======================================================= */

  createKeys() {
    this.whiteCount = 0;

    for (let midi = MIN_MIDI; midi <= MAX_MIDI; midi += 1) {
      if (!isBlackMidi(midi)) {
        this.whiteCount += 1;
      }
    }

    this.whiteKeyGeometry = new THREE.BoxGeometry(
      WHITE_KEY_WIDTH,
      WHITE_KEY_HEIGHT,
      WHITE_KEY_DEPTH,
    );

    this.blackKeyGeometry = new THREE.BoxGeometry(
      BLACK_KEY_WIDTH,
      BLACK_KEY_HEIGHT,
      BLACK_KEY_DEPTH,
    );

    this.whiteAccentGeometry = new THREE.PlaneGeometry(
      WHITE_KEY_WIDTH * 0.8,
      WHITE_KEY_DEPTH * 0.78,
    );

    this.blackAccentGeometry = new THREE.PlaneGeometry(
      BLACK_KEY_WIDTH * 0.8,
      BLACK_KEY_DEPTH * 0.78,
    );

    this.markerGeometry = new THREE.BoxGeometry(0.045, 0.012, 0.045);

    let whiteIndex = 0;

    for (let midi = MIN_MIDI; midi <= MAX_MIDI; midi += 1) {
      const isBlack = isBlackMidi(midi);
      const color = PIANO_NOTE_COLORS[pitchClassOf(midi)];

      let x;

      if (isBlack) {
        x =
          (whiteIndex - 0.5 - (this.whiteCount - 1) / 2) * KEY_STEP;
      } else {
        x = (whiteIndex - (this.whiteCount - 1) / 2) * KEY_STEP;
        whiteIndex += 1;
      }

      const key = this.createKey({ midi, x, isBlack, color });

      this.keys.push(key);
      this.keysByMidi.set(midi, key);
    }
  }

  createKey({ midi, x, isBlack, color }) {
    const group = new THREE.Group();
    group.position.set(x, 0, 0);

    const width = isBlack ? BLACK_KEY_WIDTH : WHITE_KEY_WIDTH;
    const depth = isBlack ? BLACK_KEY_DEPTH : WHITE_KEY_DEPTH;
    const height = isBlack ? BLACK_KEY_HEIGHT : WHITE_KEY_HEIGHT;
    const centerY = isBlack ? BLACK_KEY_CENTER_Y : WHITE_KEY_CENTER_Y;
    const centerZ = isBlack
      ? BLACK_KEY_CENTER_Z
      : WHITE_KEY_CENTER_Z;
    const topY = centerY + height / 2;

    const mesh = new THREE.Mesh(
      isBlack ? this.blackKeyGeometry : this.whiteKeyGeometry,
      isBlack ? this.blackKeyMaterial : this.whiteKeyMaterial,
    );

    mesh.position.set(0, centerY, centerZ);
    group.add(mesh);

    const accentMaterial = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: isBlack ? 0.02 : 0.015,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });

    const accent = new THREE.Mesh(
      isBlack ? this.blackAccentGeometry : this.whiteAccentGeometry,
      accentMaterial,
    );

    accent.rotation.x = -Math.PI / 2;
    accent.position.set(0, topY + 0.004, centerZ);
    group.add(accent);

    // Punto dorado en cada Do
    if (pitchClassOf(midi) === 0) {
      const marker = new THREE.Mesh(
        this.markerGeometry,
        this.markerMaterial,
      );
      marker.position.set(0, topY + 0.006, centerZ + depth * 0.36);
      group.add(marker);
    }

    this.group.add(group);

    const targetY = topY + 0.06;
    const targetZ = centerZ + (isBlack ? 0.08 : 0.18);

    return {
      midi,
      x,
      isBlack,
      width,
      depth,
      height,
      centerY,
      centerZ,
      topY,
      targetY,
      targetZ,
      targetPosition: new THREE.Vector3(x, targetY, targetZ),
      color,
      group,
      mesh,
      accent,
      accentMaterial,
      press: 0,
      glow: 0,
      baseOpacity: isBlack ? 0.02 : 0.015,
    };
  }

  /* =======================================================
     CONSULTAS
     ======================================================= */

  getKeyFromMidi(midi) {
    let note = Math.round(Number(midi));

    if (!Number.isFinite(note)) {
      return null;
    }

    /*
      Si el MIDI trae notas fuera del rango del piano,
      las plegamos por octavas para no perderlas.
    */
    while (note < MIN_MIDI) {
      note += 12;
    }

    while (note > MAX_MIDI) {
      note -= 12;
    }

    return this.keysByMidi.get(note) ?? null;
  }

  getHitPosition(midi) {
    return this.getKeyFromMidi(midi)?.targetPosition ?? null;
  }

  /* =======================================================
     ANIMACIÓN DE TECLAS
     ======================================================= */

  hit(midi, strength = 1, color = null) {
    const key = this.getKeyFromMidi(midi);

    if (!key) {
      return null;
    }

    key.press = Math.min(1.5, key.press + strength);
    key.glow = Math.min(1.6, key.glow + strength);

    if (Number.isFinite(color)) {
      key.accentMaterial.color.setHex(color);
    }

    return key;
  }

  update(delta) {
    for (const key of this.keys) {
      key.press = Math.max(0, key.press - delta * 6.5);
      key.glow = Math.max(0, key.glow - delta * 2);

      const travel = key.isBlack ? 0.026 : 0.034;

      key.group.position.y = -key.press * travel;
      key.accentMaterial.opacity =
        key.baseOpacity + key.glow * (key.isBlack ? 0.72 : 0.82);
    }
  }

  resetAll() {
    for (const key of this.keys) {
      key.press = 0;
      key.glow = 0;
      key.group.position.y = 0;
      key.accentMaterial.opacity = key.baseOpacity;
      key.accentMaterial.color.setHex(key.color);
    }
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
        child.geometry.dispose();
      }
    });

    const materials = new Set([
      this.bodyMaterial,
      this.bodySoftMaterial,
      this.trimMaterial,
      this.chromeMaterial,
      this.whiteKeyMaterial,
      this.blackKeyMaterial,
      this.feltMaterial,
      this.markerMaterial,
      this.ledMaterial,
      this.brandMaterial,
    ]);

    for (const key of this.keys) {
      materials.add(key.accentMaterial);
    }

    for (const material of materials) {
      material?.dispose();
    }

    this.brandTexture?.dispose();

    this.scene.remove(this.group);

    this.keys = [];
    this.keysByMidi.clear();
  }
}
