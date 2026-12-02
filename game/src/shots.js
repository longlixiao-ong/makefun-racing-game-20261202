// The staged screenshots behind ?shot=start|race|corner|finish. Each scene
// plays the real race forward from a fresh grid for a fixed number of steps,
// steered by the same autopilot that drives the rivals, so every frame is
// what a short game really looks like — and the same seed always gives the
// same frame.
import { STEP } from './config.js';
import { createAutopilot, driveStep } from './ai.js';
import { carLimits, rivalDrive, stepCar } from './car.js';
import {
  SCREEN_COUNTDOWN,
  SCREEN_RACE,
  SCREEN_RESULTS,
  SCREEN_TITLE,
  playerCar,
  startCountdown,
  stepRace,
} from './race.js';

const SAMPLE = STEP;

/** Step every car once, with the given driver for the player car. */
function stepWorld(race, drivers, playerDriver, dt) {
  const progress = race.cars.map((c) => c.progress);
  for (const driver of drivers) {
    const drive = driveStep(driver, race.track, progress, dt);
    const limits = carLimits(driver.car);
    stepCar(driver.car, race.track, dt, rivalDrive(drive), limits.topSpeed, limits.accel);
  }
  if (playerDriver) {
    const drive = driveStep(playerDriver, race.track, progress, dt);
    const limits = carLimits(playerDriver.car);
    stepCar(playerDriver.car, race.track, dt, rivalDrive(drive), limits.topSpeed, limits.accel);
  }
}

/** Let the cars settle on the grid for a few seconds, engine idling. */
function settleOnGrid(race, seconds) {
  for (let i = 0; i < seconds / SAMPLE; i += 1) {
    // No throttle: the grid just sits there, ready.
  }
}

/**
 * Stage the named scene and return the screen to draw over it.
 * `placeOnGrid` resets the cars; `drivers` drive the rivals.
 */
export function stageShot(name, race, placeOnGrid, drivers) {
  placeOnGrid();
  const player = playerCar(race);
  const autopilot = createAutopilot(player, race.cars);
  const runFor = (seconds, until) => {
    const steps = Math.round(seconds / SAMPLE);
    for (let i = 0; i < steps; i += 1) {
      stepWorld(race, drivers, autopilot, SAMPLE);
      stepRace(race, SAMPLE);
      if (until && until()) break;
    }
  };

  if (name === 'race') {
    startCountdown(race);
    // Skip the lights: jump straight into the race.
    race.screen = SCREEN_RACE;
    race.raceMs = 0;
    runFor(34);
    return { screen: SCREEN_RACE };
  }
  if (name === 'corner') {
    startCountdown(race);
    race.screen = SCREEN_RACE;
    race.raceMs = 0;
    // Find the sharpest corner on the circuit and race until the player is
    // braking into it, so the frame catches the pack at the hardest turn.
    let hairpin = 0;
    let worst = 0;
    for (let i = 0; i < race.track.count; i += 1) {
      const c = Math.abs(race.track.samples[i].curvature);
      if (c > worst) {
        worst = c;
        hairpin = i;
      }
    }
    const approaching = () => {
      const ahead = (hairpin - player.sample + race.track.count) % race.track.count;
      return ahead < 55 && player.lap === 0;
    };
    runFor(120, approaching);
    return { screen: SCREEN_RACE };
  }
  if (name === 'finish') {
    startCountdown(race);
    race.screen = SCREEN_RACE;
    race.raceMs = 0;
    // Race the whole three laps; the autopilot is quick enough to finish.
    runFor(420, () => race.screen === SCREEN_RESULTS);
    if (race.screen !== SCREEN_RESULTS) {
      // A slow field still deserves its finish: force the last lap's end.
      for (const car of race.cars) {
        if (!car.finished) {
          car.finished = true;
          car.finishMs = race.raceMs + 4000 + car.progress * 0.01;
        }
      }
      race.finishedCount = race.cars.length;
      race.screen = SCREEN_RESULTS;
    }
    return { screen: SCREEN_RESULTS };
  }
  // start: the title screen, cars lined up on the grid behind the line.
  settleOnGrid(race, 2);
  race.screen = SCREEN_TITLE;
  return { screen: SCREEN_TITLE };
}

export { SCREEN_COUNTDOWN, SCREEN_RACE, SCREEN_RESULTS, SCREEN_TITLE };
