/* =========================================================
   DEMO DE PIANO
   Progresión de acordes y arpegios de 60 segundos.
   Las notas usan el mismo formato que el MIDI:
   { midi, time, velocity }
   ========================================================= */

const PROGRESSION = [
  [48, 51, 55, 58], // Cm
  [44, 48, 51, 55], // Ab
  [51, 55, 58, 62], // Eb
  [46, 50, 53, 57], // Bb
];

const BAR_DURATION = 2.4;
const STEP = 0.3;
const TOTAL_BARS = 25;

function createDemoNotes() {
  const notes = [];

  for (let bar = 0; bar < TOTAL_BARS; bar += 1) {
    const chord = PROGRESSION[bar % PROGRESSION.length];
    const barStart = bar * BAR_DURATION;

    // Bajo
    notes.push({
      midi: chord[0] - 12,
      time: barStart,
      velocity: 0.82,
    });

    // Arpegio
    for (let step = 0; step < 8; step += 1) {
      const octaveLift = step >= 4 ? 12 : 0;
      const midi = chord[step % chord.length] + octaveLift;

      notes.push({
        midi,
        time: barStart + step * STEP,
        velocity: 0.52 + (step % 3) * 0.14,
      });
    }

    // Melodía ocasional en la octava alta
    if (bar % 2 === 1) {
      notes.push(
        {
          midi: chord[2] + 24,
          time: barStart + 1.2,
          velocity: 0.66,
        },
        {
          midi: chord[3] + 24,
          time: barStart + 1.8,
          velocity: 0.58,
        },
      );
    }
  }

  return notes.sort((a, b) => a.time - b.time);
}

export const pianoDemoNotes = createDemoNotes();
