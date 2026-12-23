// Items: the comeback system. Boxes on the racing line roll from a
// position-weighted table; a Tide Shell homes gently and spins its target
// exactly once, a Pebble Trap waits where it fell, a Sun Shield eats one
// hit, and Ember Turbo is raw speed for whoever is furthest back.

import { KART, itemWeights } from './config.js';
import { applyBoost, spinOut, speedOf } from './physics.js';
import { wrapAngle } from './track.js';

export function rollItem(position, fieldSize, rand = Math.random) {
  const weights = itemWeights(position, fieldSize);
  let roll = rand();
  for (const [name, w] of Object.entries(weights)) {
    roll -= w;
    if (roll <= 0) return name;
  }
  return 'turbo';
}

export function makeProjectiles() {
  return { shells: [], traps: [] };
}

// Fire the kart's held item. Returns a short event name for sound/HUD.
export function useItem(kart, world) {
  if (!kart.item || kart.spinTime > 0) return null;
  const item = kart.item;
  kart.item = null;
  if (item === 'turbo') {
    applyBoost(kart, KART.itemTurboSpeed, KART.itemTurboTime);
    return 'turbo';
  }
  if (item === 'shield') {
    kart.shieldTime = 9;
    return 'shield';
  }
  if (item === 'shell') {
    const sp = speedOf(kart) + 265;
    world.shells.push({
      x: kart.x + Math.cos(kart.angle) * 30,
      y: kart.y + Math.sin(kart.angle) * 30,
      angle: kart.angle,
      speed: sp,
      owner: kart,
      life: 6,
      armTime: 0.35, // cannot hit its owner the instant it leaves
    });
    return 'shell';
  }
  if (item === 'trap') {
    world.traps.push({
      x: kart.x - Math.cos(kart.angle) * 34,
      y: kart.y - Math.sin(kart.angle) * 34,
      owner: kart,
      life: 25,
      armTime: 0.6,
    });
    return 'trap';
  }
  return null;
}

function hitKart(kart, events) {
  if (kart.shieldTime > 0) {
    kart.shieldTime = 0;
    kart.invulnerable = Math.max(kart.invulnerable, 1.2);
    events.push({ type: 'shield-block', kart });
    return;
  }
  if (spinOut(kart)) events.push({ type: 'spin', kart });
}

// Advance shells and traps; returns hit events for sound and particles.
export function stepItems(world, karts, dt) {
  const events = [];
  for (const shell of world.shells) {
    shell.life -= dt;
    shell.armTime -= dt;
    // Gentle homing toward the nearest kart ahead of the shell.
    let target = null;
    let best = 460;
    for (const kart of karts) {
      if (kart === shell.owner || kart.finished) continue;
      const d = Math.hypot(kart.x - shell.x, kart.y - shell.y);
      const ahead = Math.cos(shell.angle) * (kart.x - shell.x) + Math.sin(shell.angle) * (kart.y - shell.y);
      if (d < best && ahead > 0) { best = d; target = kart; }
    }
    if (target) {
      const want = Math.atan2(target.y - shell.y, target.x - shell.x);
      const turn = wrapAngle(want - shell.angle);
      shell.angle += Math.max(-1.9 * dt, Math.min(1.9 * dt, turn));
    }
    shell.x += Math.cos(shell.angle) * shell.speed * dt;
    shell.y += Math.sin(shell.angle) * shell.speed * dt;
    for (const kart of karts) {
      if (kart.finished) continue;
      if (kart === shell.owner && shell.armTime > 0) continue;
      if (Math.hypot(kart.x - shell.x, kart.y - shell.y) < KART.radius + 13) {
        hitKart(kart, events);
        shell.life = 0;
        break;
      }
    }
  }
  world.shells = world.shells.filter((s) => s.life > 0);

  for (const trap of world.traps) {
    trap.life -= dt;
    trap.armTime -= dt;
    if (trap.armTime > 0) continue;
    for (const kart of karts) {
      if (kart.finished || kart === trap.owner) continue;
      if (Math.hypot(kart.x - trap.x, kart.y - trap.y) < KART.radius + 11) {
        hitKart(kart, events);
        trap.life = 0;
        break;
      }
    }
  }
  world.traps = world.traps.filter((t) => t.life > 0);
  return events;
}
