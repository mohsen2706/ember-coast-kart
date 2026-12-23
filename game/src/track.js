// The Ember Coast circuit: a closed Catmull-Rom spline through hand-placed
// control points, sampled once into an arc-length table. Everything that
// needs to know "where am I on the lap" — progress, off-road drag, the AI
// racing line, the minimap — reads from these samples.

export const WORLD = { width: 2600, height: 1900 };
export const ROAD_HALF = 86; // half the asphalt width, px

// Control points, clockwise from the start straight. The tight hairpin in
// the north-west (points 9-11) is where the dirt shortcut cuts across.
const CONTROL = [
  [620, 1560], [1080, 1600], [1560, 1560], [1960, 1420], [2180, 1150],
  [2120, 820], [1840, 640], [1500, 700], [1240, 520], [980, 300],
  [640, 300], [430, 520], [560, 820], [420, 1120], [430, 1400],
];

const SAMPLES = 900;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return [
    0.5 * (2 * p1[0] + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * (2 * p1[1] + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

function buildSamples() {
  const pts = [];
  const n = CONTROL.length;
  for (let i = 0; i < SAMPLES; i++) {
    const f = (i / SAMPLES) * n;
    const seg = Math.floor(f) % n;
    const t = f - Math.floor(f);
    const [x, y] = catmullRom(
      CONTROL[(seg + n - 1) % n], CONTROL[seg],
      CONTROL[(seg + 1) % n], CONTROL[(seg + 2) % n], t,
    );
    pts.push({ x, y, s: 0, tx: 0, ty: 0, curve: 0 });
  }
  let length = 0;
  for (let i = 0; i < SAMPLES; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % SAMPLES];
    a.s = length;
    length += Math.hypot(b.x - a.x, b.y - a.y);
  }
  for (let i = 0; i < SAMPLES; i++) {
    const prev = pts[(i + SAMPLES - 1) % SAMPLES];
    const next = pts[(i + 1) % SAMPLES];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const m = Math.hypot(dx, dy) || 1;
    pts[i].tx = dx / m;
    pts[i].ty = dy / m;
  }
  // Curvature: heading change over a short window, smoothed. The AI brakes
  // for it and the renderer paints kerbs where it is high.
  for (let i = 0; i < SAMPLES; i++) {
    const a = pts[(i + SAMPLES - 14) % SAMPLES];
    const b = pts[(i + 14) % SAMPLES];
    const cross = a.tx * b.ty - a.ty * b.tx;
    const dot = a.tx * b.tx + a.ty * b.ty;
    pts[i].curve = Math.abs(Math.atan2(cross, dot));
  }
  return { pts, length };
}

const built = buildSamples();
export const CENTERLINE = built.pts;
export const TRACK_LENGTH = built.length;

// Start/finish sits on the southern straight; the grid forms behind it.
export const START_INDEX = 24;

// The dirt shortcut: a chord across the north-west hairpin. Riding it is
// slower than asphalt but much shorter than the loop it skips.
function sampleAt(fraction) {
  return CENTERLINE[Math.floor(fraction * SAMPLES) % SAMPLES];
}
export const SHORTCUT = {
  a: { ...sampleAt(0.585) },
  b: { ...sampleAt(0.715) },
  halfWidth: 52,
};

// Boost pads: arc-length fractions around the lap, offset across the road.
export const BOOST_PADS = [0.16, 0.335, 0.52, 0.8, 0.94].map((f, i) => {
  const p = sampleAt(f);
  const lane = [0, -34, 30, 0, -28][i];
  return { x: p.x - p.ty * lane, y: p.y + p.tx * lane, angle: Math.atan2(p.ty, p.tx), r: 44 };
});

// Item-box rows: five boxes across the road at three points on the lap.
export const ITEM_BOX_SPOTS = [0.07, 0.44, 0.87].flatMap((f) => {
  const p = sampleAt(f);
  return [-56, -28, 0, 28, 56].map((lane) => ({
    x: p.x - p.ty * lane,
    y: p.y + p.tx * lane,
    r: 20,
    respawn: 0,
  }));
});

// Deterministic scatter for trees, rocks and beach umbrellas, kept off the
// asphalt and off the shortcut so the racing surface stays readable.
function mulberry32(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function scatterDecorations() {
  const rand = mulberry32(20261223);
  const deco = [];
  let guard = 0;
  while (deco.length < 240 && guard++ < 6000) {
    const x = 60 + rand() * (WORLD.width - 120);
    const y = 60 + rand() * (WORLD.height - 120);
    if (distanceToRoad(x, y) < ROAD_HALF + 46) continue;
    if (distanceToSegment(x, y, SHORTCUT.a, SHORTCUT.b) < SHORTCUT.halfWidth + 40) continue;
    const roll = rand();
    deco.push({
      x, y,
      kind: roll < 0.62 ? 'tree' : roll < 0.82 ? 'rock' : roll < 0.93 ? 'bush' : 'umbrella',
      scale: 0.75 + rand() * 0.7,
      tone: rand(),
    });
  }
  return deco;
}

export function distanceToSegment(x, y, a, b) {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (y - a.y) * aby) / (abx * abx + aby * aby)));
  return Math.hypot(x - (a.x + abx * t), y - (a.y + aby * t));
}

