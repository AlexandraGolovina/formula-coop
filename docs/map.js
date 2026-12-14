// map.js
import {
    TRACKS, START_CITY,
    loadBestTimes, loadUnlocked, loadBookings, saveBookings,
    getOccupiedTrackIds, resetDemoData, unlockTrack,
    loadCoins, addCoins
} from './tracks.js';
import { renderGlobe } from './globe.js';

let selectedTrackId = 'monza';
let filterDifficulty = 'all';
let filterPrice = 'all';
let currentUnlocked = [];

const LOCK_ICON = '<svg width="11" height="12" viewBox="0 0 12 14" aria-hidden="true" style="vertical-align:-1px"><path d="M3 6V4a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="1" y="6" width="10" height="8" rx="1.5" fill="currentColor"/></svg>';

let flightRequested = false;

// Цвета статусов
const COLORS = {
    start: '#2979ff',      // Старт (СПб)
    free: '#00d26a',       // Свободен
    selected: '#e10600',   // Выбран
    booked: '#ffb81c',     // Забронирован мной (золото)
    locked: '#5b5e66'         // Закрыт
};

export function initMap() {
    currentUnlocked = loadUnlocked();
    renderAll();
    setupFilters();
    setupStartRaceBtn();
}

function renderAll() {
    renderCoinsBox();
    renderMap();
    renderList();
    renderCard(selectedTrackId);
}

function renderCoinsBox() {
    const box = document.getElementById('coins-box');
    if (box) box.textContent = `$ ${loadCoins()}`;
}

function getTrackStatus(track) {
    const unlocked = currentUnlocked.includes(track.id) || track.price === 0;
    if (!unlocked) return 'locked';
    const occupied = getOccupiedTrackIds().includes(track.id);
    if (occupied) return 'booked';
    if (track.id === selectedTrackId) return 'selected';
    return 'free';
}

function renderMap() {
    const container = document.getElementById('map-container');
    if (!container) return;
    const points = [
        { id: START_CITY.id, name: START_CITY.name, x: START_CITY.x, y: START_CITY.y, status: 'start', isStart: true },
        ...TRACKS.map(t => ({ id: t.id, name: t.name, x: t.x, y: t.y, status: getTrackStatus(t) }))
    ];
    const fly = flightRequested;
    flightRequested = false;
    renderGlobe(container, {
        points,
        selectedId: selectedTrackId,
        startId: START_CITY.id,
        colors: COLORS,
        fly,
        onSelect: id => {
            const track = TRACKS.find(t => t.id === id);
            if (track) handleTrackClick(track);
        }
    });
}

function handleTrackClick(track) {
    const unlocked = currentUnlocked.includes(track.id) || track.price === 0;
    if (!unlocked) {
        const coins = loadCoins();
        if (coins >= track.price) {
            if (confirm(`Открыть этап «${track.name}» за ${track.price} очков?`)) {
                addCoins(-track.price);
                unlockTrack(track.id);
                currentUnlocked = loadUnlocked();
                renderAll();
            }
        } else {
            alert(`Этап закрыт. Нужно ${track.price} очков (у тебя ${coins}).`);
        }
        return;
    }
    // Занятые (забронированные) можно выбирать, чтобы увидеть карточку и отменить/выехать
    selectedTrackId = track.id;
    startFlight();
    renderAll();
}

function startFlight() {
    flightRequested = true;
}

function renderList() {
    const list = document.getElementById('track-list');
    if (!list) return;
    list.innerHTML = '';
    const times = loadBestTimes();

    const filtered = TRACKS.filter(t => {
        if (filterDifficulty !== 'all' && t.difficulty !== filterDifficulty) return false;
        if (filterPrice === 'free' && t.price !== 0) return false;
        if (filterPrice === 'cheap' && (t.price === 0 || t.price > 300)) return false;
        if (filterPrice === 'expensive' && t.price <= 300) return false;
        return true;
    });

    if (filtered.length === 0) {
        list.innerHTML = '<p style="opacity:0.6;padding:0.75rem;">Нет трасс по фильтрам.</p>';
        return;
    }

    filtered.forEach(track => {
        const status = getTrackStatus(track);
        const color = COLORS[status];
        const div = document.createElement('button');
        div.type = 'button';
        div.className = 'track-item' + (selectedTrackId === track.id ? ' selected' : '') + (status === 'locked' ? ' locked' : '');
        div.innerHTML = `
            <span class="dot" style="background:${color}"></span>
            <span class="track-name">${track.name}${status === 'booked' ? ' · ваша заявка' : ''}</span>
            <span class="track-price">${status === 'locked' ? `${LOCK_ICON} $ ${track.price}` : (track.price === 0 ? '$ 0' : `$ ${track.price}`)}</span>
        `;
        div.onclick = () => handleTrackClick(track);
        list.appendChild(div);
    });
}

