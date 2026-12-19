/* =========================================================
   STEM MIXER
   Panel de mezcla para los stems de audio de una carpeta.

   Cada canal tiene volumen, mute y solo. El panel es una
   capa de interfaz independiente: no toca el reloj ni la
   animación, sólo controla el audio.
   ========================================================= */

export class StemMixer {
  constructor(audioManager) {
    this.audioManager = audioManager;

    this.panel = document.getElementById("stem-mixer");
    this.list = document.getElementById("stem-list");
    this.empty = document.getElementById("stem-empty");
    this.count = document.getElementById("stem-count");
    this.toggleButton = document.getElementById("stem-mixer-toggle");
    this.closeButton = document.getElementById("stem-mixer-close");
    this.badge = document.getElementById("stem-badge");

    this.listeners = [];
    this.isOpen = false;

    this.handleAudioChange = (type) => {
      if (type === "stems") {
        this.render();
      } else {
        this.syncStates();
      }
    };

    this.audioManager.onChange = this.handleAudioChange;
  }

  addListener(target, type, handler) {
    if (!target) {
      return;
    }

    target.addEventListener(type, handler);
    this.listeners.push({ target, type, handler });
  }

  init() {
    this.addListener(this.toggleButton, "click", () => {
      this.toggle();
    });

    this.addListener(this.closeButton, "click", () => {
      this.close();
    });

    /*
      El mezclador no debe disparar los atajos visuales del
      escenario (auto-mostrar dock / parallax) mientras se usa.
    */
    for (const type of ["pointerdown", "pointermove"]) {
      this.addListener(this.panel, type, (event) => {
        event.stopPropagation();
      });
    }

    this.render();
  }

  /* =======================================================
     PANEL
     ======================================================= */

  open() {
    if (!this.panel) {
      return;
    }

    this.isOpen = true;

    this.panel.classList.add("is-open");
    this.panel.setAttribute("aria-hidden", "false");
    this.toggleButton?.setAttribute("aria-expanded", "true");
    this.toggleButton?.setAttribute("aria-label", "Ocultar mezclador de stems");
  }

  close() {
    if (!this.panel) {
      return;
    }

    this.isOpen = false;

    this.panel.classList.remove("is-open");
    this.panel.setAttribute("aria-hidden", "true");
    this.toggleButton?.setAttribute("aria-expanded", "false");
    this.toggleButton?.setAttribute("aria-label", "Mostrar mezclador de stems");
  }

  toggle() {
    if (this.isOpen) {
      this.close();
    } else {
      this.open();
    }
  }

  /* =======================================================
     RENDER
     ======================================================= */

  render() {
    if (!this.list) {
      return;
    }

    const stems = this.audioManager.getStems();
    const total = stems.length;

    if (this.count) {
      this.count.textContent = String(total).padStart(2, "0");
    }

    if (this.badge) {
      this.badge.textContent = String(total);
      this.badge.hidden = total === 0;
    }

    if (this.empty) {
      this.empty.hidden = total > 0;
    }

    this.list.innerHTML = "";

    stems.forEach((stem, index) => {
      this.list.appendChild(this.createTrack(stem, index));
    });

    this.syncStates();
  }

  createTrack(stem, index) {
    const row = document.createElement("div");
    row.className = "stem-track";
    row.dataset.stemId = stem.id;

    const number = document.createElement("span");
    number.className = "stem-track__index";
    number.textContent = String(index + 1).padStart(2, "0");

    const main = document.createElement("div");
    main.className = "stem-track__main";

    const name = document.createElement("span");
    name.className = "stem-track__name";
    name.textContent = stem.name;
    name.title = stem.fileName || stem.name;

    const volumeRow = document.createElement("div");
    volumeRow.className = "stem-track__volume-row";

    const volume = document.createElement("input");
    volume.type = "range";
    volume.className = "stem-track__volume";
    volume.min = "0";
    volume.max = "100";
    volume.step = "1";
    volume.value = String(Math.round(stem.volume * 100));
    volume.setAttribute("aria-label", `Volumen de ${stem.name}`);
    volume.style.setProperty(
      "--progress",
      `${Math.round(stem.volume * 100)}%`,
    );

    const volumeValue = document.createElement("span");
    volumeValue.className = "stem-track__value";
    volumeValue.textContent = `${Math.round(stem.volume * 100)}`;

    volume.addEventListener("input", () => {
      const value = Number(volume.value);

      volumeValue.textContent = String(value);
      volume.style.setProperty("--progress", `${value}%`);

      this.audioManager.setStemVolume(stem.id, value / 100);
    });

    volumeRow.append(volume, volumeValue);

    main.append(name, volumeRow);

    const actions = document.createElement("div");
    actions.className = "stem-track__actions";

    const mute = document.createElement("button");
    mute.type = "button";
    mute.className = "stem-btn stem-btn--mute";
    mute.textContent = "M";
    mute.title = "Silenciar";
    mute.setAttribute("aria-label", `Silenciar ${stem.name}`);
    mute.setAttribute("aria-pressed", String(stem.muted));

    mute.addEventListener("click", () => {
      this.audioManager.toggleStemMute(stem.id);
    });

    const solo = document.createElement("button");
    solo.type = "button";
    solo.className = "stem-btn stem-btn--solo";
    solo.textContent = "S";
    solo.title = "Solo";
    solo.setAttribute("aria-label", `Solo de ${stem.name}`);
    solo.setAttribute("aria-pressed", String(stem.solo));

    solo.addEventListener("click", () => {
      this.audioManager.toggleStemSolo(stem.id);
    });

    actions.append(mute, solo);

    row.append(number, main, actions);

    return row;
  }

  /* =======================================================
     ESTADOS DE MEZCLA
     ======================================================= */

  syncStates() {
    if (!this.list) {
      return;
    }

    const stems = this.audioManager.getStems();
    const anySolo = stems.some((stem) => stem.solo);
    const stateById = new Map(stems.map((stem) => [stem.id, stem]));

    for (const row of this.list.querySelectorAll(".stem-track")) {
      const stem = stateById.get(row.dataset.stemId);

      if (!stem) {
        continue;
      }

      const isSilent = stem.muted || (anySolo && !stem.solo);

      row.classList.toggle("is-muted", stem.muted);
      row.classList.toggle("is-solo", stem.solo);
      row.classList.toggle("is-silent", isSilent);

      const mute = row.querySelector(".stem-btn--mute");
      const solo = row.querySelector(".stem-btn--solo");

      if (mute) {
        mute.setAttribute("aria-pressed", String(stem.muted));
        mute.classList.toggle("is-active", stem.muted);
      }

      if (solo) {
        solo.setAttribute("aria-pressed", String(stem.solo));
        solo.classList.toggle("is-active", stem.solo);
      }

      const volume = row.querySelector(".stem-track__volume");
      const volumeValue = row.querySelector(".stem-track__value");

      if (
        volume &&
        document.activeElement !== volume &&
        Number(volume.value) !== Math.round(stem.volume * 100)
      ) {
        volume.value = String(Math.round(stem.volume * 100));
        volume.style.setProperty(
          "--progress",
          `${Math.round(stem.volume * 100)}%`,
        );
      }

      if (volumeValue && document.activeElement !== volume) {
        volumeValue.textContent = String(Math.round(stem.volume * 100));
      }
    }
  }

  /* =======================================================
     LIMPIEZA
     ======================================================= */

  dispose() {
    for (const { target, type, handler } of this.listeners) {
      target.removeEventListener(type, handler);
    }

    this.listeners = [];

    if (this.audioManager.onChange === this.handleAudioChange) {
      this.audioManager.onChange = null;
    }
  }
}
