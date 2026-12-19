// Voice enhance, noise reduction and creative voice effects built from Web Audio nodes.
// The same chain is used for live playback and for offline mixing, so what you hear is what you export.
import type { AudioFx } from '../core/types';

export interface FxChain {
  input: AudioNode;
  output: AudioNode;
  key: string;
}

export const fxKey = (fx: AudioFx) => `${fx.enhance ? 1 : 0}${fx.denoise ? 1 : 0}${fx.preset}`;

export function buildFxChain(ctx: BaseAudioContext, fx: AudioFx): FxChain {
  const input = ctx.createGain();
  let node: AudioNode = input;
  const add = (n: AudioNode) => {
    node.connect(n);
    node = n;
    return n;
  };
  const biquad = (type: BiquadFilterType, freq: number, q = 0.7, gain = 0) => {
    const b = ctx.createBiquadFilter();
    b.type = type;
    b.frequency.value = freq;
    b.Q.value = q;
    b.gain.value = gain;
    return add(b);
  };

  if (fx.denoise) {
    // remove rumble and hiss bands where most background noise lives
    biquad('highpass', 110, 0.8);
    biquad('lowpass', 9000, 0.6);
    biquad('notch', 50, 8);
    biquad('notch', 60, 8);
  }
  if (fx.enhance) {
    biquad('highpass', 80, 0.7);
    biquad('peaking', 220, 1.2, -2);
    biquad('peaking', 3200, 1, 4);
    biquad('highshelf', 9000, 0.7, 2);
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -26;
    comp.knee.value = 12;
    comp.ratio.value = 4;
    comp.attack.value = 0.005;
    comp.release.value = 0.2;
    add(comp);
    const makeup = ctx.createGain();
    makeup.gain.value = 1.5;
    add(makeup);
  }
  switch (fx.preset) {
    case 'radio':
      biquad('highpass', 500, 0.9);
      biquad('lowpass', 3800, 0.9);
      biquad('peaking', 1600, 1, 6);
      break;
    case 'telephone':
      biquad('highpass', 900, 1);
      biquad('lowpass', 2800, 1);
      break;
    case 'underwater':
      biquad('lowpass', 520, 1.4);
      break;
    case 'megaphone': {
      biquad('highpass', 700, 1);
      biquad('lowpass', 3200, 1);
      const shaper = ctx.createWaveShaper();
      const curve = new Float32Array(1024);
      for (let i = 0; i < 1024; i++) {
        const x = (i / 1023) * 2 - 1;
        curve[i] = Math.tanh(x * 4);
      }
      shaper.curve = curve;
      add(shaper);
      break;
    }
  }
  const output = ctx.createGain();
  node.connect(output);

  if (fx.preset === 'echo' || fx.preset === 'hall') {
    const echo = fx.preset === 'echo';
    const taps = echo ? [[0.28, 0.42]] : [[0.031, 0.5], [0.053, 0.45], [0.079, 0.4], [0.113, 0.35]];
    for (const [time, fb] of taps) {
      const d = ctx.createDelay(1);
      d.delayTime.value = time;
      const g = ctx.createGain();
      g.gain.value = fb;
      const wet = ctx.createGain();
      wet.gain.value = echo ? 0.5 : 0.28;
      node.connect(d);
      d.connect(g);
      g.connect(d);
      d.connect(wet);
      wet.connect(output);
    }
  }
  return { input, output, key: fxKey(fx) };
}

export const AUDIO_PRESETS: { id: AudioFx['preset']; name: string }[] = [
  { id: 'none', name: 'None' },
  { id: 'echo', name: 'Echo' },
  { id: 'hall', name: 'Hall' },
  { id: 'radio', name: 'Radio' },
  { id: 'telephone', name: 'Phone' },
  { id: 'megaphone', name: 'Megaphone' },
  { id: 'underwater', name: 'Underwater' },
];
