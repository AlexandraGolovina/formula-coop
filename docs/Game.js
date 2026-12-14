// Game.js
import { Player } from './Player.js';
import { Input } from './input.js';
import { checkCoinCollision, checkObstacleCollision, isOffroad } from './collision.js';
import { saveBestTime } from './tracks.js';
import { Sfx } from './audio.js';

const PLAYER_COLORS = ['#e10600', '#2979ff', '#f9a825', '#00e676'];

export class Game {
    constructor(canvas, trackData, onFinish, playersConfig = null, netConfig = null) {
        this.canvas = canvas;
        this.ctx = canvas.getContext('2d');
        this.trackData = trackData;
        this.onFinish = onFinish;
        this.playersConfig = playersConfig;
        this.netConfig = netConfig;

        this.width = 0;
        this.height = 0;
        this.dpr = window.devicePixelRatio || 1;

        this.input = new Input();
        this.players = [];
        this.myPlayerIndex = 0;

        this.cameraX = 0;
        this.cameraY = 0;
        this.zoom = 1.35;

        this.running = false;
        this.paused = false;
        this.lastTime = 0;
        this.rafId = null;

        this.elapsed = 0;
        this.penaltyFlash = 0;
        this.state = 'countdown';

        this.countdown = 5.0;
        this.lightsOn = 0;
        this.goFlash = 0;

        // Визуальные эффекты (не влияют на физику)
        this.userPaused = false;
        this.fxTime = 0;
        this.shake = 0;
        this.scoreBump = 0;
        this.floaters = [];
        this.isTouch = window.matchMedia?.('(hover: none) and (pointer: coarse)').matches || false;

        this.trackWidth = 260;
        this.worldW = 1600;
        this.worldH = 1200;

        this._onResize = () => this._resize();
        window.addEventListener('resize', this._onResize);
        this._resize();

        this.roadPath = this._buildRoadPath();
        this.smoothPath = this._smoothPath(this.roadPath);
        this._buildEntities();
        this._setupPauseHandlers();

        this.netRef = null;
        this.netSyncTimer = 0;
        this.netSyncInterval = 0.05;
        this.remotePlayers = {};
        this.myId = null;
        this.teamScore = 0;
        this.roomRef = null;
        this.lapStarted = false;

        if (netConfig) this._setupNet();
    }

    _setupNet() {
        const { roomCode, myId } = this.netConfig;
        this.myId = myId;
        this.roomRef = db.ref(`rooms/${roomCode}`);
        this.netRef = this.roomRef.child('game');

        this.netRef.on('value', snapshot => {
            const data = snapshot.val() || {};
            this.remotePlayers = data.positions || {};
        });

        this.roomRef.child('players').on('value', snap => {
            const players = snap.val() || {};
            this.teamScore = Object.values(players).reduce((sum, p) => sum + (p.score || 0), 0);
        });

        db.ref(`rooms/${roomCode}/game/positions/${myId}`).onDisconnect().remove();
    }

    _resize() {
        const rect = this.canvas.parentElement?.getBoundingClientRect() || { width: window.innerWidth, height: window.innerHeight };
        const w = Math.max(320, rect.width);
        const h = Math.max(240, rect.height);
        this.width = w;
        this.height = h;
        this.canvas.width = Math.floor(w * this.dpr);
        this.canvas.height = Math.floor(h * this.dpr);
        this.canvas.style.width = w + 'px';
        this.canvas.style.height = h + 'px';
    }

    _buildRoadPath() {
        const layout = this.trackData.layout || [];
        const pts = layout.map(([x, y]) => ({
            x: (x / 100) * this.worldW,
            y: (y / 100) * this.worldH
        }));
        if (pts.length > 0) {
            const first = pts[0], last = pts[pts.length - 1];
            if (Math.hypot(first.x - last.x, first.y - last.y) > 5) {
                pts.push({ ...first });
            }
        }
        return pts;
    }

    _smoothPath(pts) {
        if (pts.length < 3) return pts;
        let result = pts;
        for (let iter = 0; iter < 2; iter++) {
            const next = [];
            for (let i = 0; i < result.length - 1; i++) {
                const a = result[i];
                const b = result[i + 1];
                next.push({ x: 0.75 * a.x + 0.25 * b.x, y: 0.75 * a.y + 0.25 * b.y });
                next.push({ x: 0.25 * a.x + 0.75 * b.x, y: 0.25 * a.y + 0.75 * b.y });
            }
            if (next.length > 0) next.push({ ...next[0] });
            result = next;
        }
        return result;
    }

