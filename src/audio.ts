// Musique du site : une piste jouée en boucle, un peu étouffée vue de l'extérieur du stade
// et pleine quand on est à l'intérieur.
export type SoundMode = 'exterior' | 'overview' | 'seat';

export interface Ambience {
  /** À appeler depuis un geste de l'utilisateur (clic) : les navigateurs bloquent le son sinon. */
  start(): void;
  setEnabled(on: boolean): void;
  setMode(m: SoundMode): void;
  readonly started: boolean;
  /** Vrai quand la musique joue réellement (le navigateur ne l'a pas bloquée). */
  readonly playing: boolean;
}

export interface AmbienceOptions {
  /** Fichier audio ou vidéo : seul le son est utilisé. */
  musicUrl: string;
}

export function createAmbience(opts: AmbienceOptions): Ambience {
  let ctx: AudioContext | null = null;
  let gain: GainNode;
  let muffle: BiquadFilterNode;
  let el: HTMLAudioElement | null = null;
  let enabled = true;
  let mode: SoundMode = 'exterior';

  const MIX: Record<SoundMode, { cut: number; vol: number }> = {
    exterior: { cut: 1200, vol: 0.6 },
    overview: { cut: 16000, vol: 0.75 },
    seat: { cut: 16000, vol: 0.85 },
  };

  function applyMix(ramp = 1.2) {
    if (!ctx) return;
    const m = MIX[mode];
    const t = ctx.currentTime;
    muffle.frequency.setTargetAtTime(m.cut, t, ramp / 3);
    gain.gain.setTargetAtTime(enabled ? m.vol : 0, t, enabled ? ramp / 3 : 0.08);
  }

  const play = () => void el?.play().catch(() => {});

  return {
    get started() {
      return !!ctx;
    },
    get playing() {
      return !!ctx && ctx.state === 'running' && !!el && !el.paused;
    },
    start() {
      if (ctx) {
        if (ctx.state === 'suspended') void ctx.resume();
        play();
        return;
      }
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      // iPhone : jouer même quand le bouton silencieux est activé (iOS 17+)
      const nav = navigator as Navigator & { audioSession?: { type: string } };
      if (nav.audioSession) nav.audioSession.type = 'playback';
      ctx = new AC();
      void ctx.resume();
      el = new Audio(opts.musicUrl);
      el.loop = true;
      el.preload = 'auto';
      gain = ctx.createGain();
      gain.gain.value = 0;
      muffle = ctx.createBiquadFilter();
      muffle.type = 'lowpass';
      muffle.frequency.value = MIX[mode].cut;
      ctx.createMediaElementSource(el).connect(muffle).connect(gain).connect(ctx.destination);
      play();
      applyMix(2);
      // pas de musique dans un onglet en arrière-plan
      document.addEventListener('visibilitychange', () => {
        if (!ctx) return;
        if (document.hidden) {
          void ctx.suspend();
          el?.pause();
        } else if (enabled) {
          void ctx.resume();
          play();
        }
      });
    },
    setEnabled(on) {
      enabled = on;
      if (!ctx) return;
      if (on) {
        void ctx.resume();
        play();
      } else el?.pause();
      applyMix(0.6);
    },
    setMode(m) {
      if (m === mode) return;
      mode = m;
      applyMix(1.5);
    },
  };
}
