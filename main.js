import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.180.0/build/three.module.js";

import { formatTime } from "./system/utils.js";
import { demoNotes } from "./data/demoNotes.js";
import { NoteManager } from "./system/noteManager.js";
import { disposeNoteCaches } from "./models/note.js";
import { DrumKit } from "./drums/drumKit.js";
import { PianoKit } from "./pianos/pianoKit.js";
import { BassKit } from "./basses/bassKit.js";
import { GuitarKit } from "./guitars/guitarKit.js";
import { PianoNoteManager } from "./system/pianoNoteManager.js";
import { BassNoteManager } from "./system/bassNoteManager.js";
import { GuitarNoteManager } from "./system/guitarNoteManager.js";
import { disposePianoNoteCaches } from "./models/pianoNote.js";
import { disposeBassNoteCaches } from "./models/bassNote.js";
import { disposeGuitarNoteCaches } from "./models/guitarNote.js";
import { pianoDemoNotes } from "./data/pianoDemoNotes.js";
import { bassDemoNotes } from "./data/bassDemoNotes.js";
import { guitarDemoNotes } from "./data/guitarDemoNotes.js";
import { PlaybackManager } from "./system/playbackManager.js";
import { ButtonManager } from "./system/buttonManager.js";
import { MidiManager } from "./system/midiManager.js";
import { AudioManager } from "./system/audioManager.js";
import { songCatalog } from "./data/songCatalog.js";
import { Stage } from "./system/stage.js";
import { EffectManager } from "./system/effectManager.js";
import { UIManager } from "./system/uiManager.js";
import { StemMixer } from "./system/stemMixer.js";
import { disposeNoteLabelCaches, setNoteNameStyle as applyNoteNameStyle } from "./system/noteLabels.js";

/* =========================================================
   CONFIGURACIÓN
   ========================================================= */

const DEMO_DURATION = 60;
const NOTE_TRAVEL_TIME = 3;
const FLOOR_Y = -1;

const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
const coarseQuery = window.matchMedia("(pointer: coarse)");

const MIDI_EXTENSIONS = new Set(["mid", "midi"]);
const AUDIO_EXTENSIONS = new Set([
  "wav",
  "wave",
  "mp3",
  "ogg",
  "oga",
  "opus",
  "m4a",
  "aac",
  "flac",
  "aiff",
  "aif",
  "webm",
]);

let reducedMotion = motionQuery.matches;
const isCoarse = coarseQuery.matches;

/* =========================================================
   AYUDAS PARA ARCHIVOS / CARPETAS
   ========================================================= */

function getExtension(name = "") {
  const match = /\.([^.]+)$/.exec(name);

  return match ? match[1].toLowerCase() : "";
}

function isMidiFile(file) {
  return MIDI_EXTENSIONS.has(getExtension(file.name));
}

function isAudioFile(file) {
  /*
    Los .mid pueden llegar con file.type "audio/midi", así que
    la extensión manda para no confundir el MIDI con un stem.
  */
  const extension = getExtension(file.name);

  if (extension) {
    return AUDIO_EXTENSIONS.has(extension);
  }

  return Boolean(file.type && file.type.startsWith("audio/"));
}

function compareByName(a, b) {
  return (a.name || "").localeCompare(b.name || "", undefined, {
    numeric: true,
    sensitivity: "base",
  });
}

function getFilePath(file) {
  return file.webkitRelativePath || file.name || "";
}

function getPathDepth(file) {
  return getFilePath(file).split("/").filter(Boolean).length;
}

function getFolderName(files) {
  const path = getFilePath(files[0] || {});
  const parts = path.split("/").filter(Boolean);

  return parts.length > 1
    ? parts[0]
    : files[0]?.name?.replace(/\.[^.]+$/, "") || "Set local";
}

function loadTimeline(duration) {
  playback.setDuration(duration);

  timeline.max = duration;
  timeline.value = 0;

  durationElement.textContent = formatTime(duration);
  currentTimeElement.textContent = formatTime(0);
}

/* =========================================================
   HTML
   ========================================================= */

