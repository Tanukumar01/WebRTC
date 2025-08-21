// Lightweight adapter around @xenova/transformers to run DETR in-browser
// Produces the same detection shape our overlay expects
// Fields: { label, score, xmin, ymin, xmax, ymax } in normalized [0,1]

let transformersModulePromise = null;

export class TransformersDetr {
  constructor({ targetWidth = 640, targetHeight = 480, metrics, threshold = 0.7 } = {}) {
    this.targetWidth = targetWidth;
    this.targetHeight = targetHeight;
    this.metrics = metrics;
    this.threshold = threshold;
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d');
    this.readyPromise = this.#init();
  }

  async #loadTransformers() {
    if (!transformersModulePromise) {
      transformersModulePromise = import('@xenova/transformers');
    }
    return await transformersModulePromise;
  }

  async #init() {
    console.log('🚀 [DETR] Initializing Transformers.js pipeline...');
    try {
      const { pipeline, env } = await this.#loadTransformers();
      // Make sure we use WASM backend in the browser and enable caching
      env.allowLocalModels = false;
      env.useBrowserCache = true;
      env.backends.onnx.wasm.numThreads = 1;

      // Prefer the distilled weights for smaller size if available
      const modelIdCandidates = [
        'Xenova/detr-resnet-50',
        'Xenova/detr-resnet-50-distilled'
      ];

      let lastErr = null;
      for (const modelId of modelIdCandidates) {
        try {
          console.log('🔍 [DETR] Loading model:', modelId);
          this.detector = await pipeline('object-detection', modelId, { progress_callback: (p) => {
            if (p?.status) console.log('⬇️ [DETR] Download:', p.status, p?.loaded, '/', p?.total);
          }});
          console.log('✅ [DETR] Pipeline ready:', modelId);
          return;
        } catch (e) {
          console.warn('⚠️ [DETR] Failed to load', modelId, e?.message);
          lastErr = e;
        }
      }
      throw lastErr || new Error('Unable to load DETR model');
    } catch (e) {
      console.error('💥 [DETR] Initialization failed:', e);
      throw new Error('Transformers DETR failed to initialize: ' + (e?.message || e));
    }
  }

  #snapshotFromVideo(video) {
    const w = video.videoWidth || this.targetWidth;
    const h = video.videoHeight || this.targetHeight;
    this.canvas.width = w;
    this.canvas.height = h;
    this.ctx.drawImage(video, 0, 0, w, h);
    // Always return the canvas element for maximum compatibility across environments
    return this.canvas;
  }

  async runOnVideo(video, frameId) {
    await this.readyPromise;
    const captureTs = performance.now();
    const input = this.#snapshotFromVideo(video);
    let outputs;
    try {
      outputs = await this.detector(input, { threshold: this.threshold });
    } catch (e) {
      // If anything fails, rethrow so caller can handle/fallback
      throw e;
    }
    // outputs: array of { score, label, box: {xmin, ymin, xmax, ymax} }
    const detections = [];
    const w = input.width;
    const h = input.height;
    if (Array.isArray(outputs)) {
      for (const d of outputs) {
        const box = d?.box || {};
        if (typeof d?.score !== 'number' || !Number.isFinite(d.score)) continue;
        detections.push({
          label: d?.label ?? 'obj',
          score: d.score,
          xmin: Math.max(0, Math.min(1, (box.xmin ?? 0) / w)),
          ymin: Math.max(0, Math.min(1, (box.ymin ?? 0) / h)),
          xmax: Math.max(0, Math.min(1, (box.xmax ?? w) / w)),
          ymax: Math.max(0, Math.min(1, (box.ymax ?? h) / h)),
        });
      }
    }
    const now = performance.now();
    return {
      frame_id: frameId,
      capture_ts: captureTs,
      recv_ts: now,
      inference_ts: now,
      detections,
    };
  }
}