function renderCard(id) {
    const card = document.getElementById('track-card');
    if (!card) return;

    const bookings = loadBookings();
    const track = TRACKS.find(t => t.id === id);

    if (!track) {
        card.innerHTML = '<p>Выбери трассу.</p>';
        return;
    }

    const status = getTrackStatus(track);
    const times = loadBestTimes();
    const myBooking = bookings.find(b => b.trackId === track.id);
    const occupied = getOccupiedTrackIds().includes(track.id);
    const unlocked = status !== 'locked';

    card.innerHTML = `
        <div class="card-header">
            <span class="dot" style="background:${COLORS[status]}"></span>
            <h3>${track.name}</h3>
        </div>
        <p class="card-price">${track.price === 0 ? '$ 0' : `$ ${track.price}`}</p>
        <p class="card-status">${
            status === 'locked' ? 'Закрыта — открой за очки' :
            status === 'booked' ? 'Ваша заявка на этап (можно отменить или выехать)' :
            'Свободна — готова к заезду'
        }</p>
        <p class="card-desc">${track.description}</p>
        <p class="card-meta">Сложность: ${difficultyLabel(track.difficulty)} · Лимит: ${track.timeLimit}с</p>
        <p class="card-meta">Лучшее время: ${times[track.id] ? times[track.id].toFixed(2) + 'с' : '—'}</p>
        ${status === 'locked'
            ? `<button id="btn-unlock" class="card-btn">Открыть за $ ${track.price}</button>`
            : status === 'booked'
                ? `
                    <div class="booking-info">
                        <div>Кругов: <strong>${myBooking?.laps || 3}</strong></div>
                        <div>Сумма: <strong>${myBooking?.total || track.pricePerLap * 3}</strong> $</div>
                    </div>
                    <button id="btn-cancel-booking" class="card-btn cancel">Отменить заявку</button>
                    <button id="btn-play-track-card" class="card-btn">Выехать на трассу</button>
                `
                : `
                    <div class="booking-form">
                        <label>Кругов (1–30):
                            <input type="number" id="input-laps" min="1" max="30" value="3">
                        </label>
                        <div class="total">Сумма: <strong id="total-price">${track.pricePerLap * 3}</strong> $</div>
                        <div id="form-error" class="error"></div>
                        <button id="btn-confirm-booking" class="card-btn">Забронировать этап</button>
                    </div>
                `
        }
    `;

    const unlockBtn = document.getElementById('btn-unlock');
    if (unlockBtn) unlockBtn.onclick = () => handleTrackClick(track);

    const cancelBtn = document.getElementById('btn-cancel-booking');
    if (cancelBtn) {
        cancelBtn.onclick = () => {
            const filtered = loadBookings().filter(b => b.trackId !== track.id);
            saveBookings(filtered);
            renderAll();
        };
    }

    const playCardBtn = document.getElementById('btn-play-track-card');
    if (playCardBtn) {
        playCardBtn.onclick = () => {
            if (window.startGameWithTrack) window.startGameWithTrack(track.id);
        };
    }

    const lapsInput = document.getElementById('input-laps');
    const totalEl = document.getElementById('total-price');
    const errEl = document.getElementById('form-error');

    if (lapsInput && totalEl) {
        const updateTotal = () => {
            const laps = parseInt(lapsInput.value, 10);
            if (isNaN(laps) || laps < 1 || laps > 30) {
                errEl.textContent = 'Кругов от 1 до 30';
                totalEl.textContent = '—';
                return;
            }
            errEl.textContent = '';
            totalEl.textContent = track.pricePerLap * laps;
        };
        lapsInput.oninput = updateTotal;
        updateTotal();

        const confirmBtn = document.getElementById('btn-confirm-booking');
        if (confirmBtn) {
            confirmBtn.onclick = () => {
                confirmBtn.disabled = true;
                const laps = parseInt(lapsInput.value, 10);
                if (isNaN(laps) || laps < 1 || laps > 30) {
                    errEl.textContent = 'Неверное число кругов';
                    confirmBtn.disabled = false;
                    return;
                }
                if (getOccupiedTrackIds().includes(track.id)) {
                    errEl.textContent = 'Уже занято';
                    confirmBtn.disabled = false;
                    return;
                }
                const bookings = loadBookings();
                bookings.push({
                    id: 'TR-' + Date.now(),
                    trackId: track.id,
                    trackName: track.name,
                    laps,
                    total: track.pricePerLap * laps,
                    createdAt: new Date().toISOString()
                });
                saveBookings(bookings);
                startFlight();
                renderAll();
            };
        }
    }
}

function difficultyLabel(d) {
    return d === 'easy' ? 'Лёгкая' : d === 'medium' ? 'Средняя' : 'Сложная';
}

function setupFilters() {
    const diff = document.getElementById('filter-difficulty');
    const price = document.getElementById('filter-price');
    if (diff) diff.onchange = (e) => { filterDifficulty = e.target.value; renderList(); };
    if (price) price.onchange = (e) => { filterPrice = e.target.value; renderList(); };
}

function setupStartRaceBtn() {
    const btn = document.getElementById('btn-start-race-map');
    if (btn) {
        btn.onclick = () => {
            if (!selectedTrackId) { alert('Выбери трассу'); return; }
            const track = TRACKS.find(t => t.id === selectedTrackId);
            if (!track) return;
            const status = getTrackStatus(track);
            if (status === 'locked') { alert('Трасса закрыта'); return; }
            if (window.startGameWithTrack) window.startGameWithTrack(track.id);
        };
    }
}