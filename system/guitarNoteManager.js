import { GuitarNote } from "../models/guitarNote.js";
import { refreshNoteNameSprite } from "./noteLabels.js";

const SEEK_THRESHOLD = 0.55;
const TRAVEL_DISTANCE = 8.2;
const NOTE_Z_OFFSET = 0.35;

/* =========================================================
   NOTE MANAGER DE LA GUITARRA
   Las notas caen en vertical y sólo se actualiza la ventana
   visible, no toda la canción en cada frame.
   ========================================================= */

export class GuitarNoteManager {
  constructor(scene, guitarKit, travelTime = 2.4) {
    this.scene = scene;
    this.guitarKit = guitarKit;
    this.travelTime = travelTime;
    this.travelDistance = TRAVEL_DISTANCE;

    this.notes = [];
    this.cursor = 0;
    this.lastTime = null;

    this.reducedMotion = false;

    this.showNoteLabels = false;

    this.onHit = null;
  }

  /* =======================================================
     CARGA
     ======================================================= */

  loadMidiNotes(midiNotes = []) {
    this.clear();

    const minMidi = this.guitarKit.minMidi ?? 40;
    const maxMidi = this.guitarKit.maxMidi ?? 88;

    let folded = 0;
    let skipped = 0;

    for (const data of midiNotes) {
      const original = Math.round(Number(data.midi));

      if (!Number.isFinite(original)) {
        skipped += 1;
        continue;
      }

      let midi = original;

      while (midi < minMidi) {
        midi += 12;
        folded += 1;
      }

      while (midi > maxMidi) {
        midi -= 12;
        folded += 1;
      }

      const target = this.guitarKit.getTargetFromMidi(original);

      if (!target) {
        skipped += 1;
        continue;
      }

      this.notes.push(
        new GuitarNote({
          midi: target.midi,
          time: Math.max(0, Number(data.time) || 0),
          velocity: data.velocity ?? 0.8,
          target,
          travelDistance: this.travelDistance,
          stringIndex: target.stringIndex,
          fret: target.fret,
        }),
      );
    }

    this.notes.sort((a, b) => a.time - b.time);
    this.cursor = 0;

    console.info(
      `[PULSE] ${this.notes.length} notas de guitarra creadas` +
        (folded ? ` · ${folded} notas reubicadas por octava` : "") +
        (skipped ? ` · ${skipped} notas sin mapeo` : ""),
    );
  }

  /* =======================================================
     BÚSQUEDA
     ======================================================= */

  findIndexAtOrAfter(time) {
    let low = 0;
    let high = this.notes.length;

    while (low < high) {
      const middle = (low + high) >> 1;

      if (this.notes[middle].time < time) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }

    return low;
  }

  /* =======================================================
     ACTUALIZACIÓN
     ======================================================= */

  update(currentTime, delta = 0) {
    const seeked =
      this.lastTime === null ||
      Math.abs(currentTime - this.lastTime) > SEEK_THRESHOLD ||
      currentTime < this.lastTime - 0.02;

    if (seeked) {
      this.resetActivity(currentTime);
    }

    this.lastTime = currentTime;

    // Notas cuyo instante ya llegó: impacto único y se ocultan.
    while (
      this.cursor < this.notes.length &&
      this.notes[this.cursor].time <= currentTime
    ) {
      const note = this.notes[this.cursor];

      note.hitTriggered = true;
      this.triggerHit(note);

      if (note.object) {
        note.object.visible = false;
      }

      this.cursor += 1;
    }

    // Sólo la ventana de notas que está cayendo.
    let index = this.cursor;
    const horizon = currentTime + this.travelTime;

    const labeledTargets = new Set();

    while (index < this.notes.length && this.notes[index].time <= horizon) {
      this.updateNote(this.notes[index], currentTime, labeledTargets);
      index += 1;
    }
  }

