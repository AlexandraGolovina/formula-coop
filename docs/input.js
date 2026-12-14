// input.js
const TOUCH_FLAGS = ['up', 'down', 'left', 'right', 'brake', 'boost'];

export class Input {
    constructor() {
        this.up = false;
        this.down = false;
        this.left = false;
        this.right = false;
        this.brake = false;
        this.boost = false;

        this._onKeyDown = (e) => {
            if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','ShiftLeft','ShiftRight','KeyW','KeyA','KeyS','KeyD'].includes(e.code)) {
                e.preventDefault();
            }
            if (e.code === 'ArrowUp' || e.code === 'KeyW') this.up = true;
            if (e.code === 'ArrowDown' || e.code === 'KeyS') this.down = true;
            if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.left = true;
            if (e.code === 'ArrowRight' || e.code === 'KeyD') this.right = true;
            if (e.code === 'Space') this.brake = true;
            if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.boost = true;
        };

        this._onKeyUp = (e) => {
            if (e.code === 'ArrowUp' || e.code === 'KeyW') this.up = false;
            if (e.code === 'ArrowDown' || e.code === 'KeyS') this.down = false;
            if (e.code === 'ArrowLeft' || e.code === 'KeyA') this.left = false;
            if (e.code === 'ArrowRight' || e.code === 'KeyD') this.right = false;
            if (e.code === 'Space') this.brake = false;
            if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.boost = false;
        };

        this._onBlur = () => this.reset();

        window.addEventListener('keydown', this._onKeyDown);
        window.addEventListener('keyup', this._onKeyUp);
        window.addEventListener('blur', this._onBlur);

        this._touchBindings = [];
        this._bindTouchControls();
    }

    // Экранные кнопки: удержание = нажатая клавиша
    _bindTouchControls() {
        document.querySelectorAll('#touch-controls [data-control]').forEach(btn => {
            const flag = btn.dataset.control;
            if (!TOUCH_FLAGS.includes(flag)) return;

            const press = (e) => {
                e.preventDefault();
                if (btn.setPointerCapture && e.pointerId !== undefined) {
                    try { btn.setPointerCapture(e.pointerId); } catch {}
                }
                this[flag] = true;
                btn.classList.add('is-held');
            };
            const release = () => {
                this[flag] = false;
                btn.classList.remove('is-held');
            };
            const block = (e) => e.preventDefault();

            btn.addEventListener('pointerdown', press);
            btn.addEventListener('pointerup', release);
            btn.addEventListener('pointercancel', release);
            btn.addEventListener('lostpointercapture', release);
            btn.addEventListener('contextmenu', block);

            this._touchBindings.push({ btn, press, release, block });
        });
    }

    reset() {
        this.up = this.down = this.left = this.right = this.brake = this.boost = false;
        this._touchBindings?.forEach(({ btn }) => btn.classList.remove('is-held'));
    }

    destroy() {
        window.removeEventListener('keydown', this._onKeyDown);
        window.removeEventListener('keyup', this._onKeyUp);
        window.removeEventListener('blur', this._onBlur);
        this._touchBindings.forEach(({ btn, press, release, block }) => {
            btn.removeEventListener('pointerdown', press);
            btn.removeEventListener('pointerup', release);
            btn.removeEventListener('pointercancel', release);
            btn.removeEventListener('lostpointercapture', release);
            btn.removeEventListener('contextmenu', block);
            btn.classList.remove('is-held');
        });
        this._touchBindings = [];
    }
}
