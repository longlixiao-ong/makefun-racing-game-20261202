// Sunset Sprint: every number that tunes the game lives here, so the rest of the
// code reads like the rules of a race, not a pile of magic constants.
export const STEP = 1 / 60;

export const VIEW_WIDTH = 1280;
export const VIEW_HEIGHT = 720;

// The race: three laps of the Sunset Loop, four cars on the grid.
export const TOTAL_LAPS = 3;
export const CAR_COUNT = 4;

// Track shape: a closed loop, wide enough for side-by-side racing.
export const TRACK_HALF_WIDTH = 56;
export const TRACK_SAMPLES = 1024;

// Car body: a single-seater, 44 long by 22 wide in world units.
export const CAR_LENGTH = 44;
export const CAR_WIDTH = 22;
export const CAR_RADIUS = 17;

// Arcade physics: quick to learn, with a real difference between road and grass.
export const PLAYER_TOP_SPEED = 330;
export const PLAYER_ACCEL = 250;
export const PLAYER_BRAKE = 420;
export const PLAYER_REVERSE_TOP = 110;
export const PLAYER_STEER = 2.5;
export const PLAYER_GRIP = 8.5;
export const PLAYER_DRIFT_GRIP = 3.2;
export const OFFTRACK_DRAG = 60;
export const OFFTRACK_TOP_SPEED = 130;
export const OFFTRACK_GRIP = 4.5;

// Rivals are a touch slower on the straights, so a clean drive wins.
export const RIVAL_TOP_SPEED = 318;
export const RIVAL_ACCEL = 238;

// Rubber-banding keeps the field close for a whole race: a rival far behind
// gains a little, one far ahead loses a little. Never enough to decide it.
export const RUBBER_BAND_MAX = 0.07;

// How far ahead of the car the camera looks, and how tightly it follows.
export const CAMERA_LOOKAHEAD = 90;
export const CAMERA_SMOOTH = 5.0;

// The four cars: the player in sunset orange, rivals in blue, pink and yellow.
export const CAR_DEFS = [
  { name: 'YOU', color: '#ff7a1a', dark: '#c85a00', number: 7, isPlayer: true },
  { name: 'AZURE', color: '#2f7bff', dark: '#1c54c4', number: 12, isPlayer: false },
  { name: 'ROSA', color: '#e83e8c', dark: '#b02a68', number: 23, isPlayer: false },
  { name: 'SOL', color: '#ffd23e', dark: '#c99e12', number: 41, isPlayer: false },
];

// Grid slots: distance behind the start line, and which side of the road.
export const GRID_SLOTS = [
  { back: 70, side: -26 },
  { back: 70, side: 26 },
  { back: 130, side: -26 },
  { back: 130, side: 26 },
];

// Countdown timing, in seconds per light.
export const COUNTDOWN_LIGHT_SECONDS = 0.75;

// localStorage key for the best total race time.
export const BEST_TIME_KEY = 'sunset-sprint-best-ms';
