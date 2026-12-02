// The Sunset Loop: one closed circuit, drawn as a smooth Catmull-Rom spline
// through control points, then resampled to evenly spaced points so a car's
// progress along the track is a single number — its sample index.
//
// The shape, clockwise from the start straight: a long main straight, a fast
// left kink, a top sweeper, a tight right hairpin, a downhill S, and a final
// corner that feeds back onto the straight. Corners reward braking early.
import { TRACK_HALF_WIDTH, TRACK_SAMPLES } from './config.js';

// Control points, in world units. The first point sits mid-way along the
// start straight, so sample 0 is the start/finish line.
const CONTROL_POINTS = [
  [760, 1420],
  [500, 1420],
  [330, 1240],
  [300, 860],
  [420, 540],
  [760, 360],
  [1180, 330],
  [1560, 380],
  [1850, 520],
  [2050, 800],
  [1980, 1120],
  [2140, 1380],
  [1960, 1620],
  [1560, 1680],
  [1240, 1560],
  [1120, 1280],
  [980, 1180],
  [880, 1420],
];

const SUBDIVISIONS = 32;

/** One Catmull-Rom point between p1 and p2, with p0 and p3 as neighbours. */
function catmullRomPoint(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  const x =
    0.5 *
    (2 * p1[0] +
      (-p0[0] + p2[0]) * t +
      (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
      (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
  const y =
    0.5 *
    (2 * p1[1] +
      (-p0[1] + p2[1]) * t +
      (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
      (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
  return [x, y];
}

/** The raw spline, densely sampled but unevenly spaced. */
function sampleSpline() {
  const points = [];
  const n = CONTROL_POINTS.length;
  for (let i = 0; i < n; i += 1) {
    const p0 = CONTROL_POINTS[(i - 1 + n) % n];
    const p1 = CONTROL_POINTS[i];
    const p2 = CONTROL_POINTS[(i + 1) % n];
    const p3 = CONTROL_POINTS[(i + 2) % n];
    for (let k = 0; k < SUBDIVISIONS; k += 1) {
      points.push(catmullRomPoint(p0, p1, p2, p3, k / SUBDIVISIONS));
    }
  }
  return points;
}

/** Resample a polyline to exactly `count` points, evenly spaced by arc length. */
function resampleEvenly(points, count) {
  const lengths = [0];
  let total = 0;
  for (let i = 1; i <= points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i % points.length];
    total += Math.hypot(b[0] - a[0], b[1] - a[1]);
    lengths.push(total);
  }
  const spacing = total / count;
  const out = [];
  let seg = 0;
  for (let i = 0; i < count; i += 1) {
    const target = i * spacing;
    while (seg < lengths.length - 2 && lengths[seg + 1] < target) seg += 1;
    const a = points[seg % points.length];
    const b = points[(seg + 1) % points.length];
    const segLen = lengths[seg + 1] - lengths[seg];
    const t = segLen === 0 ? 0 : (target - lengths[seg]) / segLen;
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return { points: out, length: total };
}

/**
 * Build the track: evenly spaced samples with a heading and a curvature at
 * each one, plus the world bounds for the camera and the scenery.
 */
export function createTrack() {
  const { points, length } = resampleEvenly(sampleSpline(), TRACK_SAMPLES);
  const count = points.length;
  const samples = points.map((point, i) => {
    const next = points[(i + 1) % count];
    const prev = points[(i - 1 + count) % count];
    const heading = Math.atan2(next[1] - prev[1], next[0] - prev[0]);
    return { x: point[0], y: point[1], heading, curvature: 0 };
  });
  // Curvature: how fast the heading turns per world unit, smoothed over a
  // window so one noisy sample never makes a corner look sharper than it is.
  const raw = samples.map((s, i) => {
    const ahead = samples[(i + 8) % count];
    const behind = samples[(i - 8 + count) % count];
    let turn = ahead.heading - behind.heading;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    return turn / (16 * (length / count));
  });
  for (let i = 0; i < count; i += 1) {
    let sum = 0;
    for (let k = -6; k <= 6; k += 1) sum += raw[(i + k + count) % count];
    samples[i].curvature = sum / 13;
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const s of samples) {
    minX = Math.min(minX, s.x);
    minY = Math.min(minY, s.y);
    maxX = Math.max(maxX, s.x);
    maxY = Math.max(maxY, s.y);
  }
  return {
    samples,
    count,
    length,
    spacing: length / count,
    bounds: { minX, minY, maxX, maxY },
  };
}

/** Wrap an index into the sample ring. */
export function wrapIndex(track, index) {
  return ((index % track.count) + track.count) % track.count;
}

/** Distance along the track, in samples, from `from` to `to` going forward. */
export function forwardSamples(track, from, to) {
  return wrapIndex(track, to - from);
}

/**
 * The sample nearest a point. A hint keeps it cheap: search a window around
 * the last known sample, and fall back to a full scan when the point moved
 * further than the window (a reset, or a teleport).
 */
export function nearestSample(track, x, y, hint) {
  const count = track.count;
  const distanceSquared = (i) => {
    const s = track.samples[i];
    const dx = s.x - x;
    const dy = s.y - y;
    return dx * dx + dy * dy;
  };
  let best = hint;
  let bestD = distanceSquared(best);
  const WINDOW = 48;
  for (let k = -WINDOW; k <= WINDOW; k += 1) {
    const i = wrapIndex(track, hint + k);
    const d = distanceSquared(i);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  if (Math.abs(best - hint) >= WINDOW) {
    for (let i = 0; i < count; i += 1) {
      const d = distanceSquared(i);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
  }
  return best;
}

/** Signed sideways distance from the centreline at a sample: + is left. */
export function lateralOffset(track, sampleIndex, x, y) {
  const s = track.samples[sampleIndex];
  const dx = x - s.x;
  const dy = y - s.y;
  return -Math.sin(s.heading) * dx + Math.cos(s.heading) * dy;
}

/** A point on the track at a sample, shifted sideways by `side` units. */
export function pointAt(track, sampleIndex, side) {
  const s = track.samples[wrapIndex(track, sampleIndex)];
  return {
    x: s.x - Math.sin(s.heading) * side,
    y: s.y + Math.cos(s.heading) * side,
    heading: s.heading,
  };
}

/** The sharpest curvature in the next `aheadSamples` samples. */
export function maxCurvatureAhead(track, sampleIndex, aheadSamples) {
  let worst = 0;
  for (let k = 0; k < aheadSamples; k += 1) {
    const c = Math.abs(track.samples[wrapIndex(track, sampleIndex + k)].curvature);
    if (c > worst) worst = c;
  }
  return worst;
}

/** True when the sample sits on a corner sharp enough for red-white curbs. */
export function isCornerSample(track, sampleIndex) {
  return Math.abs(track.samples[sampleIndex].curvature) > 0.0016;
}

export { TRACK_HALF_WIDTH };
