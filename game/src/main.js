// Ember Coast Kart — race orchestration: input, the fixed-step simulation,
// lap and position tracking, item-box and boost-pad pickups, and the pose
// hooks (?pose=grid|race|item|finish) the screenshots are taken with.

import { KART, RACE, RACERS } from './config.js';
import {
  BOOST_PADS, CENTERLINE, ITEM_BOX_SPOTS, START_INDEX, TRACK_LENGTH, gridSlot,
} from './track.js';
import { applyBoost, collideKarts, makeKart, speedOf, stepKart } from './physics.js';
import { makeProjectiles, rollItem, stepItems, useItem } from './items.js';
import { aiTopSpeedScale, driveAI, makeDriver } from './ai.js';
import { KartAudio } from './audio.js';
import { renderRace } from './render.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const audio = new KartAudio();
const keys = new Set();
let poseMode = new URLSearchParams(location.search).get('pose');

const race = {
  state: 'title', // title | countdown | racing | finished
  countdown: 0,
  clock: 0,
  karts: [],
  drivers: [],
  player: null,
  world: makeProjectiles(),
  positions: new Map(),
  pendingItemUse: [],
  banner: '',
  bannerTime: 0,
  lastCountBeep: 4,
};

function resetRace() {
  race.karts = RACERS.map((racer, i) => makeKart(racer, gridSlot(i)));
  race.player = race.karts[0];
  race.drivers = race.karts.slice(1).map(makeDriver);
  race.world = makeProjectiles();
  race.clock = 0;
  race.banner = '';
  race.bannerTime = 0;
  for (const box of ITEM_BOX_SPOTS) box.respawn = 0;
  for (const kart of race.karts) {
    kart.sampleIndex = START_INDEX;
    kart.lastArc = CENTERLINE[START_INDEX].s;
    kart.progress = -70 - Math.floor(RACERS.indexOf(kart.racer) / 2) * 78;
  }
  updatePositions();
}

function startCountdown() {
  resetRace();
  race.state = 'countdown';
  race.countdown = RACE.countdownSeconds + 0.6;
  race.lastCountBeep = 4;
  audio.ensure();
}

function updatePositions() {
  const order = [...race.karts].sort((a, b) => b.progress - a.progress);
  order.forEach((kart, i) => race.positions.set(kart, i + 1));
}

// Progress is arc length unwrapped across the start line; crossing it
// forward advances the lap, and the shortcut still counts because the
// nearest-sample window follows the kart through it.
function trackProgress(kart) {
  const arc = CENTERLINE[kart.sampleIndex].s;
  let delta = arc - kart.lastArc;
  if (delta < -TRACK_LENGTH / 2) delta += TRACK_LENGTH;
  if (delta > TRACK_LENGTH / 2) delta -= TRACK_LENGTH;
  kart.progress += delta;
  kart.lastArc = arc;

  const startArc = CENTERLINE[START_INDEX].s;
  const lapDistance = TRACK_LENGTH;
  const lapsDone = Math.floor((kart.progress - (startArc - TRACK_LENGTH)) / lapDistance);
  const newLap = Math.max(1, lapsDone + 1);
  if (newLap > kart.lap && race.state === 'racing') {
    const lapTime = race.clock - kart.lapStart;
    if (kart.lap >= 1 && lapTime > 5) kart.bestLap = Math.min(kart.bestLap, lapTime);
    kart.lapStart = race.clock;
    if (newLap > RACE.laps && !kart.finished) {
      kart.finished = true;
      kart.finishTime = race.clock;
      if (kart === race.player) {
        race.state = 'finished';
        audio.fanfare();
      }
    } else if (kart === race.player) {
      race.banner = newLap === RACE.laps ? 'FINAL LAP!' : `LAP ${newLap}`;
      race.bannerTime = 2.2;
      audio.lap();
    }
  }
  kart.lap = newLap;
}

