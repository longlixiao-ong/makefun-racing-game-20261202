// One car, player or rival: position, heading, velocity, and the arcade
// physics that make it feel like driving — grip on the road, a slide on the
// grass, and a drift when the wheel is turned hard at speed.
import {
  CAR_LENGTH,
  CAR_WIDTH,
  OFFTRACK_DRAG,
  OFFTRACK_GRIP,
  OFFTRACK_TOP_SPEED,
  PLAYER_ACCEL,
  PLAYER_BRAKE,
  PLAYER_DRIFT_GRIP,
  PLAYER_GRIP,
  PLAYER_REVERSE_TOP,
  PLAYER_STEER,
  PLAYER_TOP_SPEED,
  RIVAL_ACCEL,
  RIVAL_TOP_SPEED,
  TRACK_HALF_WIDTH,
} from './config.js';
import { lateralOffset, nearestSample, wrapIndex } from './track.js';

/** A fresh car on the grid slot: `back` behind the line, `side` across it. */
export function createCar(def, track, slot) {
  const sample = wrapIndex(track, Math.round(-slot.back / track.spacing));
  const p = pointOnTrack(track, sample, slot.side);
  return {
    def,
    x: p.x,
    y: p.y,
    heading: p.heading,
    vx: 0,
    vy: 0,
    speed: 0,
    steer: 0,
    sample,
    lateral: slot.side,
    lap: -1, // laps completed: -1 on the grid, 0 after the first crossing
    progress: 0,
    finished: false,
    finishMs: 0,
    offTrack: false,
    drifting: false,
    slip: 0,
    lapTimes: [],
    lapStartMs: 0,
    wrongWay: false,
  };
}

function pointOnTrack(track, sample, side) {
  const s = track.samples[wrapIndex(track, sample)];
  return {
    x: s.x - Math.sin(s.heading) * side,
    y: s.y + Math.cos(s.heading) * side,
    heading: s.heading,
  };
}

/** Forward speed along the car's heading, in world units per second. */
export function forwardSpeed(car) {
  return car.vx * Math.cos(car.heading) + car.vy * Math.sin(car.heading);
}

/**
 * Advance one car one fixed step.
 * `drive` is { throttle: 0..1, brake: 0..1, steer: -1..1 }.
 * `topSpeed` and `accel` differ per car, so rivals and the player feel different.
 */
