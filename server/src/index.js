import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import cors from 'cors';
import { InferenceServer } from './inference.js';
import { runDetrOnDataUrl } from './transformers-infer.js';
import 'dotenv/config';
import os from 'os';

const app = express();
const server = createServer(app);
const io = new Server(server, {
	cors: {
		origin: '*',
		methods: ['GET', 'POST']
	}
});

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));

// Health check endpoint
app.get('/health', (req, res) => {
	const nets = os.networkInterfaces();
	const lanIps = [];
	for (const name of Object.keys(nets)) {
		for (const net of nets[name] || []) {
			if (net.family === 'IPv4' && !net.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(net.address)) {
				lanIps.push(net.address);
			}
		}
	}
	res.json({
		status: 'ok',
		timestamp: new Date().toISOString(),
		api: {
			configured: !!process.env.HUGGINGFACE_API_KEY && process.env.HUGGINGFACE_API_KEY !== 'your_api_key_here',
			model: process.env.MODEL_NAME || 'facebook/detr-resnet-50'
		},
		server: {
			port: process.env.PORT || 8080,
			mode: process.env.NODE_ENV || 'development',
			lanIps
		}
	});
});

// Minimal page to expose bandwidth via window.__webrtc_bw
app.get('/bench-stats', (_req, res) => {
  res.type('html').send(`<!doctype html><html><body>
  <script>
    async function poll(){
      try{ const f = window.opener && window.opener.__webrtc_bw ? await window.opener.__webrtc_bw() : null;
        document.body.textContent = f ? JSON.stringify(f) : '{}'; }catch(e){ document.body.textContent = '{}'; }
      setTimeout(poll, 1000);
    }
    poll();
  </script>
  </body></html>`);
});

// Test API connection endpoint
app.get('/test-api', async (req, res) => {
	try {
		if (!process.env.HUGGINGFACE_API_KEY || process.env.HUGGINGFACE_API_KEY === 'your_api_key_here') {
			return res.json({
				status: 'error',
				message: 'API key not configured',
				configured: false
			});
		}

		const modelName = process.env.MODEL_NAME || 'facebook/detr-resnet-50';
		const apiUrl = `https://api-inference.huggingface.co/models/${modelName}`;
		
		const response = await fetch(apiUrl, {
			method: 'GET',
			headers: {
				'Authorization': `Bearer ${process.env.HUGGINGFACE_API_KEY}`
			}
		});

		if (response.ok) {
			res.json({
				status: 'success',
				message: 'API connection successful',
				configured: true,
				model: modelName,
				apiStatus: response.status
			});
		} else {
			res.json({
				status: 'error',
				message: `API connection failed: ${response.status} ${response.statusText}`,
				configured: true,
				model: modelName,
				apiStatus: response.status
			});
		}
	} catch (error) {
		res.json({
			status: 'error',
			message: `API test failed: ${error.message}`,
			configured: !!process.env.HUGGINGFACE_API_KEY,
			error: error.message
		});
	}
});

// Test mock detections endpoint
app.get('/test-mock', async (req, res) => {
	try {
		const inference = new InferenceServer();
		await inference.init();
		
		// Force mock mode by not providing API key
		inference.mockMode = true;
		
		const mockResult = await inference.infer({
			width: 640,
			height: 480,
			frame_id: Date.now(),
			capture_ts: Date.now(),
			data_url: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAv/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFQEBAQAAAAAAAAAAAAAAAAAAAAX/xAAUEQEAAAAAAAAAAAAAAAAAAAAA/9oADAMBAAIRAxAAPwA/8A'
		});
		
		res.json({
			status: 'success',
			message: 'Mock detections generated successfully',
			result: mockResult,
			detectionCount: mockResult.detections?.length || 0
		});
	} catch (error) {
		res.json({
			status: 'error',
			message: error.message
		});
	}
});

// Optional JS-Transformers route (local DETR in Node)
app.post('/infer-js', async (req, res) => {
  try {
    const { data_url, width, height, frame_id, capture_ts } = req.body || {};
    if (!data_url) return res.status(400).json({ error: 'missing data_url' });
    const detections = await runDetrOnDataUrl({ dataUrl: data_url, width, height, threshold: 0.5 });
    const now = Date.now();
    res.json({
      frame_id: frame_id ?? now,
      capture_ts: capture_ts ?? now,
      recv_ts: now,
      inference_ts: Date.now(),
      detections,
      model: 'Xenova/detr-resnet-50'
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

	// Initialize inference server
	const inference = new InferenceServer();
	await inference.init();
	
	// Optional: allow forcing mock via env toggle
	if (process.env.FORCE_MOCK === '1') {
		inference.mockMode = true;
		console.warn('⚠️  [server] FORCE_MOCK=1 enabled — returning demo detections');
	}

// Socket.IO connection handling
io.on('connection', (socket) => {
	console.log('Client connected:', socket.id);

	// --- Lightweight signaling relay for WebRTC ---
	// We simply broadcast to other clients; the payload contains joinId to match peers
	socket.on('offer', (payload) => {
		try {
			console.log('📡 [signal] offer', { from: socket.id, joinId: payload?.joinId });
			socket.broadcast.emit('offer', payload);
		} catch (e) { console.error('signal offer error', e); }
	});

	socket.on('answer', (payload) => {
		try {
			console.log('📡 [signal] answer', { from: socket.id, joinId: payload?.joinId });
			socket.broadcast.emit('answer', payload);
		} catch (e) { console.error('signal answer error', e); }
	});

	socket.on('ice', (payload) => {
		try {
			// optional: filter undefined candidates
			if (!payload?.candidate) return;
			console.log('📡 [signal] ice', { from: socket.id, joinId: payload?.joinId });
			socket.broadcast.emit('ice', payload);
		} catch (e) { console.error('signal ice error', e); }
	});
	
	socket.on('frame', async (payload) => {
		try {
			console.log('📸 [server] Processing frame:', payload.frame_id, 'from client:', socket.id);
			let result;
			try {
				const detections = await runDetrOnDataUrl({
					dataUrl: payload?.data_url || payload?.dataUrl,
					width: payload?.width,
					height: payload?.height,
					threshold: 0.7
				});
				const now = Date.now();
				result = {
					frame_id: payload?.frame_id ?? now,
					capture_ts: payload?.capture_ts ?? now,
					recv_ts: now,
					inference_ts: Date.now(),
					detections,
					model: 'Xenova/detr-resnet-50',
					mode: 'node-transformers'
				};
			} catch (e) {
				console.warn('⚠️ [server] Node Transformers failed, falling back:', e.message);
				result = await inference.infer(payload);
			}
			console.log('🎯 [server] Inference result:', result.detections?.length || 0, 'detections');
			socket.emit('inference_result', result);
		} catch (error) {
			console.error('❌ [server] Inference error:', error);
			socket.emit('inference_error', { error: error.message });
		}
	});
	
	socket.on('disconnect', () => {
		console.log('Client disconnected:', socket.id);
	});
});

const port = process.env.PORT || 8080;
server.listen(port, () => {
	console.log(`Server listening on ${port}`);
});


