import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js";

import { createNoteNameSprite } from "../system/noteLabels.js";

/* =========================================================
   NOTAS DEL PIANO
   Barras luminosas que caen verticalmente sobre la tecla.
   ========================================================= */

export const PIANO_NOTE_COLORS = [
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

function getNoteColor(midi) {
  const pitchClass = ((Math.round(midi) % 12) + 12) % 12;

  return PIANO_NOTE_COLORS[pitchClass];
}

/* =========================================================
   CACHÉS
   ========================================================= */

const coreGeometry = new THREE.BoxGeometry(1, 1, 1);
const trailGeometry = new THREE.PlaneGeometry(1, 1);

const coreMaterials = new Map();
const haloMaterials = new Map();
const trailMaterials = new Map();
const guideMaterials = new Map();
const markerMaterials = new Map();

let glowTexture = null;
let trailTexture = null;

function getGlowTexture() {
  if (glowTexture) {
    return glowTexture;
  }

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

  gradient.addColorStop(0, "rgba(255,255,255,0.95)");
  gradient.addColorStop(0.32, "rgba(255,255,255,0.35)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);

  glowTexture = new THREE.CanvasTexture(canvas);
  glowTexture.colorSpace = THREE.SRGBColorSpace;

  return glowTexture;
}

function getTrailTexture() {
  if (trailTexture) {
    return trailTexture;
  }

  const width = 32;
  const height = 256;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  const gradient = ctx.createLinearGradient(0, 0, 0, height);

  gradient.addColorStop(0, "rgba(255,255,255,0)");
  gradient.addColorStop(0.65, "rgba(255,255,255,0.16)");
  gradient.addColorStop(1, "rgba(255,255,255,0.72)");

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  trailTexture = new THREE.CanvasTexture(canvas);
  trailTexture.colorSpace = THREE.SRGBColorSpace;

  return trailTexture;
}

function getCoreMaterial(midi) {
  const pitchClass = ((Math.round(midi) % 12) + 12) % 12;

  if (!coreMaterials.has(pitchClass)) {
    const color = getNoteColor(midi);

    coreMaterials.set(
      pitchClass,
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 1.5,
        roughness: 0.24,
        metalness: 0.28,
        toneMapped: false,
      }),
    );
  }

  return coreMaterials.get(pitchClass);
}

