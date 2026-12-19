import { PianoNote } from "../models/pianoNote.js";
import { refreshNoteNameSprite } from "./noteLabels.js";

const SEEK_THRESHOLD = 0.55;
const TRAVEL_DISTANCE = 10.5;

/* =========================================================
   NOTE MANAGER DEL PIANO
   Las notas caen en vertical y sólo se actualiza la ventana
   visible, no toda la canción en cada frame.
   ========================================================= */

export class PianoNoteManager {
  constructor(scene, pianoKit, travelTime = 2.35) {
    this.scene = scene;
    this.pianoKit = pianoKit;
    this.travelTime = travelTime;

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

    let folded = 0;
    let skipped = 0;

    for (const data of midiNotes) {
      const original = Math.round(Number(data.midi));

      if (!Number.isFinite(original)) {
        skipped += 1;
        continue;
      }

      let midi = original;

      while (midi < 36) {
        midi += 12;
        folded += 1;
      }

      while (midi > 96) {
        midi -= 12;
        folded += 1;
      }

      const key = this.pianoKit.keysByMidi.get(midi);

      if (!key) {
        skipped += 1;
        continue;
      }

      this.notes.push(
        new PianoNote({
          midi,
          time: Number(data.time) || 0,
          velocity: data.velocity ?? 0.8,
          key,
          travelDistance: TRAVEL_DISTANCE,
        }),
      );
    }

    this.notes.sort((a, b) => a.time - b.time);
    this.cursor = 0;

    console.info(
      `[PULSE] ${this.notes.length} notas de piano creadas` +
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

    /*
      Cada tecla muestra como máximo el nombre de su próxima
      nota. Así las repeticiones no apilan etiquetas.
    */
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
      target.z,
    );

    const reveal = Math.min(1, progress / 0.12);
    const proximity = 0.82 + progress * 0.3;
    const impactPulse = Math.max(0, (progress - 0.88) / 0.12);

    const scale =
      note.baseScale *
      (0.55 + reveal * 0.45) *
      proximity *
      (1 + impactPulse * 0.16);

    object.scale.setScalar(scale);

    /*
      La guía baja desde la nota hasta la tecla destino.
      Compensamos la escala del grupo para que el extremo
      coincida exactamente con la posición del teclado.
    */
    const worldDistance = Math.max(0.001, object.position.y - target.y);
    const groupScale = object.scale.x || 1;
    const localDistance = worldDistance / groupScale;
    const inverseScale = 1 / groupScale;

    if (note.guide) {
      note.guide.scale.set(0.032, localDistance, 1);
      note.guide.position.set(0, -localDistance / 2, 0.025);
    }

    if (note.marker) {
      note.marker.position.set(0, -localDistance, 0.05);

      note.marker.scale.set(
        0.17 * inverseScale,
        0.17 * inverseScale,
        1,
      );
    }

    /*
      Preview sobre la tecla: el nombre se queda en el destino,
      no viaja con la nota que cae.
    */
    if (note.label) {
      const show =
        this.showNoteLabels && !labeledTargets.has(note.midi);

      note.label.visible = show;

      if (show) {
        labeledTargets.add(note.midi);

        const appear = Math.min(1, progress / 0.08);

        note.label.position.set(
          0,
          -localDistance + 0.17 * inverseScale,
          0.06 * inverseScale,
        );

        note.label.scale.set(
          0.4 * inverseScale * appear,
          0.18 * inverseScale * appear,
          1,
        );
      }
    }

    if (note.core && !this.reducedMotion) {
      note.core.rotation.y =
        Math.sin(currentTime * 1.7 + note.phase) * 0.07;
      note.core.rotation.z =
        Math.cos(currentTime * 1.9 + note.phase) * 0.045;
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
        key: note.key,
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
