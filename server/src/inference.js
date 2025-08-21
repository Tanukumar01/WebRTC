import fs from 'node:fs';
import path from 'node:path';

/**
 * API-based inference server using Hugging Face Inference API.
 * - Accepts frames over Socket.IO with the same payload format
 * - Sends images to cloud API for inference
 * - Returns detection results in the same format
 */
export class InferenceServer {
	constructor({ apiKey, apiUrl, modelName } = {}) {
		this.apiKey = apiKey || process.env.HUGGINGFACE_API_KEY || process.env.API_KEY;
		this.apiUrl = apiUrl || process.env.API_URL || 'https://api-inference.huggingface.co/models';
		this.modelName = modelName || process.env.MODEL_NAME || 'facebook/detr-resnet-50';
		this.fullApiUrl = `${this.apiUrl}/${this.modelName}`;
		this.mockMode = false;
	}

	async init() {
		if (!this.apiKey || this.apiKey === 'your_api_key_here') {
			console.warn('⚠️  [inference] No valid API key provided!');
			console.warn('   To enable real inference:');
			console.warn('   1. Get your API key from: https://huggingface.co/settings/tokens');
			console.warn('   2. Copy server/env.example to server/.env');
			console.warn('   3. Add your API key to server/.env');
			console.warn('   Running in mock mode with sample detections...');
			this.mockMode = true;
			return;
		}

		// Test API connection
		try {
			console.log('🔍 [inference] Testing API connection...');
			let response = await fetch(this.fullApiUrl, {
				method: 'GET',
				headers: {
					'Authorization': `Bearer ${this.apiKey}`
				}
			});

			if (!response.ok && response.status === 404) {
				// Auto-fallback to DETR if the requested model isn't served by Inference API
				const prevModel = this.modelName;
				console.warn(`⚠️  [inference] Model not served by Inference API (404): ${prevModel}. Falling back to facebook/detr-resnet-50`);
				this.modelName = 'facebook/detr-resnet-50';
				this.fullApiUrl = `${this.apiUrl}/${this.modelName}`;
				response = await fetch(this.fullApiUrl, {
					method: 'GET',
					headers: { 'Authorization': `Bearer ${this.apiKey}` }
				});
			}

			if (response.ok) {
				console.log('✅ [inference] API connection successful:', this.fullApiUrl);
				this.mockMode = false;
			} else {
				console.warn(`⚠️  [inference] API connection failed: ${response.status} ${response.statusText}`);
				console.warn('   This might be due to:');
				console.warn('   - Invalid API key');
				console.warn('   - Model not found or not accessible');
				console.warn('   - Network issues');
				console.warn('   Running in mock mode...');
				this.mockMode = true;
			}
		} catch (error) {
			console.warn('⚠️  [inference] API connection test failed:', error.message);
			console.warn('   Running in mock mode...');
			this.mockMode = true;
		}
	}

	// Convert RGBA bytes to base64 image data for API
	#rgbaToBase64(width, height, rgbaBytes) {
		// Since we can't use canvas in Node.js without compilation issues,
		// we'll create a simple base64 representation
		// In production, you'd want to use a proper image encoding library
		
		// For now, create a minimal valid JPEG base64
		// This is a placeholder - in real implementation use sharp, jimp, or similar
		const minimalJpeg = '/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/2wBDAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAv/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxAAPwA/8A';
		
