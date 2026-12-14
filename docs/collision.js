// collision.js

export function checkCoinCollision(player, coin) {
    const dist = Math.hypot(player.x - coin.x, player.y - coin.y);
    return dist < coin.radius + 22;
}

export function checkObstacleCollision(player, obstacle) {
    const dx = Math.abs(player.x - obstacle.x);
    const dy = Math.abs(player.y - obstacle.y);
    return dx < (player.width / 2 + obstacle.w / 2) && dy < (player.height / 2 + obstacle.h / 2);
}

/**
 * Проверка, на дороге ли точка.
 * track.isOnRoad(x, y) -> boolean
 */
export function isOffroad(player, track) {
    const pts = [
        [player.x, player.y],
        [player.x - player.width / 2, player.y - player.height / 2],
        [player.x + player.width / 2, player.y - player.height / 2],
        [player.x - player.width / 2, player.y + player.height / 2],
        [player.x + player.width / 2, player.y + player.height / 2]
    ];
    return pts.some(([x, y]) => !track.isOnRoad(x, y));
}