  updateNote(note, currentTime, labeledTargets) {
    const timeUntilHit = note.time - currentTime;

    if (timeUntilHit <= 0 || timeUntilHit > this.travelTime) {
      if (note.object) {
        note.object.visible = false;
      }

      return;
    }

    const object = note.ensureMesh(this.scene);

    object.visible = true;

    const progress = 1 - timeUntilHit / this.travelTime;
    const target = note.targetPosition;

    object.position.set(
      target.x,
      note.startY + (target.y - note.startY) * progress,
      target.z + NOTE_Z_OFFSET,
    );

    const reveal = Math.min(1, progress / 0.12);
    const proximity = 0.84 + progress * 0.28;
    const impactPulse = Math.max(0, (progress - 0.88) / 0.12);

    const scale =
      note.baseScale *
      (0.58 + reveal * 0.42) *
      proximity *
      (1 + impactPulse * 0.14);

    object.scale.setScalar(scale);

    /*
      La guía baja desde la nota hasta el punto exacto de
      cuerda + traste. Compensamos la escala del grupo para
      que el extremo coincida con el target.
    */
    const groupScale = Math.max(0.0001, object.scale.x);
    const worldDistance = Math.max(0.001, object.position.y - target.y);
    const localDistance = worldDistance / groupScale;

    if (note.guide) {
      note.guide.scale.set(0.024 / groupScale, localDistance, 1);
      note.guide.position.set(
        0,
        -localDistance * 0.5,
        0.008 / groupScale,
      );
    }

    if (note.marker) {
      // Marcador ligeramente por encima del punto de cuerda + traste.
      // Crece al acercarse para no saturar el diapasón de lejos.
      note.marker.position.set(
        0,
        -localDistance + 0.03 / groupScale,
        0.05 / groupScale,
      );

      const markerScale =
        (0.18 / groupScale) * (0.55 + progress * 0.45);

      note.marker.scale.set(markerScale, markerScale, 1);
    }

    /*
      Preview sobre la cuerda + traste destino. Sólo se muestra
      la próxima nota de cada cuerda, apiladas en altura para
      que un acorde se lea completo.
    */
    if (note.label) {
      const stringIndex = note.stringIndex ?? 0;
      const show =
        this.showNoteLabels && !labeledTargets.has(stringIndex);

      note.label.visible = show;

      if (show) {
        labeledTargets.add(stringIndex);

        const lift = 0.18 + stringIndex * 0.17;
        const appear = Math.min(1, progress / 0.08);

        note.label.position.set(
          0,
          -localDistance + lift / groupScale,
          0.06 / groupScale,
        );

        note.label.scale.set(
          0.34 / groupScale * appear,
          0.16 / groupScale * appear,
          1,
        );
      }
    }

    if (note.core && !this.reducedMotion) {
      note.core.rotation.y =
        Math.sin(currentTime * 1.8 + note.phase) * 0.08;
      note.core.rotation.z =
        Math.cos(currentTime * 2.1 + note.phase) * 0.05;
    }
  }

  /* =======================================================
     ETIQUETAS DE NOTAS
     ======================================================= */

  setNoteLabelsVisible(visible) {
    this.showNoteLabels = Boolean(visible);

    if (!this.showNoteLabels) {
      for (const note of this.notes) {
        if (note.label) {
          note.label.visible = false;
        }
      }
    }
  }

  refreshNoteLabels() {
    for (const note of this.notes) {
      if (note.label) {
        refreshNoteNameSprite(note.label);
      }
    }
  }

  /* =======================================================
     IMPACTO / RESET
     ======================================================= */

  triggerHit(note) {
    if (typeof this.onHit === "function") {
      this.onHit({
        note,
        midi: note.midi,
        target: note.target,
        position: note.targetPosition,
        color: note.color,
        velocity: note.velocity,
      });
    }
  }

  resetActivity(currentTime = 0) {
    for (const note of this.notes) {
      if (note.object) {
        note.object.visible = false;
      }
    }

    this.cursor = this.findIndexAtOrAfter(currentTime);

    for (let index = this.cursor; index < this.notes.length; index += 1) {
      this.notes[index].hitTriggered = false;
    }

    this.lastTime = null;
  }

  /* =======================================================
     LIMPIEZA
     ======================================================= */

  clear() {
    for (const note of this.notes) {
      note.dispose();
    }

    this.notes = [];
    this.cursor = 0;
    this.lastTime = null;
  }

  getNoteCount() {
    return this.notes.length;
  }

  dispose() {
    this.clear();
    this.onHit = null;
  }
}
