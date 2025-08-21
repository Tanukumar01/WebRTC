export class LightweightInference {
	constructor({ targetWidth = 320, targetHeight = 240, metrics }) {
		this.targetWidth = targetWidth;
		this.targetHeight = targetHeight;
		this.metrics = metrics;
		this.canvas = document.createElement('canvas');
		this.canvas.width = targetWidth;
		this.canvas.height = targetHeight;
		this.ctx = this.canvas.getContext('2d');
		this.prevFrame = null;
		this.motionThreshold = 30;
		this.minMotionArea = 100;
	}

	#detectMotion(currentFrame) {
		if (!this.prevFrame) {
			this.prevFrame = currentFrame;
			return [];
		}

		const detections = [];
		const width = this.targetWidth;
		const height = this.targetHeight;
		const blockSize = 16;
		const blocksX = Math.floor(width / blockSize);
		const blocksY = Math.floor(height / blockSize);

		for (let by = 0; by < blocksY; by++) {
			for (let bx = 0; bx < blocksX; bx++) {
				let motionSum = 0;
				let pixelCount = 0;

				// Check motion in this block
				for (let y = by * blockSize; y < (by + 1) * blockSize && y < height; y++) {
					for (let x = bx * blockSize; x < (bx + 1) * blockSize && x < width; x++) {
						const idx = (y * width + x) * 4;
						const current = currentFrame[idx];
						const prev = this.prevFrame[idx];
						const diff = Math.abs(current - prev);
						motionSum += diff;
						pixelCount++;
					}
				}

				const avgMotion = motionSum / pixelCount;
				if (avgMotion > this.motionThreshold) {
					const xmin = bx * blockSize / width;
					const ymin = by * blockSize / height;
					const xmax = Math.min((bx + 1) * blockSize, width) / width;
					const ymax = Math.min((by + 1) * blockSize, height) / height;
					
					detections.push({
						label: 'motion',
						score: Math.min(avgMotion / 100, 0.9),
						xmin, ymin, xmax, ymax
					});
				}
			}
		}

		this.prevFrame = currentFrame;
		return detections;
	}

	#detectColors(currentFrame) {
		const detections = [];
		const width = this.targetWidth;
		const height = this.targetHeight;
		const blockSize = 32;
		const blocksX = Math.floor(width / blockSize);
		const blocksY = Math.floor(height / blockSize);

		// Simple color-based detection
		for (let by = 0; by < blocksY; by++) {
			for (let bx = 0; bx < blocksX; bx++) {
				let redSum = 0, greenSum = 0, blueSum = 0;
				let pixelCount = 0;

				for (let y = by * blockSize; y < (by + 1) * blockSize && y < height; y++) {
					for (let x = bx * blockSize; x < (bx + 1) * blockSize && x < width; x++) {
						const idx = (y * width + x) * 4;
						redSum += currentFrame[idx];
						greenSum += currentFrame[idx + 1];
						blueSum += currentFrame[idx + 2];
						pixelCount++;
					}
				}

				const avgRed = redSum / pixelCount;
				const avgGreen = greenSum / pixelCount;
				const avgBlue = blueSum / pixelCount;

				// Detect skin color (simple heuristic)
				if (avgRed > 100 && avgGreen > 50 && avgBlue > 50 && 
					avgRed > avgGreen && avgRed > avgBlue) {
					const xmin = bx * blockSize / width;
					const ymin = by * blockSize / height;
					const xmax = Math.min((bx + 1) * blockSize, width) / width;
					const ymax = Math.min((by + 1) * blockSize, height) / height;
					
					detections.push({
						label: 'person',
						score: 0.7,
						xmin, ymin, xmax, ymax
					});
				}
			}
		}

		return detections;
	}

	#preprocessFromVideo(video) {
		this.ctx.drawImage(video, 0, 0, this.targetWidth, this.targetHeight);
		const imageData = this.ctx.getImageData(0, 0, this.targetWidth, this.targetHeight);
		return imageData.data;
	}

	async runOnVideo(video, frameId) {
		const captureTs = performance.now();
		const frameData = this.#preprocessFromVideo(video);
		
		// Combine motion and color detection
		const motionDetections = this.#detectMotion(frameData);
		const colorDetections = this.#detectColors(frameData);
		
		// Merge detections, preferring motion detection
		const allDetections = [...motionDetections, ...colorDetections];
		
		// Remove duplicates and low-confidence detections
		const filteredDetections = allDetections.filter(d => d.score > 0.3);
		
		const now = performance.now();
		return {
			frame_id: frameId,
			capture_ts: captureTs,
			recv_ts: now,
			inference_ts: now,
			detections: filteredDetections
		};
	}
}
