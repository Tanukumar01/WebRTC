export function drawOverlay(ctx, canvas, detections, options = { clear: true }) {
	if (options.clear) {
		ctx.clearRect(0, 0, canvas.width, canvas.height);
	}
	ctx.lineWidth = 2;
	ctx.font = '14px sans-serif';
	for (const det of detections) {
		const x = det.xmin * canvas.width;
		const y = det.ymin * canvas.height;
		const w = (det.xmax - det.xmin) * canvas.width;
		const h = (det.ymax - det.ymin) * canvas.height;
		const isPerson = String(det.label).toLowerCase().includes('person');
		ctx.strokeStyle = isPerson ? '#00c853' : '#ff1744';
		ctx.fillStyle = 'rgba(0,0,0,0.6)';
		ctx.strokeRect(x, y, w, h);
		const label = `${det.label} ${(det.score * 100).toFixed(1)}%`;
		const textW = ctx.measureText(label).width + 8;
		const tx = Math.max(0, Math.min(canvas.width - textW, x));
		const ty = Math.max(0, y - 18);
		ctx.fillRect(tx, ty, textW, 18);
		ctx.fillStyle = '#ffffff';
		ctx.fillText(label, tx + 4, ty + 13);
	}
}