export function stepCar(car, track, dt, drive, topSpeed, accel) {
  const onRoad = Math.abs(car.lateral) <= TRACK_HALF_WIDTH;
  car.offTrack = !onRoad;

  // Steering: sharper at low speed, gentler flat-out; a stopped car cannot
  // turn — it has to be rolling, which the grass crawl now allows.
  const speedNow = forwardSpeed(car);
  const steerAuthority = Math.min(1, Math.abs(speedNow) / 60);
  const steerRate = PLAYER_STEER * steerAuthority * (speedNow < 0 ? -1 : 1);
  car.steer += (drive.steer - car.steer) * Math.min(1, dt * 10);
  car.heading += car.steer * steerRate * dt * (Math.abs(speedNow) > 1 ? 1 : 0);
  while (car.heading > Math.PI) car.heading -= 2 * Math.PI;
  while (car.heading < -Math.PI) car.heading += 2 * Math.PI;

  // Engine and brakes work along the heading. The grass is slow: it caps
  // speed hard, but never so hard the car beaches — it can always crawl out.
  const fx = Math.cos(car.heading);
  const fy = Math.sin(car.heading);
  let forward = speedNow;
  const effectiveTop = onRoad ? topSpeed : Math.min(topSpeed, OFFTRACK_TOP_SPEED);
  if (drive.throttle > 0 && forward < effectiveTop) {
    forward += accel * drive.throttle * dt * (onRoad ? 1 : 0.55);
  }
  if (drive.brake > 0) {
    if (forward > 1) forward -= PLAYER_BRAKE * drive.brake * dt;
    else forward -= accel * 0.6 * drive.brake * dt; // reverse out of trouble
    if (forward < -PLAYER_REVERSE_TOP) forward = -PLAYER_REVERSE_TOP;
  }
  // Drag: light on the road, heavy on the grass, plus rolling drag always.
  const drag = (onRoad ? 6 : OFFTRACK_DRAG) + Math.abs(forward) * 0.045;
  forward -= Math.sign(forward) * Math.min(Math.abs(forward), drag * dt);
  if (Math.abs(forward) < 0.5 && drive.throttle === 0) forward = 0;

  // Split the velocity into forward and sideways parts; grip eats the
  // sideways part. Hard steering at speed keeps some of it: that is the drift.
  const rx = -fy;
  const ry = fx;
  const sideways = car.vx * rx + car.vy * ry;
  const grip = onRoad
    ? Math.abs(car.steer) > 0.75 && Math.abs(forward) > 170
      ? PLAYER_DRIFT_GRIP
      : PLAYER_GRIP
    : OFFTRACK_GRIP;
  const keptSideways = sideways * Math.exp(-grip * dt);
  car.slip = Math.abs(keptSideways);
  car.drifting = car.slip > 55 && Math.abs(forward) > 120;
  car.vx = fx * forward + rx * keptSideways;
  car.vy = fy * forward + ry * keptSideways;
  car.speed = forward;

  car.x += car.vx * dt;
  car.y += car.vy * dt;

  // Soft walls: past the edge the car is pushed back onto the road and slowed,
  // never stuck — a scrape, not a stop.
  car.sample = nearestSample(track, car.x, car.y, car.sample);
  car.lateral = lateralOffset(track, car.sample, car.x, car.y);
  const limit = TRACK_HALF_WIDTH + CAR_WIDTH * 0.6;
  if (Math.abs(car.lateral) > limit) {
    // Only the part of the velocity that points into the wall is taken away,
    // so the car slides along the wall and keeps its speed, never a dead stop.
    const s = track.samples[car.sample];
    const side = Math.sign(car.lateral);
    const nx = -Math.sin(s.heading) * side;
    const ny = Math.cos(s.heading) * side;
    const outward = car.vx * nx + car.vy * ny;
    if (outward > 0) {
      car.vx -= nx * outward;
      car.vy -= ny * outward;
    }
    const p = pointOnTrack(track, car.sample, side * limit);
    car.x = p.x;
    car.y = p.y;
    car.speed = forwardSpeed(car);
    car.lateral = lateralOffset(track, car.sample, car.x, car.y);
    // A scrape also turns the nose back toward the road, so a car that ran
    // wide can drive along the wall instead of sitting against it.
    let dh = track.samples[car.sample].heading - car.heading;
    while (dh > Math.PI) dh -= 2 * Math.PI;
    while (dh < -Math.PI) dh += 2 * Math.PI;
    car.heading += dh * 0.25;
  }
}

/** Player drive from the input state. */
export function playerDrive(input) {
  return {
    throttle: input.up ? 1 : 0,
    brake: input.down ? 1 : 0,
    steer: (input.left ? -1 : 0) + (input.right ? 1 : 0),
  };
}

/** Rival drive from the AI's target speed and steering. */
export function rivalDrive(ai) {
  return { throttle: ai.throttle, brake: ai.brake, steer: ai.steer };
}

/** Top speed and accel for a car by its definition. */
export function carLimits(car) {
  return car.def.isPlayer
    ? { topSpeed: PLAYER_TOP_SPEED, accel: PLAYER_ACCEL }
    : { topSpeed: RIVAL_TOP_SPEED, accel: RIVAL_ACCEL };
}

/**
 * Push two overlapping cars apart, trading a little speed for it, so the
 * field can lean on each other through a corner without passing through.
 */
export function resolveCarCollision(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  const min = CAR_LENGTH * 0.72;
  if (dist === 0 || dist >= min) return;
  const push = (min - dist) / 2;
  const nx = dx / dist;
  const ny = dy / dist;
  a.x -= nx * push;
  a.y -= ny * push;
  b.x += nx * push;
  b.y += ny * push;
  const damp = 0.92;
  a.vx *= damp;
  a.vy *= damp;
  b.vx *= damp;
  b.vy *= damp;
}

export { CAR_LENGTH, CAR_WIDTH };
