import * as ort from 'onnxruntime-web';

export class InferenceWasm {
	constructor({ targetWidth = 320, targetHeight = 240, metrics }) {
		this.targetWidth = targetWidth;
		this.targetHeight = targetHeight;
		this.metrics = metrics;
		// Try multiple model options for better mobile compatibility
		this.modelPaths = [
			'/models/ssd_mobilenet_v1_12_int8.onnx', // Smaller quantized model (if available)
			'/models/ssd_mobilenet_v1_12.onnx'       // Fallback to current model
		];
		this.isQuantized = true; // Prefer quantized for mobile
		this.readyPromise = this.#init();
		this.canvas = document.createElement('canvas');
		this.canvas.width = targetWidth;
		this.canvas.height = targetHeight;
		this.ctx = this.canvas.getContext('2d');
	}

	async #init() {
		console.log('🚀 [WASM] Starting initialization...');
		
		// Configure ONNX Runtime Web for mobile
		ort.env.wasm.numThreads = 1;
		ort.env.wasm.simd = false; // Disable SIMD for better mobile compatibility
		ort.env.wasm.proxy = false; // Disable proxy for better performance
		ort.env.wasm.async = true; // Enable async for better mobile performance
		
		// Set WASM paths
		ort.env.wasm.wasmPaths = {
			wasm: '/node_modules/onnxruntime-web/dist/',
			'simd.wasm': '/node_modules/onnxruntime-web/dist/',
			'wasm.wasm': '/node_modules/onnxruntime-web/dist/'
		};
		
		// Test WASM binary availability
		const cdnPath = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.20.0/dist/';
		try {
			const testResp = await fetch('/node_modules/onnxruntime-web/dist/ort-wasm.wasm');
			if (!testResp.ok) {
				console.log('⚠️ [WASM] Local WASM not found, using CDN');
				ort.env.wasm.wasmPaths = cdnPath;
			}
		} catch (e) {
			console.log('⚠️ [WASM] Using CDN for WASM binaries');
			ort.env.wasm.wasmPaths = cdnPath;
		}

		const tryCreate = async (paths) => {
			for (const p of paths) {
				try {
					console.log('🔍 [WASM] Loading model:', p);
					
					// Try fetching first (more reliable on mobile)
					const resp = await fetch(p, { 
						cache: 'force-cache',
						headers: { 'Accept': 'application/octet-stream' }
					});
					
					if (!resp.ok) {
						console.log('❌ [WASM] HTTP error:', resp.status, resp.statusText);
						continue;
					}
					
					const buf = await resp.arrayBuffer();
					console.log('✅ [WASM] Model downloaded, size:', (buf.byteLength / 1024 / 1024).toFixed(1), 'MB');
					
					// Create session with buffer - optimized for mobile
					const session = await ort.InferenceSession.create(
						new Uint8Array(buf), 
						{ 
							executionProviders: ['wasm'],
							graphOptimizationLevel: 'basic', // Use basic optimization for mobile
							executionMode: 'sequential',
							enableCpuMemArena: false, // Disable for mobile
							enableMemPattern: false,   // Disable for mobile
							extra: {
								session: {
									use_ort_model_bytes_directly: true,
									use_ort_model_bytes_for_initializers: true
								}
							}
						}
					);
					
					console.log('✅ [WASM] Model session created successfully');
					return session;
					
				} catch (e) {
					console.log('❌ [WASM] Failed to load model:', p, e.message);
					continue;
				}
			}
			throw new Error('All model paths failed');
		};
		
		try {
			console.log('📦 [WASM] Creating inference session...');
			
			// Try quantized model first (smaller, better for mobile)
			try {
				this.session = await tryCreate([this.modelPaths[0]]);
				this.isQuantized = true;
				console.log('✅ [WASM] Using quantized model');
			} catch (e) {
				console.log('⚠️ [WASM] Quantized model failed, trying float model:', e.message);
				this.session = await tryCreate([this.modelPaths[1]]);
				this.isQuantized = false;
				console.log('✅ [WASM] Using float model');
			}
			
			// Set input dimensions for SSD MobileNet v1
			this.targetWidth = 300;
			this.targetHeight = 300;
			this.canvas.width = 300;
			this.canvas.height = 300;
			
			this.inputName = this.session.inputNames[0];
			this.outputNames = this.session.outputNames;
			
			console.log('✅ [WASM] Initialization complete!');
			console.log('📊 [WASM] Input name:', this.inputName);
			console.log('📊 [WASM] Output names:', this.outputNames);
			console.log('📊 [WASM] Model type:', this.isQuantized ? 'quantized' : 'float32');
			
		} catch (e) {
			console.error('💥 [WASM] Initialization failed:', e);
			throw new Error(`WASM model failed to load: ${e.message}`);
		}
	}

	#preprocessFromVideo(video) {
		this.ctx.drawImage(video, 0, 0, this.targetWidth, this.targetHeight);
		const imageData = this.ctx.getImageData(0, 0, this.targetWidth, this.targetHeight);
		const { data } = imageData;
		const size = this.targetWidth * this.targetHeight;
		if (this.isQuantized) {
			const input = new Uint8Array(3 * size);
			for (let i = 0, p = 0; i < size; i++, p += 4) {
				input[i] = data[p];
				input[i + size] = data[p + 1];
				input[i + 2 * size] = data[p + 2];
			}
			return input;
		}
		// float32 path (normalize to [0,1])
		const input = new Float32Array(3 * size);
		for (let i = 0, p = 0; i < size; i++, p += 4) {
			input[i] = data[p] / 255;
			input[i + size] = data[p + 1] / 255;
			input[i + 2 * size] = data[p + 2] / 255;
		}
		return input;
	}

	#postprocess(outputs, frameId, captureTs) {
		// For SSD MobileNet v1 quantized 11 from ONNX Zoo, outputs typically:
		// boxes: [1, num, 4] in normalized coordinates
		// labels: [1, num]
		// scores: [1, num]
		const out = outputs;
		const boxes = out.boxes?.data || out[Object.keys(out)[0]]?.data; // best effort
		const labels = out.labels?.data || out[Object.keys(out)[1]]?.data;
		const scores = out.scores?.data || out[Object.keys(out)[2]]?.data;
		const detections = [];
		if (boxes && scores) {
			const num = Math.min(scores.length, 100);
			for (let i = 0; i < num; i++) {
				const score = typeof scores[i] === 'number' ? scores[i] : scores[i]?.valueOf?.() ?? 0;
				if (score < 0.4) continue;
				const b = boxes.slice(i * 4, i * 4 + 4);
				const ymin = Math.max(0, Math.min(1, b[0]));
				const xmin = Math.max(0, Math.min(1, b[1]));
				const ymax = Math.max(0, Math.min(1, b[2]));
				const xmax = Math.max(0, Math.min(1, b[3]));
				detections.push({ label: String(labels ? labels[i] : 'obj'), score, xmin, ymin, xmax, ymax });
			}
		}
		const now = performance.now();
		return {
			frame_id: frameId,
			capture_ts: captureTs,
			recv_ts: now,
			inference_ts: now,
			detections
		};
	}

	async runOnVideo(video, frameId) {
		await this.readyPromise;
		const captureTs = performance.now();
		const input = this.#preprocessFromVideo(video);
		const tensor = this.isQuantized
			? new ort.Tensor('uint8', input, [1, 3, this.targetHeight, this.targetWidth])
			: new ort.Tensor('float32', input, [1, 3, this.targetHeight, this.targetWidth]);
		const outputs = await this.session.run({ [this.inputName]: tensor });
		return this.#postprocess(outputs, frameId, captureTs);
	}
}


