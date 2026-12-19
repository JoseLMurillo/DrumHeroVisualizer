import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js";

import { createNoteNameSprite } from "../system/noteLabels.js";

/* =========================================================
   NOTAS DEL BAJO
   Placas luminosas que caen en vertical hasta la cuerda y el
   traste exactos, con guía y marcador de destino.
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

const TRAIL_HEIGHT = 3.6;

function pitchClassOf(midi) {
  return ((Math.round(midi) % 12) + 12) % 12;
}

export function getBassNoteColor(midi) {
  return BASS_NOTE_COLORS[pitchClassOf(midi)];
}

/* =========================================================
   CACHÉS COMPARTIDOS
   ========================================================= */

const coreGeometry = new THREE.BoxGeometry(1, 1, 1);
const planeGeometry = new THREE.PlaneGeometry(1, 1);

const markerRingGeometry = new THREE.RingGeometry(0.07, 0.12, 26);
markerRingGeometry.rotateX(-Math.PI / 2);

const coreMaterials = new Map();
const haloMaterials = new Map();
const trailMaterials = new Map();
const guideMaterials = new Map();
const markerMaterials = new Map();
const ringMaterials = new Map();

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

  gradient.addColorStop(0, "rgba(255,255,255,0.98)");
  gradient.addColorStop(0.3, "rgba(255,255,255,0.38)");
  gradient.addColorStop(0.68, "rgba(255,255,255,0.08)");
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
  gradient.addColorStop(0.55, "rgba(255,255,255,0.12)");
  gradient.addColorStop(0.85, "rgba(255,255,255,0.42)");
  gradient.addColorStop(1, "rgba(255,255,255,0.78)");

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  trailTexture = new THREE.CanvasTexture(canvas);
  trailTexture.colorSpace = THREE.SRGBColorSpace;

  return trailTexture;
}

function getCoreMaterial(midi) {
  const pitchClass = pitchClassOf(midi);

  if (!coreMaterials.has(pitchClass)) {
    const color = getBassNoteColor(midi);

    coreMaterials.set(
      pitchClass,
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 1.55,
        roughness: 0.26,
        metalness: 0.34,
        toneMapped: false,
      }),
    );
  }

  return coreMaterials.get(pitchClass);
}

