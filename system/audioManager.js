/* =========================================================
   AUDIO MANAGER
   Gestiona uno o varios stems de audio a la vez.

   Cada stem es un canal independiente con:
   - volumen propio
   - mute
   - solo

   El primer stem (o el más largo) actúa como reloj
   de reproducción y los demás se sincronizan con él.
   ========================================================= */

const DRIFT_TOLERANCE = 0.09;
const DRIFT_CHECK_INTERVAL = 700;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function stripExtension(name = "") {
  return name.replace(/\.[^.]+$/, "");
}

export class AudioManager {
  constructor() {
    this.stems = [];
    this.clockStem = null;
    this.lastSyncCheck = 0;
    this.idCounter = 0;

    this.playbackRate = 1;
    this.isPlaying = false;

    /* Compatibilidad con la API anterior. */
    this.hasLoadedAudio = false;
    this.objectUrl = null;
    this.audio = null;

    /*
      Callback opcional para que la interfaz
      se entere de cambios en los stems.
      Tipos: "stems" (lista) y "mix" (mute/solo/volumen).
    */
    this.onChange = null;

    /* Compatibilidad: permite escuchar la carga de metadatos. */
    this.onStemsReady = null;
  }

  /* ======================================================
     NOTIFICACIONES
     ====================================================== */

  notify(type = "stems") {
    if (typeof this.onChange === "function") {
      this.onChange(type, this.getStems());
    }
  }

  /* ======================================================
     CARGA
     ====================================================== */

  createStem({ src, name, fileName = "", objectUrl = false }) {
    const audio = new Audio();

    audio.preload = "auto";
    audio.src = src;
    audio.playbackRate = this.playbackRate ?? 1;
    audio.load();

    const stem = {
      id: `stem-${++this.idCounter}`,
      name: name || stripExtension(fileName) || "Audio",
      fileName: fileName || name || "Audio",
      audio,
      url: objectUrl ? src : null,
      volume: 1,
      muted: false,
      solo: false,
    };

    audio.addEventListener("loadedmetadata", () => {
      this.updateClockStem();
      this.notify("meta");
    });

    audio.addEventListener("error", () => {
      console.warn(`No se pudo cargar el stem: ${stem.name}`);
      this.notify("stems");
    });

    this.stems.push(stem);

    this.updateClockStem();
    this.applyMix();
    this.notify("stems");

    return stem;
  }

  addStem(file, options = {}) {
    if (!file) {
      return null;
    }

    const url = URL.createObjectURL(file);

    return this.createStem({
      src: url,
      name: options.name || stripExtension(file.name),
      fileName: file.name,
      objectUrl: true,
    });
  }

  addStemFromUrl(url, name = "Audio") {
    return this.createStem({
      src: url,
      name,
      fileName: name,
      objectUrl: false,
    });
  }

  /**
   * Carga una lista de archivos de audio como stems.
   * Reemplaza cualquier stem anterior.
   */
  loadStems(files = []) {
    this.clear();

    for (const file of files) {
      this.addStem(file);
    }

    this.updateClockStem();
    this.notify("stems");

    return this.stems;
  }

  /**
   * Compatibilidad con la API de un solo archivo.
   */
  load(file) {
    return this.loadStems(file ? [file] : []);
  }

  loadFromUrl(url) {
    this.clear();
    const stem = this.addStemFromUrl(url, "Audio");
    this.notify("stems");
    return stem;
  }

  /* ======================================================
     ELIMINAR / LIMPIAR
     ====================================================== */

  removeStem(id) {
    const index = this.stems.findIndex((stem) => stem.id === id);

    if (index === -1) {
      return false;
    }

    const [stem] = this.stems.splice(index, 1);

    stem.audio.pause();
    stem.audio.removeAttribute("src");
    stem.audio.load();

    if (stem.url) {
      URL.revokeObjectURL(stem.url);
    }

    if (this.clockStem === stem) {
      this.clockStem = null;
    }

    this.updateClockStem();
    this.applyMix();
    this.notify("stems");

    return true;
  }

  clear() {
    for (const stem of this.stems) {
      stem.audio.pause();
      stem.audio.removeAttribute("src");
      stem.audio.load();

      if (stem.url) {
        URL.revokeObjectURL(stem.url);
      }
    }

    this.stems = [];
    this.clockStem = null;
    this.isPlaying = false;
    this.hasLoadedAudio = false;
    this.objectUrl = null;
    this.audio = null;

    this.notify("stems");
  }

  /* ======================================================
     RELOJ / SINCRONIZACIÓN
     ====================================================== */

  updateClockStem() {
    if (this.stems.length === 0) {
      this.clockStem = null;
      return;
    }

    /*
      Preferimos el stem con mayor duración para que el reloj
      no se detenga antes de tiempo. Si aún no hay metadatos,
      usamos el primero.
    */
    let best = this.stems[0];
    let bestDuration = Number.isFinite(best.audio.duration)
      ? best.audio.duration
      : 0;

    for (const stem of this.stems) {
      if (Number.isFinite(stem.audio.duration) && stem.audio.duration > bestDuration) {
        best = stem;
        bestDuration = stem.audio.duration;
      }
    }

    this.clockStem = best;
    this.audio = best.audio;
  }

  getClockStem() {
    if (this.clockStem && this.stems.includes(this.clockStem)) {
      return this.clockStem;
    }

    this.updateClockStem();

    return this.clockStem;
  }

