import { BassNote } from "../models/bassNote.js";
import { refreshNoteNameSprite } from "./noteLabels.js";

const SEEK_THRESHOLD = 0.55;
const TRAVEL_DISTANCE = 8.5;
const NOTE_Z_OFFSET = 0.55;

/* =========================================================
   NOTE MANAGER DEL BAJO
   Sólo se actualiza la ventana visible de notas; el resto de
   la canción queda dormido. La guía se compensa con la escala
   del grupo para terminar exactamente en cuerda + traste.
   ========================================================= */

export class BassNoteManager {
  constructor(scene, bassKit, travelTime = 2.4) {
    this.scene = scene;
    this.bassKit = bassKit;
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
      if (
        data.midi === null ||
        data.midi === undefined ||
        data.midi === "" ||
        typeof data.midi === "boolean"
      ) {
        skipped += 1;
        continue;
      }

      const original = Math.round(Number(data.midi));

      if (!Number.isFinite(original)) {
        skipped += 1;
        continue;
      }

      const target = this.bassKit.getTargetFromMidi(original);

      if (!target) {
        skipped += 1;
        continue;
      }

      if (target.midi !== original) {
        folded += 1;
      }

      this.notes.push(
        new BassNote({
          midi: target.midi,
          time: Number(data.time) || 0,
          velocity: data.velocity ?? 0.8,
          target,
          travelDistance: TRAVEL_DISTANCE,
        }),
      );
    }

    this.notes.sort((a, b) => a.time - b.time);
    this.cursor = 0;
    this.lastTime = null;

    console.info(
      `[PULSE] ${this.notes.length} notas de bajo creadas` +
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
    const target = note.targetPosition;

    object.visible = true;

    const progress = 1 - timeUntilHit / this.travelTime;

    object.position.set(
      target.x,
      note.startY + (target.y - note.startY) * progress,
      target.z + NOTE_Z_OFFSET,
    );

    const reveal = Math.min(1, progress / 0.12);
    const proximity = 0.84 + progress * 0.26;
    const impactPulse = Math.max(0, (progress - 0.9) / 0.1);

    const scale =
      note.baseScale *
      (0.56 + reveal * 0.44) *
      proximity *
      (1 + impactPulse * 0.14);

    object.scale.setScalar(scale);

    /*
      La guía baja desde la nota hasta la cuerda/traste destino.
      Compensamos la escala del grupo para que el extremo toque
      exactamente el punto calculado en world space.
    */
    const worldDistance = Math.max(0.001, object.position.y - target.y);
    const groupScale = object.scale.x || 1;
    const localDistance = worldDistance / groupScale;
    const inverseScale = 1 / groupScale;

    if (note.guide) {
      note.guide.scale.set(0.026, localDistance, 1);
      note.guide.position.set(0, -localDistance / 2, 0);
    }

    if (note.marker) {
      note.marker.position.set(0, -localDistance, 0);

      note.marker.scale.set(inverseScale, inverseScale, inverseScale);
    }

    /*
      Preview sobre la cuerda + traste destino. Sólo se muestra
      la próxima nota de cada cuerda, apiladas en altura para
      que acordes y repeticiones no se solapen.
    */
    if (note.label) {
      const stringIndex = note.target?.stringIndex ?? 0;
      const show =
        this.showNoteLabels && !labeledTargets.has(stringIndex);

      note.label.visible = show;

      if (show) {
        labeledTargets.add(stringIndex);

        const lift = 0.2 + stringIndex * 0.26;
        const appear = Math.min(1, progress / 0.08);

        note.label.position.set(
          0,
          -localDistance + lift * inverseScale,
          0.06 * inverseScale,
        );

        note.label.scale.set(
          0.46 * inverseScale * appear,
          0.2 * inverseScale * appear,
          1,
        );
      }
    }

    if (note.core && !this.reducedMotion) {
      note.core.rotation.y =
        Math.sin(currentTime * 1.6 + note.phase) * 0.055;
      note.core.rotation.z =
        Math.cos(currentTime * 1.8 + note.phase) * 0.04;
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
