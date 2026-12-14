// tracks.js
export const START_CITY = { id: 'spb', name: 'Санкт-Петербург', x: 54, y: 22 };

export const TRACKS = [
    {
        id: 'monaco', name: 'Монте-Карло', country: 'Монако',
        difficulty: 'hard', price: 500, pricePerLap: 50,
        timeLimit: 90,
        description: 'Узкие улицы, тоннель и знаменитая шикана.',
        x: 48, y: 41,
        layout: [
            [15,50],[25,30],[45,20],[65,25],[75,40],[85,60],[65,75],[45,80],
            [30,70],[20,60],[15,50]
        ]
    },
    {
        id: 'monza', name: 'Монца', country: 'Италия',
        difficulty: 'easy', price: 0, pricePerLap: 20,
        timeLimit: 70,
        description: 'Храм скорости. Длинные прямые.',
        x: 52, y: 40,
        layout: [
            [15,25],[75,25],[85,35],[85,50],[70,60],[50,55],[30,65],[20,75],
            [15,60],[15,25]
        ]
    },
    {
        id: 'silverstone', name: 'Сильверстоун', country: 'Великобритания',
        difficulty: 'medium', price: 300, pricePerLap: 35,
        timeLimit: 85,
        description: 'Быстрая и плавная трасса.',
        x: 44, y: 33,
        layout: [
            [20,55],[20,35],[40,20],[60,25],[75,40],[85,60],[70,75],[50,80],
            [30,70],[20,55]
        ]
    },
    {
        id: 'spa', name: 'Спа-Франкоршам', country: 'Бельгия',
        difficulty: 'medium', price: 400, pricePerLap: 45,
        timeLimit: 95,
        description: 'Eau Rouge и непредсказуемая погода.',
        x: 50, y: 35,
        layout: [
            [20,75],[20,55],[40,45],[30,30],[50,20],[75,25],[85,45],[70,55],
            [80,70],[60,80],[45,70],[30,80],[20,75]
        ]
    },
    {
        id: 'suzuka', name: 'Судзука', country: 'Япония',
        difficulty: 'hard', price: 600, pricePerLap: 60,
        timeLimit: 90,
        description: 'Восьмёрка и S-образные повороты.',
        x: 82, y: 40,
        layout: [
            [25,25],[45,20],[60,35],[75,25],[85,40],[75,60],[55,55],[45,70],
            [25,75],[15,55],[25,25]
        ]
    },
    {
        id: 'interlagos', name: 'Интерлагос', country: 'Бразилия',
        difficulty: 'medium', price: 350, pricePerLap: 40,
        timeLimit: 80,
        description: 'Холмистый рельеф и страсть трибун.',
        x: 33, y: 66,
        layout: [
            [20,35],[50,20],[75,35],[80,55],[65,75],[45,80],[25,70],[20,35]
        ]
    },
    {
        id: 'cota', name: 'Трасса Америк', country: 'США',
        difficulty: 'medium', price: 350, pricePerLap: 40,
        timeLimit: 85,
        description: 'Современный автодром с крутым поворотом.',
        x: 18, y: 38,
        layout: [
            [20,70],[20,45],[40,25],[60,30],[80,45],[85,65],[65,80],[45,70],
            [30,80],[20,70]
        ]
    },
    {
        id: 'bahrain', name: 'Бахрейн', country: 'Бахрейн',
        difficulty: 'easy', price: 200, pricePerLap: 30,
        timeLimit: 75,
        description: 'Ночная гонка в пустыне.',
        x: 61, y: 45,
        layout: [
            [20,45],[40,25],[65,30],[80,50],[65,65],[45,80],[25,70],[20,45]
        ]
    }
];

export function loadBestTimes() {
    try {
        const raw = localStorage.getItem('formula_coop_best_times');
        return raw ? JSON.parse(raw) : {};
    } catch { return {}; }
}

export function saveBestTime(trackId, seconds) {
    try {
        const times = loadBestTimes();
        if (!times[trackId] || seconds < times[trackId]) {
            times[trackId] = seconds;
            localStorage.setItem('formula_coop_best_times', JSON.stringify(times));
        }
    } catch (e) { console.warn('Не удалось сохранить рекорд', e); }
}

export function loadUnlocked() {
    try {
        const raw = localStorage.getItem('formula_coop_unlocked');
        if (!raw) return ['monza'];
        const arr = JSON.parse(raw);
        return Array.isArray(arr) ? arr : ['monza'];
    } catch { return ['monza']; }
}

export function unlockTrack(trackId) {
    try {
        const unlocked = loadUnlocked();
        if (!unlocked.includes(trackId)) {
            unlocked.push(trackId);
            localStorage.setItem('formula_coop_unlocked', JSON.stringify(unlocked));
        }
    } catch {}
}

const COINS_KEY = 'formula_coop_coins';

export function loadCoins() {
    try {
        const raw = localStorage.getItem(COINS_KEY);
        const val = raw ? parseInt(raw, 10) : 200; // стартовый капитал 200
        return isNaN(val) ? 200 : val;
    } catch { return 200; }
}

export function addCoins(amount) {
    try {
        const current = loadCoins();
        const next = Math.max(0, current + amount);
        localStorage.setItem(COINS_KEY, String(next));
        return next;
    } catch { return 200; }
}

const BOOKINGS_KEY = 'formula_coop_bookings';

export function loadBookings() {
    try {
        const raw = localStorage.getItem(BOOKINGS_KEY);
        if (!raw) return [];
        const data = JSON.parse(raw);
        return Array.isArray(data) ? data : [];
    } catch (e) {
        console.warn('Повреждённые данные заявок', e);
        return [];
    }
}

export function saveBookings(bookings) {
    try {
        localStorage.setItem(BOOKINGS_KEY, JSON.stringify(bookings));
        return true;
    } catch (e) {
        console.warn('Не удалось сохранить заявки', e);
        return false;
    }
}

export function getOccupiedTrackIds() {
    return loadBookings().map(b => b.trackId);
}

export function resetDemoData() {
    try {
        localStorage.removeItem(BOOKINGS_KEY);
    } catch {}
}