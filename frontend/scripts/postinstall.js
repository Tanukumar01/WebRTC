// Downloads the quantized SSD MobileNet model to public/models for static serving
import { createWriteStream } from 'node:fs';
import { mkdir, access } from 'node:fs/promises';
import path from 'node:path';
import https from 'node:https';

const outDir = path.resolve(process.cwd(), 'public', 'models');
const modelFile = 'ssd_mobilenet_v1_quantized_11.onnx';
// Fallback mirror placeholder; you can replace with a reliable mirror if needed
const urls = [
	'https://huggingface.co/onnx/models/resolve/main/vision/object-detection/ssd-mobilenetv1/uint8/ssd_mobilenet_v1_quantized_11.onnx?download=true',
	'https://github.com/onnx/models/raw/main/validated/vision/object_detection_segmentation/ssd-mobilenetv1/model/ssd_mobilenet_v1_quantized_11.onnx'
];

async function download(url, dest) {
	return new Promise((resolve, reject) => {
		https.get(url, (res) => {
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
	const outPath = path.join(outDir, modelFile);
	try { await access(outPath); console.log('Model exists:', outPath); return; } catch {}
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
	console.error('Failed to download model. Please place', modelFile, 'under public/models/.');
})()
.catch(err => { console.warn('postinstall error (ignored):', err?.message || err); })
.finally(() => { try { process.exit(0); } catch {} });


