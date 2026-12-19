/* =========================================================
   DEMO DE BAJO · 60 SEGUNDOS
   Groove de 4/4 a 96 BPM con fundamental, octavas, quintas,
   aproximaciones y un walking fill cada cuatro compases.
   Formato MIDI: { midi, time, velocity }.
   ========================================================= */

const BPM = 96;
const BEAT = 60 / BPM; // 0.625 s
const BAR = BEAT * 4; // 2.5 s
const SIXTEENTH = BAR / 16;
const TOTAL_BARS = 24;

/*
  Em – G – C – D.
  Cada compás indica la fundamental y la tercera (mayor/menor)
  que se usa como nota de color al final del compás.
*/
const PHRASE = [
  { root: 28, third: 3, next: 31 }, // Em  -> G
  { root: 31, third: 4, next: 36 }, // G   -> C
  { root: 36, third: 4, next: 38 }, // C   -> D
  { root: 38, third: 4, next: 28 }, // D   -> Em
];

/*
  Patrón sincopado base (rejilla de 16avos):
  1 · · x · · x · x · · x x · x x
*/
const GROOVE = [
  { step: 0, kind: "root", velocity: 0.98 },
  { step: 3, kind: "root", velocity: 0.55 },
  { step: 6, kind: "octave", velocity: 0.8 },
  { step: 8, kind: "fifth", velocity: 0.68 },
  { step: 11, kind: "octave", velocity: 0.62 },
  { step: 12, kind: "root", velocity: 0.72 },
  { step: 14, kind: "third", velocity: 0.6 },
  { step: 15, kind: "approach", velocity: 0.82 },
];

// Walking descendente para el último compás de cada frase.
const WALKING = [
  { midi: 0, velocity: 0.95 },
  { midi: 3, velocity: 0.7 },
  { midi: 2, velocity: 0.76 },
  { midi: 0, velocity: 0.68 },
  { midi: -2, velocity: 0.72 },
  { midi: -3, velocity: 0.7 },
  { midi: -5, velocity: 0.78 },
  { midi: -3, velocity: 0.86 },
];

function noteFor(kind, chord) {
  switch (kind) {
    case "octave":
      return chord.root + 12;
    case "fifth":
      return chord.root + 7;
    case "third":
      return chord.root + chord.third;
    case "approach":
      return chord.next > chord.root
        ? chord.next - 1
        : chord.root - 5;
    case "root":
    default:
      return chord.root;
  }
}

function createBassDemoNotes() {
  const notes = [];

  for (let bar = 0; bar < TOTAL_BARS; bar += 1) {
    const barStart = bar * BAR;
    const chord = PHRASE[bar % PHRASE.length];
    const isFill = bar % 4 === 3;

    if (isFill) {
      // Walking fill en corcheas, con acento en el primer pulso.
      WALKING.forEach((event, index) => {
        const midi = chord.root + event.midi;

        if (midi < 28) {
          return;
        }

        notes.push({
          midi,
          time: barStart + index * (BAR / WALKING.length),
          velocity: event.velocity,
        });
      });

      continue;
    }

    for (const event of GROOVE) {
      const midi = noteFor(event.kind, chord);

      if (midi < 28 || midi > 67) {
        continue;
      }

      notes.push({
        midi,
        time: barStart + event.step * SIXTEENTH,
        velocity: event.velocity,
      });
    }

    // Pequeña variación cada ocho compases: octava alta a contratiempo.
    if (bar % 8 === 1 || bar % 8 === 4) {
      notes.push({
        midi: chord.root + 24,
        time: barStart + 13 * SIXTEENTH,
        velocity: bar % 8 === 1 ? 0.6 : 0.56,
      });
    }

    if (bar % 8 === 5) {
      notes.push({
        midi: chord.root + 12,
        time: barStart + 9.5 * SIXTEENTH,
        velocity: 0.58,
      });
    }
  }

  return notes.sort((a, b) => a.time - b.time);
}

export const bassDemoNotes = createBassDemoNotes();
