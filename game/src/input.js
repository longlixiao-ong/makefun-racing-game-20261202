// Keyboard and mouse: arrows or WASD to drive, Space or click to confirm,
// P to pause, R to race again, M to mute. The same state drives the real
// game and the staged screenshots' autopilot handover.
export function createInput(canvas) {
  const state = {
    up: false,
    down: false,
    left: false,
    right: false,
    confirm: false,
    pause: false,
    restart: false,
    mute: false,
  };
  const pressed = new Set();

  const keyMap = {
    ArrowUp: 'up',
    KeyW: 'up',
    ArrowDown: 'down',
    KeyS: 'down',
    ArrowLeft: 'left',
    KeyA: 'left',
    ArrowRight: 'right',
    KeyD: 'right',
  };

  function onKeyDown(event) {
    const action = keyMap[event.code];
    if (action) {
      state[action] = true;
      event.preventDefault();
      return;
    }
    if (event.code === 'Space' || event.code === 'Enter') {
      if (!pressed.has(event.code)) state.confirm = true;
      pressed.add(event.code);
      event.preventDefault();
    } else if (event.code === 'KeyP' || event.code === 'Escape') {
      if (!pressed.has(event.code)) state.pause = true;
      pressed.add(event.code);
    } else if (event.code === 'KeyR') {
      if (!pressed.has(event.code)) state.restart = true;
      pressed.add(event.code);
    } else if (event.code === 'KeyM') {
      if (!pressed.has(event.code)) state.mute = true;
      pressed.add(event.code);
    }
  }

  function onKeyUp(event) {
    const action = keyMap[event.code];
    if (action) state[action] = false;
    pressed.delete(event.code);
  }

  function onPointerDown() {
    state.confirm = true;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointerdown', onPointerDown);
  return state;
}

/** Take and clear the one-shot actions (confirm, pause, restart, mute). */
export function takeActions(state) {
  const actions = {
    confirm: state.confirm,
    pause: state.pause,
    restart: state.restart,
    mute: state.mute,
  };
  state.confirm = false;
  state.pause = false;
  state.restart = false;
  state.mute = false;
  return actions;
}
