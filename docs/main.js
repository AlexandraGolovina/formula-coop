// main.js
import { initLobby, joinRoom } from './lobby.js';
import { initMap } from './map.js';
import { Game } from './Game.js';
import { TRACKS, addCoins } from './tracks.js';
import { Sfx, Music, getSettings, saveSettings } from './audio.js';

const screens = {
    menu: document.getElementById('screen-menu'),
    map: document.getElementById('screen-map'),
    lobby: document.getElementById('screen-lobby'),
    game: document.getElementById('screen-game'),
    settings: document.getElementById('screen-settings'),
    tutorial: document.getElementById('screen-tutorial')
};

let currentGame = null;

window.showScreen = (name) => {
    Object.values(screens).forEach(s => s && s.classList.remove('active'));
    if (screens[name]) screens[name].classList.add('active');
};

window.startGameWithTrack = (trackId) => {
    const track = TRACKS.find(t => t.id === trackId);
    if (!track) { alert('Трасса не найдена'); return; }

    Music.start(); // запускаем музыку на трассе (если ещё не играет)
    showScreen('game');
    const canvas = document.getElementById('game-canvas');

    if (currentGame) { currentGame.destroy(); currentGame = null; }
    hidePauseOverlay();

    currentGame = new Game(canvas, track, (result) => {
        addCoins(result.score || 0);
        showResultOverlay(result, trackId, null);
    }, null);

    currentGame.start();
};

export function startMultiplayerGame(trackId, roomCode, myId, playersConfig) {
    const track = TRACKS.find(t => t.id === trackId);
    if (!track) { alert('Трасса не найдена'); return; }

    Music.start(); // музыка на трассе
    showScreen('game');
    const canvas = document.getElementById('game-canvas');

    if (currentGame) { currentGame.destroy(); currentGame = null; }
    hidePauseOverlay();

    currentGame = new Game(

        canvas,
        track,
        (result) => {
            addCoins(result.score || 0);
            showResultOverlay(result, trackId, roomCode);
        },
        playersConfig,
        { roomCode, myId }
    );

    currentGame.start();
}

function showResultOverlay(result, trackId, roomCode) {
    hidePauseOverlay();
    document.getElementById('game-overlay')?.remove();

    const overlay = document.createElement('div');
    overlay.id = 'game-overlay';
    overlay.className = 'overlay';
    overlay.innerHTML = `
        <div class="overlay-card result-card ${result.win ? 'win' : 'lose'}" role="dialog" aria-modal="true" aria-labelledby="result-title">
            <p class="eyebrow">${result.win ? 'Клетчатый флаг' : 'Сход с дистанции'}</p>
            <h2 id="result-title">${result.win ? 'Победа!' : 'Поражение'}</h2>
            ${result.win ? '' : `<p class="result-reason">${result.reason}</p>`}
            <dl class="result-stats">
                <div><dt>Время</dt><dd>${result.win ? result.time.toFixed(2) + 'с' : '—'}</dd></div>
                <div><dt>Монеты</dt><dd class="gold">${result.coins}/3</dd></div>
                <div><dt>Штрафы</dt><dd>${result.penalties}/3</dd></div>
            </dl>
            <p class="eyebrow">Очки: ${result.score}</p>
            <div class="overlay-actions">
                <button id="btn-retry" class="btn-primary">Повторить</button>
                <button id="btn-to-map">${roomCode ? 'В лобби' : 'Выбрать трассу'}</button>
            </div>
        </div>
    `;
    document.body.appendChild(overlay);
    document.getElementById('btn-retry').focus();

    document.getElementById('btn-retry').onclick = () => {
        overlay.remove();
        // Музыка НЕ останавливается — продолжает играть
        if (roomCode) {
            showScreen('lobby');
            initLobby();
        } else {
            window.startGameWithTrack(trackId);
        }
    };
    document.getElementById('btn-to-map').onclick = () => {
        overlay.remove();
        Music.stop(); // выходим с трассы — музыка выключается
        if (currentGame) { currentGame.destroy(); currentGame = null; }
        if (roomCode) {
            showScreen('lobby');
            initLobby();
        } else {
            showScreen('map');
            initMap();
        }
    };
}

