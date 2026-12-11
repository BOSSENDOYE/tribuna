// Ambiance sonore de stade, entièrement générée dans le navigateur (Web Audio) :
// rumeur de la foule, tambours sabar, vuvuzelas et clameurs. Aucun fichier audio, aucun droit d'auteur.
export type SoundMode = 'exterior' | 'overview' | 'seat';

export interface Ambience {
  /** À appeler depuis un geste de l'utilisateur (clic) : les navigateurs bloquent le son sinon. */
  start(): void;
  setEnabled(on: boolean): void;
  setMode(m: SoundMode): void;
  /** Clameur ponctuelle (ex. réservation confirmée). */
  cheer(): void;
  readonly started: boolean;
}

export interface AmbienceOptions {
  /** Musique jouée en boucle sous la foule (fichier audio ou vidéo : seul le son est utilisé). */
  musicUrl?: string;
}

export function createAmbience(opts: AmbienceOptions = {}): Ambience {
  let ctx: AudioContext | null = null;
  let master: GainNode;
  let muffle: BiquadFilterNode;
  let crowdGain: GainNode;
  let drumBus: GainNode;
  let hornBus: GainNode;
  let crowdBus: GainNode;
  let noise: AudioBuffer;
  let enabled = true;
  let mode: SoundMode = 'exterior';
  let timer = 0;
  let musicGain: GainNode | null = null;
  let musicEl: HTMLAudioElement | null = null;
  const hasMusic = !!opts.musicUrl;

  const MIX: Record<SoundMode, { cut: number; vol: number; drums: number; horns: number; crowd: number; music: number }> = {
    exterior: { cut: 650, vol: 0.5, drums: 0.5, horns: 0.35, crowd: 1, music: 1 },
    overview: { cut: 5000, vol: 0.55, drums: 0.8, horns: 0.6, crowd: 0.6, music: 0.9 },
    seat: { cut: 12000, vol: 0.7, drums: 1, horns: 0.8, crowd: 0.8, music: 0.7 },
  };

  function makeNoise(c: AudioContext) {
    const len = c.sampleRate * 4;
    const buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      // bruit rose (filtre de Paul Kellet, version courte)
      let b0 = 0, b1 = 0, b2 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + w * 0.099046;
        b1 = 0.963 * b1 + w * 0.2965164;
        b2 = 0.57 * b2 + w * 1.0526913;
        d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18;
      }
    }
    return buf;
  }

  // Foule : plusieurs couches de bruit filtrées autour des formants de la voix, qui « respirent ».
  function buildCrowd(c: AudioContext) {
    crowdGain = c.createGain();
    crowdGain.gain.value = 0.9;
    crowdBus = c.createGain();
    crowdGain.connect(crowdBus).connect(muffle);
    for (const [f, q, g] of [[350, 0.8, 0.9], [800, 1.2, 0.7], [1600, 1.5, 0.35], [2800, 2, 0.15]] as const) {
      const src = c.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      src.loopStart = Math.random() * 2;
      const bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = f;
      bp.Q.value = q;
      const gn = c.createGain();
      gn.gain.value = g;
      // lente ondulation de la rumeur
      const lfo = c.createOscillator();
      lfo.frequency.value = 0.07 + Math.random() * 0.12;
      const depth = c.createGain();
      depth.gain.value = g * 0.35;
      lfo.connect(depth).connect(gn.gain);
      lfo.start();
      src.connect(bp).connect(gn).connect(crowdGain);
      src.start(0, Math.random() * 3);
    }
  }

  // Sabar : « gin » grave (sinus qui descend) et « tan » claqué (bruit court), en polyrythmie.
  function drum(t: number, kind: 'bass' | 'slap' | 'mid', v = 1) {
    const c = ctx!;
    if (kind !== 'slap') {
      const o = c.createOscillator();
      const g = c.createGain();
      const f0 = kind === 'bass' ? 140 : 260;
      o.frequency.setValueAtTime(f0, t);
      o.frequency.exponentialRampToValueAtTime(f0 * 0.45, t + 0.18);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.8 * v, t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (kind === 'bass' ? 0.35 : 0.2));
      o.connect(g).connect(drumBus);
      o.start(t);
      o.stop(t + 0.4);
    }
    const n = c.createBufferSource();
    n.buffer = noise;
    const hp = c.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.value = kind === 'slap' ? 2600 : 1200;
    hp.Q.value = 1.2;
    const g = c.createGain();
    const peak = (kind === 'slap' ? 1.6 : 0.5) * v;
    g.gain.setValueAtTime(peak, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (kind === 'slap' ? 0.09 : 0.05));
    n.connect(hp).connect(g).connect(drumBus);
    n.start(t, Math.random() * 3, 0.12);
  }

  // Motifs sur 16 doubles-croches : B = gin grave, S = claqué, m = medium, . = silence
  const PATTERNS = ['B..S..m.B.S.m.S.', 'B.mS.mB.S..mB.S.', 'B..SB..Sm.mSB.SS', 'BmmSBmmSB.S.SSSS'];
  let step = 0;
  let bar = 0;
  let pat = PATTERNS[0];
  let nextStep = 0;
  const BPM = 116;
  const STEP = 60 / BPM / 4;

  // Vuvuzela : onde en dents de scie autour du si bémol, filtrée, avec un léger vibrato.
  function horn(t: number) {
    const c = ctx!;
    const dur = 1.2 + Math.random() * 2.2;
    const f = 233 * (Math.random() < 0.25 ? 1.5 : 1) * (1 + (Math.random() - 0.5) * 0.03);
    const o = c.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f * 0.94, t);
    o.frequency.linearRampToValueAtTime(f, t + 0.12);
    const vib = c.createOscillator();
    vib.frequency.value = 5 + Math.random() * 2;
    const vg = c.createGain();
    vg.gain.value = 2;
    vib.connect(vg).connect(o.frequency);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 1400;
    lp.Q.value = 3;
    const g = c.createGain();
    const pan = c.createStereoPanner();
    pan.pan.value = Math.random() * 1.6 - 0.8;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.09, t + 0.15);
    g.gain.setValueAtTime(0.09, t + dur - 0.25);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(lp).connect(g).connect(pan).connect(hornBus);
    o.start(t);
    vib.start(t);
    o.stop(t + dur + 0.05);
    vib.stop(t + dur + 0.05);
  }

  let nextHorn = 0;
  let nextCheer = 0;

  function cheerAt(t: number, strength = 1) {
    const g = crowdGain.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(0.9 + 1.4 * strength, t + 0.6);
    g.setTargetAtTime(0.9, t + 1.6, 1.2);
  }

  function tick() {
    if (!ctx) return;
    const now = ctx.currentTime;
    while (nextStep < now + 0.2) {
      const ch = pat[step];
      const v = 0.75 + Math.random() * 0.3;
      if (ch === 'B') drum(nextStep, 'bass', v);
      else if (ch === 'S') drum(nextStep, 'slap', v);
      else if (ch === 'm') drum(nextStep, 'mid', v * 0.8);
      step = (step + 1) % 16;
      nextStep += STEP;
      if (step === 0 && ++bar % 4 === 0) pat = PATTERNS[Math.floor(Math.random() * PATTERNS.length)];
    }
    if (now > nextHorn) {
      const n = 1 + Math.floor(Math.random() * 4);
      for (let i = 0; i < n; i++) horn(now + 0.05 + Math.random() * 0.6);
      nextHorn = now + 4 + Math.random() * 9;
    }
    if (now > nextCheer) {
      cheerAt(now, 0.4 + Math.random() * 0.6);
      nextCheer = now + 12 + Math.random() * 18;
    }
  }

  function applyMix(ramp = 1.2) {
    if (!ctx) return;
    const m = MIX[mode];
    const t = ctx.currentTime;
    muffle.frequency.setTargetAtTime(m.cut, t, ramp / 3);
    master.gain.setTargetAtTime(enabled ? m.vol : 0, t, enabled ? ramp / 3 : 0.08);
    // avec la musique, les tambours générés se taisent (ils ne seraient pas au même tempo)
    drumBus.gain.setTargetAtTime(hasMusic ? 0 : m.drums * 0.55, t, ramp / 3);
    hornBus.gain.setTargetAtTime(m.horns * (hasMusic ? 0.5 : 1), t, ramp / 3);
    musicGain?.gain.setTargetAtTime(m.music, t, ramp / 3);
    crowdBus.gain.setTargetAtTime(hasMusic ? m.crowd * 0.55 : 1, t, ramp / 3);
  }

  return {
    get started() {
      return !!ctx;
    },
    start() {
      if (ctx) {
        if (ctx.state === 'suspended') void ctx.resume();
        return;
      }
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      noise = makeNoise(ctx);
      master = ctx.createGain();
      master.gain.value = 0;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      muffle = ctx.createBiquadFilter();
      muffle.type = 'lowpass';
      muffle.frequency.value = MIX[mode].cut;
      muffle.connect(master).connect(comp).connect(ctx.destination);
      drumBus = ctx.createGain();
      drumBus.connect(muffle);
      hornBus = ctx.createGain();
      hornBus.connect(muffle);
      buildCrowd(ctx);
      if (opts.musicUrl) {
        // la musique n'est pas étouffée à l'extérieur comme la foule : elle passe par sa propre voie
        const el = new Audio(opts.musicUrl);
        el.loop = true;
        el.preload = 'auto';
        musicGain = ctx.createGain();
        musicGain.gain.value = 0;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 16000;
        ctx.createMediaElementSource(el).connect(lp).connect(musicGain).connect(master);
        void el.play().catch(() => {});
        musicEl = el;
      }
      nextStep = ctx.currentTime + 0.3;
      nextHorn = ctx.currentTime + 2;
      nextCheer = ctx.currentTime + 8;
      applyMix(3);
      timer = window.setInterval(tick, 50);
      // évite que le son continue dans un onglet en arrière-plan
      document.addEventListener('visibilitychange', () => {
        if (!ctx) return;
        if (document.hidden) {
          void ctx.suspend();
          musicEl?.pause();
        } else if (enabled) {
          void ctx.resume();
          void musicEl?.play().catch(() => {});
        }
      });
      void timer;
    },
    setEnabled(on) {
      enabled = on;
      if (!ctx) return;
      if (on) {
        void ctx.resume();
        void musicEl?.play().catch(() => {});
      } else musicEl?.pause();
      applyMix(0.6);
    },
    setMode(m) {
      if (m === mode) return;
      const entering = mode === 'exterior' && m !== 'exterior';
      mode = m;
      applyMix(entering ? 2.5 : 1.2);
      if (ctx && entering) cheerAt(ctx.currentTime + 0.8, 1);
    },
    cheer() {
      if (ctx && enabled) cheerAt(ctx.currentTime, 1.2);
    },
  };
}