// Nearest centerline sample. Karts pass their last index so the search stays
// in a window around it (cheap, and it cannot snap across the infield);
// a full scan happens only when no hint is given.
export function nearestSample(x, y, hint = -1) {
  let best = 0;
  let bestD = Infinity;
  const scan = (i) => {
    const p = CENTERLINE[i];
    const d = (p.x - x) * (p.x - x) + (p.y - y) * (p.y - y);
    if (d < bestD) { bestD = d; best = i; }
  };
  if (hint < 0) {
    for (let i = 0; i < SAMPLES; i++) scan(i);
  } else {
    for (let k = -70; k <= 70; k++) scan((hint + k + SAMPLES) % SAMPLES);
  }
  return { index: best, dist: Math.sqrt(bestD), point: CENTERLINE[best] };
}

export function distanceToRoad(x, y) {
  return nearestSample(x, y).dist;
}

// Which surface is under a point: asphalt, the dirt shortcut, or grass.
export function surfaceAt(x, y, hint = -1) {
  const near = nearestSample(x, y, hint);
  if (near.dist <= ROAD_HALF) return { kind: 'asphalt', ...near };
  if (distanceToSegment(x, y, SHORTCUT.a, SHORTCUT.b) <= SHORTCUT.halfWidth) {
    return { kind: 'dirt', ...near };
  }
  return { kind: 'grass', ...near };
}

// A point on the racing line `ahead` px past a sample index, shifted
// sideways by `lane` px. The AI steers at these.
export function racingPoint(index, ahead, lane = 0) {
  const step = TRACK_LENGTH / SAMPLES;
  const i = ((index + Math.round(ahead / step)) % SAMPLES + SAMPLES) % SAMPLES;
  const p = CENTERLINE[i];
  return { x: p.x - p.ty * lane, y: p.y + p.tx * lane, index: i, curve: p.curve };
}

// Sharpest curvature in the next `ahead` px — the AI's braking signal.
export function curveAhead(index, ahead) {
  const step = TRACK_LENGTH / SAMPLES;
  const span = Math.max(1, Math.round(ahead / step));
  let worst = 0;
  for (let k = 0; k <= span; k += 4) {
    worst = Math.max(worst, CENTERLINE[(index + k) % SAMPLES].curve);
  }
  return worst;
}

// Grid slot behind the start line: two columns, staggered rows.
export function gridSlot(slot) {
  const back = 70 + Math.floor(slot / 2) * 78;
  const lane = slot % 2 === 0 ? -38 : 38;
  const p = racingPoint(START_INDEX, -back, lane);
  const start = CENTERLINE[START_INDEX];
  return { x: p.x, y: p.y, angle: Math.atan2(start.ty, start.tx) };
}

export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