const visualizer = document.getElementById("visualizer");
const timeline = document.getElementById("timeline");
const currentTimeElement = document.getElementById("current-time");
const durationElement = document.getElementById("duration");
const statusElement = document.getElementById("status");
const playButton = document.getElementById("play");
const pauseButton = document.getElementById("pause");
const stopButton = document.getElementById("stop");
const backwardButton = document.getElementById("backward");
const forwardButton = document.getElementById("forward");
const midiFileInput = document.getElementById("midi-file");
const audioFileInput = document.getElementById("audio-file");
const folderInput = document.getElementById("folder-input");
const folderFileName = document.getElementById("folder-file-name");
const folderFileCount = document.getElementById("folder-file-count");
const controls = document.getElementById("controls");

const speedControl = document.getElementById("speed-control");
const speedValue = document.getElementById("speed-value");
const tempoValue = document.getElementById("tempo-value");
const decreaseSpeedButton = document.getElementById("decrease-speed");
const increaseSpeedButton = document.getElementById("increase-speed");

const songSelect = document.getElementById("song-select");
const loadSongButton = document.getElementById("load-song");

const instrumentChip = document.getElementById("instrument-chip");
const instrumentChipLabel = document.getElementById("instrument-chip-label");
const noteLabelsToggle = document.getElementById("note-labels-toggle");
const noteNamingToggle = document.getElementById("note-naming-toggle");
const noteNamingLabel = document.getElementById("note-naming-label");
const instrumentButtons = Array.from(
  document.querySelectorAll(".instrument-option"),
);
const legendTitle = document.getElementById("legend-title");
const legendList = document.getElementById("legend-list");
const sceneMode = document.getElementById("scene-mode");

/* =========================================================
   THREE.JS
   ========================================================= */

const scene = new THREE.Scene();

const stage = new Stage(scene, {
  reducedMotion,
  floorY: FLOOR_Y,
  isCoarse,
});

const camera = stage.camera;

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: "high-performance",
  alpha: false,
});

renderer.setPixelRatio(
  Math.min(window.devicePixelRatio, isCoarse ? 1.75 : 2),
);

renderer.setSize(
  visualizer.clientWidth,
  visualizer.clientHeight,
);

renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.16;
renderer.setClearColor(0x050506, 1);

visualizer.appendChild(renderer.domElement);

stage.setViewport(
  visualizer.clientWidth,
  visualizer.clientHeight,
);

/* =========================================================
   BATERÍA
   ========================================================= */

const drumKit = new DrumKit(scene, {
  reducedMotion,
  floorY: FLOOR_Y,
});

const pianoKit = new PianoKit(scene, {
  reducedMotion,
  floorY: FLOOR_Y,
});

const bassKit = new BassKit(scene, {
  reducedMotion,
  floorY: FLOOR_Y,
});

const guitarKit = new GuitarKit(scene, {
  reducedMotion,
  floorY: FLOOR_Y,
});

/* =========================================================
   EFECTOS
   ========================================================= */

const effectManager = new EffectManager(scene, {
  reducedMotion,
  floorY: FLOOR_Y,
});

/* =========================================================
   NOTAS
   ========================================================= */

const noteManager = new NoteManager(
  scene,
  drumKit,
  NOTE_TRAVEL_TIME,
);

const pianoNoteManager = new PianoNoteManager(
  scene,
  pianoKit,
  2.35,
);

const bassNoteManager = new BassNoteManager(scene, bassKit, 2.4);
const guitarNoteManager = new GuitarNoteManager(scene, guitarKit, 2.4);

noteManager.reducedMotion = reducedMotion;
pianoNoteManager.reducedMotion = reducedMotion;
bassNoteManager.reducedMotion = reducedMotion;
guitarNoteManager.reducedMotion = reducedMotion;

/* =========================================================
   ESTADO DEL INSTRUMENTO
   ========================================================= */

let activeInstrument = "drums";
let currentMidiNotes = null;
let noteLabelsVisible = false;
let noteNamingStyle = "letters";