  syncToClock() {
    const clock = this.getClockStem();

    if (!clock || !this.isPlaying) {
      return;
    }

    const now = performance.now();

    if (now - this.lastSyncCheck < DRIFT_CHECK_INTERVAL) {
      return;
    }

    this.lastSyncCheck = now;

    const target = clock.audio.currentTime;

    for (const stem of this.stems) {
      if (stem === clock || stem.audio.seeking || stem.audio.ended) {
        continue;
      }

      if (Math.abs(stem.audio.currentTime - target) > DRIFT_TOLERANCE) {
        this.setStemTime(stem, target);
      }
    }
  }

  setStemTime(stem, seconds) {
    let target = Math.max(0, seconds);

    if (Number.isFinite(stem.audio.duration)) {
      target = Math.min(target, stem.audio.duration);
    }

    if (Math.abs(stem.audio.currentTime - target) < 0.001) {
      return;
    }

    try {
      stem.audio.currentTime = target;
    } catch (error) {
      /* Algunos navegadores rechazan seeks antes de tener metadatos. */
    }
  }

  /* ======================================================
     MEZCLA / CANALES
     ====================================================== */

  hasSolo() {
    return this.stems.some((stem) => stem.solo);
  }

  applyMix() {
    const anySolo = this.hasSolo();

    for (const stem of this.stems) {
      const volume = clamp(Number(stem.volume) || 0, 0, 1);

      stem.audio.volume = volume;
      stem.audio.muted = stem.muted || (anySolo && !stem.solo);
    }

    this.hasLoadedAudio = this.stems.length > 0;
  }

  setStemVolume(id, volume) {
    const stem = this.stems.find((item) => item.id === id);

    if (!stem) {
      return false;
    }

    stem.volume = clamp(Number(volume) || 0, 0, 1);
    this.applyMix();
    this.notify("mix");

    return true;
  }

  setStemMuted(id, muted) {
    const stem = this.stems.find((item) => item.id === id);

    if (!stem) {
      return false;
    }

    stem.muted = Boolean(muted);
    this.applyMix();
    this.notify("mix");

    return true;
  }

  setStemSolo(id, solo) {
    const stem = this.stems.find((item) => item.id === id);

    if (!stem) {
      return false;
    }

    stem.solo = Boolean(solo);
    this.applyMix();
    this.notify("mix");

    return true;
  }

  toggleStemMute(id) {
    const stem = this.stems.find((item) => item.id === id);

    if (!stem) {
      return false;
    }

    return this.setStemMuted(id, !stem.muted);
  }

  toggleStemSolo(id) {
    const stem = this.stems.find((item) => item.id === id);

    if (!stem) {
      return false;
    }

    return this.setStemSolo(id, !stem.solo);
  }

  getStems() {
    return this.stems.map((stem) => ({
      id: stem.id,
      name: stem.name,
      fileName: stem.fileName,
      volume: stem.volume,
      muted: stem.muted,
      solo: stem.solo,
      duration: Number.isFinite(stem.audio.duration) ? stem.audio.duration : 0,
    }));
  }

  /* ======================================================
     TRANSPORTE
     ====================================================== */

  hasAudio() {
    return this.stems.length > 0;
  }

  play() {
    if (!this.hasAudio()) {
      return Promise.resolve();
    }

    const clock = this.getClockStem();
    const target = clock ? clock.audio.currentTime : 0;

    this.isPlaying = true;
    this.lastSyncCheck = 0;

    const plays = this.stems.map((stem) => {
      /*
        Alineamos todos los canales con el reloj antes de
        arrancar para evitar desfases audibles entre stems.
      */
      this.setStemTime(stem, target);

      try {
        const promise = stem.audio.play();

        if (promise && typeof promise.catch === "function") {
          promise.catch((error) => {
            console.warn(`No se pudo reproducir el stem "${stem.name}":`, error);
          });
        }

        return promise;
      } catch (error) {
        console.warn(`No se pudo reproducir el stem "${stem.name}":`, error);
        return Promise.resolve();
      }
    });

    return Promise.allSettled(plays);
  }

  pause() {
    this.isPlaying = false;

    for (const stem of this.stems) {
      stem.audio.pause();
    }
  }

  stop() {
    this.isPlaying = false;

    for (const stem of this.stems) {
      stem.audio.pause();
      this.setStemTime(stem, 0);
    }
  }

  setTime(seconds) {
    for (const stem of this.stems) {
      this.setStemTime(stem, seconds);
    }
  }

  getTime() {
    const clock = this.getClockStem();

    if (!clock) {
      return 0;
    }

    this.syncToClock();

    return clock.audio.currentTime || 0;
  }

  getDuration() {
    let duration = 0;

    for (const stem of this.stems) {
      if (Number.isFinite(stem.audio.duration)) {
        duration = Math.max(duration, stem.audio.duration);
      }
    }

    return duration;
  }

  hasEnded() {
    const clock = this.getClockStem();

    if (!clock) {
      return false;
    }

    return clock.audio.ended;
  }

  setPlaybackRate(rate) {
    this.playbackRate = rate;

    for (const stem of this.stems) {
      stem.audio.playbackRate = rate;
    }
  }

  dispose() {
    this.clear();
    this.onChange = null;
    this.onStemsReady = null;
  }
}
