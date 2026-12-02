// Everything the eye sees: the grass and trees, the asphalt with its curbs
// and checkered start line, the four cars with their numbers, the skid marks
// they leave, and the big readable HUD — lap, speed, position, time — plus the
// title, countdown, pause and results screens. All of it on one canvas.
import {
  CAMERA_LOOKAHEAD,
  CAMERA_SMOOTH,
  CAR_LENGTH,
  CAR_WIDTH,
  TOTAL_LAPS,
  TRACK_HALF_WIDTH,
  VIEW_HEIGHT,
  VIEW_WIDTH,
} from './config.js';
import { createRandom, randomRange } from './random.js';
import { isCornerSample, pointAt, wrapIndex } from './track.js';
import { formatTime, playerPosition, racePositions, speedKmh } from './race.js';
import { forwardSpeed } from './car.js';

const ASPHALT = '#3d4148';
const ASPHALT_EDGE = '#2c2f35';
const GRASS_A = '#5d9b4a';
const GRASS_B = '#548c42';
const LINE_WHITE = '#f5f2e8';

/** Scenery placed once from the seed: grass patches, trees, crowd dots. */
function prepareScenery(track, random) {
  const patches = [];
  for (let i = 0; i < 90; i += 1) {
    patches.push({
      x: randomRange(random, track.bounds.minX - 200, track.bounds.maxX + 200),
      y: randomRange(random, track.bounds.minY - 200, track.bounds.maxY + 200),
      rx: randomRange(random, 60, 220),
      ry: randomRange(random, 40, 140),
      light: random() > 0.5,
    });
  }
  const trees = [];
  let tries = 0;
  while (trees.length < 70 && tries < 600) {
    tries += 1;
    const x = randomRange(random, track.bounds.minX - 150, track.bounds.maxX + 150);
    const y = randomRange(random, track.bounds.minY - 150, track.bounds.maxY + 150);
    let near = Infinity;
    for (let i = 0; i < track.count; i += 24) {
      const s = track.samples[i];
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < near) near = d;
    }
    if (near > TRACK_HALF_WIDTH + 90) {
      trees.push({ x, y, r: randomRange(random, 14, 26), shade: random() });
    }
  }
  // Curb blocks: red-white pairs along the outside of each sharp corner.
  const curbs = [];
  for (let i = 0; i < track.count; i += 1) {
    if (!isCornerSample(track, i)) continue;
    if (i % 2 !== 0) continue;
    const side = Math.sign(track.samples[i].curvature) || 1;
    const a = pointAt(track, i, side * (TRACK_HALF_WIDTH - 2));
    const b = pointAt(track, i + 2, side * (TRACK_HALF_WIDTH - 2));
    curbs.push({
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
      red: Math.floor(i / 4) % 2 === 0,
      side,
    });
  }
  return { patches, trees, curbs };
}

