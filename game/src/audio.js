// Striker's Cup — all sounds are synthesised with WebAudio: no audio files,
// no network. The context is created lazily on the first user gesture.
export function createAudio() {
  let ctx = null;
  let muted = false;
  let noiseBuf = null;

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      // 1 s of white noise, reused by the crowd and the kick thump.
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  }

  function tone(freq, dur, type, gain, slideTo) {
    if (muted) return;
    const c = ensure();
    if (!c) return;
    const t0 = c.currentTime;
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g).connect(c.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function noise(dur, gain, filterFreq, filterType = 'bandpass') {
    if (muted) return;
    const c = ensure();
    if (!c) return;
    const t0 = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const filter = c.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = filterFreq;
    const g = c.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(filter).connect(g).connect(c.destination);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  return {
    unlock() {
      ensure();
    },
    toggleMute() {
      muted = !muted;
      return muted;
    },
    get muted() {
      return muted;
    },
    kick() {
      tone(140, 0.12, 'sine', 0.5, 55);
      noise(0.08, 0.25, 900, 'lowpass');
    },
    pass() {
      tone(220, 0.08, 'sine', 0.3, 140);
    },
    whistle(long = false) {
      // Two peeps; a long one for full-time.
      tone(2350, 0.28, 'square', 0.12);
      setTimeout(() => tone(2350, long ? 0.9 : 0.28, 'square', 0.12), 320);
      if (long) setTimeout(() => tone(2350, 0.9, 'square', 0.12), 1300);
    },
    goal() {
      // Air horn: detuned saws, then a crowd swell.
      tone(220, 1.1, 'sawtooth', 0.22, 220);
      tone(277, 1.1, 'sawtooth', 0.18, 277);
      tone(330, 1.1, 'sawtooth', 0.14, 330);
      noise(2.2, 0.4, 1100);
    },
    save() {
      noise(0.5, 0.3, 1400);
      tone(520, 0.15, 'triangle', 0.2, 380);
    },
    click() {
      tone(660, 0.05, 'square', 0.12);
    },
  };
}