const LEGEND_ITEMS = {
  drums: [
    ["Kick", "#7194ff"],
    ["Snare", "#ff6b6b"],
    ["Hi-hat", "#ffd166"],
    ["Toms", "#ff9f43"],
    ["Crash", "#dcff65"],
    ["Ride", "#7ce8ff"],
  ],
  piano: [
    ["C2 – C7", "#d8ff4a"],
    ["61 teclas", "#6ea8ff"],
    ["5 octavas", "#ff8a1f"],
  ],
  bass: [
    ["4 cuerdas", "#ff8a1f"],
    ["24 trastes", "#6ea8ff"],
    ["E1 – G4", "#dcff65"],
  ],
  guitar: [
    ["6 cuerdas", "#ff5d5d"],
    ["24 trastes", "#6ea8ff"],
    ["E2 – E6", "#dcff65"],
  ],
};

const INSTRUMENT_META = {
  drums: { label: "Batería", mode: "SESSION 01", legend: "KIT MAP" },
  piano: { label: "Piano", mode: "PIANO · 5 OCT", legend: "KEY MAP" },
  bass: { label: "Bajo", mode: "BAJO · 4 CUERDAS", legend: "STRING MAP" },
  guitar: {
    label: "Guitarra",
    mode: "GUITARRA · 6 CUERDAS",
    legend: "STRING MAP",
  },
};

function loadActiveNotes() {
  noteManager.clear();
  pianoNoteManager.clear();
  bassNoteManager.clear();
  guitarNoteManager.clear();

  if (currentMidiNotes) {
    if (activeInstrument === "piano") {
      pianoNoteManager.loadMidiNotes(currentMidiNotes);
    } else if (activeInstrument === "bass") {
      bassNoteManager.loadMidiNotes(currentMidiNotes);
    } else if (activeInstrument === "guitar") {
      guitarNoteManager.loadMidiNotes(currentMidiNotes);
    } else {
      noteManager.loadMidiNotes(currentMidiNotes);
    }

    return;
  }

  if (activeInstrument === "piano") {
    pianoNoteManager.loadMidiNotes(pianoDemoNotes);
  } else if (activeInstrument === "bass") {
    bassNoteManager.loadMidiNotes(bassDemoNotes);
  } else if (activeInstrument === "guitar") {
    guitarNoteManager.loadMidiNotes(guitarDemoNotes);
  } else {
    noteManager.loadNotes(demoNotes);
  }
}

function updateLegend(instrument) {
  if (!legendList || !legendTitle) {
    return;
  }

  const items = LEGEND_ITEMS[instrument] ?? LEGEND_ITEMS.drums;
  const meta = INSTRUMENT_META[instrument] ?? INSTRUMENT_META.drums;

  legendTitle.textContent = meta.legend;
  legendList.innerHTML = "";

  for (const [name, color] of items) {
    const item = document.createElement("li");
    const dot = document.createElement("i");

    dot.style.setProperty("--dot", color);
    item.append(dot, document.createTextNode(name));
    legendList.appendChild(item);
  }
}

function syncInstrumentUI(instrument) {
  const meta = INSTRUMENT_META[instrument] ?? INSTRUMENT_META.drums;

  document.body.dataset.instrument = instrument;

  for (const button of instrumentButtons) {
    const isActive = button.dataset.instrument === instrument;

    button.classList.toggle("is-active", isActive);
    button.setAttribute("aria-pressed", String(isActive));
  }

  if (instrumentChipLabel) {
    instrumentChipLabel.textContent = meta.label;
  }

  if (sceneMode) {
    sceneMode.textContent = meta.mode;
  }

  updateLegend(instrument);
}

function syncNoteNamingUI() {
  if (!noteNamingToggle) {
    return;
  }

  noteNamingToggle.hidden = !(
    noteLabelsVisible && activeInstrument !== "drums"
  );

  const isSolfege = noteNamingStyle === "solfege";

  if (noteNamingLabel) {
    noteNamingLabel.textContent = isSolfege ? "Do Re Mi" : "C D E";
  }

  noteNamingToggle.setAttribute(
    "aria-label",
    isSolfege
      ? "Notación: nombres (Do, Re, Mi). Cambiar a cifrado"
      : "Notación: cifrado (C, D, E). Cambiar a nombres",
  );

  noteNamingToggle.title = isSolfege
    ? "Notación: Do Re Mi · clic para cifrado"
    : "Notación: C D E · clic para nombres";
}

