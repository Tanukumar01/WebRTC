import QRCode from 'qrcode';

export async function generateJoinQR(containerId, url) {
	const container = document.getElementById(containerId);
	if (!container) return;
	container.innerHTML = '';
	const canvas = document.createElement('canvas');
	container.appendChild(canvas);
	await QRCode.toCanvas(canvas, url, { width: 240 });
}