/** A renderer bound to one canvas. */
export function createRenderer(canvas, track, seed) {
  const ctx = canvas.getContext('2d');
  canvas.width = VIEW_WIDTH;
  canvas.height = VIEW_HEIGHT;
  const scenery = prepareScenery(track, createRandom(seed));
  const skidMarks = [];
  const camera = { x: 0, y: 0, zoom: 1 };
  let cameraReady = false;
  let banner = { text: '', ms: 0 };
  let shake = 0;

  function showBanner(text, ms = 1600) {
    banner = { text, ms };
  }

  function drawTrackPath() {
    ctx.beginPath();
    ctx.moveTo(track.samples[0].x, track.samples[0].y);
    for (let i = 1; i < track.count; i += 1) ctx.lineTo(track.samples[i].x, track.samples[i].y);
    ctx.closePath();
  }

  function drawStartLine() {
    const s0 = track.samples[0];
    const nx = -Math.sin(s0.heading);
    const ny = Math.cos(s0.heading);
    const fx = Math.cos(s0.heading);
    const fy = Math.sin(s0.heading);
    const half = TRACK_HALF_WIDTH - 2;
    const cols = 8;
    const rows = 2;
    const cellW = (half * 2) / cols;
    const cellH = 7;
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < cols; c += 1) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#111111' : '#f5f2e8';
        const cx = s0.x + nx * (-half + c * cellW) + fx * (r * cellH - cellH);
        const cy = s0.y + ny * (-half + c * cellW) + fy * (r * cellH - cellH);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(s0.heading);
        ctx.fillRect(0, 0, cellH + 0.5, cellW + 0.5);
        ctx.restore();
      }
    }
  }

  // Cars are drawn in world space: the context is already translated and
  // scaled to the camera, so these are plain world units.
  function drawCar(car, showMarker) {
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.heading);
    // Soft shadow.
    ctx.fillStyle = 'rgba(0,0,0,0.30)';
    ctx.beginPath();
    ctx.ellipse(2, 3, CAR_LENGTH * 0.55, CAR_WIDTH * 0.62, 0, 0, Math.PI * 2);
    ctx.fill();
    // Wheels.
    ctx.fillStyle = '#141414';
    const wl = CAR_LENGTH * 0.32;
    const ww = CAR_WIDTH * 0.62;
    for (const [wx, wy] of [[wl, -ww], [wl, ww], [-wl, -ww], [-wl, ww]]) {
      ctx.fillRect(wx - 7, wy - 4, 14, 8);
    }
    // Body: nose taper, cabin, rear wing.
    ctx.fillStyle = car.def.color;
    ctx.beginPath();
    ctx.moveTo(CAR_LENGTH * 0.52, 0);
    ctx.lineTo(CAR_LENGTH * 0.34, -CAR_WIDTH * 0.5);
    ctx.lineTo(-CAR_LENGTH * 0.42, -CAR_WIDTH * 0.5);
    ctx.lineTo(-CAR_LENGTH * 0.5, -CAR_WIDTH * 0.34);
    ctx.lineTo(-CAR_LENGTH * 0.5, CAR_WIDTH * 0.34);
    ctx.lineTo(-CAR_LENGTH * 0.42, CAR_WIDTH * 0.5);
    ctx.lineTo(CAR_LENGTH * 0.34, CAR_WIDTH * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = car.def.dark;
    ctx.fillRect(-CAR_LENGTH * 0.5, -CAR_WIDTH * 0.34, 5, CAR_WIDTH * 0.68);
    // Cabin and windshield.
    ctx.fillStyle = '#20242c';
    ctx.beginPath();
    ctx.roundRect(-CAR_LENGTH * 0.12, -CAR_WIDTH * 0.3, CAR_LENGTH * 0.3, CAR_WIDTH * 0.6, 4);
    ctx.fill();
    ctx.fillStyle = '#9fd8ff';
    ctx.beginPath();
    ctx.roundRect(CAR_LENGTH * 0.08, -CAR_WIDTH * 0.24, CAR_LENGTH * 0.1, CAR_WIDTH * 0.48, 3);
    ctx.fill();
    // Race number on the roof.
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(-CAR_LENGTH * 0.02, 0, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#111111';
    ctx.font = '900 11px "Arial Black", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(car.def.number), -CAR_LENGTH * 0.02, 0.5);
    ctx.restore();

    // Player marker: a white ring and a YOU tag above the car (hidden on the
    // results screen, where the standings table sits over the track).
    if (car.def.isPlayer && showMarker) {
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(car.x, car.y, CAR_LENGTH * 0.62 + 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 13px Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText('YOU', car.x, car.y - CAR_LENGTH * 0.62 - 8);
    }
  }

  function drawMinimap(race) {
    const w = 190;
    const h = 130;
    const x0 = 18;
    const y0 = VIEW_HEIGHT - h - 16;
    ctx.save();
    ctx.fillStyle = 'rgba(10,14,20,0.72)';
    ctx.beginPath();
    ctx.roundRect(x0, y0, w, h, 10);
    ctx.fill();
    const spanX = track.bounds.maxX - track.bounds.minX;
    const spanY = track.bounds.maxY - track.bounds.minY;
    const scale = Math.min((w - 24) / spanX, (h - 24) / spanY);
    const ox = x0 + (w - spanX * scale) / 2;
    const oy = y0 + (h - spanY * scale) / 2;
    const map = (x, y) => [ox + (x - track.bounds.minX) * scale, oy + (y - track.bounds.minY) * scale];
    ctx.strokeStyle = '#8b93a3';
    ctx.lineWidth = 5;
    ctx.beginPath();
    for (let i = 0; i <= track.count; i += 4) {
      const s = track.samples[i % track.count];
      const [mx, my] = map(s.x, s.y);
      if (i === 0) ctx.moveTo(mx, my);
      else ctx.lineTo(mx, my);
    }
    ctx.closePath();
    ctx.stroke();
    for (const car of race.cars) {
      const [mx, my] = map(car.x, car.y);
      ctx.fillStyle = car.def.color;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(mx, my, car.def.isPlayer ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  function bigText(text, x, y, size, color = '#ffffff', align = 'left') {
    ctx.font = `900 ${size}px "Arial Black", Arial, sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.lineWidth = Math.max(3, size / 8);
    ctx.strokeStyle = 'rgba(0,0,0,0.65)';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  function labelText(text, x, y, size, color = '#ffffff', align = 'left') {
    ctx.font = `700 ${size}px "Trebuchet MS", Verdana, sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.lineWidth = Math.max(2, size / 6);
    ctx.strokeStyle = 'rgba(0,0,0,0.6)';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = color;
    ctx.fillText(text, x, y);
  }

  function drawHud(race, player, dt) {
    const lap = Math.max(1, Math.min(player.lap + 1, TOTAL_LAPS));
    bigText(`LAP ${lap}/${TOTAL_LAPS}`, 24, 62, 44);
    labelText(
      player.lapTimes.length > 0
        ? `LAST ${formatTime(player.lapTimes[player.lapTimes.length - 1])}`
        : 'BEST --:--.---',
      26,
      92,
      17,
      '#ffe9c9',
    );
    if (race.playerBestLapMs > 0) {
      labelText(`BEST ${formatTime(race.playerBestLapMs)}`, 26, 114, 17, '#ffe9c9');
    }
    // Race clock, top centre.
    bigText(formatTime(race.raceMs), VIEW_WIDTH / 2, 62, 40, '#ffffff', 'center');
    // Position, top right.
    const pos = playerPosition(race);
    const posColor = pos === 1 ? '#ffd23e' : '#ffffff';
    bigText(`P${pos}`, VIEW_WIDTH - 96, 62, 44, posColor, 'right');
    labelText(`/ ${race.cars.length}`, VIEW_WIDTH - 88, 62, 22, '#ffffff', 'left');
    labelText(pos === 1 ? 'LEADING' : pos === race.cars.length ? 'LAST' : `${race.cars.length - pos} BEHIND`, VIEW_WIDTH - 24, 92, 16, '#ffe9c9', 'right');

    // Speed, bottom right: the number is the biggest thing on screen.
    const kmh = speedKmh(player);
    bigText(String(kmh), VIEW_WIDTH - 24, VIEW_HEIGHT - 30, 84, '#ffffff', 'right');
    labelText('km/h', VIEW_WIDTH - 24, VIEW_HEIGHT - 92, 18, '#ffe9c9', 'right');
    const barW = 210;
    const barX = VIEW_WIDTH - 24 - barW;
    const barY = VIEW_HEIGHT - 18;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.beginPath();
    ctx.roundRect(barX, barY, barW, 8, 4);
    ctx.fill();
    ctx.fillStyle = kmh > 220 ? '#ff5a3c' : '#ffd23e';
    ctx.beginPath();
    ctx.roundRect(barX, barY, Math.max(8, barW * Math.min(1, kmh / 280)), 8, 4);
    ctx.fill();
    if (player.offTrack) {
      labelText('OFF TRACK', VIEW_WIDTH - 24, VIEW_HEIGHT - 118, 20, '#ff8a5c', 'right');
    }
    drawMinimap(race);
    if (race.message) {
      bigText(race.message, VIEW_WIDTH / 2, 150, 40, '#ff5a3c', 'center');
    }
    if (banner.ms > 0) {
      banner.ms -= dt * 1000;
      const alpha = Math.min(1, banner.ms / 400);
      ctx.save();
      ctx.globalAlpha = alpha;
      bigText(banner.text, VIEW_WIDTH / 2, 210, 46, '#ffd23e', 'center');
      ctx.restore();
    }
  }

  function drawTitle(race, bestMs) {
    ctx.save();
    const grad = ctx.createLinearGradient(0, 0, 0, VIEW_HEIGHT);
    grad.addColorStop(0, 'rgba(20,12,40,0.55)');
    grad.addColorStop(0.6, 'rgba(20,12,40,0.25)');
    grad.addColorStop(1, 'rgba(20,12,40,0.72)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    bigText('SUNSET SPRINT', VIEW_WIDTH / 2, 160, 84, '#ffd23e', 'center');
    labelText('THREE LAPS  •  FOUR CARS  •  ONE SUNSET', VIEW_WIDTH / 2, 202, 22, '#ffffff', 'center');
    labelText('Brake early. Carry speed. Take the inside line.', VIEW_WIDTH / 2, 238, 19, '#ffe9c9', 'center');
    labelText('↑ / W  accelerate      ↓ / S  brake      ← → / A D  steer', VIEW_WIDTH / 2, 470, 20, '#ffffff', 'center');
    labelText('P  pause      R  restart      M  sound on / off', VIEW_WIDTH / 2, 502, 20, '#ffffff', 'center');
    if (bestMs > 0) {
      labelText(`BEST RACE  ${formatTime(bestMs)}`, VIEW_WIDTH / 2, 544, 20, '#ffd23e', 'center');
    }
    const pulse = 0.65 + 0.35 * Math.sin(performance.now() / 350);
    ctx.save();
    ctx.globalAlpha = pulse;
    bigText('PRESS SPACE OR CLICK TO START', VIEW_WIDTH / 2, 620, 30, '#ffffff', 'center');
    ctx.restore();
    ctx.restore();
  }

  function drawCountdown(race) {
    const light = race.countdownLight;
    const cx = VIEW_WIDTH / 2;
    const cy = 300;
    for (let i = 0; i < 3; i += 1) {
      const on = i < light;
      ctx.fillStyle = on ? '#ff3b30' : 'rgba(255,255,255,0.25)';
      ctx.beginPath();
      ctx.arc(cx - 90 + i * 90, 120, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    if (light > 0) {
      bigText(String(light), cx, cy + 40, 150, '#ffffff', 'center');
    } else {
      bigText('GO!', cx, cy + 40, 150, '#7dff6a', 'center');
    }
    labelText('GET READY', cx, cy + 120, 22, '#ffffff', 'center');
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(10,12,20,0.6)';
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    bigText('PAUSED', VIEW_WIDTH / 2, 330, 72, '#ffffff', 'center');
    labelText('Press P to keep racing', VIEW_WIDTH / 2, 380, 22, '#ffe9c9', 'center');
  }

  function drawResults(race, bestMs) {
    ctx.fillStyle = 'rgba(10,12,20,0.68)';
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    const ranked = racePositions(race);
    const player = race.cars.find((c) => c.def.isPlayer);
    const pos = ranked.findIndex((c) => c.def.isPlayer) + 1;
    const title = pos === 1 ? 'YOU WIN!' : pos === 2 ? '2ND PLACE' : pos === 3 ? '3RD PLACE' : `${pos}TH PLACE`;
    bigText(title, VIEW_WIDTH / 2, 130, 64, pos === 1 ? '#ffd23e' : '#ffffff', 'center');
    labelText(`TOTAL  ${formatTime(player.finishMs)}      BEST LAP  ${formatTime(race.playerBestLapMs)}`, VIEW_WIDTH / 2, 172, 22, '#ffe9c9', 'center');
    const panelX = VIEW_WIDTH / 2 - 330;
    const panelY = 210;
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath();
    ctx.roundRect(panelX, panelY, 660, 260, 14);
    ctx.fill();
    ranked.forEach((car, i) => {
      const y = panelY + 52 + i * 52;
      const gap = i === 0 ? '' : `+${formatTime(car.finishMs - ranked[0].finishMs)}`;
      const color = car.def.isPlayer ? '#ffd23e' : '#ffffff';
      ctx.fillStyle = car.def.color;
      ctx.beginPath();
      ctx.arc(panelX + 40, y - 8, 13, 0, Math.PI * 2);
      ctx.fill();
      labelText(`${i + 1}`, panelX + 70, y, 24, color);
      labelText(car.def.name, panelX + 120, y, 24, color);
      labelText(formatTime(car.finishMs), panelX + 330, y, 24, color);
      labelText(gap, panelX + 500, y, 20, '#c9cedb');
    });
    labelText('PRESS R TO RACE AGAIN', VIEW_WIDTH / 2, 530, 26, '#ffffff', 'center');
    if (bestMs > 0) labelText(`BEST RACE  ${formatTime(bestMs)}`, VIEW_WIDTH / 2, 566, 18, '#ffd23e', 'center');
  }

  /** Paint one frame. `screen` picks the overlay; the world always draws. */
  function draw(race, screen, bestMs, dt) {
    const player = race.cars.find((c) => c.def.isPlayer);
    // Camera follows the player with a look-ahead, smoothed — except on the
    // very first frame, where it snaps straight onto the car.
    const targetX = player.x + Math.cos(player.heading) * CAMERA_LOOKAHEAD;
    const targetY = player.y + Math.sin(player.heading) * CAMERA_LOOKAHEAD;
    if (!cameraReady) {
      camera.x = targetX;
      camera.y = targetY;
      cameraReady = true;
    } else {
      const k = Math.min(1, CAMERA_SMOOTH * dt);
      camera.x += (targetX - camera.x) * k;
      camera.y += (targetY - camera.y) * k;
    }
    const viewHeight = 660;
    camera.zoom = VIEW_HEIGHT / viewHeight;
    if (shake > 0) shake = Math.max(0, shake - dt * 2);

    ctx.save();
    ctx.fillStyle = GRASS_A;
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);
    const shX = shake > 0 ? (Math.random() - 0.5) * shake * 8 : 0;
    const shY = shake > 0 ? (Math.random() - 0.5) * shake * 8 : 0;
    ctx.translate(shX, shY);
    ctx.translate(VIEW_WIDTH / 2, VIEW_HEIGHT / 2);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);

    // Grass patches.
    for (const p of scenery.patches) {
      ctx.fillStyle = p.light ? GRASS_B : 'rgba(0,0,0,0.05)';
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, p.rx, p.ry, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Trees.
    for (const t of scenery.trees) {
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.ellipse(t.x + 4, t.y + 5, t.r, t.r * 0.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = t.shade > 0.5 ? '#2f6b2a' : '#3a7d33';
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      ctx.beginPath();
      ctx.arc(t.x - t.r * 0.3, t.y - t.r * 0.3, t.r * 0.45, 0, Math.PI * 2);
      ctx.fill();
    }

    // Asphalt.
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = ASPHALT_EDGE;
    ctx.lineWidth = TRACK_HALF_WIDTH * 2 + 8;
    drawTrackPath();
    ctx.stroke();
    ctx.strokeStyle = ASPHALT;
    ctx.lineWidth = TRACK_HALF_WIDTH * 2;
    drawTrackPath();
    ctx.stroke();
    // Centre dashes.
    ctx.strokeStyle = 'rgba(245,242,232,0.35)';
    ctx.lineWidth = 3;
    ctx.setLineDash([26, 34]);
    drawTrackPath();
    ctx.stroke();
    ctx.setLineDash([]);
    // Edge lines.
    ctx.strokeStyle = LINE_WHITE;
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let i = 0; i < track.count; i += 1) {
      const p = pointAt(track, i, TRACK_HALF_WIDTH - 4);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    for (let i = 0; i < track.count; i += 1) {
      const p = pointAt(track, i, -(TRACK_HALF_WIDTH - 4));
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.stroke();
    // Curbs on the corners.
    for (const c of scenery.curbs) {
      ctx.strokeStyle = c.red ? '#e23b2e' : '#f5f2e8';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(c.x1, c.y1);
      ctx.lineTo(c.x2, c.y2);
      ctx.stroke();
    }
    drawStartLine();

    // Skid marks, fading.
    for (let i = skidMarks.length - 1; i >= 0; i -= 1) {
      const m = skidMarks[i];
      m.age += dt;
      if (m.age > 6) {
        skidMarks.splice(i, 1);
        continue;
      }
      ctx.strokeStyle = `rgba(15,15,18,${0.45 * (1 - m.age / 6)})`;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(m.x1, m.y1);
      ctx.lineTo(m.x2, m.y2);
      ctx.stroke();
    }

    // Cars, furthest first so the leader never hides behind the pack.
    const ordered = [...race.cars].sort((a, b) => a.progress - b.progress);
    for (const car of ordered) drawCar(car, screen !== 'results');
    ctx.restore();

    // Speed lines at high speed: streaks at the screen edges.
    const kmh = speedKmh(player);
    if (screen === 'race' && kmh > 185) {
      const strength = Math.min(1, (kmh - 185) / 70);
      ctx.save();
      ctx.strokeStyle = `rgba(255,255,255,${0.25 * strength})`;
      ctx.lineWidth = 2;
      for (let i = 0; i < 10; i += 1) {
        const angle = (i / 10) * Math.PI * 2 + performance.now() / 900;
        const r1 = 300;
        const r2 = 360 + ((i * 37) % 60);
        const cx = VIEW_WIDTH / 2;
        const cy = VIEW_HEIGHT / 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(angle) * r1, cy + Math.sin(angle) * r1);
        ctx.lineTo(cx + Math.cos(angle) * r2, cy + Math.sin(angle) * r2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Warm sunset vignette.
    const vg = ctx.createRadialGradient(
      VIEW_WIDTH / 2, VIEW_HEIGHT / 2, VIEW_HEIGHT * 0.45,
      VIEW_WIDTH / 2, VIEW_HEIGHT / 2, VIEW_HEIGHT * 0.95,
    );
    vg.addColorStop(0, 'rgba(255,140,60,0)');
    vg.addColorStop(1, 'rgba(255,110,40,0.14)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, VIEW_WIDTH, VIEW_HEIGHT);

    if (screen === 'race' || screen === 'paused') drawHud(race, player, dt);
    if (screen === 'title') drawTitle(race, bestMs);
    else if (screen === 'countdown') drawCountdown(race);
    else if (screen === 'paused') drawPaused();
    else if (screen === 'results') drawResults(race, bestMs);
  }

  /** Record the rear wheels' path while a car slides. */
  function recordSkid(car) {
    if (!car.drifting) return;
    const bx = Math.cos(car.heading);
    const by = Math.sin(car.heading);
    const rx = -by;
    const ry = bx;
    for (const side of [-1, 1]) {
      const wx = car.x - bx * CAR_LENGTH * 0.32 + rx * side * CAR_WIDTH * 0.5;
      const wy = car.y - by * CAR_LENGTH * 0.32 + ry * side * CAR_WIDTH * 0.5;
      const prev = car._skidPrev?.[side + 1];
      if (prev) {
        skidMarks.push({ x1: prev.x, y1: prev.y, x2: wx, y2: wy, age: 0 });
        if (skidMarks.length > 900) skidMarks.splice(0, skidMarks.length - 900);
      }
      car._skidPrev = car._skidPrev ?? {};
      car._skidPrev[side + 1] = { x: wx, y: wy };
    }
  }

  return { draw, recordSkid, showBanner, shakeScreen: () => { shake = 1; } };
}
