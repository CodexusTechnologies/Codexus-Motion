// AI background removal. Runs MediaPipe selfie segmentation on the device, fully offline:
// the model and its WebAssembly runtime ship inside the app (public/ai/selfie).
type Seg = {
  setOptions(o: object): void;
  onResults(cb: (r: { segmentationMask: CanvasImageSource }) => void): void;
  initialize(): Promise<void>;
  send(i: { image: CanvasImageSource }): Promise<void>;
};

const BASE = './ai/selfie/';
let loading: Promise<Seg> | null = null;
let busy = false;
let lastResult: CanvasImageSource | null = null;

function loadScript(src: string) {
  return new Promise<void>((resolve, reject) => {
    if ((window as any).SelfieSegmentation) return resolve();
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Background removal could not load'));
    document.head.appendChild(s);
  });
}

export function segmenter(): Promise<Seg> {
  if (!loading) {
    loading = (async () => {
      await loadScript(BASE + 'selfie_segmentation.js');
      const S = (window as any).SelfieSegmentation;
      const seg: Seg = new S({ locateFile: (f: string) => BASE + f });
      seg.setOptions({ modelSelection: 0, selfieMode: false });
      seg.onResults((r) => (lastResult = r.segmentationMask));
      await seg.initialize();
      return seg;
    })();
    loading.catch(() => (loading = null));
  }
  return loading;
}

export interface MaskSlot {
  canvas: HTMLCanvasElement;
  ready: boolean;
  pending: boolean;
  srcTime: number;
}

const slots = new Map<string, MaskSlot>();

/** Latest person mask for a clip. Starts an update in the background and never blocks drawing. */
export function maskFor(key: string, source: CanvasImageSource, srcTime: number, still = false): HTMLCanvasElement | null {
  let slot = slots.get(key);
  if (!slot) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    slot = { canvas, ready: false, pending: false, srcTime: -1 };
    slots.set(key, slot);
  }
  const needs = !slot.ready || (!still && Math.abs(slot.srcTime - srcTime) > 0.001);
  if (needs && !slot.pending && !busy) {
    slot.pending = true;
    busy = true;
    const s = slot;
    segmenter()
      .then(async (seg) => {
        await seg.send({ image: source });
        if (lastResult) {
          const ctx = s.canvas.getContext('2d')!;
          ctx.clearRect(0, 0, 256, 256);
          ctx.drawImage(lastResult, 0, 0, 256, 256);
          s.ready = true;
          s.srcTime = srcTime;
        }
      })
      .catch((e) => console.warn(e))
      .finally(() => {
        s.pending = false;
        busy = false;
      });
  }
  return slot.ready ? slot.canvas : null;
}

/** Wait until the mask for this source is computed (used before exporting a still). */
export async function warmUp() {
  await segmenter();
}