function playerInput() {
  const has = (...codes) => codes.some((c) => keys.has(c));
  return {
    throttle: has('KeyW', 'ArrowUp') ? 1 : has('KeyS', 'ArrowDown') ? -1 : 0,
    steer: (has('KeyD', 'ArrowRight') ? 1 : 0) - (has('KeyA', 'ArrowLeft') ? 1 : 0),
    drift: has('ShiftLeft', 'ShiftRight', 'Space'),
  };
}

function stepRace(dt) {
  race.bannerTime = Math.max(0, race.bannerTime - dt);

  if (race.state === 'countdown') {
    race.countdown -= dt;
    const n = Math.ceil(race.countdown - 0.6);
    if (n !== race.lastCountBeep && n >= 0) {
      race.lastCountBeep = n;
      audio.countdown(n === 0);
    }
    if (race.countdown <= 0.6) {
      race.state = 'racing';
      race.clock = 0;
      for (const kart of race.karts) kart.lapStart = 0;
    }
    return;
  }
  if (race.state !== 'racing' && race.state !== 'finished') return;

  race.clock += dt;
  race.pendingItemUse = [];

  stepKart(race.player, race.player.finished ? { throttle: 0.5, steer: 0, drift: false } : playerInput(), dt, 1);
  for (const driver of race.drivers) {
    const input = driveAI(driver, race, dt);
    stepKart(driver.kart, input, dt, aiTopSpeedScale(driver.kart, race.player));
  }
  for (let i = 0; i < race.karts.length; i++) {
    for (let j = i + 1; j < race.karts.length; j++) collideKarts(race.karts[i], race.karts[j]);
  }
  for (const kart of race.karts) trackProgress(kart);
  updatePositions();

  // Item boxes: touch to roll, with a short roulette before it lands.
  for (const box of ITEM_BOX_SPOTS) {
    box.respawn = Math.max(0, box.respawn - dt);
    if (box.respawn > 0) continue;
    for (const kart of race.karts) {
      if (kart.item || kart.itemRollTime > 0 || kart.finished) continue;
      if (Math.hypot(kart.x - box.x, kart.y - box.y) < box.r + KART.radius) {
        kart.itemRollTime = 0.85;
        kart.pendingItem = rollItem(race.positions.get(kart) ?? 3, race.karts.length);
        box.respawn = 6;
        if (kart === race.player) audio.pickup();
        break;
      }
    }
  }
  for (const kart of race.karts) {
    if (kart.itemRollTime > 0) {
      kart.itemRollTime -= dt;
      if (kart.itemRollTime <= 0) {
        kart.item = kart.pendingItem;
        kart.pendingItem = null;
      }
    }
  }

  // Boost pads.
  for (const pad of BOOST_PADS) {
    for (const kart of race.karts) {
      if (kart.spinTime > 0) continue;
      if (Math.hypot(kart.x - pad.x, kart.y - pad.y) < pad.r) {
        const wasBoosting = kart.boostTime > 0.2;
        applyBoost(kart, KART.boostPadSpeed, KART.boostPadTime);
        if (kart === race.player && !wasBoosting) audio.boost();
      }
    }
  }

  for (const kart of race.pendingItemUse) fireItem(kart);
  const events = stepItems(race.world, race.karts, dt);
  for (const event of events) {
    if (event.kart === race.player || event.type === 'spin') audio.spin();
    if (event.type === 'shield-block' && event.kart === race.player) audio.shield();
  }

  audio.setEngine(Math.min(1, speedOf(race.player) / 460), race.player.boostTime > 0);
}

function fireItem(kart) {
  const used = useItem(kart, race.world);
  if (!used) return;
  if (kart === race.player) {
    if (used === 'turbo') audio.boost();
    else if (used === 'shell') audio.shellFire();
    else if (used === 'shield') audio.shield();
  }
}

// --- Pose hooks: deterministic scenes for the entry screenshots. --------
function placeAt(kart, fraction, lane, speed) {
  const index = Math.floor(fraction * CENTERLINE.length) % CENTERLINE.length;
  const p = CENTERLINE[index];
  kart.x = p.x - p.ty * lane;
  kart.y = p.y + p.tx * lane;
  kart.angle = Math.atan2(p.ty, p.tx);
  kart.vx = Math.cos(kart.angle) * speed;
  kart.vy = Math.sin(kart.angle) * speed;
  kart.sampleIndex = index;
  kart.lastArc = p.s;
  kart.progress = p.s;
}