function getHaloMaterial(midi) {
  const pitchClass = pitchClassOf(midi);

  if (!haloMaterials.has(pitchClass)) {
    haloMaterials.set(
      pitchClass,
      new THREE.SpriteMaterial({
        map: getGlowTexture(),
        color: getBassNoteColor(midi),
        transparent: true,
        opacity: 0.46,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
  }

  return haloMaterials.get(pitchClass);
}

function getTrailMaterial(midi) {
  const pitchClass = pitchClassOf(midi);

  if (!trailMaterials.has(pitchClass)) {
    trailMaterials.set(
      pitchClass,
      new THREE.MeshBasicMaterial({
        map: getTrailTexture(),
        color: getBassNoteColor(midi),
        transparent: true,
        opacity: 0.26,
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
  const pitchClass = pitchClassOf(midi);

  if (!guideMaterials.has(pitchClass)) {
    guideMaterials.set(
      pitchClass,
      new THREE.MeshBasicMaterial({
        color: getBassNoteColor(midi),
        transparent: true,
        opacity: 0.34,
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
  const pitchClass = pitchClassOf(midi);

  if (!markerMaterials.has(pitchClass)) {
    markerMaterials.set(
      pitchClass,
      new THREE.SpriteMaterial({
        map: getGlowTexture(),
        color: 0x9ddcff,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
  }

  return markerMaterials.get(pitchClass);
}

function getRingMaterial(midi) {
  const pitchClass = pitchClassOf(midi);

  if (!ringMaterials.has(pitchClass)) {
    ringMaterials.set(
      pitchClass,
      new THREE.MeshBasicMaterial({
        color: 0x79c7ff,
        transparent: true,
        opacity: 0.6,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
  }

  return ringMaterials.get(pitchClass);
}

/* =========================================================
   NOTA DEL BAJO
   ========================================================= */

export class BassNote {
  constructor({
    midi,
    time,
    velocity = 0.8,
    target,
    travelDistance = 8.5,
  }) {
    this.midi = Math.round(midi);
    this.time = Number(time) || 0;
    this.velocity = Math.max(0.2, Math.min(1, velocity));
    this.travelDistance = travelDistance;

    this.target = target;
    this.targetPosition = target.position.clone();

    this.startY = this.targetPosition.y + travelDistance;

    this.object = null;
    this.core = null;
    this.trail = null;
    this.guide = null;
    this.marker = null;
    this.markerRing = null;
    this.halo = null;
    this.label = null;

    this.hitTriggered = false;
    this.phase = Math.random() * Math.PI * 2;

    this.color = target.color ?? getBassNoteColor(this.midi);

    this.width = 0.18 + this.velocity * 0.06;
    this.height = 0.11 + this.velocity * 0.05;
    this.depth = 0.22 + this.velocity * 0.05;

    this.baseScale = 0.86 + this.velocity * 0.26;
  }

  /* =======================================================
     MALLA (PEREZOSA)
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

    // Nombre de la nota (E1, A#2...). El manager lo coloca
    // sobre la cuerda/traste destino como preview.
    const label = createNoteNameSprite(this.midi, {
      color: this.color,
    });

    if (label) {
      this.label = label;
      group.add(label);
    }

    // Estela vertical sobre la nota.
    const trail = new THREE.Mesh(
      planeGeometry,
      getTrailMaterial(this.midi),
    );

    trail.scale.set(this.width * 0.5, TRAIL_HEIGHT, 1);
    trail.position.set(0, this.height * 0.5 + TRAIL_HEIGHT / 2, -0.02);
    this.trail = trail;
    group.add(trail);

    // Halo alrededor del núcleo.
    const halo = new THREE.Sprite(getHaloMaterial(this.midi));

    halo.scale.set(this.width * 3.1, this.height * 5.2, 1);
    this.halo = halo;
    group.add(halo);

    /*
      Sin línea guía: el destino se marca con un anillo neutro
      sobre el diapasón. Al llegar la nota, el instrumento lanza
      el flash con el color real de la nota.
    */
    const marker = new THREE.Group();

    const markerRing = new THREE.Mesh(
      markerRingGeometry,
      getRingMaterial(this.midi),
    );

    markerRing.quaternion.copy(this.target.quaternion);
    markerRing.renderOrder = 4;
    this.markerRing = markerRing;
    marker.add(markerRing);

    const markerGlow = new THREE.Sprite(getMarkerMaterial(this.midi));

    markerGlow.scale.set(0.27, 0.27, 1);
    markerGlow.position.y = 0.014;
    markerGlow.renderOrder = 5;
    marker.add(markerGlow);

    this.marker = marker;
    group.add(marker);

    group.visible = false;
    group.position.set(
      this.targetPosition.x,
      this.startY,
      this.targetPosition.z,
    );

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
    this.markerRing = null;
    this.halo = null;
    this.label = null;
  }
}

/* =========================================================
   LIBERAR RECURSOS COMPARTIDOS
   ========================================================= */

export function disposeBassNoteCaches() {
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

  for (const material of ringMaterials.values()) {
    material.dispose();
  }

  coreMaterials.clear();
  haloMaterials.clear();
  trailMaterials.clear();
  guideMaterials.clear();
  markerMaterials.clear();
  ringMaterials.clear();

  coreGeometry.dispose();
  planeGeometry.dispose();
  markerRingGeometry.dispose();

  glowTexture?.dispose();
  trailTexture?.dispose();

  glowTexture = null;
  trailTexture = null;
}
