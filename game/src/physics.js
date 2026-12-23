// Kart physics: an arcade bicycle model with intentional drifting.
// Holding drift while steering swings the nose, keeps the velocity vector
// honest, and charges a mini-turbo that fires on release. Surfaces cap the
// top speed, so the grass is a real penalty and the dirt shortcut is a
// trade, not a gift.

import { KART } from './config.js';
import { surfaceAt, wrapAngle } from './track.js';

export function makeKart(racer, slot) {
  return {
    racer,
    x: slot.x,
    y: slot.y,
    angle: slot.angle,
    vx: 0,
    vy: 0,
    steer: 0, // smoothed -1..1, also drives the front-wheel art
    drifting: false,
    driftDir: 0,
    driftCharge: 0,
    boostTime: 0,
    boostSpeed: 0,
    spinTime: 0,
    spinAngle: 0,
    invulnerable: 0,
    shieldTime: 0,
    item: null,
    itemRollTime: 0,
    surface: 'asphalt',
    sampleIndex: -1,
    lap: 1,
    progress: 0, // total race distance in px, for positions
    lastArc: null,
    finished: false,
    finishTime: 0,
    lapStart: 0,
    bestLap: Infinity,
    offroadShake: 0,
    wheelSpin: 0,
  };
}

export function speedOf(kart) {
  return Math.hypot(kart.vx, kart.vy);
}

export function forwardSpeed(kart) {
  return kart.vx * Math.cos(kart.angle) + kart.vy * Math.sin(kart.angle);
}

export function applyBoost(kart, speed, time) {
  if (speed >= kart.boostSpeed || kart.boostTime <= 0) kart.boostSpeed = speed;
  kart.boostTime = Math.max(kart.boostTime, time);
}

export function spinOut(kart) {
  if (kart.invulnerable > 0 || kart.shieldTime > 0) return false;
  kart.spinTime = KART.spinTime;
  kart.spinAngle = 0;
  kart.drifting = false;
  kart.driftCharge = 0;
  kart.boostTime = 0;
  kart.invulnerable = KART.spinTime + KART.invulnerableTime;
  return true;
}

