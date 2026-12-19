import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js";

import { createNoteNameSprite } from "../system/noteLabels.js";

/* =========================================================
   NOTAS DE LA GUITARRA
   Placas luminosas que caen en vertical sobre una cuerda y
   un traste concretos. Cada nota lleva una guía hasta el punto
   exacto de cuerda + traste y un marcador brillante de destino.
   ========================================================= */

export const GUITAR_NOTE_COLORS = [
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

function pitchClassOf(midi) {
  return ((Math.round(midi) % 12) + 12) % 12;
}

function getNoteColor(midi) {
  return GUITAR_NOTE_COLORS[pitchClassOf(midi)];
}

/* =========================================================
   CACHÉS COMPARTIDOS
   ========================================================= */

const coreGeometry = new THREE.BoxGeometry(1, 1, 1);
const trailGeometry = new THREE.PlaneGeometry(1, 1);
const guideGeometry = new THREE.PlaneGeometry(1, 1);

const coreMaterials = new Map();
const haloMaterials = new Map();
const trailMaterials = new Map();
const guideMaterials = new Map();
const markerMaterials = new Map();

let glowTexture = null;
let trailTexture = null;
let markerTexture = null;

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
  gradient.addColorStop(0.32, "rgba(255,255,255,0.34)");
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
  gradient.addColorStop(0.6, "rgba(255,255,255,0.14)");
  gradient.addColorStop(1, "rgba(255,255,255,0.7)");

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  trailTexture = new THREE.CanvasTexture(canvas);
  trailTexture.colorSpace = THREE.SRGBColorSpace;

  return trailTexture;
}

function getMarkerTexture() {
  if (markerTexture) {
    return markerTexture;
  }

  // Diana de destino: punto central + anillo + halo suave.
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;

  const ctx = canvas.getContext("2d");
  const center = size / 2;

  const glow = ctx.createRadialGradient(center, center, 0, center, center, center);

  glow.addColorStop(0, "rgba(255,255,255,0.95)");
  glow.addColorStop(0.22, "rgba(255,255,255,0.5)");
  glow.addColorStop(0.55, "rgba(255,255,255,0.12)");
  glow.addColorStop(1, "rgba(255,255,255,0)");

  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = "rgba(255,255,255,0.9)";
  ctx.lineWidth = size * 0.045;
  ctx.beginPath();
  ctx.arc(center, center, size * 0.3, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = "rgba(255,255,255,1)";
  ctx.beginPath();
  ctx.arc(center, center, size * 0.075, 0, Math.PI * 2);
  ctx.fill();

  markerTexture = new THREE.CanvasTexture(canvas);
  markerTexture.colorSpace = THREE.SRGBColorSpace;

  return markerTexture;
}

function getCoreMaterial(midi) {
  const pitchClass = pitchClassOf(midi);

  if (!coreMaterials.has(pitchClass)) {
    const color = getNoteColor(midi);

    coreMaterials.set(
      pitchClass,
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 1.7,
        roughness: 0.24,
        metalness: 0.3,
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
        color: getNoteColor(midi),
        transparent: true,
        opacity: 0.44,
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
        color: getNoteColor(midi),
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
        color: getNoteColor(midi),
        transparent: true,
        opacity: 0.4,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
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
        map: getMarkerTexture(),
        color: 0x79c7ff,
        transparent: true,
        opacity: 0.7,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
        toneMapped: false,
      }),
    );
  }

  return markerMaterials.get(pitchClass);
}

/* =========================================================
   NOTA DE GUITARRA
   ========================================================= */

export class GuitarNote {
  constructor({
    midi,
    time,
    velocity = 0.8,
    target,
    travelDistance = 8,
    stringIndex = 0,
    fret = 0,
  }) {
    this.midi = midi;
    this.time = time;
    this.velocity = Math.max(0.18, Math.min(1, Number(velocity) || 0.8));

    this.target = target;
    this.stringIndex = stringIndex;
    this.fret = fret;

    this.targetPosition = target.position.clone();
    this.startY = this.targetPosition.y + travelDistance;

    this.color = target.color ?? getNoteColor(midi);

    this.object = null;
    this.core = null;
    this.halo = null;
    this.trail = null;
    this.guide = null;
    this.marker = null;
    this.label = null;

    this.hitTriggered = false;

    this.phase = Math.random() * Math.PI * 2;

    /*
      En la guitarra las cuerdas están muy juntas: la placa
      debe ser estrecha para que dos cuerdas vecinas no se
      fundan en una sola barra.
    */
    const stringWeight = 1 - stringIndex * 0.045;

    this.width = (0.062 + this.velocity * 0.024) * stringWeight;
    this.height = 0.105 + this.velocity * 0.06;
    this.depth = 0.06;

    this.baseScale = 0.86 + this.velocity * 0.28;
  }

  /* =======================================================
     MALLA (PEREZOSA)
     ======================================================= */

  createMesh(scene) {
    const group = new THREE.Group();

    const core = new THREE.Mesh(coreGeometry, getCoreMaterial(this.midi));

    core.scale.set(this.width, this.height, this.depth);
    this.core = core;
    group.add(core);

    // Nombre de la nota (E4, G#3...). El manager lo coloca
    // sobre la cuerda/traste destino como preview.
    const label = createNoteNameSprite(this.midi, {
      color: this.color,
    });

    if (label) {
      this.label = label;
      group.add(label);
    }

    // Estela vertical por encima de la placa.
    const trailHeight = 2.6;
    const trail = new THREE.Mesh(trailGeometry, getTrailMaterial(this.midi));

    trail.scale.set(this.width * 0.62, trailHeight, 1);
    trail.position.set(0, trailHeight * 0.5 + this.height * 0.4, -0.02);
    this.trail = trail;
    group.add(trail);

    /*
      Sin línea guía larga: sólo queda un marcador de destino
      neutro sobre el diapasón. El color de la nota se enciende
      en el impacto mediante el flash del instrumento.
    */
    // Marcador de destino sobre el diapasón.
    const marker = new THREE.Sprite(getMarkerMaterial(this.midi));

    marker.scale.set(0.2, 0.2, 1);
    marker.renderOrder = 6;
    this.marker = marker;
    group.add(marker);

    // Halo alrededor de la placa.
    const halo = new THREE.Sprite(getHaloMaterial(this.midi));
    const haloScale = Math.max(0.24, this.width * 2.8);

    halo.scale.set(haloScale, haloScale * 0.72, 1);
    this.halo = halo;
    group.add(halo);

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
    this.halo = null;
    this.trail = null;
    this.guide = null;
    this.marker = null;
    this.label = null;
  }
}

/* =========================================================
   LIBERAR RECURSOS COMPARTIDOS
   ========================================================= */

export function disposeGuitarNoteCaches() {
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
  guideGeometry.dispose();

  glowTexture?.dispose();
  trailTexture?.dispose();
  markerTexture?.dispose();

  glowTexture = null;
  trailTexture = null;
  markerTexture = null;
}
