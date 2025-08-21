import io from 'socket.io-client';

export class ServerInferenceClient {
	constructor({ url, targetWidth = 320, targetHeight = 240, metrics }) {
		// Connect to the main Socket.IO endpoint, not /infer
		console.log('🔗 [client] Connecting to server:', url);
		this.socket = io(url, { transports: ['websocket'] });
		this.canvas = document.createElement('canvas');
		this.canvas.width = targetWidth;
		this.canvas.height = targetHeight;
		this.ctx = this.canvas.getContext('2d');
		this.inFlight = false;
		this.metrics = metrics;
		this.targetWidth = targetWidth;
		this.targetHeight = targetHeight;
		this.pendingResolve = null;
		
		// Set up event listeners for the new response format
		this.socket.on('connect', () => {
			console.log('✅ [client] Connected to server');
		});
		
		this.socket.on('inference_result', (result) => {
			console.log('🎯 [client] Received inference result:', result.detections?.length || 0, 'detections');
			this.handleInferenceResult(result);
		});
		
		this.socket.on('inference_error', (error) => {
			console.error('❌ [client] Inference error:', error);
			this.inFlight = false;
			if (this.pendingResolve) {
				this.pendingResolve(null);
				this.pendingResolve = null;
			}
		});
		
		this.socket.on('disconnect', () => {
			console.log('🔌 [client] Disconnected from server');
		});
	}

	#drawToCanvas(video) {
		this.ctx.drawImage(video, 0, 0, this.targetWidth, this.targetHeight);
	}

	handleInferenceResult(result) {
		this.inFlight = false;
		if (result && result.detections) {
			// Record metrics if available
			if (result.recv_ts && result.inference_ts) {
				this.metrics?.recordServerLatency(result.inference_ts - result.recv_ts);
			}
		}
		
		// Resolve the pending promise
		if (this.pendingResolve) {
			console.log('✅ [client] Resolving promise with result');
			this.pendingResolve(result);
			this.pendingResolve = null;
		} else {
			console.log('⚠️ [client] No pending resolve function');
		}
	}

	async processLatestFrame(video, frameId) {
		if (this.inFlight || !this.socket.connected) {
			console.log('⏸️ [client] Skipping frame - inFlight:', this.inFlight, 'connected:', this.socket.connected);
			return null;
		}
		
		this.inFlight = true;
		const capture_ts = Date.now();
		this.#drawToCanvas(video);
		
		console.log('📸 [client] Sending frame:', frameId);
		
		// Send compressed JPEG data URL to server to reduce bandwidth and enable API forwarding
		const data_url = this.canvas.toDataURL('image/jpeg', 0.6);
		const payload = {
			frame_id: frameId,
			capture_ts,
			width: this.targetWidth,
			height: this.targetHeight,
			data_url
		};
		
		// Emit frame event and wait for response
		this.socket.emit('frame', payload);
		
		// Return a promise that resolves when we get the result
		return new Promise((resolve) => {
			const timeout = setTimeout(() => {
				console.log('⏰ [client] Timeout waiting for inference result');
				this.inFlight = false;
				this.pendingResolve = null;
				resolve(null);
			}, 10000);
			
			// Store the resolve function to call when we get the result
			this.pendingResolve = (result) => {
				console.log('✅ [client] Resolving with result');
				clearTimeout(timeout);
				resolve(result);
			};
		});
	}
}