document.addEventListener('DOMContentLoaded', () => {
    const urlParams = new URLSearchParams(window.location.search);
    const roomCodeFromUrl = urlParams.get('room');

    document.getElementById('btn-single').addEventListener('click', () => {
        Sfx.click();
        Music.stop(); // в меню/карте музыки нет
        showScreen('map');
        initMap();
    });

    document.getElementById('btn-coop').addEventListener('click', () => {
        Sfx.click();
        Music.stop();
        showScreen('lobby');
        initLobby();
        if (roomCodeFromUrl) joinRoom(roomCodeFromUrl);
    });

    document.getElementById('btn-settings').addEventListener('click', () => {
        Sfx.click();
        showScreen('settings');
        setupSettingsUI();
    });

    document.getElementById('btn-tutorial').addEventListener('click', () => {
        Sfx.click();
        showScreen('tutorial');
    });

    document.getElementById('btn-back-menu').addEventListener('click', () => {
        Music.stop();
        showScreen('menu');
    });
    document.getElementById('btn-back-menu-lobby').addEventListener('click', () => {
        Music.stop();
        showScreen('menu');
    });
    document.getElementById('btn-pause')?.addEventListener('click', () => { Sfx.click(); togglePause(); });
    document.getElementById('btn-resume')?.addEventListener('click', () => { Sfx.click(); togglePause(false); });
    document.getElementById('btn-quit')?.addEventListener('click', () => {
        Sfx.click();
        hidePauseOverlay();
        Music.stop();
        if (currentGame) {
            const roomCode = currentGame.netConfig?.roomCode;
            currentGame.destroy();
            currentGame = null;
            if (roomCode) { showScreen('lobby'); initLobby(); return; }
        }
        showScreen('map');
        initMap();
    });
    window.addEventListener('keydown', (e) => {
        if ((e.code === 'KeyP' || e.code === 'Escape') && screens.game.classList.contains('active')) {
            togglePause();
        }
    });

    const bs = document.getElementById('btn-back-menu-settings');
    if (bs) bs.addEventListener('click', () => showScreen('menu'));
    const bt = document.getElementById('btn-back-menu-tutorial');
    if (bt) bt.addEventListener('click', () => showScreen('menu'));
});

function togglePause(force) {
    if (!currentGame || !currentGame.running) return;
    const shouldPause = typeof force === 'boolean' ? force : !currentGame.userPaused;
    if (shouldPause) {
        currentGame.pause();
        document.getElementById('pause-overlay').hidden = false;
        document.getElementById('btn-resume').focus();
    } else {
        currentGame.resume();
        hidePauseOverlay();
    }
}

function hidePauseOverlay() {
    const el = document.getElementById('pause-overlay');
    if (el) el.hidden = true;
}

function setupSettingsUI() {
    const s = getSettings();
    const soundOn = document.getElementById('setting-sound-on');
    const soundVol = document.getElementById('setting-sound-vol');
    const musicOn = document.getElementById('setting-music-on');
    const musicVol = document.getElementById('setting-music-vol');

    if (!soundOn) return;

    soundOn.checked = s.soundOn;
    soundVol.value = s.soundVol;
    musicOn.checked = s.musicOn;
    musicVol.value = s.musicVol;

    const save = () => {
        saveSettings({
            soundOn: soundOn.checked,
            soundVol: parseFloat(soundVol.value),
            musicOn: musicOn.checked,
            musicVol: parseFloat(musicVol.value)
        });
        Music.updateVolume();
    };

    soundOn.onchange = save;
    soundVol.oninput = save;
    musicOn.onchange = save;
    musicVol.oninput = save;
}
