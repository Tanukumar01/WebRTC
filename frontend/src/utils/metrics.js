function percentile(values, p) {
	if (!values.length) return 0;
	const sorted = [...values].sort((a, b) => a - b);
	const idx = Math.floor((p / 100) * (sorted.length - 1));
	return sorted[idx];
}

export class MetricsCollector {
	constructor() {
		this.frames = 0;
		this.lastFpsReset = performance.now();
		this.e2e = [];
		this.server = [];
		this.net = [];
	}

	getFps() {
		const now = performance.now();
		const elapsed = (now - this.lastFpsReset) / 1000;
		const fps = this.frames / Math.max(elapsed, 0.001);
		this.frames = 0;
		this.lastFpsReset = now;
		return Math.round(fps);
	}

	recordE2E(frameId, startTs, endTs) {
		this.frames += 1;
		this.e2e.push(endTs - startTs);
		if (this.e2e.length > 1000) this.e2e.splice(0, 500);
	}

	recordServerLatency(ms) {
		this.server.push(ms);
		if (this.server.length > 1000) this.server.splice(0, 500);
	}

	recordNetworkLatency(ms) {
		this.net.push(ms);
		if (this.net.length > 1000) this.net.splice(0, 500);
	}

	getLatencySummary() {
		return {
			e2eP50: Math.round(percentile(this.e2e, 50)),
			e2eP95: Math.round(percentile(this.e2e, 95)),
			serverP50: Math.round(percentile(this.server, 50)),
			netP50: Math.round(percentile(this.net, 50))
		};
	}

	handleSignalMessage(_msg) {
		// placeholder for future data channel metrics
	}
}


