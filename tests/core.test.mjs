// Ember Coast Kart core tests: track geometry, kart physics, drift
// charging, item rolls and shell behaviour — all headless, no browser.

import assert from 'node:assert/strict';
import test from 'node:test';

import { CENTERLINE, TRACK_LENGTH, gridSlot, nearestSample, surfaceAt } from '../game/src/track.js';
import { forwardSpeed, makeKart, speedOf, spinOut, stepKart } from '../game/src/physics.js';
import { makeProjectiles, rollItem, stepItems, useItem } from '../game/src/items.js';
import { KART, RACERS, itemWeights } from '../game/src/config.js';

test('centerline is a closed loop of sane length', () => {
  assert.ok(TRACK_LENGTH > 4500 && TRACK_LENGTH < 9000, `length ${TRACK_LENGTH}`);
  const first = CENTERLINE[0];
  const last = CENTERLINE[CENTERLINE.length - 1];
  assert.ok(Math.hypot(first.x - last.x, first.y - last.y) < 60);
});

test('grid slots sit on asphalt behind the start line', () => {
  for (let slot = 0; slot < 6; slot++) {
    const s = gridSlot(slot);
    assert.equal(surfaceAt(s.x, s.y).kind, 'asphalt', `slot ${slot}`);
  }
});

test('nearest sample with a hint matches the full scan nearby', () => {
  const p = CENTERLINE[400];
  const hinted = nearestSample(p.x + 30, p.y - 20, 395);
  const full = nearestSample(p.x + 30, p.y - 20);
  assert.equal(hinted.index, full.index);
});

test('kart accelerates, turns and brakes', () => {
  const kart = makeKart(RACERS[0], gridSlot(0));
  for (let i = 0; i < 240; i++) stepKart(kart, { throttle: 1, steer: 0, drift: false }, 1 / 120);
  assert.ok(forwardSpeed(kart) > 240, `speed ${forwardSpeed(kart)}`);
  const heading = kart.angle;
  for (let i = 0; i < 60; i++) stepKart(kart, { throttle: 1, steer: 1, drift: false }, 1 / 120);
  assert.ok(Math.abs(kart.angle - heading) > 0.4, 'kart should turn');
  for (let i = 0; i < 240; i++) stepKart(kart, { throttle: -1, steer: 0, drift: false }, 1 / 120);
  assert.ok(speedOf(kart) < 130, `braked to ${speedOf(kart)}`);
});

test('grass caps speed well below asphalt', () => {
  const kart = makeKart(RACERS[0], { x: 1300, y: 1000, angle: 0 }); // infield
  assert.equal(surfaceAt(kart.x, kart.y).kind, 'grass');
  for (let i = 0; i < 600; i++) stepKart(kart, { throttle: 1, steer: 0, drift: false }, 1 / 120);
  assert.ok(speedOf(kart) < KART.grassTopSpeed + 45, `grass speed ${speedOf(kart)}`);
});

test('holding a drift charges and releasing pays a mini-turbo', () => {
  const kart = makeKart(RACERS[0], gridSlot(0));
  kart.vx = Math.cos(kart.angle) * 300;
  kart.vy = Math.sin(kart.angle) * 300;
  for (let i = 0; i < 130; i++) stepKart(kart, { throttle: 1, steer: 1, drift: true }, 1 / 120);
  assert.ok(kart.drifting, 'should be drifting');
  assert.ok(kart.driftCharge >= KART.driftChargeTime, `charge ${kart.driftCharge}`);
  stepKart(kart, { throttle: 1, steer: 0, drift: false }, 1 / 120);
  assert.equal(kart.drifting, false);
  assert.ok(kart.boostTime > 0, 'mini-turbo should fire on release');
});

test('item weights favour comebacks for last place', () => {
  const leader = itemWeights(1, 6);
  const last = itemWeights(6, 6);
  assert.ok(last.turbo > leader.turbo);
  assert.ok(leader.trap > last.trap);
  for (const w of [leader, last]) {
    const total = Object.values(w).reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(total - 1) < 1e-9);
  }
  assert.ok(['turbo', 'shell', 'trap', 'shield'].includes(rollItem(3, 6, () => 0.5)));
});

test('a shell spins its target exactly once and shield blocks it', () => {
  const shooter = makeKart(RACERS[1], { x: 0, y: 0, angle: 0 });
  const target = makeKart(RACERS[2], { x: 220, y: 0, angle: 0 });
  const world = makeProjectiles();
  shooter.item = 'shell';
  assert.equal(useItem(shooter, world), 'shell');
  let events = [];
  for (let i = 0; i < 240 && events.length === 0; i++) {
    events = stepItems(world, [shooter, target], 1 / 120);
  }
  assert.equal(events.length, 1);
  assert.ok(target.spinTime > 0);
  assert.equal(spinOut(target), false, 'invulnerable while spinning');

  const shielded = makeKart(RACERS[3], { x: 220, y: 0, angle: 0 });
  shielded.shieldTime = 5;
  shooter.item = 'shell';
  useItem(shooter, world);
  events = [];
  for (let i = 0; i < 240 && events.length === 0; i++) {
    events = stepItems(world, [shooter, shielded], 1 / 120);
  }
  assert.equal(events[0].type, 'shield-block');
  assert.equal(shielded.spinTime, 0);
});