    _distToSegment(px, py, ax, ay, bx, by) {
        const dx = bx - ax, dy = by - ay;
        const len2 = dx * dx + dy * dy;
        if (len2 === 0) return Math.hypot(px - ax, py - ay);
        let t = ((px - ax) * dx + (py - ay) * dy) / len2;
        t = Math.max(0, Math.min(1, t));
        return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
    }

    _distToRoad(x, y) {
        let min = Infinity;
        const pts = this.smoothPath;
        for (let i = 0; i < pts.length - 1; i++) {
            const a = pts[i], b = pts[i + 1];
            const d = this._distToSegment(x, y, a.x, a.y, b.x, b.y);
            if (d < min) min = d;
        }
        return min;
    }

    isOnRoad(x, y) {
        return this._distToRoad(x, y) <= this.trackWidth / 2 + 10;
    }

    _buildEntities() {
        const total = this.smoothPath.length;
        const sampleAt = (frac) => {
            const idx = Math.floor(frac * (total - 1));
            const p = this.smoothPath[Math.max(0, Math.min(total - 1, idx))];
            return { x: p.x, y: p.y };
        };

        const sampleWithOffset = (frac, lateral) => {
            const base = sampleAt(frac);
            const idx = Math.floor(frac * (total - 1));
            const a = this.smoothPath[Math.max(0, idx - 2)];
            const b = this.smoothPath[Math.min(total - 1, idx + 2)];
            const ang = Math.atan2(b.y - a.y, b.x - a.x);
            return {
                x: base.x - Math.sin(ang) * lateral,
                y: base.y + Math.cos(ang) * lateral
            };
        };

        this.coins = [
            { ...sampleWithOffset(0.25, -50), radius: 16, collected: false },
            { ...sampleWithOffset(0.55, 40), radius: 16, collected: false },
            { ...sampleWithOffset(0.8, 0), radius: 16, collected: false }
        ];

        this.obstacles = [
            { ...sampleWithOffset(0.4, -70), w: 30, h: 30 },
            { ...sampleWithOffset(0.68, 65), w: 30, h: 30 },
            { ...sampleWithOffset(0.9, 0), w: 30, h: 30 }
        ];
    }

    start() {
        const p0 = this.smoothPath[0];
        const p1 = this.smoothPath[1] || p0;
        const angle = Math.atan2(p1.y - p0.y, p1.x - p0.x);

        if (this.playersConfig && this.playersConfig.length > 0) {
            this.players = this.playersConfig.map((cfg, i) => {
                const color = cfg.color || PLAYER_COLORS[i % PLAYER_COLORS.length];
                const offset = (i - (this.playersConfig.length - 1) / 2) * 65;
                const nx = -Math.sin(angle) * offset;
                const ny = Math.cos(angle) * offset;
                const player = new Player(p0.x + nx, p0.y + ny, color, cfg.id);
                player.angle = angle;
                return player;
            });
            const myIdx = this.playersConfig.findIndex(c => c.isMe);
            this.myPlayerIndex = myIdx >= 0 ? myIdx : 0;
        } else {
            const player = new Player(p0.x, p0.y, '#e10600');
            player.angle = angle;
            this.players = [player];
            this.myPlayerIndex = 0;
        }

        const me = this.players[this.myPlayerIndex];
        this.cameraX = me.x;
        this.cameraY = me.y;

        this.elapsed = 0;
        this.countdown = 5.0;
        this.lightsOn = 0;
        this.goFlash = 0;
        this.state = 'countdown';
        this.running = true;
        this.paused = false;
        this.lastTime = performance.now();
        this.lapStarted = false;
        this._loop();
    }

    _loop() {
        if (!this.running) return;
        this.rafId = requestAnimationFrame(() => this._loop());
        if (this.paused) { this.lastTime = performance.now(); return; }

        const now = performance.now();
        let dt = (now - this.lastTime) / 1000;
        this.lastTime = now;
        if (dt > 0.05) dt = 0.05;

        this.update(dt);
        this.render();
    }