// input: { throttle: -1..1, steer: -1..1, drift: bool }
export function stepKart(kart, input, dt, topSpeedScale = 1) {
  const surf = surfaceAt(kart.x, kart.y, kart.sampleIndex);
  kart.surface = surf.kind;
  kart.sampleIndex = surf.index;
  kart.offroadShake = surf.kind === 'grass' && speedOf(kart) > 60 ? 1 : Math.max(0, kart.offroadShake - dt * 4);
  kart.invulnerable = Math.max(0, kart.invulnerable - dt);
  kart.shieldTime = Math.max(0, kart.shieldTime - dt);
  kart.boostTime = Math.max(0, kart.boostTime - dt);
  if (kart.boostTime === 0) kart.boostSpeed = 0;

  if (kart.spinTime > 0) {
    kart.spinTime -= dt;
    kart.spinAngle += dt * Math.PI * 2 / KART.spinTime;
    const damp = Math.exp(-2.4 * dt);
    kart.vx *= damp;
    kart.vy *= damp;
    kart.x += kart.vx * dt;
    kart.y += kart.vy * dt;
    return;
  }
  kart.spinAngle = 0;

  const fwd = forwardSpeed(kart);
  const speed = speedOf(kart);

  // Steering authority grows with speed, then eases off at the top end so
  // full-lock at boost speed does not snap the kart around.
  const authority = Math.min(1, Math.abs(fwd) / 90) * (1 - 0.35 * Math.min(1, speed / 480));
  kart.steer += (input.steer - kart.steer) * Math.min(1, dt * 14);

  const wantDrift = input.drift && Math.abs(input.steer) > 0.25 && fwd > 150 && surf.kind !== 'grass';
  if (wantDrift && !kart.drifting) {
    kart.drifting = true;
    kart.driftDir = Math.sign(input.steer);
    kart.driftCharge = 0;
  }
  if (kart.drifting) {
    if (!input.drift || fwd < 90) {
      // Release: pay out the mini-turbo the charge earned.
      if (kart.driftCharge >= KART.driftChargeTime2) applyBoost(kart, KART.miniTurboSpeed, KART.miniTurboTime2);
      else if (kart.driftCharge >= KART.driftChargeTime) applyBoost(kart, KART.miniTurboSpeed, KART.miniTurboTime);
      kart.drifting = false;
      kart.driftCharge = 0;
    } else {
      kart.driftCharge += dt;
    }
  }

  const turn = KART.turnRate * authority * (kart.drifting ? KART.driftTurnBoost : 1);
  const steerInput = kart.drifting
    ? kart.driftDir * (0.55 + 0.45 * Math.max(0, input.steer * kart.driftDir))
    : kart.steer;
  let headingChange = steerInput * turn * dt * (fwd < 0 ? -1 : 1);
  if (kart.drifting && speed > 40) {
    // Cap the slip angle: the nose may point into the corner, never spin
    // away from the velocity vector entirely.
    const slip = wrapAngle(kart.angle - Math.atan2(kart.vy, kart.vx));
    const maxSlip = 0.68;
    if (slip * kart.driftDir > maxSlip && headingChange * kart.driftDir > 0) {
      headingChange = 0;
    }
  }
  kart.angle = wrapAngle(kart.angle + headingChange);

  // Engine force along the nose, capped by surface and boost state.
  let top = KART.maxSpeed * topSpeedScale;
  if (surf.kind === 'grass') top = Math.min(top, KART.grassTopSpeed);
  if (surf.kind === 'dirt') top = Math.min(top, KART.dirtTopSpeed);
  if (kart.boostTime > 0) top = Math.max(top, kart.boostSpeed);

  const cos = Math.cos(kart.angle);
  const sin = Math.sin(kart.angle);
  if (input.throttle > 0) {
    const room = Math.max(0, 1 - fwd / top);
    // A held drift keeps its pace: the engine works harder sideways-on so
    // charging a mini-turbo never means parking in the corner.
    const driftPush = kart.drifting ? 1.9 : 1;
    const force = KART.accel * input.throttle * (0.35 + 0.65 * room) * driftPush;
    kart.vx += cos * force * dt;
    kart.vy += sin * force * dt;
  } else if (input.throttle < 0) {
    if (fwd > 12) {
      kart.vx -= cos * KART.brake * dt;
      kart.vy -= sin * KART.brake * dt;
    } else if (fwd > -KART.reverseSpeed) {
      kart.vx -= cos * KART.accel * 0.55 * dt;
      kart.vy -= sin * KART.accel * 0.55 * dt;
    }
  }

  // Grip: kill lateral velocity fast on asphalt, slower mid-drift so the
  // kart slides, slowest on grass where it ploughs.
  const latX = -sin;
  const latY = cos;
  const lat = kart.vx * latX + kart.vy * latY;
  const grip = kart.drifting ? 2.1 : surf.kind === 'grass' ? 5.5 : 9.5;
  const latKill = lat * (1 - Math.exp(-grip * dt));
  kart.vx -= latX * latKill;
  kart.vy -= latY * latKill;

  const dragRate = surf.kind === 'grass' ? KART.grassDrag : surf.kind === 'dirt' ? KART.dirtDrag : KART.drag;
  const damp = Math.exp(-dragRate * dt * (input.throttle > 0 ? 0.35 : 1));
  kart.vx *= damp;
  kart.vy *= damp;

  // Hard cap so boosts and downhill rolls cannot run away.
  const sp = speedOf(kart);
  const cap = Math.max(top, 60);
  if (sp > cap && kart.boostTime <= 0) {
    const pull = Math.exp(-2.2 * dt);
    const target = cap + (sp - cap) * pull;
    kart.vx *= target / sp;
    kart.vy *= target / sp;
  }

  kart.x += kart.vx * dt;
  kart.y += kart.vy * dt;
  kart.wheelSpin += (fwd / 11) * dt;
}

// Kart-to-kart contact: soft circle push-apart with a little momentum
// exchange, so rubbing is racing, not a wall.
export function collideKarts(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const min = KART.radius * 2;
  if (dist === 0 || dist >= min) return;
  const nx = dx / dist;
  const ny = dy / dist;
  const push = (min - dist) / 2;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (rel < 0) {
    const impulse = -rel * 0.55;
    a.vx -= nx * impulse;
    a.vy -= ny * impulse;
    b.vx += nx * impulse;
    b.vy += ny * impulse;
  }
}