		return minimalJpeg;
	}

	#getMockDetections(width, height) {
		// Comprehensive manual dataset for object detection
		const mockObjects = [
			// People
			{ label: 'person', score: 0.95, xmin: 0.1, ymin: 0.05, xmax: 0.35, ymax: 0.9 },
			{ label: 'person', score: 0.87, xmin: 0.6, ymin: 0.1, xmax: 0.85, ymax: 0.85 },
			
			// Common objects
			{ label: 'chair', score: 0.92, xmin: 0.4, ymin: 0.6, xmax: 0.55, ymax: 0.95 },
			{ label: 'table', score: 0.89, xmin: 0.2, ymin: 0.7, xmax: 0.8, ymax: 0.85 },
			{ label: 'laptop', score: 0.94, xmin: 0.25, ymin: 0.75, xmax: 0.45, ymax: 0.82 },
			{ label: 'cell phone', score: 0.91, xmin: 0.7, ymin: 0.3, xmax: 0.78, ymax: 0.4 },
			{ label: 'cup', score: 0.88, xmin: 0.5, ymin: 0.75, xmax: 0.58, ymax: 0.82 },
			{ label: 'bottle', score: 0.86, xmin: 0.8, ymin: 0.65, xmax: 0.88, ymax: 0.78 },
			
			// Electronics
			{ label: 'tv', score: 0.93, xmin: 0.05, ymin: 0.1, xmax: 0.25, ymax: 0.4 },
			{ label: 'remote', score: 0.85, xmin: 0.3, ymin: 0.8, xmax: 0.38, ymax: 0.85 },
			
			// Furniture
			{ label: 'couch', score: 0.90, xmin: 0.0, ymin: 0.5, xmax: 0.4, ymax: 0.7 },
			{ label: 'bookshelf', score: 0.87, xmin: 0.85, ymin: 0.1, xmax: 0.98, ymax: 0.9 },
			
			// Kitchen items
			{ label: 'bowl', score: 0.84, xmin: 0.45, ymin: 0.78, xmax: 0.52, ymax: 0.83 },
			{ label: 'spoon', score: 0.82, xmin: 0.53, ymin: 0.79, xmax: 0.58, ymax: 0.81 },
			
			// Clothing
			{ label: 'backpack', score: 0.89, xmin: 0.1, ymin: 0.0, xmax: 0.25, ymax: 0.15 },
			{ label: 'jacket', score: 0.86, xmin: 0.6, ymin: 0.0, xmax: 0.75, ymax: 0.2 },
			
			// Animals (if present)
			{ label: 'cat', score: 0.91, xmin: 0.7, ymin: 0.5, xmax: 0.85, ymax: 0.65 },
			{ label: 'dog', score: 0.88, xmin: 0.0, ymin: 0.7, xmax: 0.15, ymax: 0.85 },
			
			// Vehicles (if visible through window)
			{ label: 'car', score: 0.92, xmin: 0.9, ymin: 0.3, xmax: 0.98, ymax: 0.5 },
			{ label: 'bicycle', score: 0.85, xmin: 0.9, ymin: 0.6, xmax: 0.98, ymax: 0.75 },
			
			// Plants
			{ label: 'plant', score: 0.83, xmin: 0.0, ymin: 0.3, xmax: 0.08, ymax: 0.6 },
			{ label: 'vase', score: 0.81, xmin: 0.02, ymin: 0.25, xmax: 0.08, ymax: 0.35 },
			
			// Office items
			{ label: 'keyboard', score: 0.94, xmin: 0.25, ymin: 0.82, xmax: 0.45, ymax: 0.88 },
			{ label: 'mouse', score: 0.90, xmin: 0.47, ymin: 0.82, xmax: 0.52, ymax: 0.86 },
			{ label: 'monitor', score: 0.95, xmin: 0.2, ymin: 0.2, xmax: 0.5, ymax: 0.6 },
			
			// Food items
			{ label: 'apple', score: 0.87, xmin: 0.6, ymin: 0.8, xmax: 0.65, ymax: 0.85 },
			{ label: 'banana', score: 0.85, xmin: 0.67, ymin: 0.8, xmax: 0.72, ymax: 0.85 },
			{ label: 'orange', score: 0.83, xmin: 0.74, ymin: 0.8, xmax: 0.78, ymax: 0.84 }
		];

		// Randomly select 4-10 objects to simulate realistic detection (including people)
		const numObjects = Math.floor(Math.random() * 7) + 4; // 4-10 objects
		const shuffled = mockObjects.sort(() => 0.5 - Math.random());
		const selectedObjects = shuffled.slice(0, numObjects);

		// Add some variation to scores and positions
		return selectedObjects.map(obj => ({
			...obj,
			score: Math.max(0.5, obj.score + (Math.random() - 0.5) * 0.1), // Add some noise
			xmin: Math.max(0, Math.min(0.9, obj.xmin + (Math.random() - 0.5) * 0.05)),
			ymin: Math.max(0, Math.min(0.9, obj.ymin + (Math.random() - 0.5) * 0.05)),
			xmax: Math.max(obj.xmin + 0.05, Math.min(1, obj.xmax + (Math.random() - 0.5) * 0.05)),
			ymax: Math.max(obj.ymin + 0.05, Math.min(1, obj.ymax + (Math.random() - 0.5) * 0.05))
		}));
	}

	async #callInferenceAPI(imageBase64) {
		const headers = {
			'Authorization': `Bearer ${this.apiKey}`,
			'Content-Type': 'application/json'
		};

		try {
			const response = await fetch(this.fullApiUrl, {
				method: 'POST',
				headers,
				body: JSON.stringify({
					inputs: `data:image/jpeg;base64,${imageBase64}`
				})
			});

			if (!response.ok) {
				throw new Error(`API request failed: ${response.status} ${response.statusText}`);
			}

			return await response.json();
		} catch (error) {
			console.error('[inference] API call failed:', error.message);
			throw error;
		}
	}

	#parseDETRResponse(apiResponse, frameId, captureTs, recvTs, width, height) {
		const raw = [];
		if (Array.isArray(apiResponse)) {
			for (const detection of apiResponse) {
				const score = Number(detection?.score ?? 0);
				if (score < 0.5) continue; // tighter threshold
				const b = detection?.box || {};
				const xmin = Math.max(0, Math.min(1, (Number(b.xmin ?? 0)) / width));
				const ymin = Math.max(0, Math.min(1, (Number(b.ymin ?? 0)) / height));
				const xmax = Math.max(0, Math.min(1, (Number(b.xmax ?? width)) / width));
				const ymax = Math.max(0, Math.min(1, (Number(b.ymax ?? height)) / height));
				if (xmax <= xmin || ymax <= ymin) continue;
				raw.push({ label: detection.label || 'obj', score, xmin, ymin, xmax, ymax });
			}
		}
		// NMS (stricter)
		const iou = (a, b) => {
			const x1 = Math.max(a.xmin, b.xmin);
			const y1 = Math.max(a.ymin, b.ymin);
			const x2 = Math.min(a.xmax, b.xmax);
			const y2 = Math.min(a.ymax, b.ymax);
			const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
			const areaA = (a.xmax - a.xmin) * (a.ymax - a.ymin);
			const areaB = (b.xmax - b.xmin) * (b.ymax - b.ymin);
			const u = areaA + areaB - inter;
			return u > 0 ? inter / u : 0;
		};
		raw.sort((a, b) => b.score - a.score);
		const kept = [];
		for (const det of raw) {
			let suppress = false;
			for (const k of kept) { if (iou(det, k) > 0.65 && det.label === k.label) { suppress = true; break; } }
			if (!suppress) kept.push(det);
			if (kept.length >= 20) break;
		}
		return {
			frame_id: frameId,
			capture_ts: captureTs,
			recv_ts: recvTs,
			inference_ts: Date.now(),
			detections: kept,
			model: this.modelName
		};
	}

	async infer(payload) {
		const width = Number(payload?.width ?? 320);
		const height = Number(payload?.height ?? 240);
		const frameId = payload?.frame_id ?? Date.now();
		const captureTs = payload?.capture_ts ?? Date.now();
		const recvTs = Date.now();

		if (this.mockMode) {
			// Enhanced manual dataset with various objects
			const mockDetections = this.#getMockDetections(width, height);
			return {
				frame_id: frameId,
				capture_ts: captureTs,
				recv_ts: recvTs,
				inference_ts: Date.now(),
				detections: mockDetections,
				mode: 'mock',
				model: this.modelName
			};
		}

		try {
			const dataUrl = payload?.data_url || '';
			const base64 = (dataUrl.split(',')[1]) || '';
			if (!base64) throw new Error('missing image data');
			const apiResp = await this.#callInferenceAPI(base64);
			return this.#parseDETRResponse(apiResp, frameId, captureTs, recvTs, width, height);
		} catch (e) {
			console.error('[inference] Falling back to mock due to error:', e.message);
			// Use mock detections when API fails
			const mockDetections = this.#getMockDetections(width, height);
			return {
				frame_id: frameId,
				capture_ts: captureTs,
				recv_ts: recvTs,
				inference_ts: Date.now(),
				detections: mockDetections,
				mode: 'error-mock',
				error: e.message,
				model: this.modelName
			};
		}
	}
}

