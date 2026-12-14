// Player.js
export class Player {
    constructor(x, y, color = '#e10600', id = 'p1') {
        this.id = id;
        this.x = x;
        this.y = y;
        this.width = 34;
        this.height = 64;
        this.angle = 0;
        this.vx = 0;
        this.vy = 0;
        this.color = color;

        this.score = 0;
        this.penalties = 0;
        this.coinsCollected = 0;
        this.finished = false;
        this.finishTime = null;

        this.maxSpeed = 280;
        this.acceleration = 360;
        this.turnSpeed = 2.8;
        this.friction = 160;
        this.boostMultiplier = 1.6;
        this.offroadSlow = 0.55;
        this._offroadCooldown = 0;
        this._obsCooldown = 0;
    }

    update(dt, input, offroad) {
        const boosting = input.boost;
        const braking = input.brake;

        if (input.left) this.angle -= this.turnSpeed * dt;
        if (input.right) this.angle += this.turnSpeed * dt;

        const forwardX = Math.cos(this.angle);
        const forwardY = Math.sin(this.angle);

        let accel = 0;
        if (input.up) accel = this.acceleration;
        if (input.down) accel = -this.acceleration * 0.7;
        if (boosting) accel *= this.boostMultiplier;

        this.vx += forwardX * accel * dt;
        this.vy += forwardY * accel * dt;

        if (braking) {
            this.vx *= Math.pow(0.05, dt);
            this.vy *= Math.pow(0.05, dt);
        }

        const speed = Math.hypot(this.vx, this.vy);
        const fr = this.friction * dt;
        if (speed > fr) {
            this.vx -= (this.vx / speed) * fr;
            this.vy -= (this.vy / speed) * fr;
        } else {
            this.vx = 0;
            this.vy = 0;
        }

        const max = boosting ? this.maxSpeed * this.boostMultiplier : this.maxSpeed;
        const cur = Math.hypot(this.vx, this.vy);
        if (cur > max) {
            this.vx = (this.vx / cur) * max;
            this.vy = (this.vy / cur) * max;
        }

        if (offroad) {
            this.vx *= this.offroadSlow;
            this.vy *= this.offroadSlow;
        }

        this.x += this.vx * dt;
        this.y += this.vy * dt;
    }

    // Рисуем болид в мировых координатах (Game сам делает translate/rotate)
        draw(ctx) {
        ctx.save();
        // Болид нарисован носом вверх (-Y). Угол angle=0 — движение вправо (+X).
        // Поэтому поворачиваем на angle + PI/2, чтобы нос смотрел по курсу.
        ctx.rotate(this.angle + Math.PI / 2);

        // Тень
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fillRect(-18, -32, 36, 64);

        // Колёса
        ctx.fillStyle = '#111';
        ctx.fillRect(-24, -28, 10, 18);
        ctx.fillRect(14, -28, 10, 18);
        ctx.fillRect(-26, 12, 12, 20);
        ctx.fillRect(14, 12, 12, 20);

        // Переднее крыло
        ctx.fillStyle = this.color;
        ctx.fillRect(-18, -36, 36, 8);

        // Корпус
        ctx.beginPath();
        ctx.moveTo(0, -38);
        ctx.lineTo(9, -12);
        ctx.lineTo(11, 18);
        ctx.lineTo(6, 34);
        ctx.lineTo(-6, 34);
        ctx.lineTo(-11, 18);
        ctx.lineTo(-9, -12);
        ctx.closePath();
        ctx.fillStyle = this.color;
        ctx.fill();

        // Кокпит
        ctx.fillStyle = '#111';
        ctx.beginPath();
        ctx.ellipse(0, -2, 6, 12, 0, 0, Math.PI * 2);
        ctx.fill();

        // Заднее крыло
        ctx.fillStyle = this.color;
        ctx.fillRect(-20, 28, 40, 8);
        ctx.fillStyle = '#000';
        ctx.fillRect(-20, 33, 40, 2);

        ctx.restore();
    }
}