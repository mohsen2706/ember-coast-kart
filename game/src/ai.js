// Rival drivers. Each AI steers at a point up the racing line, brakes for
// the sharpest curvature ahead according to its nerve, drifts the long
// corners, dodges traps it can see, and fires items when a rival is in
// range. Mild rubber-banding keeps the pack honest without teleporting.

import { KART } from './config.js';
import { curveAhead, racingPoint, wrapAngle } from './track.js';
import { speedOf } from './physics.js';

export function makeDriver(kart) {
  return {
    kart,
    lane: kart.racer.lane,
    laneTimer: 2 + Math.random() * 3,
    itemTimer: 1.5 + Math.random() * 3,
    stuckTimer: 0,
  };
}

export function driveAI(driver, race, dt) {
  const kart = driver.kart;
  const input = { throttle: 1, steer: 0, drift: false };
  if (kart.finished || kart.spinTime > 0) {
    input.throttle = kart.finished ? 0.55 : 0;
    return input;
  }

  // Wander between lanes so the pack does not run on rails.
  driver.laneTimer -= dt;
  if (driver.laneTimer <= 0) {
    driver.laneTimer = 2.5 + Math.random() * 3.5;
    driver.lane = kart.racer.lane + (Math.random() * 56 - 28);
  }

  // Swerve around a trap sitting on the line ahead.
  let lane = driver.lane;
  for (const trap of race.world.traps) {
    const dx = trap.x - kart.x;
    const dy = trap.y - kart.y;
    const ahead = Math.cos(kart.angle) * dx + Math.sin(kart.angle) * dy;
    const side = -Math.sin(kart.angle) * dx + Math.cos(kart.angle) * dy;
    if (ahead > 30 && ahead < 190 && Math.abs(side) < 46) {
      lane += side > 0 ? -58 : 58;
    }
  }

  const lookahead = 120 + speedOf(kart) * 0.55;
  const target = racingPoint(kart.sampleIndex, lookahead, lane);
  const want = Math.atan2(target.y - kart.y, target.x - kart.x);
  const err = wrapAngle(want - kart.angle);
  input.steer = Math.max(-1, Math.min(1, err * 2.4));

  // Corner speed from curvature: brave drivers carry more of it.
  const curve = curveAhead(kart.sampleIndex, 330);
  const cornerSpeed = KART.maxSpeed * (1.04 - Math.min(0.62, curve * (1.15 - kart.racer.nerve * 0.45)));
  const speed = speedOf(kart);
  if (speed > cornerSpeed + 26) input.throttle = -0.7;
  else if (speed > cornerSpeed) input.throttle = 0.15;

  // Drift the corners worth drifting: sustained bend, decent speed.
  input.drift = curve > 0.34 && speed > 205 && Math.abs(err) > 0.16;

  // Recovery: if we are crawling and pointed the wrong way, reverse out.
  if (speed < 26 && Math.abs(err) > 1.9) {
    driver.stuckTimer += dt;
    if (driver.stuckTimer > 0.5) {
      input.throttle = -1;
      input.steer = -Math.sign(err);
      input.drift = false;
    }
  } else {
    driver.stuckTimer = 0;
  }

  // Items: shells when someone is ahead in range, turbo on straights,
  // shield when a shell is coming, traps when someone is close behind.
  driver.itemTimer -= dt;
  if (kart.item && driver.itemTimer <= 0) {
    const me = race.positions.get(kart) ?? 3;
    let fire = false;
    if (kart.item === 'shell') fire = me > 1 && curve < 0.5;
    else if (kart.item === 'turbo') fire = curve < 0.22;
    else if (kart.item === 'shield') fire = race.world.shells.some((s) => s.owner !== kart);
    else if (kart.item === 'trap') fire = me < race.karts.length;
    if (fire) {
      race.pendingItemUse.push(kart);
      driver.itemTimer = 2 + Math.random() * 3;
    } else {
      driver.itemTimer = 0.4;
    }
  }
  return input;
}

// Top-speed scale with gentle rubber-banding around the player's progress.
export function aiTopSpeedScale(kart, player) {
  const gap = player.progress - kart.progress; // px the AI trails by
  const band = Math.max(-0.035, Math.min(0.045, gap / 26000));
  return kart.racer.skill + band;
}