function setNotation(style) {
  noteNamingStyle = style === "solfege" ? "solfege" : "letters";

  applyNoteNameStyle(noteNamingStyle);

  pianoNoteManager.refreshNoteLabels();
  bassNoteManager.refreshNoteLabels();
  guitarNoteManager.refreshNoteLabels();

  syncNoteNamingUI();
}

function setNoteLabelsVisible(visible) {
  noteLabelsVisible = Boolean(visible);

  pianoNoteManager.setNoteLabelsVisible(noteLabelsVisible);
  bassNoteManager.setNoteLabelsVisible(noteLabelsVisible);
  guitarNoteManager.setNoteLabelsVisible(noteLabelsVisible);

  if (noteLabelsToggle) {
    noteLabelsToggle.classList.toggle("is-active", noteLabelsVisible);
    noteLabelsToggle.setAttribute("aria-pressed", String(noteLabelsVisible));
    noteLabelsToggle.setAttribute(
      "aria-label",
      noteLabelsVisible
        ? "Ocultar nombres de notas"
        : "Mostrar nombres de notas",
    );
    noteLabelsToggle.title = noteLabelsVisible
      ? "Ocultar nombres de notas (N)"
      : "Nombres de notas (N)";
  }

  syncNoteNamingUI();
}

function setInstrument(instrument) {
  const next = INSTRUMENT_META[instrument] ? instrument : "drums";

  if (next === activeInstrument) {
    return;
  }

  activeInstrument = next;

  drumKit.setVisible(next === "drums");
  pianoKit.setVisible(next === "piano");
  bassKit.setVisible(next === "bass");
  guitarKit.setVisible(next === "guitar");

  drumKit.resetAll();
  pianoKit.resetAll();
  bassKit.resetAll();
  guitarKit.resetAll();

  stage.setInstrument(next);
  syncInstrumentUI(next);
  setNoteLabelsVisible(noteLabelsVisible);
  loadActiveNotes();
}

/* =========================================================
   MIDI / AUDIO / REPRODUCCIÓN
   ========================================================= */

const midiManager = new MidiManager();
const audioManager = new AudioManager();
const playback = new PlaybackManager(audioManager);
const stemMixer = new StemMixer(audioManager);

/* =========================================================
   UI
   ========================================================= */

const ui = new UIManager({
  playback,
  reducedMotion,
});

ui.onPointerMove = (x, y) => {
  stage.setPointer(x, y);
};

noteManager.onHit = ({ type, color, velocity, position }) => {
  drumKit.hit(type, 0.65 + velocity * 0.65);

  effectManager.impact(position, color, velocity);

  stage.pulse(0.22 + velocity * 0.3);
};

pianoNoteManager.onHit = ({ midi, color, velocity, position }) => {
  pianoKit.hit(midi, 0.75 + velocity * 0.55, color);

  effectManager.impact(position, color, velocity * 0.92);

  stage.pulse(0.14 + velocity * 0.22);
};

bassNoteManager.onHit = ({ midi, color, velocity }) => {
  bassKit.hit(midi, 0.75 + velocity * 0.55, color);
};

guitarNoteManager.onHit = ({ midi, color, velocity }) => {
  guitarKit.hit(midi, 0.75 + velocity * 0.55, color);
};

/* =========================================================
   DEMO
   ========================================================= */

loadActiveNotes();
syncInstrumentUI(activeInstrument);

playback.setDuration(DEMO_DURATION);

/* =========================================================
   BOTONES
   ========================================================= */

const buttonManager = new ButtonManager(playback, {
  playButton,
  pauseButton,
  stopButton,
  backwardButton,
  forwardButton,
  timeline,
});

/* =========================================================
   CONFIGURACIÓN INICIAL
   ========================================================= */

timeline.min = 0;
timeline.max = DEMO_DURATION;
timeline.step = 0.01;
timeline.value = 0;

durationElement.textContent = formatTime(DEMO_DURATION);
currentTimeElement.textContent = formatTime(0);
statusElement.textContent = "Detenido";

