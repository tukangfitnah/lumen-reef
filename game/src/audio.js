// Procedural Web Audio: every sound is synthesised in code (oscillators + a
// noise buffer built once), so the game needs zero audio files and zero
// network. One AudioContext, created on the first user gesture; a master bus
// through a limiter; SFX bus + a quiet adaptive music pulse. Mute is `M`.
export function createAudio() {
  let ctx = null;
  let master = null;
  let sfxBus = null;
  let musicBus = null;
  let noiseBuf = null;
  let muted = false;
  let musicTimer = null;
  let musicStep = 0;
  let intensity = 0; // 0..1, set by the game (wave number)

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') void ctx.resume();
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.9;
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -8;
      limiter.ratio.value = 14;
      limiter.attack.value = 0.002;
      limiter.release.value = 0.12;
      master.connect(limiter);
      limiter.connect(ctx.destination);
      sfxBus = ctx.createGain();
      sfxBus.gain.value = 0.8;
      sfxBus.connect(master);
      musicBus = ctx.createGain();
      musicBus.gain.value = 0.32;
      musicBus.connect(master);
      // 1 s of white noise, reused by every noise-based sound.
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    } catch {
      ctx = null;
      return false;
    }
    return true;
  }

  function tone({ type = 'sine', from = 440, to = null, dur = 0.15, gain = 0.2, when = 0, bus = null }) {
    if (!ctx) return;
    const t0 = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(from, t0);
    if (to !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(bus || sfxBus);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  function noise({ dur = 0.2, gain = 0.25, from = 1200, to = 200, when = 0 }) {
    if (!ctx) return;
    const t0 = ctx.currentTime + when;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(from, t0);
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(sfxBus);
    src.start(t0);
    src.stop(t0 + dur + 0.05);
  }

  // A quiet 8-step bass pulse; the note set darkens as intensity (wave) rises.
  const BASS = [55, 0, 65.4, 0, 49, 0, 58.3, 73.4];
  function startMusic() {
    if (!ctx || musicTimer !== null) return;
    musicTimer = window.setInterval(() => {
      if (muted || !ctx || ctx.state !== 'running') return;
      const note = BASS[musicStep % BASS.length];
      musicStep += 1;
      if (note > 0) {
        tone({ type: 'triangle', from: note, dur: 0.42, gain: 0.16, bus: musicBus });
        if (intensity > 0.5 && musicStep % 4 === 0) {
          tone({ type: 'sine', from: note * 4, dur: 0.18, gain: 0.05, bus: musicBus });
        }
      }
    }, 240);
  }

  return {
    /** Call on the first gesture (and every gesture until running). */
    unlock() {
      if (ensure()) startMusic();
    },
    setIntensity(v) {
      intensity = Math.max(0, Math.min(1, v));
    },
    isMuted() {
      return muted;
    },
    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.9;
      return muted;
    },
    shoot() {
      if (!ctx || muted) return;
      tone({ type: 'square', from: 880, to: 520, dur: 0.07, gain: 0.07 });
    },
    hit() {
      if (!ctx || muted) return;
      tone({ type: 'sawtooth', from: 220, to: 140, dur: 0.06, gain: 0.1 });
      noise({ dur: 0.06, gain: 0.08, from: 2400, to: 900 });
    },
    explode(big = false) {
      if (!ctx || muted) return;
      noise({ dur: big ? 0.5 : 0.28, gain: big ? 0.4 : 0.25, from: 1600, to: 90 });
      tone({ type: 'sine', from: big ? 110 : 90, to: 32, dur: big ? 0.45 : 0.3, gain: 0.3 });
    },
    pickup() {
      if (!ctx || muted) return;
      tone({ type: 'sine', from: 660, dur: 0.09, gain: 0.14 });
      tone({ type: 'sine', from: 990, dur: 0.12, gain: 0.14, when: 0.07 });
    },
    weapon() {
      if (!ctx || muted) return;
      [523, 659, 784, 1047].forEach((f, i) => tone({ type: 'triangle', from: f, dur: 0.14, gain: 0.16, when: i * 0.06 }));
    },
    bomb() {
      if (!ctx || muted) return;
      noise({ dur: 0.7, gain: 0.4, from: 2200, to: 60 });
      tone({ type: 'sine', from: 140, to: 28, dur: 0.6, gain: 0.4 });
    },
    waveClear() {
      if (!ctx || muted) return;
      [392, 523, 659, 784].forEach((f, i) => tone({ type: 'triangle', from: f, dur: 0.2, gain: 0.16, when: i * 0.08 }));
    },
    hurt() {
      if (!ctx || muted) return;
      tone({ type: 'sawtooth', from: 160, to: 60, dur: 0.3, gain: 0.25 });
      noise({ dur: 0.25, gain: 0.2, from: 900, to: 150 });
    },
    gameOver() {
      if (!ctx || muted) return;
      [392, 330, 262, 196].forEach((f, i) => tone({ type: 'triangle', from: f, dur: 0.35, gain: 0.18, when: i * 0.16 }));
    },
    bossAlarm() {
      if (!ctx || muted) return;
      tone({ type: 'square', from: 220, to: 440, dur: 0.25, gain: 0.12 });
      tone({ type: 'square', from: 220, to: 440, dur: 0.25, gain: 0.12, when: 0.3 });
    },
  };
}