    _updateEffects(dt) {
        this.fxTime += dt;
        if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 2.5);
        if (this.scoreBump > 0) this.scoreBump = Math.max(0, this.scoreBump - dt * 3);
        this.floaters.forEach(f => { f.life -= dt; });
        this.floaters = this.floaters.filter(f => f.life > 0);
    }

    _spawnFloater(x, y, text, color) {
        this.floaters.push({ x, y, text, color, life: 0.9, maxLife: 0.9 });
    }

    pause() {
        if (!this.running) return;
        this.userPaused = true;
        this.paused = true;
        this.input.reset();
    }

    resume() {
        if (!this.running) return;
        this.userPaused = false;
        this.lastTime = performance.now();
        this.paused = false;
    }

    update(dt) {
        this._updateEffects(dt);
        if (this.state === 'countdown') {
            const prevSec = Math.ceil(this.countdown);
            this.countdown -= dt;
            const newSec = Math.ceil(this.countdown);
            if (newSec !== prevSec && newSec >= 1 && newSec <= 5) Sfx.countdownBeep();

            const elapsedCountdown = 5.0 - this.countdown;
            this.lightsOn = Math.min(5, Math.max(0, Math.floor(elapsedCountdown) + 1));

            if (this.countdown <= 0) {
                this.countdown = 0;
                this.lightsOn = 0;
                this.goFlash = 1.2;
                this.state = 'playing';
                Sfx.goBeep();
            }
            const me = this.players[this.myPlayerIndex];
            this._updateCamera(me, dt, true);
            return;
        }

        if (this.state !== 'playing') return;

        if (this.goFlash > 0) this.goFlash -= dt;
        this.elapsed += dt;
        if (this.penaltyFlash > 0) this.penaltyFlash -= dt;

        if (this.elapsed > this.trackData.timeLimit) {
            this._lose('Время вышло!');
            return;
        }

        const me = this.players[this.myPlayerIndex];
        const offroad = isOffroad(me, this);
        me.update(dt, this.input, offroad);

        if (offroad && me._offroadCooldown <= 0) {
            me._offroadCooldown = 1;
            me.penalties++;
            this.penaltyFlash = 0.4;
            this.shake = 0.6;
            this._spawnFloater(me.x, me.y - 40, 'ШТРАФ', '#ff5a52');
            Sfx.penalty();
            if (me.penalties >= 3) { this._lose('3 штрафа (обочина)!'); return; }
        }
        if (me._offroadCooldown > 0) me._offroadCooldown -= dt;

        this.obstacles.forEach(o => {
            if (checkObstacleCollision(me, o) && me._obsCooldown <= 0) {
                me.vx *= -0.3;
                me.vy *= -0.3;
                me._obsCooldown = 1;
                me.penalties++;
                this.penaltyFlash = 0.4;
                this.shake = 1;
                this._spawnFloater(me.x, me.y - 40, 'УДАР', '#ff5a52');
                Sfx.penalty();
                if (me.penalties >= 3) { this._lose('3 штрафа (препятствие)!'); return; }
            }
        });
        if (me._obsCooldown > 0) me._obsCooldown -= dt;

        this.coins.forEach(c => {
            if (!c.collected && checkCoinCollision(me, c)) {
                c.collected = true;
                me.coinsCollected++;
                me.score += 10;
                this.scoreBump = 1;
                this._spawnFloater(c.x, c.y - 10, '+10', '#ffb81c');
                Sfx.coin();
            }
        });

        const startPoint = this.smoothPath[0];
        const distToStart = Math.hypot(me.x - startPoint.x, me.y - startPoint.y);
        if (!this.lapStarted && distToStart > 250) this.lapStarted = true;
        if (this.lapStarted && distToStart < 80 && !me.finished) {
            me.finished = true;
            me.finishTime = this.elapsed;
            this._win(me);
        }

        if (this.netRef) {
            this.netSyncTimer += dt;
            if (this.netSyncTimer >= this.netSyncInterval) {
                this.netSyncTimer = 0;
                db.ref(`rooms/${this.netConfig.roomCode}/game/positions/${this.myId}`).set({
                    x: me.x, y: me.y, angle: me.angle, color: me.color
                });
                db.ref(`rooms/${this.netConfig.roomCode}/players/${this.myId}/score`).set(me.score);
            }
        }

        this._updateCamera(me, dt, false);
    }

    _updateCamera(me, dt, instant) {
        const lookAhead = 90;
        const targetX = me.x + Math.cos(me.angle) * lookAhead;
        const targetY = me.y + Math.sin(me.angle) * lookAhead;
        if (instant) {
            this.cameraX = targetX;
            this.cameraY = targetY;
        } else {
            const lerp = Math.min(1, dt * 4);
            this.cameraX += (targetX - this.cameraX) * lerp;
            this.cameraY += (targetY - this.cameraY) * lerp;
        }
    }

    _win(player) {
        this.state = 'won';
        this.running = false;
        if (this.rafId) cancelAnimationFrame(this.rafId);
        saveBestTime(this.trackData.id, player.finishTime);
        Sfx.win();
        this.onFinish({
            win: true,
            time: player.finishTime,
            score: player.score,
            coins: player.coinsCollected,
            penalties: player.penalties
        });
    }

    _lose(reason) {
        this.state = 'lost';
        this.running = false;
        if (this.rafId) cancelAnimationFrame(this.rafId);
        const me = this.players[this.myPlayerIndex];
        Sfx.lose();
        this.onFinish({
            win: false,
            reason,
            score: me?.score || 0,
            coins: me?.coinsCollected || 0,
            penalties: me?.penalties || 0
        });
    }

    render() {
        const ctx = this.ctx;
        const w = this.width, h = this.height;
        const t = this.fxTime;

        ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = '#10261a';
        ctx.fillRect(0, 0, w, h);

        let shakeX = 0, shakeY = 0;
        if (this.shake > 0) {
            const mag = 10 * this.shake;
            shakeX = (Math.random() - 0.5) * mag;
            shakeY = (Math.random() - 0.5) * mag;
        }

        // ---- Мировая камера ----
        ctx.save();
        ctx.translate(w / 2 + shakeX, h / 2 + shakeY);
        ctx.scale(this.zoom, this.zoom);
        ctx.translate(-this.cameraX, -this.cameraY);

        // Газон с полосами покоса
        const stripe = 80;
        for (let x = -800, i = 0; x < this.worldW + 800; x += stripe, i++) {
            ctx.fillStyle = i % 2 === 0 ? '#10261a' : '#133020';
            ctx.fillRect(x, -800, stripe, this.worldH + 1600);
        }

        const tracePath = () => {
            ctx.beginPath();
            this.smoothPath.forEach((p, i) => {
                if (i === 0) ctx.moveTo(p.x, p.y);
                else ctx.lineTo(p.x, p.y);
            });
            ctx.closePath();
        };
        const strokePath = (lineWidth, strokeStyle, dash = null) => {
            tracePath();
            ctx.lineWidth = lineWidth;
            ctx.strokeStyle = strokeStyle;
            ctx.lineJoin = 'round';
            ctx.lineCap = 'butt';
            ctx.setLineDash(dash || []);
            ctx.stroke();
            ctx.setLineDash([]);
        };

        // Гравий, поребрики, асфальт
        strokePath(this.trackWidth + 70, '#3a3428');
        strokePath(this.trackWidth + 24, '#f4f4f5');
        strokePath(this.trackWidth + 24, '#e10600', [30, 30]);
        strokePath(this.trackWidth, '#26282d');
        strokePath(this.trackWidth - 70, 'rgba(0,0,0,0.18)');
        strokePath(4, 'rgba(244,244,245,0.35)', [26, 34]);

        // Старт/финиш (шахматка) — поперёк трассы, от борта до борта
        const p0 = this.smoothPath[0];
        const p1 = this.smoothPath[1] || p0;
        const angle = Math.atan2(p1.y - p0.y, p1.x - p0.x);
        const sq = 20;
        const halfRows = Math.ceil((this.trackWidth / 2) / sq) + 1;
        ctx.save();
        ctx.translate(p0.x, p0.y);
        ctx.rotate(angle); // клетка поперёк дороги
        for (let i = -halfRows; i < halfRows; i++) {
            for (let j = 0; j < 2; j++) {
                ctx.fillStyle = (i + j) % 2 === 0 ? '#f4f4f5' : '#121316';
                ctx.fillRect(-sq, i * sq, sq * 2, sq);
            }
        }
        ctx.restore();

        // Монеты — пульсация и свечение
        this.coins.forEach((c, idx) => {
            if (c.collected) return;
            const pulse = 1 + Math.sin(t * 4 + idx) * 0.08;
            const r = c.radius * pulse;
            const glow = ctx.createRadialGradient(c.x, c.y, r * 0.4, c.x, c.y, r * 2.6);
            glow.addColorStop(0, 'rgba(255,184,28,0.45)');
            glow.addColorStop(1, 'rgba(255,184,28,0)');
            ctx.fillStyle = glow;
            ctx.beginPath();
            ctx.arc(c.x, c.y, r * 2.6, 0, Math.PI * 2);
            ctx.fill();

            ctx.beginPath();
            ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
            ctx.fillStyle = '#ffb81c';
            ctx.fill();
            ctx.lineWidth = 3;
            ctx.strokeStyle = '#fff3c4';
            ctx.stroke();
            ctx.fillStyle = '#7a5200';
            ctx.font = `700 ${Math.round(r * 1.2)}px "JetBrains Mono", monospace`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('$', c.x, c.y + 1);
            ctx.textAlign = 'start';
            ctx.textBaseline = 'alphabetic';
        });

        // Препятствия — конусы (вид сверху)
        this.obstacles.forEach(o => {
            const half = o.w / 2;
            ctx.fillStyle = 'rgba(0,0,0,0.35)';
            ctx.beginPath();
            ctx.arc(o.x + 4, o.y + 5, half + 3, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#121316';
            this._roundRect(ctx, o.x - half - 3, o.y - half - 3, o.w + 6, o.h + 6, 5);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(o.x, o.y, half, 0, Math.PI * 2);
            ctx.fillStyle = '#ff5a1f';
            ctx.fill();
            ctx.beginPath();
            ctx.arc(o.x, o.y, half * 0.62, 0, Math.PI * 2);
            ctx.fillStyle = '#f4f4f5';
            ctx.fill();
            ctx.beginPath();
            ctx.arc(o.x, o.y, half * 0.38, 0, Math.PI * 2);
            ctx.fillStyle = '#ff5a1f';
            ctx.fill();
        });

        // Другие игроки
        if (this.netRef) {
            Object.entries(this.remotePlayers).forEach(([id, rp]) => {
                if (id === this.myId || !rp) return;
                ctx.save();
                ctx.translate(rp.x, rp.y);
                ctx.rotate((rp.angle || 0) + Math.PI / 2);
                this._drawF1Car(ctx, rp.color || '#2979ff');
                ctx.restore();
            });
        }

        // Свой болид
        const me = this.players[this.myPlayerIndex];
        if (me && this.input.boost && this.state === 'playing') {
            const speed = Math.hypot(me.vx, me.vy);
            if (speed > 40) {
                const bx = me.x - Math.cos(me.angle) * 42;
                const by = me.y - Math.sin(me.angle) * 42;
                const flame = ctx.createRadialGradient(bx, by, 2, bx, by, 26 + Math.random() * 8);
                flame.addColorStop(0, 'rgba(255,240,200,0.9)');
                flame.addColorStop(0.4, 'rgba(255,120,30,0.6)');
                flame.addColorStop(1, 'rgba(225,6,0,0)');
                ctx.fillStyle = flame;
                ctx.beginPath();
                ctx.arc(bx, by, 34, 0, Math.PI * 2);
                ctx.fill();
            }
        }
        this.players.forEach(p => {
            ctx.save();
            ctx.translate(p.x, p.y);
            p.draw(ctx);
            ctx.restore();
        });

        // Всплывающий текст (+10)
        this.floaters.forEach(f => {
            const k = 1 - f.life / f.maxLife;
            ctx.globalAlpha = Math.max(0, 1 - k);
            ctx.fillStyle = f.color;
            ctx.font = `700 ${22 + k * 8}px "JetBrains Mono", monospace`;
            ctx.textAlign = 'center';
            ctx.fillText(f.text, f.x, f.y - k * 60);
            ctx.textAlign = 'start';
            ctx.globalAlpha = 1;
        });

        ctx.restore();

        // ---- Экранные эффекты ----
        if (this.penaltyFlash > 0) {
            const a = Math.min(1, this.penaltyFlash / 0.4);
            const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.75);
            vig.addColorStop(0, 'rgba(225,6,0,0)');
            vig.addColorStop(1, `rgba(225,6,0,${0.65 * a})`);
            ctx.fillStyle = vig;
            ctx.fillRect(0, 0, w, h);
        }

        if (this.state === 'countdown' || this.goFlash > 0) {
            this._drawStartLights(ctx, w, h);
        }

        if (me) this._drawHud(ctx, me, w, h);

        const mmW = w < 640 ? 130 : 180;
        const mmH = w < 640 ? 100 : 140;
        this._drawMinimap(ctx, w - mmW - 14, 72, mmW, mmH);

        // Подсказка управления исчезает через 8 секунд гонки
        if (!this.isTouch && this.elapsed < 10) {
            const alpha = this.elapsed < 8 ? 1 : 1 - (this.elapsed - 8) / 2;
            ctx.globalAlpha = Math.max(0, alpha);
            const text = '↑/W газ · ↓/S назад · ←/→ руль · Shift нитро · Space тормоз · P пауза';
            ctx.font = '600 13px "Titillium Web", sans-serif';
            const tw = ctx.measureText(text).width;
            ctx.fillStyle = 'rgba(18,19,22,0.72)';
            this._roundRect(ctx, 14, h - 44, tw + 24, 30, 15);
            ctx.fill();
            ctx.fillStyle = 'rgba(244,244,245,0.8)';
            ctx.fillText(text, 26, h - 24);
            ctx.globalAlpha = 1;
        }
    }

    _roundRect(ctx, x, y, w, h, r) {
        ctx.beginPath();
        if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); return; }
        ctx.moveTo(x + r, y);
        ctx.arcTo(x + w, y, x + w, y + h, r);
        ctx.arcTo(x + w, y + h, x, y + h, r);
        ctx.arcTo(x, y + h, x, y, r);
        ctx.arcTo(x, y, x + w, y, r);
        ctx.closePath();
    }

    _drawPanel(ctx, x, y, w, h, r = 12) {
        ctx.fillStyle = 'rgba(18,19,22,0.78)';
        this._roundRect(ctx, x, y, w, h, r);
        ctx.fill();
        ctx.strokeStyle = 'rgba(244,244,245,0.12)';
        ctx.lineWidth = 1;
        ctx.stroke();
    }

    _drawPips(ctx, x, y, count, filled, color) {
        for (let i = 0; i < count; i++) {
            this._roundRect(ctx, x + i * 22, y, 18, 8, 3);
            ctx.fillStyle = i < filled ? color : 'rgba(244,244,245,0.14)';
            ctx.fill();
        }
    }

    _drawHud(ctx, me, w, h) {
        const mono = '"JetBrains Mono", monospace';
        const sans = '"Titillium Web", sans-serif';
        const x = 14, y = 14, pw = 210;
        const ph = this.netConfig ? 186 : 160;
        this._drawPanel(ctx, x, y, pw, ph);

        // Красная полоска «тайминг-башни»
        ctx.fillStyle = '#e10600';
        this._roundRect(ctx, x, y, 4, ph, 2);
        ctx.fill();

        // Время + прогресс лимита
        const limit = this.trackData.timeLimit;
        const remaining = Math.max(0, limit - this.elapsed);
        const danger = remaining < 10 && this.state === 'playing';
        ctx.fillStyle = 'rgba(244,244,245,0.55)';
        ctx.font = `700 10px ${sans}`;
        ctx.fillText('ВРЕМЯ КРУГА', x + 16, y + 22);
        ctx.fillStyle = danger && Math.floor(this.fxTime * 4) % 2 === 0 ? '#e10600' : '#f4f4f5';
        ctx.font = `700 26px ${mono}`;
        const elapsedText = this.elapsed.toFixed(2);
        ctx.fillText(elapsedText, x + 16, y + 50);
        const elapsedW = ctx.measureText(elapsedText).width;
        ctx.fillStyle = 'rgba(244,244,245,0.5)';
        ctx.font = `500 12px ${mono}`;
        ctx.fillText(`/ ${limit}с`, x + 16 + elapsedW + 6, y + 50);

        const barW = pw - 32;
        ctx.fillStyle = 'rgba(244,244,245,0.12)';
        this._roundRect(ctx, x + 16, y + 60, barW, 4, 2);
        ctx.fill();
        ctx.fillStyle = danger ? '#e10600' : '#00d26a';
        this._roundRect(ctx, x + 16, y + 60, Math.max(2, barW * (remaining / limit)), 4, 2);
        ctx.fill();

        // Штрафы и монеты
        ctx.font = `700 10px ${sans}`;
        ctx.fillStyle = 'rgba(244,244,245,0.55)';
        ctx.fillText('ШТРАФЫ', x + 16, y + 88);
        ctx.fillText('МОНЕТЫ', x + 116, y + 88);
        this._drawPips(ctx, x + 16, y + 96, 3, me.penalties, '#e10600');
        this._drawPips(ctx, x + 116, y + 96, 3, me.coinsCollected, '#ffb81c');

        // Очки
        ctx.fillStyle = 'rgba(244,244,245,0.55)';
        ctx.fillText('ОЧКИ', x + 16, y + 128);
        ctx.fillStyle = '#ffb81c';
        ctx.font = `700 20px ${mono}`;
        const scoreBump = this.scoreBump > 0 ? 1 + this.scoreBump * 0.6 : 1;
        ctx.save();
        ctx.translate(x + 16, y + 150);
        ctx.scale(scoreBump, scoreBump);
        ctx.fillText(String(me.score), 0, 0);
        ctx.restore();

        if (this.netConfig) {
            ctx.fillStyle = 'rgba(244,244,245,0.55)';
            ctx.font = `700 10px ${sans}`;
            ctx.fillText('КОМАНДА', x + 116, y + 128);
            ctx.fillStyle = '#00d26a';
            ctx.font = `700 20px ${mono}`;
            ctx.fillText(String(this.teamScore), x + 116, y + 150);
        }

        // Спидометр
        const speed = Math.hypot(me.vx, me.vy);
        const kmh = Math.round(speed * 0.8);
        const maxKmh = me.maxSpeed * me.boostMultiplier * 0.8;
        const cx = w / 2;
        const cy = h - (this.isTouch ? 130 : 30);
        const R = 54;
        const start = Math.PI * 0.8, end = Math.PI * 2.2;
        const frac = Math.min(1, kmh / maxKmh);

        ctx.fillStyle = 'rgba(18,19,22,0.72)';
        ctx.beginPath();
        ctx.arc(cx, cy, R + 12, Math.PI, Math.PI * 2);
        ctx.closePath();
        ctx.fill();

        ctx.lineCap = 'round';
        ctx.lineWidth = 7;
        ctx.strokeStyle = 'rgba(244,244,245,0.12)';
        ctx.beginPath();
        ctx.arc(cx, cy, R, start, end);
        ctx.stroke();
        ctx.strokeStyle = this.input.boost ? '#ffb81c' : (frac > 0.85 ? '#e10600' : '#00d26a');
        ctx.beginPath();
        ctx.arc(cx, cy, R, start, start + (end - start) * frac);
        ctx.stroke();
        ctx.lineCap = 'butt';

        ctx.textAlign = 'center';
        ctx.fillStyle = '#f4f4f5';
        ctx.font = `700 24px ${mono}`;
        ctx.fillText(String(kmh), cx, cy - 6);
        ctx.fillStyle = 'rgba(244,244,245,0.55)';
        ctx.font = `700 10px ${sans}`;
        ctx.fillText(this.input.boost ? 'НИТРО' : 'КМ/Ч', cx, cy + 8);
        ctx.textAlign = 'start';
    }

    _drawF1Car(ctx, color) {
        // К этой точке уже применён rotate(angle + PI/2)
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fillRect(-18, -32, 36, 64);

        ctx.fillStyle = '#111';
        ctx.fillRect(-24, -28, 10, 18);
        ctx.fillRect(14, -28, 10, 18);
        ctx.fillRect(-26, 12, 12, 20);
        ctx.fillRect(14, 12, 12, 20);

        ctx.fillStyle = color;
        ctx.fillRect(-18, -36, 36, 8);

        ctx.beginPath();
        ctx.moveTo(0, -38);
        ctx.lineTo(9, -12);
        ctx.lineTo(11, 18);
        ctx.lineTo(6, 34);
        ctx.lineTo(-6, 34);
        ctx.lineTo(-11, 18);
        ctx.lineTo(-9, -12);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#111';
        ctx.beginPath();
        ctx.ellipse(0, -2, 6, 12, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = color;
        ctx.fillRect(-20, 28, 40, 8);
        ctx.fillStyle = '#000';
        ctx.fillRect(-20, 33, 40, 2);
    }

    _drawMinimap(ctx, x, y, w, h) {
        ctx.save();
        this._drawPanel(ctx, x, y, w, h, 10);

        const scale = Math.min((w - 20) / this.worldW, (h - 20) / this.worldH);
        const ox = x + (w - this.worldW * scale) / 2;
        const oy = y + (h - this.worldH * scale) / 2;

        ctx.beginPath();
        this.smoothPath.forEach((p, i) => {
            const px = ox + p.x * scale;
            const py = oy + p.y * scale;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
        });
        ctx.closePath();
        ctx.strokeStyle = 'rgba(244,244,245,0.45)';
        ctx.lineWidth = 3;
        ctx.lineJoin = 'round';
        ctx.stroke();

        this.coins.forEach(c => {
            if (c.collected) return;
            ctx.beginPath();
            ctx.arc(ox + c.x * scale, oy + c.y * scale, 2.5, 0, Math.PI * 2);
            ctx.fillStyle = '#ffb81c';
            ctx.fill();
        });

        const s0 = this.smoothPath[0];
        ctx.fillStyle = '#f4f4f5';
        ctx.fillRect(ox + s0.x * scale - 3, oy + s0.y * scale - 3, 6, 6);

        this.players.forEach((p, idx) => {
            const px = ox + p.x * scale;
            const py = oy + p.y * scale;
            const mine = idx === this.myPlayerIndex;
            ctx.beginPath();
            ctx.arc(px, py, mine ? 4.5 : 3, 0, Math.PI * 2);
            ctx.fillStyle = mine ? '#e10600' : p.color;
            ctx.fill();
            if (mine) {
                ctx.strokeStyle = '#f4f4f5';
                ctx.lineWidth = 1.5;
                ctx.stroke();
            }
        });
        ctx.restore();
    }

    _drawStartLights(ctx, w, h) {
        const gap = Math.min(56, (w - 60) / 5);
        const panelW = 5 * gap + 24;
        const panelX = (w - panelW) / 2;
        const panelY = Math.max(36, h * 0.18);
        const panelH = 68;
        const r = Math.min(17, gap * 0.32);

        // Фон-«пилон» со стойками
        ctx.fillStyle = '#121316';
        ctx.fillRect(w / 2 - 3, 0, 6, panelY);
        this._drawPanel(ctx, panelX, panelY, panelW, panelH, 14);

        for (let i = 0; i < 5; i++) {
            const cx = panelX + 12 + gap / 2 + i * gap;
            const cy = panelY + panelH / 2;
            const isOn = i < this.lightsOn;
            if (isOn) {
                const g = ctx.createRadialGradient(cx, cy, r * 0.3, cx, cy, r * 2.4);
                g.addColorStop(0, 'rgba(255,40,30,0.7)');
                g.addColorStop(1, 'rgba(255,40,30,0)');
                ctx.fillStyle = g;
                ctx.beginPath();
                ctx.arc(cx, cy, r * 2.4, 0, Math.PI * 2);
                ctx.fill();
            }
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.fillStyle = isOn ? '#ff2a1f' : '#2a0b0a';
            ctx.fill();
            ctx.strokeStyle = 'rgba(0,0,0,0.6)';
            ctx.lineWidth = 2;
            ctx.stroke();
        }

        ctx.textAlign = 'center';
        if (this.state === 'countdown') {
            const sec = Math.ceil(this.countdown);
            const frac = this.countdown - Math.floor(this.countdown);
            const scale = 1 + frac * 0.25;
            ctx.save();
            ctx.translate(w / 2, panelY + panelH + 64);
            ctx.scale(scale, scale);
            ctx.fillStyle = '#f4f4f5';
            ctx.font = '700 52px "JetBrains Mono", monospace';
            ctx.fillText(String(sec), 0, 0);
            ctx.restore();
            ctx.fillStyle = 'rgba(244,244,245,0.6)';
            ctx.font = '700 12px "Titillium Web", sans-serif';
            ctx.fillText('ДО СТАРТА', w / 2, panelY + panelH + 88);
        } else if (this.goFlash > 0) {
            const k = this.goFlash / 1.2;
            ctx.save();
            ctx.globalAlpha = Math.min(1, k * 1.5);
            ctx.translate(w / 2, panelY + panelH + 70);
            ctx.scale(1 + (1 - k) * 0.4, 1 + (1 - k) * 0.4);
            ctx.fillStyle = '#00d26a';
            ctx.shadowColor = 'rgba(0,210,106,0.8)';
            ctx.shadowBlur = 24;
            ctx.font = 'italic 900 60px "Titillium Web", sans-serif';
            ctx.fillText('МАРШ!', 0, 0);
            ctx.restore();
        }
        ctx.textAlign = 'start';
    }

    _setupPauseHandlers() {
        this._onVisibility = () => {
            if (document.hidden && this.running) {
                this.paused = true;
                this.input.reset();
            } else if (!document.hidden && this.running && !this.userPaused) {
                this.lastTime = performance.now();
                this.paused = false;
            }
        };
        document.addEventListener('visibilitychange', this._onVisibility);
    }

    destroy() {
        this.running = false;
        if (this.rafId) cancelAnimationFrame(this.rafId);
        this.input.destroy();
        document.removeEventListener('visibilitychange', this._onVisibility);
        window.removeEventListener('resize', this._onResize);
        if (this.netRef) this.netRef.off();
        if (this.roomRef) this.roomRef.off();
        if (this.netConfig) db.ref(`rooms/${this.netConfig.roomCode}/game/positions/${this.myId}`).remove();
    }
}
