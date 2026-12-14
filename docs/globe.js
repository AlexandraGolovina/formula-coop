// globe.js — ортографический глобус с реальными материками (d3-geo + world-atlas)
const W = 760;
const H = 700;
const R = Math.min(W, H) * 0.46;
const CX = W / 2;
const CY = H / 2;

const PAPER = '#e9e3d3';
const INK = '#0d0d0f';

// Реальные координаты [долгота, широта]
const COORDS = {
    spb: [30.33, 59.93],
    monaco: [7.42, 43.73],
    monza: [9.28, 45.62],
    silverstone: [-1.02, 52.07],
    spa: [5.97, 50.44],
    suzuka: [136.54, 34.84],
    interlagos: [-46.7, -23.7],
    cota: [-97.64, 30.13],
    bahrain: [50.51, 26.03]
};

const state = {
    canvas: null,
    ctx: null,
    land: null,
    grain: null,
    rotation: [-5, -32, 0],
    opts: null,
    arcT: 1,
    raf: null,
    drag: null
};

let landPromise = null;
function loadLand() {
    if (!landPromise) {
        landPromise = fetch('vendor/land-110m.json')
            .then(r => r.json())
            .then(topo => window.topojson.feature(topo, topo.objects.land))
            .catch(() => null);
    }
    return landPromise;
}

function coordOf(p) {
    if (COORDS[p.id]) return COORDS[p.id];
    return [(p.x - 50) * 3.6, (50 - p.y) * 1.8];
}

function makeGrain() {
    const c = document.createElement('canvas');
    c.width = c.height = 160;
    const g = c.getContext('2d');
    const img = g.createImageData(160, 160);
    for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.random() < 0.5 ? 0 : 255;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = Math.random() * 22;
    }
    g.putImageData(img, 0, 0);
    return c;
}

function projection() {
    return window.d3.geoOrthographic()
        .scale(R)
        .translate([CX, CY])
        .rotate(state.rotation)
        .clipAngle(90)
        .precision(0.3);
}

function isVisible(coord) {
    const center = [-state.rotation[0], -state.rotation[1]];
    return window.d3.geoDistance(coord, center) < Math.PI / 2 - 0.02;
}

function visiblePoints(proj) {
    return state.opts.points
        .map(p => {
            const coord = coordOf(p);
            if (!isVisible(coord)) return null;
            const [px, py] = proj(coord);
            return { ...p, coord, px, py };
        })
        .filter(Boolean);
}

function drawLock(ctx, x, y) {
    ctx.fillStyle = PAPER;
    ctx.strokeStyle = PAPER;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(x, y - 2, 2.6, Math.PI, 0);
    ctx.stroke();
    ctx.fillRect(x - 3.5, y - 2, 7, 5);
}

