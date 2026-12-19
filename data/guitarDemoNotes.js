/* =========================================================
   DEMO DE GUITARRA
   60 segundos en 4/4 (96 BPM): palm mute de entrada, acordes,
   arpegios y melodía. Formato MIDI:
   { midi, time, velocity }
   ========================================================= */

const BAR_DURATION = 2.5; // 4/4 a 96 BPM
const EIGHTH = BAR_DURATION / 8;
const SIXTEENTH = BAR_DURATION / 16;
const TOTAL_BARS = 24;

const PROGRESSION = [
  { name: "Em", notes: [40, 47, 52, 55, 59, 64] },
  { name: "C", notes: [48, 52, 55, 60, 64] },
  { name: "G", notes: [43, 47, 50, 55, 59] },
  { name: "D", notes: [50, 57, 62, 66] },
  { name: "Am", notes: [45, 52, 57, 60, 64] },
  { name: "Em", notes: [40, 47, 52, 55, 59, 64] },
  { name: "C", notes: [48, 52, 55, 60, 64] },
  { name: "B7", notes: [47, 54, 59, 63, 66] },
];

function createDemoNotes() {
  const notes = [];
  const noteKeys = new Map();

  const add = (midi, time, velocity) => {
    const roundedMidi = Math.round(midi);
    const roundedTime = Math.round(time * 10000) / 10000;
    const roundedVelocity =
      Math.round(Math.max(0.3, Math.min(1, velocity)) * 100) / 100;

    if (
      roundedMidi < 40 ||
      roundedMidi > 88 ||
      roundedTime < 0 ||
      roundedTime >= 60
    ) {
      return;
    }

    const key = `${roundedMidi}@${Math.round(roundedTime * 1000)}`;
    const existingIndex = noteKeys.get(key);

    // Evita dos golpes idénticos en el mismo instante.
    if (existingIndex !== undefined) {
      const existing = notes[existingIndex];

      if (roundedVelocity > existing.velocity) {
        existing.velocity = roundedVelocity;
      }

      return;
    }

    noteKeys.set(key, notes.length);

    notes.push({
      midi: roundedMidi,
      time: roundedTime,
      velocity: roundedVelocity,
    });
  };

  /*
    Rasgueo: las cuerdas no suenan exactamente a la vez.
    Hacia abajo empieza por la grave; hacia arriba, por la aguda.
  */
  const addStrum = (
    chord,
    time,
    velocity,
    { direction = 1, subset = null, spread = 0.028 } = {},
  ) => {
    const list = (subset ?? chord.notes).slice().sort((a, b) => a - b);
    const ordered = direction >= 0 ? list : list.slice().reverse();

    ordered.forEach((midi, index) => {
      add(
        midi,
        time + index * spread,
        velocity - index * (direction >= 0 ? 0.018 : 0.012),
      );
    });
  };

  const addArpeggio = (chord, barStart) => {
    const pattern = [0, 2, 1, 3, 2, 4, 3, 1];

    pattern.forEach((index, step) => {
      let midi = chord.notes[index % chord.notes.length];

      // Las dos últimas corcheas suben una octava.
      if (step >= 6 && midi + 12 <= 88) {
        midi += 12;
      }

      add(
        midi,
        barStart + step * EIGHTH,
        0.5 + (step % 3) * 0.1,
      );
    });
  };

  const addMelody = (chord, barStart, offset = 0) => {
    const pool = chord.notes
      .map((midi) => midi + 12)
      .filter((midi) => midi <= 88);

    if (pool.length === 0) {
      return;
    }

    add(pool[1 % pool.length], barStart + 1.40625 + offset, 0.72);
    add(pool[2 % pool.length], barStart + 2.03125 + offset, 0.64);
  };

  for (let bar = 0; bar < TOTAL_BARS; bar += 1) {
    const chord = PROGRESSION[bar % PROGRESSION.length];
    const barStart = bar * BAR_DURATION;

    /* ---------- Intro con palm mute ---------- */
    if (bar < 2) {
      for (let step = 0; step < 8; step += 1) {
        const time = barStart + step * EIGHTH;
        const root = chord.notes[0];
        const fifth = chord.notes[0] + 7;

        add(root, time, step % 4 === 0 ? 0.54 : 0.42);

        if (step % 2 === 1) {
          add(fifth, time + 0.008, 0.38);
        }
      }

      continue;
    }

    /* ---------- Acordes / arpegios ---------- */
    const isStrumBar = bar >= 18 || bar % 4 === 0 || bar % 4 === 3;

    if (isStrumBar) {
      const full = chord.notes;
      const upper = full.slice(Math.max(0, full.length - 4));
      const accent = bar >= 18 ? 0.08 : 0;

      addStrum(chord, barStart, 0.88 + accent, {
        direction: 1,
        subset: full,
      });

      addStrum(chord, barStart + 0.9375, 0.56 + accent, {
        direction: -1,
        subset: upper,
      });

      addStrum(chord, barStart + 1.25, 0.8 + accent, {
        direction: 1,
        subset: full,
      });

      addStrum(chord, barStart + 2.1875, 0.54 + accent, {
        direction: -1,
        subset: upper,
      });
    } else {
      addArpeggio(chord, barStart);
    }

    /* ---------- Melodía ---------- */
    if (bar % 2 === 1 || bar >= 18) {
      addMelody(chord, barStart, bar >= 18 ? SIXTEENTH : 0);
    }

    /* ---------- Fill agudo para lucir los trastes altos ---------- */
    if ([7, 12, 16, 21, 23].includes(bar)) {
      const high = chord.notes
        .map((midi) => midi + 24)
        .filter((midi) => midi <= 88)
        .slice(-3);

      high.forEach((midi, index) => {
        add(
          midi,
          barStart + 1.5625 + index * SIXTEENTH,
          0.64 + index * 0.06,
        );
      });
    }

    /* ---------- Acento palm mute al final de frase ---------- */
    if (bar === 9 || bar === 17) {
      const low = chord.notes[0];

      add(low, barStart + 2.34375, 0.46);
      add(low + 7, barStart + 2.34375 + 0.006, 0.4);
    }
  }

  // Acorde final abierto, justo antes de los 60 s.
  addStrum(PROGRESSION[5], 59.25, 0.94, {
    direction: 1,
    subset: PROGRESSION[5].notes,
    spread: 0.045,
  });

  return notes.sort((a, b) => a.time - b.time || a.midi - b.midi);
}

export const guitarDemoNotes = createDemoNotes();
