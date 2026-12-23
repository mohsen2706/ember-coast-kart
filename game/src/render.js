// Rendering. The static circuit (grass, sand, asphalt, kerbs, shortcut,
// decorations) is painted once into an offscreen canvas at world scale;
// each frame blits the camera window and draws the moving parts — karts
// with drift sparks and boost flames, item boxes, shells, traps — then
// the HUD: position, lap counter, item slot, speed and the minimap.

import { ITEMS, PALETTE, RACE } from './config.js';
import {
  BOOST_PADS, CENTERLINE, ITEM_BOX_SPOTS, ROAD_HALF, SHORTCUT, START_INDEX,
  WORLD, scatterDecorations,
} from './track.js';
import { speedOf } from './physics.js';

const VIEW_W = 1280;
const VIEW_H = 720;

function pathCenterline(ctx, offset = 0) {
  ctx.beginPath();
  CENTERLINE.forEach((p, i) => {
    const x = p.x - p.ty * offset;
    const y = p.y + p.tx * offset;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
}

function paintWorld() {
  const c = document.createElement('canvas');
  c.width = WORLD.width;
  c.height = WORLD.height;
  const ctx = c.getContext('2d');

  // Grass base with mow stripes and speckle.
  ctx.fillStyle = PALETTE.grassA;
  ctx.fillRect(0, 0, WORLD.width, WORLD.height);
  ctx.fillStyle = PALETTE.grassB;
  for (let x = 0; x < WORLD.width; x += 260) ctx.fillRect(x, 0, 130, WORLD.height);
  let seed = 987654;
  const rand = () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  for (let i = 0; i < 5200; i++) {
    ctx.fillStyle = rand() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.05)';
    ctx.fillRect(rand() * WORLD.width, rand() * WORLD.height, 5, 5);
  }

  // A pond in the south-east infield and sand aprons at two corners.
  ctx.fillStyle = PALETTE.waterDeep;
  ctx.beginPath(); ctx.ellipse(1980, 1010, 215, 130, 0.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = PALETTE.water;
  ctx.beginPath(); ctx.ellipse(1980, 1002, 195, 112, 0.4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath(); ctx.ellipse(1910, 965, 70, 22, 0.4, 0, Math.PI * 2); ctx.fill();

  // Sand run-off under the road, then the dirt shortcut.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  pathCenterline(ctx);
  ctx.strokeStyle = PALETTE.sand;
  ctx.lineWidth = ROAD_HALF * 2 + 56;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(SHORTCUT.a.x, SHORTCUT.a.y);
  ctx.lineTo(SHORTCUT.b.x, SHORTCUT.b.y);
  ctx.strokeStyle = PALETTE.dirt;
  ctx.lineWidth = SHORTCUT.halfWidth * 2;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,0.12)';
  ctx.lineWidth = 7;
  for (const off of [-22, 22]) {
    ctx.beginPath();
    const dx = SHORTCUT.b.x - SHORTCUT.a.x;
    const dy = SHORTCUT.b.y - SHORTCUT.a.y;
    const m = Math.hypot(dx, dy);
    ctx.moveTo(SHORTCUT.a.x - (dy / m) * off, SHORTCUT.a.y + (dx / m) * off);
    ctx.lineTo(SHORTCUT.b.x - (dy / m) * off, SHORTCUT.b.y + (dx / m) * off);
    ctx.stroke();
  }

  // Asphalt, edge lines, centre dashes.
  pathCenterline(ctx);
  ctx.strokeStyle = PALETTE.asphalt;
  ctx.lineWidth = ROAD_HALF * 2;
  ctx.stroke();
  for (const off of [ROAD_HALF - 5, -ROAD_HALF + 5]) {
    pathCenterline(ctx, off);
    ctx.strokeStyle = PALETTE.asphaltEdge;
    ctx.lineWidth = 6;
    ctx.stroke();
  }
  ctx.setLineDash([34, 40]);
  pathCenterline(ctx);
  ctx.strokeStyle = 'rgba(255,248,234,0.55)';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.setLineDash([]);

  // Red/white kerbs where the road bends hard.
  CENTERLINE.forEach((p, i) => {
    if (p.curve < 0.3 || i % 3 !== 0) return;
    for (const side of [1, -1]) {
      const x = p.x - p.ty * side * (ROAD_HALF + 9);
      const y = p.y + p.tx * side * (ROAD_HALF + 9);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(p.ty, p.tx));
      ctx.fillStyle = (Math.floor(i / 3) % 2 === 0) ? PALETTE.kerbRed : PALETTE.kerbWhite;
      ctx.fillRect(-13, -9, 26, 18);
      ctx.restore();
    }
  });

  // Start/finish checker band and gantry posts.
  const s = CENTERLINE[START_INDEX];
  const sAng = Math.atan2(s.ty, s.tx);
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(sAng);
  const sq = 21;
  for (let row = 0; row < 2; row++) {
    for (let col = -4; col < 4; col++) {
      ctx.fillStyle = (row + col) % 2 === 0 ? '#26221f' : '#fff8ea';
      ctx.fillRect(row * sq - sq, col * sq, sq, sq);
    }
  }
  ctx.restore();
  for (const side of [1, -1]) {
    const gx = s.x - s.ty * side * (ROAD_HALF + 34);
    const gy = s.y + s.tx * side * (ROAD_HALF + 34);
    ctx.fillStyle = '#8d6e63';
    ctx.beginPath(); ctx.arc(gx, gy, 17, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e4572e';
    ctx.beginPath(); ctx.arc(gx, gy, 11, 0, Math.PI * 2); ctx.fill();
  }

  // Boost pads: amber chevrons pointing up the road.
  for (const pad of BOOST_PADS) {
    ctx.save();
    ctx.translate(pad.x, pad.y);
    ctx.rotate(pad.angle);
    ctx.fillStyle = 'rgba(255,159,28,0.28)';
    ctx.beginPath(); ctx.arc(0, 0, pad.r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ff9f1c';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    for (const dx of [-20, 4]) {
      ctx.beginPath();
      ctx.moveTo(dx, -26);
      ctx.lineTo(dx + 22, 0);
      ctx.lineTo(dx, 26);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Decorations.
  for (const d of scatterDecorations()) paintDecoration(ctx, d);
  return c;
}

function paintDecoration(ctx, d) {
  ctx.save();
  ctx.translate(d.x, d.y);
  ctx.scale(d.scale, d.scale);
  ctx.fillStyle = 'rgba(0,0,0,0.16)';
  ctx.beginPath(); ctx.ellipse(5, 7, 24, 10, 0, 0, Math.PI * 2); ctx.fill();
  if (d.kind === 'tree') {
    ctx.fillStyle = '#7a5230';
    ctx.fillRect(-4, -4, 8, 16);
    const greens = ['#2f7d32', '#388e3c', '#43a047'];
    greens.forEach((g, i) => {
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc((i - 1) * 11, -14 - i * 7, 21 - i * 3, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.beginPath(); ctx.arc(-8, -26, 8, 0, Math.PI * 2); ctx.fill();
  } else if (d.kind === 'rock') {
    ctx.fillStyle = d.tone < 0.5 ? '#9a938c' : '#847c73';
    ctx.beginPath();
    ctx.moveTo(-20, 10); ctx.lineTo(-12, -12); ctx.lineTo(6, -18);
    ctx.lineTo(20, -4); ctx.lineTo(16, 12); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.beginPath();
    ctx.moveTo(-12, -12); ctx.lineTo(6, -18); ctx.lineTo(10, -6); ctx.lineTo(-4, -2);
    ctx.closePath(); ctx.fill();
  } else if (d.kind === 'bush') {
    ctx.fillStyle = '#4c9440';
    for (const [x, y, r] of [[-11, 2, 13], [9, 3, 12], [0, -8, 14]]) {
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = '#ffd60a';
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(-12 + i * 6, -4 + (i % 2) * 7, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Beach umbrella, for the coast in Ember Coast.
    ctx.strokeStyle = '#6d4c41';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, 14); ctx.lineTo(3, -12); ctx.stroke();
    const cols = ['#e4572e', '#fff8ea'];
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = cols[i % 2];
      ctx.beginPath();
      ctx.moveTo(3, -14);
      ctx.arc(3, -14, 27, Math.PI + (i * Math.PI) / 6, Math.PI + ((i + 1) * Math.PI) / 6);
      ctx.closePath(); ctx.fill();
    }
  }
  ctx.restore();
}

let worldCanvas = null;

export function drawKart(ctx, kart, time, isPlayer) {
  const { racer } = kart;
  ctx.save();
  ctx.translate(kart.x, kart.y);
  ctx.rotate(kart.angle + kart.spinAngle);

  // Shadow.
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(3, 6, 27, 17, 0, 0, Math.PI * 2); ctx.fill();

  // Boost flames.
  if (kart.boostTime > 0) {
    const flick = 0.8 + Math.sin(time * 42 + kart.x) * 0.25;
    for (const side of [-9, 9]) {
      const grad = ctx.createLinearGradient(-24, side, -24 - 42 * flick, side);
      grad.addColorStop(0, 'rgba(255,214,64,0.95)');
      grad.addColorStop(0.55, 'rgba(255,127,36,0.8)');
      grad.addColorStop(1, 'rgba(228,87,46,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-22, side - 6);
      ctx.lineTo(-24 - 44 * flick, side);
      ctx.lineTo(-22, side + 6);
      ctx.closePath(); ctx.fill();
    }
  }

  // Wheels (front pair steers).
  ctx.fillStyle = '#26221f';
  for (const [wx, wy, front] of [[15, -17, 1], [15, 17, 1], [-15, -18, 0], [-15, 18, 0]]) {
    ctx.save();
    ctx.translate(wx, wy);
    if (front) ctx.rotate(kart.steer * 0.42);
    ctx.beginPath();
    ctx.roundRect(-8, -5, 16, 10, 3);
    ctx.fill();
    ctx.fillStyle = '#57534e';
    ctx.beginPath(); ctx.arc(0, 0, 3, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#26221f';
    ctx.restore();
  }

  // Body: nose, side pods, seat back, spoiler.
  ctx.fillStyle = racer.dark;
  ctx.beginPath(); ctx.roundRect(-24, -15, 46, 30, 11); ctx.fill();
  ctx.fillStyle = racer.color;
  ctx.beginPath(); ctx.roundRect(-22, -14, 44, 28, 10); ctx.fill();
  ctx.beginPath();
  ctx.moveTo(20, -9); ctx.lineTo(33, -4); ctx.lineTo(33, 4); ctx.lineTo(20, 9);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath(); ctx.roundRect(-18, -12, 26, 6, 3); ctx.fill();
  ctx.fillStyle = racer.dark;
  ctx.beginPath(); ctx.roundRect(-26, -17, 7, 34, 3); ctx.fill(); // spoiler
  ctx.fillStyle = '#33302e';
  ctx.beginPath(); ctx.roundRect(-13, -10, 17, 20, 6); ctx.fill(); // seat

  // Driver: suit shoulders and a striped helmet.
  ctx.fillStyle = racer.stripe;
  ctx.beginPath(); ctx.arc(-4, 0, 10, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = racer.helmet;
  ctx.beginPath(); ctx.arc(-3, 0, 8.4, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.beginPath(); ctx.arc(-3, 0, 8.4, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = racer.stripe;
  ctx.fillRect(-12, -2.6, 18, 5.2);
  ctx.fillStyle = 'rgba(38,34,31,0.85)';
  ctx.fillRect(2.5, -5, 4.5, 10); // visor
  ctx.restore();

  // Drift sparks at the rear wheels, colour = charge tier.
  if (kart.drifting) {
    const tier = kart.driftCharge >= 1.7 ? '#ffb703' : kart.driftCharge >= 0.85 ? '#4cc9f0' : '#e8e3d8';
    ctx.fillStyle = tier;
    for (let i = 0; i < 7; i++) {
      const a = Math.PI + (Math.sin(time * 31 + i * 2.4) * 0.55);
      const d = 20 + ((time * 160 + i * 13) % 26);
      ctx.beginPath();
      ctx.arc(-16 + Math.cos(a) * d, (i % 2 ? 16 : -16) + Math.sin(a) * d * 0.5, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // Shield bubble and player marker live in screen space of the kart.
  if (kart.shieldTime > 0) {
    ctx.save();
    ctx.translate(kart.x, kart.y);
    ctx.strokeStyle = 'rgba(255,214,10,0.85)';
    ctx.fillStyle = 'rgba(255,214,10,0.14)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(0, 0, 34 + Math.sin(time * 5) * 2, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  if (isPlayer) {
    ctx.save();
    ctx.translate(kart.x, kart.y - 46 + Math.sin(time * 4) * 3);
    ctx.fillStyle = '#fff8ea';
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, 10); ctx.lineTo(-8, -4); ctx.lineTo(8, -4);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
}

function drawItemBox(ctx, box, time) {
  if (box.respawn > 0) return;
  const bob = Math.sin(time * 3 + box.x * 0.05) * 3;
  ctx.save();
  ctx.translate(box.x, box.y + bob);
  ctx.rotate(Math.sin(time * 2 + box.y * 0.04) * 0.16);
  ctx.fillStyle = 'rgba(0,0,0,0.22)';
  ctx.beginPath(); ctx.ellipse(2, 16 - bob, 17, 6, 0, 0, Math.PI * 2); ctx.fill();
  const grad = ctx.createLinearGradient(-16, -16, 16, 16);
  grad.addColorStop(0, '#7bf1d3');
  grad.addColorStop(0.5, '#2ec4b6');
  grad.addColorStop(1, '#1a8a7d');
  ctx.fillStyle = grad;
  ctx.strokeStyle = '#eafffa';
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.roundRect(-16, -16, 32, 32, 7); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 24px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', 0, 1);
  ctx.restore();
}

function drawShell(ctx, shell, time) {
  ctx.save();
  ctx.translate(shell.x, shell.y);
  ctx.rotate(shell.angle);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath(); ctx.ellipse(2, 5, 15, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2ec4b6';
  ctx.beginPath(); ctx.arc(0, 0, 13, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#eafffa';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(0, 0, 8.5, time * 9, time * 9 + Math.PI * 1.5); ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(3, -3, 3.4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawTrap(ctx, trap) {
  ctx.save();
  ctx.translate(trap.x, trap.y);
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath(); ctx.ellipse(2, 5, 15, 7, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#8d6e63';
  for (const [x, y, r] of [[-7, 3, 7], [6, 4, 6], [0, -4, 8]]) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#b09a8c';
  ctx.beginPath(); ctx.arc(-2, -6, 3.4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

export function renderRace(ctx, race, time) {
  if (!worldCanvas) worldCanvas = paintWorld();
  const player = race.player;
  const lookX = player.x + Math.cos(player.angle) * 90;
  const lookY = player.y + Math.sin(player.angle) * 90;
  const camX = Math.max(0, Math.min(WORLD.width - VIEW_W, lookX - VIEW_W / 2));
  const camY = Math.max(0, Math.min(WORLD.height - VIEW_H, lookY - VIEW_H / 2));
  const shake = player.offroadShake > 0 ? (Math.random() - 0.5) * 5 * player.offroadShake : 0;

  ctx.save();
  ctx.translate(-camX + shake, -camY + shake * 0.6);
  ctx.drawImage(worldCanvas, 0, 0);
  for (const box of ITEM_BOX_SPOTS) drawItemBox(ctx, box, time);
  for (const trap of race.world.traps) drawTrap(ctx, trap);
  const sorted = [...race.karts].sort((a, b) => a.y - b.y);
  for (const kart of sorted) drawKart(ctx, kart, time, kart === player);
  for (const shell of race.world.shells) drawShell(ctx, shell, time);
  // Name tags help the grid and pack read at a glance.
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (const kart of race.karts) {
    if (kart === player) continue;
    ctx.fillStyle = 'rgba(38,34,31,0.55)';
    const w = ctx.measureText(kart.racer.name).width + 12;
    ctx.beginPath(); ctx.roundRect(kart.x - w / 2, kart.y - 52, w, 20, 9); ctx.fill();
    ctx.fillStyle = '#fff8ea';
    ctx.fillText(kart.racer.name, kart.x, kart.y - 37);
  }
  ctx.restore();

  drawHud(ctx, race, time);
}

function ordinal(n) {
  return ['1st', '2nd', '3rd', '4th', '5th', '6th'][n - 1] ?? `${n}th`;
}

function formatTime(sec) {
  if (!isFinite(sec)) return '--:--.-';
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

function panel(ctx, x, y, w, h) {
  ctx.fillStyle = 'rgba(38,34,31,0.62)';
  ctx.strokeStyle = 'rgba(255,248,234,0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 14); ctx.fill(); ctx.stroke();
}

function drawHud(ctx, race, time) {
  const player = race.player;
  const position = race.positions.get(player) ?? 1;
  ctx.textBaseline = 'alphabetic';

  // Position + lap, top left.
  panel(ctx, 18, 16, 196, 96);
  ctx.fillStyle = '#ffd60a';
  ctx.font = '900 52px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(ordinal(position), 34, 72);
  ctx.fillStyle = '#fff8ea';
  ctx.font = 'bold 21px system-ui, sans-serif';
  ctx.fillText(`LAP ${Math.min(player.lap, RACE.laps)}/${RACE.laps}`, 128, 52);
  ctx.font = '600 16px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,248,234,0.8)';
  ctx.fillText(formatTime(race.clock), 128, 78);

  // Item slot, top right.
  panel(ctx, VIEW_W - 118, 16, 100, 100);
  ctx.textAlign = 'center';
  if (player.itemRollTime > 0) {
    const icons = Object.values(ITEMS);
    const icon = icons[Math.floor(time * 14) % icons.length];
    ctx.fillStyle = icon.color;
    ctx.font = '900 46px system-ui, sans-serif';
    ctx.fillText(icon.icon, VIEW_W - 68, 78);
  } else if (player.item) {
    const item = ITEMS[player.item];
    ctx.fillStyle = item.color;
    ctx.font = '900 46px system-ui, sans-serif';
    ctx.fillText(item.icon, VIEW_W - 68, 74);
    ctx.fillStyle = '#fff8ea';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillText(item.label.toUpperCase(), VIEW_W - 68, 100);
  } else {
    ctx.fillStyle = 'rgba(255,248,234,0.4)';
    ctx.font = '900 40px system-ui, sans-serif';
    ctx.fillText('?', VIEW_W - 68, 78);
  }

  // Speed, bottom right.
  const kmh = Math.round(speedOf(player) * 0.42);
  panel(ctx, VIEW_W - 172, VIEW_H - 92, 154, 74);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#fff8ea';
  ctx.font = '900 40px system-ui, sans-serif';
  ctx.fillText(String(kmh), VIEW_W - 74, VIEW_H - 42);
  ctx.font = 'bold 15px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,248,234,0.75)';
  ctx.fillText('km/h', VIEW_W - 34, VIEW_H - 42);

  drawMinimap(ctx, race);

  // Centre banners: countdown, final lap, finish.
  ctx.textAlign = 'center';
  if (race.state === 'countdown') {
    const n = Math.ceil(race.countdown);
    ctx.font = '900 120px system-ui, sans-serif';
    ctx.lineWidth = 10;
    ctx.strokeStyle = 'rgba(38,34,31,0.75)';
    const label = race.countdown > 0.15 ? String(Math.min(3, n)) : 'GO!';
    ctx.strokeText(label, VIEW_W / 2, VIEW_H / 2 - 60);
    ctx.fillStyle = label === 'GO!' ? '#59c135' : '#ffd60a';
    ctx.fillText(label, VIEW_W / 2, VIEW_H / 2 - 60);
  }
  if (race.banner && race.bannerTime > 0) {
    ctx.font = '900 54px system-ui, sans-serif';
    ctx.lineWidth = 8;
    ctx.strokeStyle = 'rgba(38,34,31,0.75)';
    ctx.strokeText(race.banner, VIEW_W / 2, 150);
    ctx.fillStyle = '#fff8ea';
    ctx.fillText(race.banner, VIEW_W / 2, 150);
  }
  if (race.state === 'finished') drawStandings(ctx, race);
  if (race.state === 'title') drawTitle(ctx, time);
}

function drawMinimap(ctx, race) {
  const w = 252;
  const h = 184;
  const x = 18;
  const y = VIEW_H - h - 18;
  panel(ctx, x, y, w, h);
  const sx = (w - 28) / WORLD.width;
  const sy = (h - 28) / WORLD.height;
  ctx.save();
  ctx.translate(x + 14, y + 14);
  ctx.scale(sx, sy);
  pathCenterline(ctx);
  ctx.strokeStyle = 'rgba(255,248,234,0.85)';
  ctx.lineWidth = 90;
  ctx.lineJoin = 'round';
  ctx.stroke();
  pathCenterline(ctx);
  ctx.strokeStyle = '#4a4a52';
  ctx.lineWidth = 58;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(SHORTCUT.a.x, SHORTCUT.a.y);
  ctx.lineTo(SHORTCUT.b.x, SHORTCUT.b.y);
  ctx.strokeStyle = PALETTE.dirt;
  ctx.lineWidth = 40;
  ctx.stroke();
  for (const kart of race.karts) {
    ctx.fillStyle = kart.racer.color;
    ctx.strokeStyle = kart === race.player ? '#ffffff' : 'rgba(38,34,31,0.7)';
    ctx.lineWidth = kart === race.player ? 26 : 14;
    ctx.beginPath();
    ctx.arc(kart.x, kart.y, kart === race.player ? 62 : 48, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}

function drawTitle(ctx, time) {
  ctx.fillStyle = 'rgba(38,34,31,0.45)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.font = '900 84px system-ui, sans-serif';
  ctx.lineWidth = 12;
  ctx.strokeStyle = 'rgba(38,34,31,0.85)';
  ctx.strokeText('EMBER COAST KART', VIEW_W / 2, 210);
  ctx.fillStyle = '#ffd60a';
  ctx.fillText('EMBER COAST KART', VIEW_W / 2, 210);
  ctx.font = '700 26px system-ui, sans-serif';
  ctx.fillStyle = '#fff8ea';
  ctx.fillText('Three laps · six karts · one dirt shortcut', VIEW_W / 2, 258);
  if (Math.sin(time * 3.2) > -0.25) {
    ctx.font = '900 34px system-ui, sans-serif';
    ctx.fillStyle = '#7bf1d3';
    ctx.fillText('PRESS ENTER TO RACE', VIEW_W / 2, 560);
  }
  ctx.font = '600 20px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255,248,234,0.92)';
  ctx.fillText('Drive  W A S D / arrows      Drift  SHIFT or SPACE      Item  E', VIEW_W / 2, 620);
  ctx.fillText('Hold a drift through a corner, release for a mini-turbo. M mutes.', VIEW_W / 2, 652);
}

function drawStandings(ctx, race) {
  const rows = [...race.karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  panel(ctx, VIEW_W / 2 - 250, 120, 500, 92 + rows.length * 52);
  ctx.textAlign = 'center';
  ctx.font = '900 46px system-ui, sans-serif';
  ctx.fillStyle = '#ffd60a';
  const playerPlace = rows.indexOf(race.player) + 1;
  ctx.fillText(playerPlace === 1 ? 'YOU WIN!' : `FINISHED ${ordinal(playerPlace)}`, VIEW_W / 2, 182);
  rows.forEach((kart, i) => {
    const y = 238 + i * 52;
    ctx.fillStyle = kart.racer.color;
    ctx.beginPath(); ctx.arc(VIEW_W / 2 - 196, y - 9, 13, 0, Math.PI * 2); ctx.fill();
    ctx.textAlign = 'left';
    ctx.font = kart === race.player ? '900 27px system-ui, sans-serif' : '700 25px system-ui, sans-serif';
    ctx.fillStyle = '#fff8ea';
    ctx.fillText(`${i + 1}.  ${kart.racer.name}`, VIEW_W / 2 - 168, y);
    ctx.textAlign = 'right';
    ctx.font = '600 23px system-ui, sans-serif';
    ctx.fillText(kart.finished ? formatTime(kart.finishTime) : 'racing…', VIEW_W / 2 + 205, y);
  });
  ctx.textAlign = 'center';
  ctx.font = '800 24px system-ui, sans-serif';
  ctx.fillStyle = '#7bf1d3';
  ctx.fillText('PRESS R TO RACE AGAIN', VIEW_W / 2, 238 + rows.length * 52 + 6);
}
