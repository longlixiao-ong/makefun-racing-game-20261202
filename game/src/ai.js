// The rival drivers, and the autopilot that drives the player's car for the
// staged screenshots. Both steer at a point ahead on the racing line and pick
// a speed from how sharp the road ahead is: brake early for a hairpin, flat
// out on the straight. Rubber-banding keeps the pack together.
import { RUBBER_BAND_MAX } from './config.js';
import { forwardSamples, maxCurvatureAhead, pointAt, wrapIndex } from './track.js';

/** One driver's memory: its preferred line and how it likes to brake. */
export function createDriver(car, lineOffset, caution) {
  return { car, lineOffset, caution, throttle: 0, brake: 0, steer: 0 };
}

/** Speed a car can carry through a corner of this curvature. */
export function cornerSpeed(curvature) {
  if (curvature < 0.0004) return 330;
  return Math.max(95, Math.min(330, Math.sqrt(430 / curvature)));
}

/**
 * Steer and pedal for one step. `fieldProgress` is every car's total progress,
 * so a driver knows whether it is leading or chasing.
 */
export function driveStep(driver, track, fieldProgress, dt) {
  const car = driver.car;
  const speed = Math.abs(car.speed);
  const lookahead = Math.round(14 + speed * 0.11);
  const targetIndex = wrapIndex(track, car.sample + lookahead);
  const target = pointAt(track, targetIndex, driver.lineOffset);

  // Steer toward the target point, in the car's own frame.
  const dx = target.x - car.x;
  const dy = target.y - car.y;
  const desired = Math.atan2(dy, dx);
  let diff = desired - car.heading;
  while (diff > Math.PI) diff -= 2 * Math.PI;
  while (diff < -Math.PI) diff += 2 * Math.PI;

  // Stuck recovery: crawling and pointed away from the road means the car
  // ran wide into the wall — reverse out, steering the nose back around.
  if (speed < 25 && Math.abs(diff) > 1.9) {
    driver.throttle = 0;
    driver.brake = 1;
    driver.steer = diff > 0 ? -1 : 1;
    return { throttle: driver.throttle, brake: driver.brake, steer: driver.steer };
  }

  driver.steer = Math.max(-1, Math.min(1, diff * 2.4));

  // Target speed from the sharpest corner in the next stretch of road.
  const worst = maxCurvatureAhead(track, car.sample, Math.round(30 + speed * 0.35));
  let targetSpeed = cornerSpeed(worst) * driver.caution;

  // Rubber-band: chase a little faster, lead a little slower, so the field
  // stays close for a whole race without ever deciding it.
  const leader = Math.max(...fieldProgress);
  const gap = leader - car.progress;
  const band = Math.max(-RUBBER_BAND_MAX, Math.min(RUBBER_BAND_MAX, gap * 0.00004));
  targetSpeed *= 1 + band;

  if (speed < targetSpeed - 6) {
    driver.throttle = 1;
    driver.brake = 0;
  } else if (speed > targetSpeed + 10) {
    driver.throttle = 0;
    driver.brake = 1;
  } else {
    driver.throttle = 0.35;
    driver.brake = 0;
  }

  // Do not ram the car ahead: lift off when closing in from behind.
  for (const other of driver.others ?? []) {
    if (other === car) continue;
    const ahead = forwardSamples(track, car.sample, other.sample);
    if (ahead > 0 && ahead < 26) {
      const gapAhead = Math.hypot(other.x - car.x, other.y - car.y);
      if (gapAhead < 70 && other.speed < car.speed) {
        driver.throttle = Math.min(driver.throttle, 0.4);
        driver.brake = 0;
      }
    }
  }
  return { throttle: driver.throttle, brake: driver.brake, steer: driver.steer };
}

/** A driver for each rival, each with its own line and nerve. */
export function createRivalDrivers(cars) {
  const lines = [-24, 8, 26];
  const nerves = [0.97, 1.0, 0.94];
  const drivers = [];
  for (let i = 1; i < cars.length; i += 1) {
    const driver = createDriver(cars[i], lines[i - 1], nerves[i - 1]);
    driver.others = cars;
    drivers.push(driver);
  }
  return drivers;
}

/** The autopilot that drives the player's car in staged screenshots. */
export function createAutopilot(car, cars) {
  const driver = createDriver(car, -6, 0.99);
  driver.others = cars;
  return driver;
}