function setupPose(pose) {
  resetRace();
  race.state = 'racing';
  race.clock = 47.3;
  const [sol, vex, mira, kip, noor, bram] = race.karts;
  if (pose === 'grid') {
    race.state = 'countdown';
    race.countdown = 2.6;
    race.clock = 0;
  } else if (pose === 'race') {
    // Mid-pack on the eastern sweeper: Sol drifting with a blue charge,
    // rivals around, item boxes ahead.
    placeAt(sol, 0.315, -18, 300);
    placeAt(vex, 0.322, 34, 305);
    placeAt(mira, 0.308, 30, 298);
    placeAt(kip, 0.326, -42, 302);
    placeAt(noor, 0.3, -8, 290);
    placeAt(bram, 0.295, 44, 285);
    sol.drifting = true;
    sol.driftDir = 1;
    sol.driftCharge = 1.0;
    sol.steer = 0.8;
    sol.angle += 0.38;
    sol.lap = 2;
    race.banner = '';
  } else if (pose === 'item') {
    // Sol holding an Ember Turbo, shell already flying at Vex ahead.
    placeAt(sol, 0.862, -24, 315);
    placeAt(vex, 0.878, 18, 300);
    placeAt(mira, 0.852, 36, 295);
    placeAt(kip, 0.845, -40, 288);
    placeAt(noor, 0.838, 6, 282);
    placeAt(bram, 0.83, -30, 276);
    sol.item = 'turbo';
    sol.lap = 2;
    race.world.shells.push({
      x: (sol.x + vex.x) / 2, y: (sol.y + vex.y) / 2,
      angle: sol.angle, speed: 520, owner: sol, life: 4, armTime: 0,
    });
    race.world.traps.push({ x: mira.x - 60, y: mira.y + 30, owner: kip, life: 20, armTime: 0 });
  } else if (pose === 'finish') {
    // Sol crosses the line first, boost flames on, standings about to show.
    placeAt(sol, 0.0285, -10, 430);
    placeAt(vex, 0.021, 30, 330);
    placeAt(mira, 0.017, -38, 322);
    placeAt(kip, 0.013, 12, 315);
    placeAt(noor, 0.009, -20, 305);
    placeAt(bram, 0.005, 40, 298);
    sol.lap = RACE.laps;
    sol.boostTime = 0.8;
    sol.boostSpeed = KART.boostPadSpeed;
    sol.progress += TRACK_LENGTH * (RACE.laps - 1) - 40;
    race.banner = 'FINISH!';
    race.bannerTime = 3;
    race.clock = 118.4;
  }
  updatePositions();
  // Settle one physics tick so surfaces and indices are consistent.
  for (const kart of race.karts) trackProgress(kart);
  updatePositions();
}

window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  audio.ensure();
  if (e.code === 'KeyM') audio.toggleMute();
  if (race.state === 'title' && (e.code === 'Enter' || e.code === 'Space')) startCountdown();
  else if (race.state === 'finished' && e.code === 'KeyR') startCountdown();
  else if (race.state === 'racing' && (e.code === 'KeyE' || e.code === 'Enter')) fireItem(race.player);
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
canvas.addEventListener('pointerdown', () => {
  audio.ensure();
  if (race.state === 'title') startCountdown();
  else if (race.state === 'racing') fireItem(race.player);
});

resetRace();
if (poseMode) setupPose(poseMode);

let last = performance.now();
let accumulator = 0;
const STEP = 1 / 120;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!poseMode) {
    accumulator += dt;
    while (accumulator >= STEP) {
      stepRace(STEP);
      accumulator -= STEP;
    }
  }
  renderRace(ctx, race, now / 1000);
}
requestAnimationFrame(frame);

// Small handle for automated checks and screenshot tooling.
window.__EMBER_KART__ = { race, setupPose, startCountdown };