function draw() {
    const { ctx, opts } = state;
    if (!ctx || !opts) return;
    const d3 = window.d3;
    const proj = projection();
    const path = d3.geoPath(proj, ctx);
    const colors = opts.colors;

    ctx.clearRect(0, 0, W, H);

    // Тень под глобусом
    const shadow = ctx.createRadialGradient(CX, CY + R * 0.06, R * 0.9, CX, CY + R * 0.06, R * 1.12);
    shadow.addColorStop(0, 'rgba(0,0,0,0.55)');
    shadow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = shadow;
    ctx.beginPath();
    ctx.arc(CX, CY + R * 0.06, R * 1.12, 0, Math.PI * 2);
    ctx.fill();

    // Океан — бумага
    ctx.beginPath();
    path({ type: 'Sphere' });
    ctx.fillStyle = PAPER;
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    path({ type: 'Sphere' });
    ctx.clip();

    // Сетка меридианов и параллелей
    ctx.beginPath();
    path(d3.geoGraticule().step([15, 15])());
    ctx.strokeStyle = INK;
    ctx.globalAlpha = 0.8;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Материки
    if (state.land) {
        ctx.beginPath();
        path(state.land);
        ctx.fillStyle = INK;
        ctx.fill();
    }

    // Зерно бумаги
    if (state.grain) {
        ctx.fillStyle = ctx.createPattern(state.grain, 'repeat');
        ctx.fillRect(CX - R, CY - R, R * 2, R * 2);
    }

    // Объём: затемнение к краю
    const shade = ctx.createRadialGradient(CX - R * 0.35, CY - R * 0.4, R * 0.1, CX, CY, R);
    shade.addColorStop(0, 'rgba(255,255,255,0.10)');
    shade.addColorStop(0.65, 'rgba(0,0,0,0)');
    shade.addColorStop(1, 'rgba(0,0,0,0.38)');
    ctx.fillStyle = shade;
    ctx.fillRect(CX - R, CY - R, R * 2, R * 2);

    // Дуга перелёта (большой круг) от старта к выбранной трассе
    const start = opts.points.find(p => p.id === opts.startId);
    const target = opts.points.find(p => p.id === opts.selectedId);
    let head = null;
    if (start && target && state.arcT > 0) {
        const a = coordOf(start);
        const b = coordOf(target);
        const interp = d3.geoInterpolate(a, b);
        const steps = 80;
        const coords = [];
        for (let i = 0; i <= steps; i++) coords.push(interp((i / steps) * state.arcT));
        ctx.beginPath();
        path({ type: 'LineString', coordinates: coords });
        ctx.strokeStyle = colors.start;
        ctx.lineWidth = 3.5;
        ctx.lineCap = 'round';
        ctx.stroke();
        const end = coords[coords.length - 1];
        if (state.arcT < 1 && isVisible(end)) head = proj(end);
    }
    ctx.restore();

    // Обводка глобуса
    ctx.beginPath();
    path({ type: 'Sphere' });
    ctx.strokeStyle = INK;
    ctx.lineWidth = 2;
    ctx.stroke();

    if (head) {
        ctx.fillStyle = PAPER;
        ctx.shadowColor = colors.start;
        ctx.shadowBlur = 12;
        ctx.beginPath();
        ctx.arc(head[0], head[1], 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
    }

    // Точки
    const pts = visiblePoints(proj);
    pts.forEach(p => {
        const isSel = p.id === opts.selectedId;
        const color = colors[p.status] || colors.free;
        const r = isSel ? 8 : p.isStart ? 7 : 6;
        if (isSel) {
            ctx.beginPath();
            ctx.arc(p.px, p.py, 15, 0, Math.PI * 2);
            ctx.strokeStyle = colors.selected;
            ctx.lineWidth = 2;
            ctx.globalAlpha = 0.6;
            ctx.stroke();
            ctx.globalAlpha = 1;
        }
        ctx.beginPath();
        ctx.arc(p.px, p.py, r, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.strokeStyle = PAPER;
        ctx.lineWidth = 2;
        ctx.stroke();
        if (p.status === 'locked') drawLock(ctx, p.px, p.py);
    });

    // Подписи с разведением
    ctx.font = '600 13px "Titillium Web", sans-serif';
    ctx.textBaseline = 'middle';
    const placed = [];
    [...pts].sort((a, b) => a.py - b.py).forEach(p => {
        const text = p.name;
        const w = ctx.measureText(text).width + 12;
        const h = 20;
        let x = p.px + 12;
        if (x + w > W - 4) x = p.px - 12 - w;
        let y = p.py - h / 2;
        for (const q of placed) {
            const overlapX = x < q.x + q.w && x + w > q.x;
            if (overlapX && y < q.y + q.h + 2 && y + h + 2 > q.y) y = q.y + q.h + 2;
        }
        placed.push({ x, y, w, h });

        const isSel = p.id === opts.selectedId;
        const color = p.isStart ? colors.start : isSel ? colors.selected : (colors[p.status] || colors.free);

        if (Math.abs(y + h / 2 - p.py) > 4) {
            ctx.strokeStyle = 'rgba(13,13,15,0.7)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(p.px, p.py);
            ctx.lineTo(x < p.px ? x + w : x, y + h / 2);
            ctx.stroke();
        }

        ctx.fillStyle = 'rgba(13,13,15,0.88)';
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, 4);
        ctx.fill();
        ctx.fillStyle = isSel || p.isStart ? '#f4f4f5' : color;
        if (p.isStart) ctx.fillStyle = '#7fb0ff';
        if (isSel) ctx.fillStyle = '#ff6a62';
        ctx.fillText(text, x + 6, y + h / 2 + 1);
    });
}

function hitTest(mx, my) {
    const proj = projection();
    let best = null;
    let bestD = 18;
    visiblePoints(proj).forEach(p => {
        if (p.isStart) return;
        const d = Math.hypot(mx - p.px, my - p.py);
        if (d < bestD) { bestD = d; best = p; }
    });
    return best;
}

function toCanvas(e) {
    const rect = state.canvas.getBoundingClientRect();
    return [(e.clientX - rect.left) * (W / rect.width), (e.clientY - rect.top) * (H / rect.height)];
}

function stopAnim() {
    if (state.raf) cancelAnimationFrame(state.raf);
    state.raf = null;
    state.arcT = 1;
}

function flyTo(fromCoord, toCoord) {
    stopAnim();
    const mid = window.d3.geoInterpolate(fromCoord, toCoord)(0.5);
    const from = state.rotation.slice();
    const targetLon = -mid[0];
    const dLon = ((targetLon - from[0] + 540) % 360) - 180;
    const dLat = -mid[1] - from[1];
    const duration = 1200;
    const t0 = performance.now();
    const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const step = now => {
        const t = Math.min(1, (now - t0) / duration);
        const e = ease(t);
        state.rotation = [from[0] + dLon * e, from[1] + dLat * e, 0];
        state.arcT = Math.max(0, Math.min(1, (t - 0.2) / 0.8));
        draw();
        if (t < 1) state.raf = requestAnimationFrame(step);
        else state.raf = null;
    };
    state.arcT = 0;
    state.raf = requestAnimationFrame(step);
}

function setupCanvas(container) {
    const canvas = document.createElement('canvas');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    canvas.style.width = '100%';
    canvas.style.height = 'auto';
    canvas.style.cursor = 'grab';
    canvas.style.touchAction = 'none';
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', 'Глобус с трассами. Перетащите, чтобы вращать; нажмите на точку, чтобы выбрать трассу.');
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    container.innerHTML = '';
    container.appendChild(canvas);
    state.canvas = canvas;
    state.ctx = ctx;
    if (!state.grain) state.grain = makeGrain();

    canvas.addEventListener('pointerdown', e => {
        const [x, y] = toCanvas(e);
        state.drag = { x, y, sx: x, sy: y, moved: false, rot: state.rotation.slice() };
        canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener('pointermove', e => {
        const [x, y] = toCanvas(e);
        const d = state.drag;
        if (!d) {
            canvas.style.cursor = hitTest(x, y) ? 'pointer' : 'grab';
            return;
        }
        if (!d.moved && Math.hypot(x - d.sx, y - d.sy) > 5) {
            d.moved = true;
            stopAnim();
            canvas.style.cursor = 'grabbing';
        }
        if (d.moved) {
            const k = 180 / (Math.PI * R);
            const lat = Math.max(-80, Math.min(80, d.rot[1] - (y - d.sy) * k));
            state.rotation = [d.rot[0] + (x - d.sx) * k, lat, 0];
            draw();
        }
    });
    const end = e => {
        const d = state.drag;
        state.drag = null;
        canvas.style.cursor = 'grab';
        if (d && !d.moved) {
            const [x, y] = toCanvas(e);
            const hit = hitTest(x, y);
            if (hit && state.opts.onSelect) state.opts.onSelect(hit.id);
        }
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', () => { state.drag = null; });
}

export function renderGlobe(container, opts) {
    if (!state.canvas || !container.contains(state.canvas)) setupCanvas(container);
    state.opts = opts;

    if (opts.fly) {
        const start = opts.points.find(p => p.id === opts.startId);
        const target = opts.points.find(p => p.id === opts.selectedId);
        if (start && target) flyTo(coordOf(start), coordOf(target));
    }
    draw();

    if (!state.land) {
        loadLand().then(land => {
            state.land = land;
            draw();
        });
    }
}