/* =========================================================
   CARGAR MIDI
   ========================================================= */

midiFileInput.addEventListener("change", async () => {
  const file = midiFileInput.files[0];

  if (!file) {
    return;
  }

  try {
    ui.setBusy(true, "Cargando MIDI...");

    const result = await midiManager.load(file);

    currentMidiNotes = result.notes;
    loadActiveNotes();

    updateTempoDisplay();

    playback.stop();

    playback.setDuration(result.duration);

    timeline.max = result.duration;
    timeline.value = 0;

    durationElement.textContent = formatTime(result.duration);
    currentTimeElement.textContent = formatTime(0);

    const title = file.name.replace(/\.[^.]+$/, "");

    ui.setNowPlaying(title);
    ui.transitionReveal(title);
    ui.setStatus("MIDI cargado");
  } catch (error) {
    console.error("Error cargando MIDI:", error);

    ui.setStatus("Error cargando MIDI");
  } finally {
    ui.setBusy(false);
  }
});

/* =========================================================
   CARGAR CARPETA COMPLETA (MIDI + STEMS)
   ========================================================= */

folderInput.addEventListener("change", async () => {
  const files = Array.from(folderInput.files || []);

  if (files.length === 0) {
    return;
  }

  const folderName = getFolderName(files);

  /*
    El MIDI principal es el que está más cerca de la raíz
    de la carpeta. Si hay varios, se ordenan por profundidad
    y después por nombre.
  */
  const midiFiles = files
    .filter(isMidiFile)
    .sort((a, b) => getPathDepth(a) - getPathDepth(b) || compareByName(a, b));

  const audioFiles = files
    .filter(isAudioFile)
    .sort(compareByName);

  if (folderFileName) {
    folderFileName.textContent = `${folderName} · ${audioFiles.length} stems`;
  }

  if (folderFileCount) {
    folderFileCount.textContent = `${String(audioFiles.length).padStart(
      2,
      "0",
    )} STEMS`;
  }

  if (midiFiles.length === 0) {
    ui.setStatus("La carpeta no contiene ningún archivo MIDI");
    folderInput.value = "";
    return;
  }

  const midiFile = midiFiles[0];

  try {
    ui.setBusy(true, "Cargando carpeta...");

    playback.stop();

    const result = await midiManager.load(midiFile);

    currentMidiNotes = result.notes;
    loadActiveNotes();

    loadTimeline(result.duration);
    updateTempoDisplay();

    /*
      Todos los audios encontrados se cargan como canales
      independientes del mezclador.
    */
    audioManager.loadStems(audioFiles);

    if (audioFiles.length > 0) {
      stemMixer.open();
    } else {
      stemMixer.close();
    }

    ui.setNowPlaying(folderName);
    ui.transitionReveal(folderName);

    const midiInfo =
      midiFiles.length > 1
        ? `${midiFile.name} (+${midiFiles.length - 1} MIDI)`
        : midiFile.name;

    ui.setStatus(
      audioFiles.length > 0
        ? `${audioFiles.length} stems · ${midiInfo}`
        : `MIDI cargado · sin stems`,
    );

    ui.closeDrawer();
  } catch (error) {
    console.error("Error cargando la carpeta:", error);

    ui.setStatus("Error cargando la carpeta. Revisa los archivos.");
  } finally {
    ui.setBusy(false);
    folderInput.value = "";
  }
});

/* =========================================================
   CARGAR AUDIO
   ========================================================= */

audioFileInput.addEventListener("change", () => {
  const file = audioFileInput.files[0];

  if (!file) {
    return;
  }

  /*
    Un audio suelto reemplaza los stems anteriores.
  */
  audioManager.load(file);

  stemMixer.open();

  ui.setStatus("Audio cargado");
});

/* =========================================================
   RESIZE
   ========================================================= */

let resizeFrame = null;
let visualizerObserver = null;

function resize() {
  if (resizeFrame) {
    cancelAnimationFrame(resizeFrame);
  }

  resizeFrame = requestAnimationFrame(() => {
    resizeFrame = null;

    const width = visualizer.clientWidth;
    const height = visualizer.clientHeight;

    if (width === 0 || height === 0) {
      return;
    }

    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio, isCoarse ? 1.75 : 2),
    );

    renderer.setSize(width, height);
    stage.resize(width, height);
  });
}

