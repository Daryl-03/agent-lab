'use strict';
/* LUMEN — procedural audio engine. WebAudio synthesis only, zero assets. */
const Sound = (() => {
  let ctx = null, master = null, sfxBus = null, musBus = null;
  let muted = false, noiseBuf = null;

  // ---- tiny music sequencer ---------------------------------------------
  // Each track: 32 sixteenth-note steps. Arrays hold MIDI notes (0 = rest).
  const TRACKS = {
    menu: {
      bpm: 80,
      bass: [45,0,0,0, 0,0,0,0, 41,0,0,0, 0,0,0,0, 48,0,0,0, 0,0,0,0, 43,0,0,0, 0,0,0,0],
      lead: [69,0,72,0, 76,0,72,0, 69,0,0,72, 74,0,72,0, 69,0,72,0, 76,0,79,0, 76,0,72,0, 69,0,0,0],
      hat: 0,
    },
    l1: {
      bpm: 104,
      bass: [45,0,45,0, 0,45,0,0, 41,0,41,0, 0,41,0,0, 48,0,48,0, 0,48,0,0, 43,0,43,0, 0,43,0,43],
      lead: [69,72,76,72, 79,0,76,72, 69,72,76,79, 81,0,79,76, 72,76,79,76, 81,0,84,81, 79,76,72,76, 74,0,72,0],
      hat: 2,
    },
    l2: {
      bpm: 92,
      bass: [38,0,38,0, 0,0,38,0, 41,0,41,0, 0,0,41,0, 36,0,36,0, 0,0,36,0, 43,0,43,0, 0,43,0,0],
      lead: [74,0,77,81, 0,77,74,0, 72,0,74,77, 0,74,72,0, 79,0,81,84, 0,81,79,0, 77,74,72,74, 77,0,0,0],
      hat: 0,
    },
    l3: {
      bpm: 122,
      bass: [40,0,40,0, 40,0,40,0, 36,0,36,0, 36,0,36,0, 43,0,43,0, 43,0,43,0, 38,0,38,0, 38,40,42,43],
      lead: [64,67,71,74, 71,67,64,0, 66,69,73,76, 73,69,66,0, 64,67,71,76, 79,0,76,71, 74,71,68,71, 74,76,79,83],
      hat: 2,
    },
    win: {
      bpm: 112,
      bass: [48,0,48,0, 53,0,53,0, 55,0,55,0, 48,0,55,0, 48,0,48,0, 53,0,53,0, 55,0,55,0, 60,0,55,0],
      lead: [72,74,76,77, 79,0,81,0, 84,0,81,79, 76,79,84,0, 72,74,76,77, 79,0,81,0, 84,86,88,0, 84,0,79,0],
      hat: 2,
    },
  };

  let music = null; // { name, step, next, timer }

  function ensure() {
    try {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = new AC();
        master = ctx.createGain();
        master.gain.value = muted ? 0 : 1;
        master.connect(ctx.destination);
        sfxBus = ctx.createGain(); sfxBus.gain.value = 0.5; sfxBus.connect(master);
        musBus = ctx.createGain(); musBus.gain.value = 0.20; musBus.connect(master);
        const len = ctx.sampleRate * 1;
        noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ctx.state === 'suspended') ctx.resume();
      return ctx;
    } catch (e) { return null; }
  }

  const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

  function tone(dest, t, type, f0, f1, dur, vol) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(Math.max(20, f0), t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(dest);
    o.start(t); o.stop(t + dur + 0.05);
  }

  function noise(dest, t, dur, vol, ftype, freq) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = ftype; f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest);
    s.start(t); s.stop(t + dur + 0.05);
  }
  // ---- sound effects -----------------------------------------------------
  const SFX = {
    jump()   { const t = ctx.currentTime; tone(sfxBus, t, 'square', 300, 640, 0.13, 0.16); },
    djump()  { const t = ctx.currentTime; tone(sfxBus, t, 'square', 420, 820, 0.14, 0.15);
               tone(sfxBus, t + 0.04, 'sine', 640, 1100, 0.16, 0.14); },
    land()   { const t = ctx.currentTime; noise(sfxBus, t, 0.07, 0.20, 'lowpass', 420);
               tone(sfxBus, t, 'sine', 150, 80, 0.09, 0.22); },
    dash()   { const t = ctx.currentTime; noise(sfxBus, t, 0.18, 0.20, 'bandpass', 1000);
               tone(sfxBus, t, 'sawtooth', 190, 660, 0.15, 0.12);
               tone(sfxBus, t + 0.02, 'sine', 760, 1500, 0.13, 0.07); },
    gem(streak = 0) { const t = ctx.currentTime; const k = Math.pow(2, Math.min(streak, 7) / 12);
               tone(sfxBus, t, 'sine', 988 * k, 988 * k, 0.09, 0.22);
               tone(sfxBus, t + 0.07, 'sine', 1319 * k, 1319 * k, 0.16, 0.22); },
    heart()  { const t = ctx.currentTime; [392, 523, 659].forEach((f, i) =>
               tone(sfxBus, t + i * 0.07, 'triangle', f, f, 0.22, 0.2)); },
    stomp()  { const t = ctx.currentTime; noise(sfxBus, t, 0.12, 0.3, 'lowpass', 900);
               tone(sfxBus, t, 'square', 280, 70, 0.16, 0.22); },
    hurt()   { const t = ctx.currentTime; tone(sfxBus, t, 'sawtooth', 320, 100, 0.24, 0.22); },
    die()    { const t = ctx.currentTime; [420, 320, 230, 150].forEach((f, i) =>
               tone(sfxBus, t + i * 0.12, 'square', f, f * 0.85, 0.16, 0.18));
               noise(sfxBus, t + 0.4, 0.4, 0.16, 'lowpass', 700); },
    bounce() { const t = ctx.currentTime; tone(sfxBus, t, 'sine', 170, 700, 0.2, 0.26);
               tone(sfxBus, t, 'sine', 340, 1400, 0.18, 0.1); },
    check()  { const t = ctx.currentTime; [523, 659, 784].forEach((f, i) =>
               tone(sfxBus, t + i * 0.06, 'triangle', f, f, 0.3, 0.16)); },
    locked() { const t = ctx.currentTime; tone(sfxBus, t, 'sine', 210, 160, 0.18, 0.18); },
    portal() { const t = ctx.currentTime; [523, 659, 784, 1047].forEach((f, i) => {
               tone(sfxBus, t + i * 0.09, 'triangle', f, f, 0.35, 0.2);
               tone(sfxBus, t + i * 0.09, 'sine', f * 2, f * 2, 0.25, 0.07); });
               noise(sfxBus, t + 0.36, 0.5, 0.1, 'highpass', 5000); },
    click()  { const t = ctx.currentTime; tone(sfxBus, t, 'square', 740, 740, 0.05, 0.1); },
    vent()   { const t = ctx.currentTime; noise(sfxBus, t, 0.3, 0.12, 'bandpass', 1200); },
  };

  function sfx(name, arg) {
    if (muted || !ensure()) return;
    try { (SFX[name] || (() => {}))(arg); } catch (e) { /* audio is never critical */ }
  }

  // ---- music ---------------------------------------------------------------
  function schedule() {
    if (!music || !ctx) return;
    const tr = TRACKS[music.name];
    if (!tr) return;
    const stepDur = 60 / tr.bpm / 4;
    while (music.next < ctx.currentTime + 0.15) {
      const t = music.next, s = music.step;
      const b = tr.bass[s % tr.bass.length], l = tr.lead[s % tr.lead.length];
      if (b) tone(musBus, t, 'square', mtof(b), mtof(b), stepDur * 1.6, 0.16);
      if (l) {
        tone(musBus, t, 'triangle', mtof(l), mtof(l), stepDur * 1.9, 0.14);
        tone(musBus, t, 'sine', mtof(l + 12), mtof(l + 12), stepDur * 1.2, 0.045);
      }
      if (tr.hat && s % tr.hat === 0) noise(musBus, t, 0.04, 0.05, 'highpass', 7000);
      music.next += stepDur;
      music.step++;
    }
  }

  function startMusic(name) {
    if (!ensure()) return;
    if (music && music.name === name) return;
    stopMusic();
    music = { name, step: 0, next: ctx.currentTime + 0.06 };
    music.timer = setInterval(schedule, 40);
    schedule();
  }

  function stopMusic() {
    if (music) { clearInterval(music.timer); music = null; }
  }

  function setMuted(m) {
    muted = m;
    if (master) { try { master.gain.setTargetAtTime(m ? 0 : 1, ctx.currentTime, 0.02); } catch (e) {} }
    try { localStorage.setItem('lumen_muted', m ? '1' : '0'); } catch (e) {}
  }

  try { muted = localStorage.getItem('lumen_muted') === '1'; } catch (e) {}

  return {
    ensure, sfx, startMusic, stopMusic, setMuted,
    toggleMute() { setMuted(!muted); return muted; },
    isMuted() { return muted; },
  };
})();