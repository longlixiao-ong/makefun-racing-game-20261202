// The race itself: the screens (title, countdown, racing, paused, results),
// the lap counting, the positions, and the clock. Physics lives in car.js;
// this file only decides what a lap, a position and a finish mean.
import { COUNTDOWN_LIGHT_SECONDS, STEP, TOTAL_LAPS } from './config.js';
import { forwardSpeed } from './car.js';
import { forwardSamples } from './track.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_COUNTDOWN = 'countdown';
export const SCREEN_RACE = 'race';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_RESULTS = 'results';

/** A fresh race: cars on the grid, clock at zero, nobody finished. */
export function createRace(cars, track) {
  return {
    cars,
    track,
    screen: SCREEN_TITLE,
    countdown: 0,
    countdownLight: 3,
    raceMs: 0,
    finishedCount: 0,
    bestLapMs: 0,
    playerBestLapMs: 0,
    message: '',
    messageMs: 0,
  };
}

/** Put every car back on the grid and the clock back to zero. */
export function resetRace(race, placeOnGrid) {
  placeOnGrid();
  race.screen = SCREEN_TITLE;
  race.countdown = 0;
  race.countdownLight = 3;
  race.raceMs = 0;
  race.finishedCount = 0;
  race.bestLapMs = 0;
  race.playerBestLapMs = 0;
  race.message = '';
  race.messageMs = 0;
  for (const car of race.cars) {
    car.lap = -1;
    car.progress = 0;
    car.finished = false;
    car.finishMs = 0;
    car.lapTimes = [];
    car.lapStartMs = 0;
    car.wrongWay = false;
  }
}

/** Begin the 3-2-1-GO lights. */
export function startCountdown(race) {
  race.screen = SCREEN_COUNTDOWN;
  race.countdown = COUNTDOWN_LIGHT_SECONDS * 4;
  race.countdownLight = 3;
  race.raceMs = 0;
  for (const car of race.cars) {
    car.lapStartMs = 0;
    car.lapTimes = [];
  }
}

/** Rank cars: finished first by time, then by total progress. */
export function racePositions(race) {
  const ranked = [...race.cars].sort((a, b) => {
    if (a.finished && b.finished) return a.finishMs - b.finishMs;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.progress - a.progress;
  });
  return ranked;
}

/** The player's position, 1-based. */
export function playerPosition(race) {
  const ranked = racePositions(race);
  return ranked.findIndex((car) => car.def.isPlayer) + 1;
}

/** The player car. */
export function playerCar(race) {
  return race.cars.find((car) => car.def.isPlayer);
}

/** Crossed the line this step? A lap counts when the sample index wraps. */
function crossedLine(car, prevSample, track) {
  const wentForward = prevSample > track.count * 0.75 && car.sample < track.count * 0.25;
  const wentBackward = prevSample < track.count * 0.25 && car.sample > track.count * 0.75;
  return wentForward ? 1 : wentBackward ? -1 : 0;
}

/**
 * Advance the race one fixed step. Returns events: 'go' when the lights drop,
 * 'lap' when the player completes a lap, 'finish' when the player finishes.
 */
export function stepRace(race, dt, onLap, onFinish) {
  const events = [];
  if (race.screen === SCREEN_COUNTDOWN) {
    race.countdown -= dt;
    const lights = Math.ceil(race.countdown / COUNTDOWN_LIGHT_SECONDS);
    race.countdownLight = Math.max(0, lights);
    if (race.countdown <= 0) {
      race.screen = SCREEN_RACE;
      events.push('go');
    }
    return events;
  }
  if (race.screen !== SCREEN_RACE) return events;

  race.raceMs += dt * 1000;
  if (race.messageMs > 0) {
    race.messageMs -= dt * 1000;
    if (race.messageMs <= 0) race.message = '';
  }

  for (const car of race.cars) {
    if (car.finished) continue;
    const prevSample = car._prevSample ?? car.sample;
    const crossed = crossedLine(car, prevSample, race.track);
    if (crossed !== 0) {
      const prevLap = car.lap;
      car.lap += crossed;
      if (car.lap < -1) car.lap = -1;
      if (crossed > 0 && prevLap >= 0) {
        // A real lap: the first crossing only starts lap 1.
        const lapMs = race.raceMs - car.lapStartMs;
        car.lapStartMs = race.raceMs;
        car.lapTimes.push(lapMs);
        if (car.def.isPlayer) {
          if (race.playerBestLapMs === 0 || lapMs < race.playerBestLapMs) {
            race.playerBestLapMs = lapMs;
          }
          if (race.bestLapMs === 0 || lapMs < race.bestLapMs) race.bestLapMs = lapMs;
          if (car.lap < TOTAL_LAPS) {
            onLap?.(car.lap);
            events.push('lap');
          }
        }
      }
      if (crossed > 0 && car.lap >= TOTAL_LAPS) {
        car.finished = true;
        car.finishMs = race.raceMs;
        race.finishedCount += 1;
        if (car.def.isPlayer) {
          onFinish?.();
          events.push('finish');
        }
      }
    }
    car._prevSample = car.sample;
    car.progress = car.lap * race.track.count + car.sample;
  }

  // Wrong way: heading against the road while moving.
  const player = playerCar(race);
  if (player && !player.finished) {
    const s = race.track.samples[player.sample];
    const along = Math.cos(player.heading) * Math.cos(s.heading) + Math.sin(player.heading) * Math.sin(s.heading);
    player.wrongWay = along < -0.35 && Math.abs(forwardSpeed(player)) > 40;
    if (player.wrongWay && race.message !== 'WRONG WAY') {
      race.message = 'WRONG WAY';
      race.messageMs = 1500;
    }
  }

  // Everyone home: the results screen.
  if (race.finishedCount >= race.cars.length) {
    race.screen = SCREEN_RESULTS;
  }
  return events;
}

/** Format milliseconds as M:SS.mmm for the clock and lap times. */
export function formatTime(ms) {
  if (!ms || ms <= 0) return '--:--.---';
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const millis = Math.floor(ms % 1000);
  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

/** Speed in km/h, from world units per second. */
export function speedKmh(car) {
  return Math.round(Math.abs(forwardSpeed(car)) * 0.85);
}

export { STEP, TOTAL_LAPS };
