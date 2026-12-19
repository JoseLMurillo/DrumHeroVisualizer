import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js";

/* =========================================================
   ETIQUETAS DE NOTAS
   Genera sprites con el nombre de la nota (C4 / Do4, F#2 /
   Fa#2, ...). Las texturas y materiales se comparten por
   nombre + color.
   ========================================================= */

const LETTER_NAMES = [
  "C",
  "C#",
  "D",
  "D#",
  "E",
  "F",
  "F#",
  "G",
  "G#",
  "A",
  "A#",
  "B",
];

const SOLFEGE_NAMES = [
  "Do",
  "Do#",
  "Re",
  "Re#",
  "Mi",
  "Fa",
  "Fa#",
  "Sol",
  "Sol#",
  "La",
  "La#",
  "Si",
];

const labelMaterials = new Map();

let noteNameStyle = "letters";

export function setNoteNameStyle(style) {
  noteNameStyle = style === "solfege" ? "solfege" : "letters";
}

export function getNoteNameStyle() {
  return noteNameStyle;
}

function getPitchClass(midi) {
  return ((Math.round(midi) % 12) + 12) % 12;
}

export function midiToNoteName(midi, style = noteNameStyle) {
  const value = Math.round(Number(midi));

  if (!Number.isFinite(value)) {
    return "";
  }

  const pitchClass = getPitchClass(value);
  const octave = Math.floor(value / 12) - 1;
  const names = style === "solfege" ? SOLFEGE_NAMES : LETTER_NAMES;

  return `${names[pitchClass]}${octave}`;
}

function getCssColor(color) {
  if (color === null || color === undefined) {
    return "#f2ede2";
  }

  return new THREE.Color(color).getStyle();
}

function roundRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

function createLabelTexture(name, cssColor) {
  const width = 256;
  const height = 120;
  const inset = 8;
  const radius = 30;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");

  // Fondo oscuro tipo píldora.
  roundRect(
    ctx,
    inset,
    inset,
    width - inset * 2,
    height - inset * 2,
    radius,
  );

  ctx.fillStyle = "rgba(6, 8, 12, 0.82)";
  ctx.fill();

  // Borde luminoso con el color de la nota.
  ctx.lineWidth = 5;
  ctx.strokeStyle = cssColor;
  ctx.shadowColor = cssColor;
  ctx.shadowBlur = 18;
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Texto. Se reduce en nombres largos (Sol#4) para que quepa.
  const fontSize = name.length > 4 ? 46 : 56;

  ctx.font = `600 ${fontSize}px 'Space Grotesk', Arial, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#f7f9ff";

  ctx.fillText(name, width / 2, height / 2 + 3);

  const texture = new THREE.CanvasTexture(canvas);

  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;

  return texture;
}

function getLabelMaterial(midi, color) {
  const name = midiToNoteName(midi);
  const cssColor = getCssColor(color);
  const key = `${name}|${cssColor}`;

  if (!labelMaterials.has(key)) {
    labelMaterials.set(
      key,
      new THREE.SpriteMaterial({
        map: createLabelTexture(name, cssColor),
        transparent: true,
        depthWrite: false,
        depthTest: false,
        toneMapped: false,
      }),
    );
  }

  return labelMaterials.get(key);
}

export function createNoteNameSprite(
  midi,
  { color = null, width = 0.4, height = 0.18 } = {},
) {
  const name = midiToNoteName(midi);

  if (!name) {
    return null;
  }

  const sprite = new THREE.Sprite(getLabelMaterial(midi, color));

  sprite.scale.set(width, height, 1);

  // El sprite crece hacia arriba desde su punto de anclaje.
  sprite.center.set(0.5, 0);
  sprite.renderOrder = 12;
  sprite.visible = false;
  sprite.userData.midi = midi;
  sprite.userData.color = color;
  sprite.userData.noteName = name;

  return sprite;
}

export function refreshNoteNameSprite(sprite) {
  if (!sprite) {
    return;
  }

  const { midi, color } = sprite.userData;

  sprite.material = getLabelMaterial(midi, color);
  sprite.userData.noteName = midiToNoteName(midi);
}

export function disposeNoteLabelCaches() {
  for (const material of labelMaterials.values()) {
    material.map?.dispose();
    material.dispose();
  }

  labelMaterials.clear();
}
