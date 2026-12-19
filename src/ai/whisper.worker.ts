// Speech recognition worker. Runs OpenAI Whisper on the device with Transformers.js.
import { pipeline, env } from '@huggingface/transformers';

env.allowLocalModels = false;

let asr: any = null;
let loadedModel = '';

self.onmessage = async (e: MessageEvent) => {
  const { audio, model, language } = e.data as { audio: Float32Array; model: string; language: string | null };
  try {
    if (!asr || loadedModel !== model) {
      const progress = (p: any) => {
        if (p.status === 'progress' && p.total) self.postMessage({ type: 'progress', file: p.file, loaded: p.loaded, total: p.total });
      };
      let device: 'webgpu' | 'wasm' = 'wasm';
      try {
        if ((navigator as any).gpu && (await (navigator as any).gpu.requestAdapter())) device = 'webgpu';
      } catch {
        /* wasm */
      }
      try {
        asr = await pipeline('automatic-speech-recognition', model, {
          device,
          dtype: device === 'webgpu' ? { encoder_model: 'fp32', decoder_model_merged: 'q4' } : 'q8',
          progress_callback: progress,
        } as any);
      } catch {
        asr = await pipeline('automatic-speech-recognition', model, { device: 'wasm', dtype: 'q8', progress_callback: progress } as any);
      }
      loadedModel = model;
    }
    self.postMessage({ type: 'status', text: 'Listening to your video...' });
    const out = await asr(audio, {
      return_timestamps: 'word',
      chunk_length_s: 30,
      stride_length_s: 5,
      language: language || undefined,
      task: 'transcribe',
    });
    self.postMessage({ type: 'done', chunks: out.chunks || [], text: out.text });
  } catch (err: any) {
    self.postMessage({ type: 'error', message: String(err?.message || err) });
  }
};