function getHaloMaterial(midi) {
  const pitchClass = ((Math.round(midi) % 12) + 12) % 12;

  if (!haloMaterials.has(pitchClass)) {
    haloMaterials.set(
      pitchClass,
      new THREE.SpriteMaterial({
        map: getGlowTexture(),
        color: getNoteColor(midi),
        transparent: true,
        opacity: 0.4,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
  }

  return haloMaterials.get(pitchClass);
}

function getTrailMaterial(midi) {
  const pitchClass = ((Math.round(midi) % 12) + 12) % 12;

  if (!trailMaterials.has(pitchClass)) {
    trailMaterials.set(
      pitchClass,
      new THREE.MeshBasicMaterial({
        map: getTrailTexture(),
        color: getNoteColor(midi),
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
  }

  return trailMaterials.get(pitchClass);
}

function getGuideMaterial(midi) {
  const pitchClass = ((Math.round(midi) % 12) + 12) % 12;

  if (!guideMaterials.has(pitchClass)) {
    guideMaterials.set(
      pitchClass,
      new THREE.MeshBasicMaterial({
        color: getNoteColor(midi),
        transparent: true,
        opacity: 0.36,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
  }

  return guideMaterials.get(pitchClass);
}

function getMarkerMaterial(midi) {
  const pitchClass = ((Math.round(midi) % 12) + 12) % 12;

  if (!markerMaterials.has(pitchClass)) {
    markerMaterials.set(
      pitchClass,
      new THREE.SpriteMaterial({
        map: getGlowTexture(),
        color: getNoteColor(midi),
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
  }

  return markerMaterials.get(pitchClass);
}

/* =========================================================
   NOTA DEL PIANO
   ========================================================= */

export class PianoNote {
  constructor({ midi, time, velocity = 0.8, key, travelDistance = 10 }) {
    this.midi = midi;
    this.time = time;
    this.velocity = Math.max(0.2, Math.min(1, velocity));

    this.key = key;

    this.targetPosition = new THREE.Vector3(
      key.x,
      key.targetY,
      key.targetZ,
    );

    this.startY = key.targetY + travelDistance;

    this.object = null;
    this.core = null;
    this.trail = null;
    this.guide = null;
    this.marker = null;
    this.label = null;

    this.hitTriggered = false;

    this.phase = Math.random() * Math.PI * 2;

    this.color = key.color ?? getNoteColor(midi);

    this.width = key.isBlack ? key.width * 0.72 : key.width * 0.9;
    this.depth = key.isBlack ? key.depth * 0.68 : key.depth * 0.86;
    this.height = 0.13 + this.velocity * 0.06;

    this.baseScale = 0.86 + this.velocity * 0.26;
  }

  /* =======================================================
     MALLA
     ======================================================= */

  createMesh(scene) {
    const group = new THREE.Group();

    const core = new THREE.Mesh(
      coreGeometry,
      getCoreMaterial(this.midi),
    );

    core.scale.set(this.width, this.height, this.depth);
    this.core = core;

    group.add(core);

    // Nombre de la nota (C4, F#2...). El manager lo coloca
    // sobre la tecla destino como preview.
    const label = createNoteNameSprite(this.midi, {
      color: this.color,
    });

    if (label) {
      this.label = label;
      group.add(label);
    }

    // Estela vertical
    const trail = new THREE.Mesh(
      trailGeometry,
      getTrailMaterial(this.midi),
    );

    const trailHeight = 3.1;

    trail.scale.set(this.width * 0.52, trailHeight, 1);
    trail.position.set(0, trailHeight / 2, -0.02);
    this.trail = trail;

    group.add(trail);

    /*
      Línea guía: une la nota con la tecla exacta a la que va
      a llegar. Se actualiza en el manager según la altura.
    */
    const guide = new THREE.Mesh(
      trailGeometry,
      getGuideMaterial(this.midi),
    );

    guide.scale.set(0.032, 1, 1);
    guide.renderOrder = 3;
    this.guide = guide;

    group.add(guide);

    // Punto de destino sobre la tecla
    const marker = new THREE.Sprite(getMarkerMaterial(this.midi));

    marker.scale.set(0.17, 0.17, 1);
    marker.renderOrder = 4;
    this.marker = marker;

    group.add(marker);

    // Halo
    const halo = new THREE.Sprite(getHaloMaterial(this.midi));
    const haloScale = Math.max(0.42, this.width * 2.6);

    halo.scale.set(haloScale, haloScale * 0.72, 1);
    group.add(halo);

    group.visible = false;
    group.position.set(this.targetPosition.x, this.startY, this.targetPosition.z);

    this.object = group;
    scene.add(group);

    return group;
  }

  ensureMesh(scene) {
    if (!this.object) {
      this.createMesh(scene);
    }

    return this.object;
  }

  /* =======================================================
     LIMPIEZA
     ======================================================= */

  dispose() {
    if (!this.object) {
      return;
    }

    this.object.parent?.remove(this.object);
    this.object = null;
    this.core = null;
    this.trail = null;
    this.guide = null;
    this.marker = null;
    this.label = null;
  }
}

/* =========================================================
   LIBERAR RECURSOS COMPARTIDOS
   ========================================================= */

export function disposePianoNoteCaches() {
  for (const material of coreMaterials.values()) {
    material.dispose();
  }

  for (const material of haloMaterials.values()) {
    material.dispose();
  }

  for (const material of trailMaterials.values()) {
    material.dispose();
  }

  for (const material of guideMaterials.values()) {
    material.dispose();
  }

  for (const material of markerMaterials.values()) {
    material.dispose();
  }

  coreMaterials.clear();
  haloMaterials.clear();
  trailMaterials.clear();
  guideMaterials.clear();
  markerMaterials.clear();

  coreGeometry.dispose();
  trailGeometry.dispose();

  glowTexture?.dispose();
  trailTexture?.dispose();

  glowTexture = null;
  trailTexture = null;
}
