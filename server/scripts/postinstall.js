import 'dotenv/config';
import { mkdir, access } from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import path from 'node:path';
import https from 'node:https';

// Downloads a YOLO ONNX model for server-side inference.
// Provide either:
// - YOLO_MODEL_URL: direct URL to .onnx on Hugging Face (preferred)
// - Or set HF_REPO_ID and HF_FILENAME for Hugging Face repo+path
// Optionally set HUGGINGFACE_HUB_TOKEN (or HF_TOKEN) for private/gated repos.

const outDir = path.resolve(process.cwd(), 'models');
const defaultFile = 'yolo_model.onnx';

const hfToken = process.env.HUGGINGFACE_HUB_TOKEN || process.env.HF_TOKEN || '';
const directUrl = process.env.YOLO_MODEL_URL || '';
const hfRepo = process.env.HF_REPO_ID || '';
const hfFile = process.env.HF_FILENAME || '';

function buildCandidateUrls() {
	const urls = [];
	if (directUrl) urls.push(directUrl);
	if (hfRepo && hfFile) {
		urls.push(`https://huggingface.co/${hfRepo}/resolve/main/${hfFile}`);
	}
	return urls;
}

async function download(url, dest) {
	return new Promise((resolve, reject) => {
		const headers = {};
		if (hfToken && url.includes('huggingface.co')) {
			headers['Authorization'] = `Bearer ${hfToken}`;
		}
		https.get(url, { headers }, (res) => {
			if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
				return download(res.headers.location, dest).then(resolve).catch(reject);
			}
			if (res.statusCode !== 200) {
				reject(new Error('HTTP ' + res.statusCode + ' for ' + url));
				return;
			}
			const file = createWriteStream(dest);
			res.pipe(file);
			file.on('finish', () => file.close(() => resolve()));
		}).on('error', reject);
	});
}

(async () => {
	try { await mkdir(outDir, { recursive: true }); } catch {}
	const fileName = path.basename(directUrl || hfFile || defaultFile);
	const outPath = path.join(outDir, fileName);
	try { await access(outPath); console.log('Model exists:', outPath); return; } catch {}

	const urls = buildCandidateUrls();
	if (urls.length === 0) {
		console.warn('[postinstall] No YOLO model URL provided. Set YOLO_MODEL_URL or HF_REPO_ID + HF_FILENAME.');
		return;
	}
	for (const url of urls) {
		try {
			console.log('Downloading model from', url);
			await download(url, outPath);
			console.log('Saved model to', outPath);
			return;
		} catch (e) {
			console.warn('Failed to download from', url, e.message);
		}
	}
	console.error('Failed to download model. Please place an ONNX file under server/models/.');
})()
.catch(err => { console.warn('postinstall error (ignored):', err?.message || err); })
.finally(() => { try { process.exit(0); } catch {} });


