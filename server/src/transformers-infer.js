import { pipeline, env } from '@xenova/transformers';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Configure Transformers.js for Node
env.allowLocalModels = true;
// Node environment: disable browser cache and use a disk cache dir
env.useBrowserCache = false;
const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Prefer models/ so users can drop files easily
env.cacheDir = path.join(__dirname, '../models');

let detector = null;

export async function getDetector() {
  if (!detector) {
    detector = await pipeline('object-detection', 'Xenova/detr-resnet-50');
  }
  return detector;
}

export async function runDetrOnDataUrl({ dataUrl, width, height, threshold = 0.5 }) {
  const det = await getDetector();
  const outputs = await det(dataUrl, { threshold });
  const w = Number(width) || 1;
  const h = Number(height) || 1;
  return outputs.map(d => ({
    label: d.label,
    score: Number(d.score),
    xmin: (d.box?.xmin ?? 0) / w,
    ymin: (d.box?.ymin ?? 0) / h,
    xmax: (d.box?.xmax ?? w) / w,
    ymax: (d.box?.ymax ?? h) / h,
  }));
}


