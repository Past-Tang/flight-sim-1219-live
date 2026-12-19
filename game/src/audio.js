// Procedural Web Audio synthesizer: turbine hum, afterburner roar, slipstream wind,
// stall warning beep, missile lock tone, cannon bursts, flare pop, and touchdown chirp.

export function createAudioEngine() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let windGain = null;
  let beepTimer = 0;
  let enabled = false;

  function unlock() {
    if (enabled) return;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 180;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0.0;
      engineOsc.connect(filter);
      filter.connect(engineGain);
      engineGain.connect(ctx.destination);
      engineOsc.start();

      // White-noise buffer for slipstream wind
      const len = ctx.sampleRate * 2;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i += 1) data[i] = Math.random() * 2 - 1;
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      noise.loop = true;
      const wFilter = ctx.createBiquadFilter();
      wFilter.type = 'bandpass';
      wFilter.frequency.value = 640;
      windGain = ctx.createGain();
      windGain.gain.value = 0.0;
      noise.connect(wFilter);
      wFilter.connect(windGain);
      windGain.connect(ctx.destination);
      noise.start();

      enabled = true;
    } catch {
      enabled = false;
    }
  }

  function tone(freq, duration, volume = 0.06, type = 'triangle') {
    if (!enabled || !ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(volume, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + duration);
    } catch {
      // ignore audio failures in restricted headless environments
    }
  }

  function update(ac, combat, active, dt) {
    if (!enabled || !ctx || !engineGain) return;
    const now = ctx.currentTime;
    if (!active) {
      engineGain.gain.setTargetAtTime(0, now, 0.1);
      windGain.gain.setTargetAtTime(0, now, 0.1);
      return;
    }
    const baseFreq = 58 + ac.throttle * 74 + (ac.afterburner ? 26 : 0);
    engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.08);
    engineGain.gain.setTargetAtTime(0.025 + ac.throttle * 0.035 + (ac.afterburner ? 0.025 : 0), now, 0.08);
    windGain.gain.setTargetAtTime(Math.min(0.045, ac.speed / 8500), now, 0.1);

    beepTimer -= dt;
    if (ac.stallWarn && beepTimer <= 0) {
      tone(880, 0.11, 0.055, 'square');
      beepTimer = 0.24;
    } else if (combat.lockProgress >= 0.99 && beepTimer <= 0) {
      tone(1320, 0.09, 0.04, 'sine');
      beepTimer = 0.16;
    } else if (combat.lockProgress > 0.25 && beepTimer <= 0) {
      tone(660, 0.07, 0.03, 'sine');
      beepTimer = 0.34;
    }
  }

  return {
    unlock,
    update,
    playCannon: () => tone(165, 0.055, 0.045, 'sawtooth'),
    playMissile: () => tone(420, 0.28, 0.06, 'sawtooth'),
    playFlare: () => tone(980, 0.12, 0.04, 'triangle'),
    playRing: () => {
      tone(587, 0.14, 0.05, 'triangle');
      setTimeout(() => tone(880, 0.18, 0.05, 'triangle'), 70);
    },
    playExplosion: () => tone(78, 0.42, 0.09, 'sawtooth'),
    playTouchdown: () => tone(1120, 0.22, 0.045, 'sine'),
  };
}
