// audio.js
let ctx = null;

function getCtx() {
    if (!ctx) {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
    }
    return ctx;
}

function loadSettings() {
    try {
        const raw = localStorage.getItem('formula_coop_settings');
        const s = raw ? JSON.parse(raw) : {};
        return {
            soundOn: s.soundOn !== false,
            musicOn: s.musicOn !== false,
            soundVol: typeof s.soundVol === 'number' ? s.soundVol : 0.6,
            musicVol: typeof s.musicVol === 'number' ? s.musicVol : 0.3
        };
    } catch {
        return { soundOn: true, musicOn: true, soundVol: 0.6, musicVol: 0.3 };
    }
}

export function saveSettings(s) {
    try {
        localStorage.setItem('formula_coop_settings', JSON.stringify(s));
    } catch {}
}

export function getSettings() {
    return loadSettings();
}

function playTone(freq, duration, type = 'sine', volume = 0.5, delay = 0) {
    const s = loadSettings();
    if (!s.soundOn) return;
    const c = getCtx();
    if (c.state === 'suspended') c.resume();
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    const now = c.currentTime + delay;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(volume * s.soundVol, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
}

export const Sfx = {
    click: () => playTone(600, 0.06, 'square', 0.15),
    coin: () => {
        playTone(880, 0.08, 'sine', 0.35);
        playTone(1320, 0.12, 'sine', 0.35, 0.08);
    },
    penalty: () => playTone(160, 0.25, 'sawtooth', 0.4),
    countdownBeep: () => playTone(440, 0.15, 'square', 0.25),
    goBeep: () => {
        playTone(880, 0.15, 'square', 0.4);
        playTone(1320, 0.25, 'square', 0.4, 0.15);
    },
    win: () => {
        playTone(523, 0.15, 'sine', 0.35);
        playTone(659, 0.15, 'sine', 0.35, 0.15);
        playTone(784, 0.2, 'sine', 0.35, 0.3);
        playTone(1046, 0.3, 'sine', 0.35, 0.5);
    },
    lose: () => {
        playTone(300, 0.2, 'sawtooth', 0.35);
        playTone(200, 0.3, 'sawtooth', 0.35, 0.2);
    }
};

// --- Фоновая музыка ---
let musicEl = null;
let musicStarted = false;

function ensureMusic() {
    if (musicEl) return musicEl;
    musicEl = new Audio('music.mp3'); // ← при необходимости поменяй имя файла
    musicEl.loop = true;
    musicEl.preload = 'auto';
    return musicEl;
}

export const Music = {
    start() {
        const s = loadSettings();
        if (!s.musicOn) return;
        const el = ensureMusic();
        el.volume = Math.max(0, Math.min(1, s.musicVol));
        if (!musicStarted) {
            const p = el.play();
            if (p && p.catch) p.catch(() => {});
            musicStarted = true;
        } else if (el.paused) {
            const p = el.play();
            if (p && p.catch) p.catch(() => {});
        }
    },
    stop() {
        if (musicEl) {
            musicEl.pause();
            musicStarted = false;
        }
    },
    updateVolume() {
        const s = loadSettings();
        if (musicEl) musicEl.volume = Math.max(0, Math.min(1, s.musicVol));
        if (!s.musicOn) {
            if (musicEl) musicEl.pause();
            musicStarted = false;
        } else {
            this.start();
        }
    }
};