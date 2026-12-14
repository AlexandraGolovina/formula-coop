// lobby.js
import { TRACKS } from './tracks.js';
import { startMultiplayerGame } from './main.js';

let currentRoomCode = null;
let currentPlayerId = null;
let isHost = false;
let playerName = 'Пилот';
let roomRef = null;
let statusListener = null;

const COLORS = ['#e10600', '#2979ff', '#f9a825', '#00e676'];

function generateId() {
    return Math.random().toString(36).substring(2, 9);
}

export function initLobby() {
    currentPlayerId = generateId();
    const joinArea = document.getElementById('join-area');
    const voteArea = document.getElementById('vote-area');
    const playersList = document.getElementById('players-list');
    const roomInfo = document.getElementById('room-info');

    if (playersList) playersList.innerHTML = '';
    if (voteArea) voteArea.style.display = 'none';
    if (joinArea) joinArea.style.display = 'block';
    if (roomInfo) roomInfo.style.display = 'none';

    let createBtn = document.getElementById('btn-create-room');
    if (!createBtn) {
        createBtn = document.createElement('button');
        createBtn.id = 'btn-create-room';
        createBtn.textContent = 'Создать комнату';
        createBtn.style.marginBottom = '1rem';
        joinArea.prepend(createBtn);
    }
    createBtn.style.display = 'block';
    createBtn.onclick = createRoom;

    const joinBtn = document.getElementById('btn-join-room');
    if (joinBtn) {
        joinBtn.onclick = () => {
            const code = document.getElementById('input-room-code').value.trim();
            if (code.length === 4) joinRoom(code);
            else alert('Введите 4-значный код');
        };
    }
}

export function createRoom() {
    const code = Math.floor(1000 + Math.random() * 9000).toString();
    currentRoomCode = code;
    isHost = true;
    roomRef = db.ref('rooms/' + code);

    roomRef.set({
        host: currentPlayerId,
        status: 'lobby',
        selectedTrack: null,
        teamScore: 0,
        players: {
            [currentPlayerId]: { name: playerName, connected: true, vote: null, color: COLORS[0], score: 0, finished: false }
        }
    }).then(() => {
        const playerRef = roomRef.child('players/' + currentPlayerId);
        playerRef.onDisconnect().update({ connected: false });
        setupRoomListeners(code);
    }).catch(err => {
        console.error(err);
        alert('Ошибка создания комнаты. Проверь правила Firebase.');
    });
}

export function joinRoom(code) {
    currentRoomCode = code;
    isHost = false;
    roomRef = db.ref('rooms/' + code);

    roomRef.once('value').then(snapshot => {
        if (!snapshot.exists()) {
            alert('Комната не найдена');
            return;
        }
        const data = snapshot.val();
        const players = data.players || {};
        const activeCount = Object.values(players).filter(p => p.connected).length;
        if (activeCount >= 4) {
            alert('Комната заполнена (макс 4)');
            return;
        }

        const usedColors = Object.values(players).map(p => p.color);
        const freeColor = COLORS.find(c => !usedColors.includes(c)) || '#fff';

        roomRef.child('players/' + currentPlayerId).set({
            name: playerName,
            connected: true,
            vote: null,
            color: freeColor,
            score: 0,
            finished: false
        }).then(() => {
            const playerRef = roomRef.child('players/' + currentPlayerId);
            playerRef.onDisconnect().update({ connected: false });
            setupRoomListeners(code);
        });
    });
}

function setupRoomListeners(code) {
    const codeEl = document.getElementById('room-code-display');
    if (codeEl) codeEl.textContent = code;
    const info = document.getElementById('room-info');
    if (info) info.style.display = 'block';
    const joinArea = document.getElementById('join-area');
    if (joinArea) joinArea.style.display = 'none';

    roomRef.child('players').on('value', snapshot => {
        const players = snapshot.val() || {};
        renderPlayers(players);
        const voteArea = document.getElementById('vote-area');
        if (voteArea) voteArea.style.display = 'block';
        renderVoteList(players);

        const startBtn = document.getElementById('btn-start-race');
        if (startBtn) {
            if (isHost) {
                startBtn.style.display = 'block';
                startBtn.onclick = () => startRaceFromLobby();
            } else {
                startBtn.style.display = 'none';
            }
        }
    });

    if (statusListener) roomRef.off('value', statusListener);
    statusListener = roomRef.on('value', snapshot => {
        const data = snapshot.val();
        if (!data) return;
        if (data.status === 'racing' && data.selectedTrack) {
            const players = data.players || {};
            const configs = Object.entries(players)
                .filter(([_, p]) => p.connected)
                .map(([id, p]) => ({
                    id,
                    name: p.name,
                    color: p.color || '#fff',
                    isMe: id === currentPlayerId
                }));
            window.showScreen('game');
            startMultiplayerGame(data.selectedTrack, currentRoomCode, currentPlayerId, configs);
        }
    });
}

function renderPlayers(players) {
    const list = document.getElementById('players-list');
    if (!list) return;
    list.innerHTML = '';
    Object.entries(players).forEach(([id, p]) => {
        if (!p.connected) return;
        const div = document.createElement('div');
        div.className = 'player-tag';
        div.style.borderLeftColor = p.color || '#e10600';
        div.textContent = `${p.name || 'Пилот'}${id === currentPlayerId ? ' (Вы)' : ''} · очки: ${p.score || 0}`;
        list.appendChild(div);
    });
}

function renderVoteList(players) {
    const container = document.getElementById('track-vote-list');
    if (!container) return;
    container.innerHTML = '';

    const votes = {};
    Object.values(players).forEach(p => {
        if (p.vote) votes[p.vote] = (votes[p.vote] || 0) + 1;
    });

    TRACKS.forEach(track => {
        const div = document.createElement('div');
        div.className = 'vote-item';
        if (players[currentPlayerId]?.vote === track.id) div.classList.add('voted');
        div.innerHTML = `${track.name}<br><small>${track.difficulty}</small><br><strong>${votes[track.id] || 0} голосов</strong>`;
        div.onclick = () => {
            if (!currentRoomCode) return;
            roomRef.child('players/' + currentPlayerId + '/vote').set(track.id);
        };
        container.appendChild(div);
    });
}

function startRaceFromLobby() {
    if (!isHost) return;
    roomRef.child('players').once('value', snap => {
        const players = snap.val() || {};
        const votes = {};
        Object.values(players).forEach(p => { if (p.vote) votes[p.vote] = (votes[p.vote] || 0) + 1; });

        let winner = TRACKS[0].id;
        let max = 0;
        Object.entries(votes).forEach(([tid, count]) => {
            if (count > max) { max = count; winner = tid; }
        });

        // Сброс счёта и статуса финиша перед гонкой
        const updates = { status: 'racing', selectedTrack: winner, teamScore: 0 };
        Object.keys(players).forEach(id => {
            updates[`players/${id}/score`] = 0;
            updates[`players/${id}/finished`] = false;
        });
        roomRef.update(updates);
    });
}