window.addEventListener("resize", resize);

if (typeof ResizeObserver !== "undefined") {
  visualizerObserver = new ResizeObserver(resize);
  visualizerObserver.observe(visualizer);
}

/* =========================================================
   VELOCIDAD / TEMPO
   ========================================================= */

function changeSpeed(rate) {
  const min = Number(speedControl.min);
  const max = Number(speedControl.max);

  rate = Math.max(min, Math.min(max, rate));

  playback.setPlaybackRate(rate);

  speedControl.value = rate;

  speedValue.textContent = `${rate.toFixed(2)}×`;

  ui.setSpeedDisplay(rate);

  updateTempoDisplay();
}

speedControl.addEventListener("input", () => {
  changeSpeed(Number(speedControl.value));
});

decreaseSpeedButton.addEventListener("click", () => {
  changeSpeed(Number(speedControl.value) - 0.05);
});

increaseSpeedButton.addEventListener("click", () => {
  changeSpeed(Number(speedControl.value) + 0.05);
});

function updateTempoDisplay() {
  const originalBpm = midiManager.getBpmAtTime(playback.currentTime);

  const effectiveBpm = originalBpm * playback.playbackRate;

  tempoValue.textContent = Math.round(effectiveBpm);
}

/* =========================================================
   BIBLIOTECA
   ========================================================= */

for (const song of songCatalog) {
  const option = document.createElement("option");

  option.value = song.id;
  option.textContent = song.title;

  songSelect.appendChild(option);
}

loadSongButton.addEventListener("click", async () => {
  const selectedSong = songCatalog.find(
    (song) => song.id === songSelect.value,
  );

  if (!selectedSong) {
    ui.setStatus("Selecciona una canción");
    return;
  }

  try {
    playback.pause();

    ui.setBusy(true, "Cargando canción...");

    const result = await midiManager.loadFromUrl(selectedSong.midi);

    currentMidiNotes = result.notes;
    loadActiveNotes();

    playback.setDuration(result.duration);
    playback.stop();

    timeline.max = result.duration;
    timeline.value = 0;

    durationElement.textContent = formatTime(result.duration);
    currentTimeElement.textContent = formatTime(0);

    audioManager.loadFromUrl(selectedSong.audio);

    stemMixer.open();

    updateTempoDisplay();

    ui.setNowPlaying(selectedSong.title);
    ui.transitionReveal(selectedSong.title);
    ui.setStatus(`Canción cargada: ${selectedSong.title}`);
  } catch (error) {
    console.error("Error cargando canción:", error);

    ui.setStatus("Error cargando canción. Revisa las rutas.");
  } finally {
    ui.setBusy(false);
  }
});

/* =========================================================
   INICIALIZAR UI
   ========================================================= */

for (const button of instrumentButtons) {
  button.addEventListener("click", () => {
    setInstrument(button.dataset.instrument);
    ui.closeDrawer();
  });
}

instrumentChip?.addEventListener("click", () => {
  ui.openDrawer();
});

noteLabelsToggle?.addEventListener("click", () => {
  setNoteLabelsVisible(!noteLabelsVisible);
});

noteNamingToggle?.addEventListener("click", () => {
  setNotation(noteNamingStyle === "letters" ? "solfege" : "letters");
});

ui.initLibraryCards();
ui.init();
stemMixer.init();
syncInstrumentUI(activeInstrument);
setNoteLabelsVisible(false);
setNotation(noteNamingStyle);

ui.addListener(window, "keydown", (event) => {
  if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) {
    return;
  }

  const target = event.target;

  if (
    target instanceof HTMLElement &&
    target.closest("input, select, textarea, button, [contenteditable]")
  ) {
    return;
  }

  if (event.key.toLowerCase() === "n") {
    event.preventDefault();
    setNoteLabelsVisible(!noteLabelsVisible);
  }
});

/* =========================================================
   PREFERENCIAS DE MOVIMIENTO
   ========================================================= */

