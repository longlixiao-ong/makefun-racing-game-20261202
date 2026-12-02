// Sound, synthesized live with WebAudio — no audio files, no network. An
// engine hum that follows the revs, a scrape when the tyres slide, a beep for
// each countdown light and a short fanfare at the finish.
export function createAudio() {
  const audio = {
    context: null,
    engineOsc: null,
    engineGain: null,
    skidGain: null,
    muted: false,
    ready: false,
  };

  /** Start the audio graph. Only call from a user gesture. */
  function ensure() {
    if (audio.ready) return true;
    try {
      const Ctx = window.AudioContext ?? window.webkitAudioContext;
      if (!Ctx) return false;
      audio.context = new Ctx();
      audio.engineOsc = audio.context.createOscillator();
      audio.engineOsc.type = 'sawtooth';
      audio.engineOsc.frequency.value = 55;
      const filter = audio.context.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      audio.engineGain = audio.context.createGain();
      audio.engineGain.gain.value = 0;
      audio.engineOsc.connect(filter);
      filter.connect(audio.engineGain);
      audio.engineGain.connect(audio.context.destination);
      audio.engineOsc.start();

      // Skid: looped noise through a band-pass, silent until a slide.
      const length = audio.context.sampleRate;
      const buffer = audio.context.createBuffer(1, length, audio.context.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
      const noise = audio.context.createBufferSource();
      noise.buffer = buffer;
      noise.loop = true;
      const band = audio.context.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = 800;
      audio.skidGain = audio.context.createGain();
      audio.skidGain.gain.value = 0;
      noise.connect(band);
      band.connect(audio.skidGain);
      audio.skidGain.connect(audio.context.destination);
      noise.start();

      audio.ready = true;
      return true;
    } catch {
      return false;
    }
  }

  function beep(frequency, seconds, when = 0) {
    if (!audio.ready || audio.muted) return;
    try {
      const t = audio.context.currentTime + when;
      const osc = audio.context.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = frequency;
      const gain = audio.context.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
      osc.connect(gain);
      gain.connect(audio.context.destination);
      osc.start(t);
      osc.stop(t + seconds + 0.05);
    } catch {
      // Sound is garnish: never let it break the game.
    }
  }

  return {
    /** Call on the first gesture; safe to call again. */
    unlock() {
      if (ensure() && audio.context.state === 'suspended') {
        audio.context.resume().catch(() => {});
      }
    },
    setMuted(muted) {
      audio.muted = muted;
      if (audio.engineGain) audio.engineGain.gain.value = 0;
      if (audio.skidGain) audio.skidGain.gain.value = 0;
    },
    isMuted() {
      return audio.muted;
    },
    /** Engine note and volume follow speed; skid noise follows the slide. */
    update(speedKmh, drifting, racing) {
      if (!audio.ready || audio.muted) return;
      try {
        const rev = 55 + (speedKmh / 280) * 165;
        audio.engineOsc.frequency.setTargetAtTime(rev, audio.context.currentTime, 0.05);
        audio.engineGain.gain.setTargetAtTime(racing ? 0.05 : 0.0, audio.context.currentTime, 0.1);
        audio.skidGain.gain.setTargetAtTime(drifting ? 0.06 : 0.0, audio.context.currentTime, 0.05);
      } catch {
        // Never let sound break the game.
      }
    },
    countdownBeep(isGo) {
      beep(isGo ? 880 : 440, isGo ? 0.5 : 0.18);
    },
    lapBeep() {
      beep(660, 0.12);
      beep(880, 0.2, 0.12);
    },
    fanfare() {
      beep(523, 0.16);
      beep(659, 0.16, 0.16);
      beep(784, 0.16, 0.32);
      beep(1047, 0.4, 0.48);
    },
  };
}
