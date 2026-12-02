// Boot and the one loop: input is read every frame, the race advances in
// fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between five screens: title,
// countdown, racing, paused and results.
//
// ?seed=N fixes the scenery. ?shot=start|race|corner|finish (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_TIME_KEY, CAR_DEFS, GRID_SLOTS, STEP } from './config.js';
import { createTrack, pointAt, wrapIndex } from './track.js';
import { carLimits, createCar, playerDrive, resolveCarCollision, rivalDrive, stepCar } from './car.js';
import { createRivalDrivers, driveStep } from './ai.js';
import {
  SCREEN_COUNTDOWN,
  SCREEN_PAUSED,
  SCREEN_RACE,
  SCREEN_RESULTS,
  SCREEN_TITLE,
  createRace,
  formatTime,
  playerCar,
  playerPosition,
  racePositions,
  resetRace,
  speedKmh,
  startCountdown,
  stepRace,
} from './race.js';
import { createInput, takeActions } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : 7;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const track = createTrack();
const renderer = createRenderer(canvas, track, seed);
const audio = createAudio();

/** Place every car on its grid slot, nose to the start line. */
function placeOnGrid(cars) {
  cars.forEach((car, i) => {
    const slot = GRID_SLOTS[i % GRID_SLOTS.length];
    const sample = wrapIndex(track, Math.round(-slot.back / track.spacing));
    const p = pointAt(track, sample, slot.side);
    car.x = p.x;
    car.y = p.y;
    car.heading = p.heading;
    car.vx = 0;
    car.vy = 0;
    car.speed = 0;
    car.steer = 0;
    car.sample = sample;
    car.lateral = slot.side;
    car._prevSample = sample;
    car._skidPrev = undefined;
  });
}

const cars = CAR_DEFS.map((def, i) => createCar(def, track, GRID_SLOTS[i % GRID_SLOTS.length]));
const race = createRace(cars, track);
const drivers = createRivalDrivers(cars);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_TIME_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_TIME_KEY, String(value));
  } catch {
    // Storage can be off: the best time then lasts this visit only.
  }
}

let best = readBest();

function runShot(name) {
  const scene = stageShot(name, race, () => placeOnGrid(cars), drivers);
  let painted = 0;
  function paint() {
    renderer.draw(race, scene.screen, best, STEP);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let accumulator = 0;
  let last = performance.now();
  let lastLight = 3;
  let resultsAnnounced = false;

  function announce(message) {
    status.textContent = message;
  }

  function beginRace() {
    resetRace(race, () => placeOnGrid(cars));
    startCountdown(race);
    screen = SCREEN_COUNTDOWN;
    lastLight = 3;
    resultsAnnounced = false;
    audio.unlock();
    announce('Sunset Sprint. Three, two, one, go!');
  }

  function showResults() {
    screen = SCREEN_RESULTS;
    const player = playerCar(race);
    if (player.finishMs > 0 && (best === 0 || player.finishMs < best)) {
      best = player.finishMs;
      saveBest(best);
    }
    const pos = playerPosition(race);
    audio.fanfare();
    announce(
      `Finished ${pos === 1 ? 'first' : pos === 2 ? 'second' : pos === 3 ? 'third' : `${pos}th`}. ` +
        `Total time ${formatTime(player.finishMs)}.`,
    );
  }

  function handleActions() {
    const actions = takeActions(input);
    if (actions.mute) {
      audio.setMuted(!audio.isMuted());
      announce(audio.isMuted() ? 'Sound off.' : 'Sound on.');
    }
    if (actions.confirm) {
      audio.unlock();
      if (screen === SCREEN_TITLE || screen === SCREEN_RESULTS) beginRace();
    }
    if (actions.restart && (screen === SCREEN_RESULTS || screen === SCREEN_TITLE || screen === SCREEN_PAUSED)) {
      beginRace();
    }
    if (actions.pause) {
      if (screen === SCREEN_RACE) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_RACE;
        announce('Racing.');
      }
    }
  }

  function step() {
    if (screen === SCREEN_COUNTDOWN) {
      const events = stepRace(race, STEP);
      const light = race.countdownLight;
      if (light !== lastLight) {
        lastLight = light;
        audio.countdownBeep(light === 0);
      }
      if (events.includes('go')) {
        screen = SCREEN_RACE;
        audio.countdownBeep(true);
        announce('Go!');
      }
      return;
    }
    if (screen !== SCREEN_RACE) return;

    const progress = cars.map((c) => c.progress);
    const player = playerCar(race);
    for (const driver of drivers) {
      const drive = driveStep(driver, track, progress, STEP);
      const limits = carLimits(driver.car);
      stepCar(driver.car, track, STEP, rivalDrive(drive), limits.topSpeed, limits.accel);
    }
    // After finishing, the player's car cruises on autopilot.
    if (!player.finished) {
      const limits = carLimits(player);
      stepCar(player, track, STEP, playerDrive(input), limits.topSpeed, limits.accel);
    } else {
      const drive = driveStep(player._cruise ?? (player._cruise = { car: player, lineOffset: 0, caution: 0.8, others: cars }), track, progress, STEP);
      const limits = carLimits(player);
      stepCar(player, track, STEP, rivalDrive(drive), limits.topSpeed, limits.accel);
    }
    for (let i = 0; i < cars.length; i += 1) {
      for (let j = i + 1; j < cars.length; j += 1) {
        resolveCarCollision(cars[i], cars[j]);
      }
    }
    for (const car of cars) renderer.recordSkid(car);

    const events = stepRace(
      race,
      STEP,
      (lap) => {
        audio.lapBeep();
        renderer.showBanner(lap + 1 >= 3 ? 'FINAL LAP' : `LAP ${lap + 1}`);
        announce(`Lap ${lap + 1} of 3.`);
      },
      () => {
        announce(`Finished! Total time ${formatTime(player.finishMs)}.`);
      },
    );
    if (race.screen === SCREEN_RESULTS && !resultsAnnounced) {
      resultsAnnounced = true;
      showResults();
    }
    audio.update(speedKmh(player), player.drifting, screen === SCREEN_RACE);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    while (accumulator >= STEP && (screen === SCREEN_COUNTDOWN || screen === SCREEN_RACE)) {
      step();
      accumulator -= STEP;
    }
    if (screen !== SCREEN_COUNTDOWN && screen !== SCREEN_RACE) accumulator = 0;
    renderer.draw(race, screen, best, STEP);
  }

  // Leaving the tab pauses a running race rather than letting rivals drive off.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_RACE) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  // A small read-only handle for play-testing: lap, speed and position.
  window.__raceDebug = () => {
    const player = playerCar(race);
    const ranked = racePositions(race);
    return {
      screen,
      lap: Math.max(1, Math.min(player.lap + 1, 3)),
      speedKmh: speedKmh(player),
      position: ranked.findIndex((c) => c.def.isPlayer) + 1,
      raceMs: Math.round(race.raceMs),
      finished: player.finished,
      sample: player.sample,
      x: Math.round(player.x),
      y: Math.round(player.y),
      heading: Number(player.heading.toFixed(2)),
      tangent: Number(race.track.samples[player.sample].heading.toFixed(2)),
      lateral: Math.round(player.lateral),
      offTrack: player.offTrack,
      input: { up: input.up, down: input.down, left: input.left, right: input.right },
    };
  };

  announce('Sunset Sprint. Press Space or click to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