function applyReducedMotion(matches) {
  reducedMotion = matches;

  stage.reducedMotion = matches;
  effectManager.reducedMotion = matches;
  noteManager.reducedMotion = matches;
  pianoNoteManager.reducedMotion = matches;
  bassNoteManager.reducedMotion = matches;
  guitarNoteManager.reducedMotion = matches;
  pianoKit.reducedMotion = matches;
  bassKit.reducedMotion = matches;
  guitarKit.reducedMotion = matches;

  for (const element of Object.values(drumKit.elements)) {
    element.reducedMotion = matches;
  }

  if (matches) {
    stage.setPointer(0, 0);
    document.documentElement.style.setProperty("--px", "0");
    document.documentElement.style.setProperty("--py", "0");
  }
}

ui.onReducedMotionChange = applyReducedMotion;

function handleMotionChange(event) {
  applyReducedMotion(event.matches);
}

if (motionQuery.addEventListener) {
  motionQuery.addEventListener("change", handleMotionChange);
}

/* =========================================================
   ANIMACIÓN
   ========================================================= */

const clock = new THREE.Clock();

let frameId = null;
let lastStatus = "";

function getStatusText(currentTime) {
  if (playback.playing) {
    return "Reproduciendo";
  }

  if (currentTime >= playback.duration && playback.duration > 0) {
    return "Finalizado";
  }

  if (currentTime > 0) {
    return "En pausa";
  }

  return "Detenido";
}

function animate() {
  frameId = requestAnimationFrame(animate);

  const delta = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  // Reproducción
  playback.update(delta);

  const currentTime = playback.currentTime;

  // Notas + animaciones 3D del instrumento activo
  if (activeInstrument === "piano") {
    pianoNoteManager.update(currentTime, delta);
    pianoKit.update(delta);
  } else if (activeInstrument === "bass") {
    bassNoteManager.update(currentTime, delta);
    bassKit.update(delta);
  } else if (activeInstrument === "guitar") {
    guitarNoteManager.update(currentTime, delta);
    guitarKit.update(delta);
  } else {
    noteManager.update(currentTime, delta);
    drumKit.update(delta);
  }

  effectManager.update(delta);

  // Tempo
  const originalBpm = midiManager.getBpmAtTime(currentTime);
  const effectiveBpm = originalBpm * playback.playbackRate;

  // Estado
  const status = getStatusText(currentTime);

  if (status !== lastStatus) {
    lastStatus = status;

    statusElement.textContent = status;
  }

  // UI sincronizada
  ui.updatePlayback({
    currentTime,
    duration: playback.duration || DEMO_DURATION,
    playing: playback.playing,
    status,
    tempo: effectiveBpm,
    rate: playback.playbackRate,
  });

  // Escenario
  stage.update(delta, elapsed, playback.playing);

  // Render
  renderer.render(scene, camera);
}

animate();

/* =========================================================
   LIMPIEZA AL SALIR
   ========================================================= */

let cleanedUp = false;

function cleanup(event) {
  // No destruir la escena si el navegador la conserva en bfcache.
  if (cleanedUp || event?.persisted) {
    return;
  }

  cleanedUp = true;

  if (frameId) {
    cancelAnimationFrame(frameId);
    frameId = null;
  }

  if (resizeFrame) {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = null;
  }

  window.removeEventListener("resize", resize);

  visualizerObserver?.disconnect();
  visualizerObserver = null;

  if (motionQuery.removeEventListener) {
    motionQuery.removeEventListener("change", handleMotionChange);
  }

  ui.dispose();
  stemMixer.dispose();
  audioManager.dispose();

  noteManager.dispose();
  pianoNoteManager.dispose();
  bassNoteManager.dispose();
  guitarNoteManager.dispose();
  effectManager.dispose();
  drumKit.dispose();
  pianoKit.dispose();
  bassKit.dispose();
  guitarKit.dispose();
  stage.dispose();
  disposeNoteCaches();
  disposePianoNoteCaches();
  disposeBassNoteCaches();
  disposeGuitarNoteCaches();
  disposeNoteLabelCaches();

  renderer.dispose();
}

window.addEventListener("pagehide", cleanup);
