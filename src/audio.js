// Procedural Web Audio: build clunk, demolish hiss, ambient synth + rain bed.
export class AudioFX {
  constructor() {
    this.ctx = null;
    this.ambientOn = false;
    this.ambient = null;
  }

  _ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0.7;
      const comp = this.ctx.createDynamicsCompressor();
      this.master.connect(comp).connect(this.ctx.destination);
      this.noiseBuf = this._noise(2);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  _noise(seconds) {
    const len = this.ctx.sampleRate * seconds;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      // light pinking
      b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0526;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2;
    }
    return buf;
  }

  _noiseSrc(loop = false) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = loop;
    return s;
  }

  // heavy mechanical clunk/thud; pitch rises a little with height
  place(level = 0) {
    const ac = this._ensure();
    if (!ac) return;
    const t = ac.currentTime;
    const pitch = 1 + Math.min(level, 12) * 0.03;

    const o = ac.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(140 * pitch, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.22);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.9, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + 0.4);

    // body knock
    const n = this._noiseSrc();
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 900;
    const ng = ac.createGain();
    ng.gain.setValueAtTime(0.6, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    n.connect(lp).connect(ng).connect(this.master);
    n.start(t, Math.random()); n.stop(t + 0.15);

    // metallic latch click
    const c = ac.createOscillator();
    c.type = 'square';
    c.frequency.setValueAtTime(1800 * pitch, t + 0.05);
    c.frequency.exponentialRampToValueAtTime(600, t + 0.08);
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 2400; bp.Q.value = 6;
    const cg = ac.createGain();
    cg.gain.setValueAtTime(0.0001, t + 0.05);
    cg.gain.exponentialRampToValueAtTime(0.18, t + 0.055);
    cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
    c.connect(bp).connect(cg).connect(this.master);
    c.start(t + 0.05); c.stop(t + 0.12);
  }

  // pneumatic hiss
  remove() {
    const ac = this._ensure();
    if (!ac) return;
    const t = ac.currentTime;
    const n = this._noiseSrc();
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass'; bp.Q.value = 1.2;
    bp.frequency.setValueAtTime(5200, t);
    bp.frequency.exponentialRampToValueAtTime(1400, t + 0.45);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.7, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
    n.connect(bp).connect(g).connect(this.master);
    n.start(t, Math.random()); n.stop(t + 0.55);

    const o = ac.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(90, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.15);
    const og = ac.createGain();
    og.gain.setValueAtTime(0.3, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(og).connect(this.master);
    o.start(t); o.stop(t + 0.2);
  }

  toggleAmbient() {
    const ac = this._ensure();
    if (!ac) return false;
    this.ambientOn = !this.ambientOn;
    if (this.ambientOn) this._startAmbient();
    else this._stopAmbient();
    return this.ambientOn;
  }

  setRainLevel(v) {
    if (this.ambient) this.ambient.rainGain.gain.setTargetAtTime(0.16 * v + 0.01, this.ctx.currentTime, 1.5);
  }

  _startAmbient() {
    const ac = this.ctx;
    const t = ac.currentTime;
    const out = ac.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(0.5, t + 3);
    out.connect(this.master);
    const nodes = [];

    // drone: detuned saws through a slowly breathing low-pass
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 380; lp.Q.value = 4;
    const lfo = ac.createOscillator();
    lfo.frequency.value = 0.05;
    const lfoG = ac.createGain();
    lfoG.gain.value = 220;
    lfo.connect(lfoG).connect(lp.frequency);
    lfo.start();
    nodes.push(lfo);
    const droneG = ac.createGain();
    droneG.gain.value = 0.14;
    lp.connect(droneG).connect(out);
    for (const [f, type] of [[55, 'sawtooth'], [55.4, 'sawtooth'], [82.4, 'sawtooth'], [110.2, 'triangle']]) {
      const o = ac.createOscillator();
      o.type = type; o.frequency.value = f;
      o.connect(lp); o.start();
      nodes.push(o);
    }

    // pad: minor chord with slow tremolo + feedback delay
    const delay = ac.createDelay(2);
    delay.delayTime.value = 0.62;
    const fb = ac.createGain();
    fb.gain.value = 0.45;
    delay.connect(fb).connect(delay);
    const padLp = ac.createBiquadFilter();
    padLp.type = 'lowpass'; padLp.frequency.value = 1400;
    const padG = ac.createGain();
    padG.gain.value = 0.035;
    padLp.connect(padG);
    padG.connect(out);
    padG.connect(delay);
    delay.connect(out);
    for (const f of [220, 261.6, 329.6, 392]) {
      for (const det of [-6, 6]) {
        const o = ac.createOscillator();
        o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
        o.connect(padLp); o.start();
        nodes.push(o);
      }
    }
    const trem = ac.createOscillator();
    trem.frequency.value = 0.13;
    const tremG = ac.createGain();
    tremG.gain.value = 0.02;
    trem.connect(tremG).connect(padG.gain);
    trem.start();
    nodes.push(trem);

    // rain bed
    const rn = this._noiseSrc(true);
    const hp = ac.createBiquadFilter();
    hp.type = 'highpass'; hp.frequency.value = 900;
    const rlp = ac.createBiquadFilter();
    rlp.type = 'lowpass'; rlp.frequency.value = 7000;
    const rainGain = ac.createGain();
    rainGain.gain.value = 0.12;
    rn.connect(hp).connect(rlp).connect(rainGain).connect(out);
    rn.start();
    nodes.push(rn);

    this.ambient = { out, nodes, rainGain };
  }

  _stopAmbient() {
    if (!this.ambient) return;
    const { out, nodes } = this.ambient;
    const t = this.ctx.currentTime;
    out.gain.cancelScheduledValues(t);
    out.gain.setValueAtTime(out.gain.value, t);
    out.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
    nodes.forEach((n) => n.stop(t + 1.3));
    setTimeout(() => out.disconnect(), 1500);
    this.ambient = null;
  }
}
