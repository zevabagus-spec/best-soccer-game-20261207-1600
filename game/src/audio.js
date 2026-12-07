// audio.js — every sound is synthesized with WebAudio: no audio files, no
// network. The context is created lazily on the first user gesture (browsers
// block audio before that) and every call is guarded, so a headless run or a
// muted tab can never break the game.
export function createAudio() {
  let ctx = null;
  let master = null;
  let muted = false;
  let crowdGain = null;
  let crowdNodes = null;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
    } catch {
      return false;
    }
    return true;
  }

  function tone(freq, seconds, type, volume, when = 0, slideTo = null) {
    if (!ensure() || muted) return;
    try {
      const t0 = ctx.currentTime + when;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t0);
      if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + seconds);
      gain.gain.setValueAtTime(0, t0);
      gain.gain.linearRampToValueAtTime(volume, t0 + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
      osc.connect(gain);
      gain.connect(master);
      osc.start(t0);
      osc.stop(t0 + seconds + 0.05);
    } catch {
      /* sound is decoration; never fail the game for it */
    }
  }

  function noise(seconds, volume, lowpassHz) {
    if (!ensure() || muted) return;
    try {
      const t0 = ctx.currentTime;
      const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = lowpassHz;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(volume, t0);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + seconds);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(master);
      src.start(t0);
    } catch {
      /* decoration only */
    }
  }

  return {
    unlock() {
      ensure();
      if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
    get muted() {
      return muted;
    },
    /** Short boot thump when the ball is kicked. */
    kick(power = 1) {
      tone(150 + 60 * power, 0.09, 'sine', 0.5 * power, 0, 55);
      noise(0.05, 0.12 * power, 900);
    },
    /** A softer tap for a pass. */
    pass() {
      tone(210, 0.06, 'sine', 0.3, 0, 90);
    },
    /** Referee whistle: two blasts, or one long blast for full time. */
    whistle(blasts = 2) {
      for (let i = 0; i < blasts; i += 1) {
        tone(2350, 0.16, 'square', 0.12, i * 0.22);
        tone(2480, 0.16, 'square', 0.08, i * 0.22);
      }
    },
    /** The crowd roars on a goal, then settles into a bed of noise. */
    goalCheer() {
      noise(2.6, 0.5, 1400);
      tone(523, 0.5, 'triangle', 0.1, 0.05);
      tone(659, 0.5, 'triangle', 0.1, 0.12);
      tone(784, 0.7, 'triangle', 0.12, 0.2);
    },
    /** Woodwork: the post rings. */
    post() {
      tone(1180, 0.28, 'triangle', 0.25, 0, 620);
    },
    click() {
      tone(880, 0.05, 'sine', 0.2);
    },
    /** Low crowd bed that swells with excitement; call every frame, cheap. */
    crowd(level) {
      if (!ensure() || muted) return;
      try {
        if (!crowdNodes) {
          const length = ctx.sampleRate;
          const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
          const data = buffer.getChannelData(0);
          for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
          const src = ctx.createBufferSource();
          src.buffer = buffer;
          src.loop = true;
          const filter = ctx.createBiquadFilter();
          filter.type = 'bandpass';
          filter.frequency.value = 500;
          filter.Q.value = 0.6;
          crowdGain = ctx.createGain();
          crowdGain.gain.value = 0.0;
          src.connect(filter);
          filter.connect(crowdGain);
          crowdGain.connect(master);
          src.start();
          crowdNodes = { src };
        }
        const target = 0.015 + 0.05 * Math.max(0, Math.min(1, level));
        crowdGain.gain.setTargetAtTime(target, ctx.currentTime, 0.4);
      } catch {
        /* decoration only */
      }
    },
  };
}
