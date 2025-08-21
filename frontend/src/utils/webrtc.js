import io from 'socket.io-client';

let signalUrl = (import.meta.env.VITE_SIGNAL_URL) || `${location.protocol}//${location.hostname}:8080`;
try {
	const u = new URL(signalUrl);
	if ((u.hostname === 'localhost' || u.hostname === '127.0.0.1') && u.port && u.port !== '8080') {
		u.port = '8080';
		signalUrl = u.toString();
	}
} catch {}
console.log('🔗 [signal] url:', signalUrl);
const socket = io(signalUrl, { transports: ['websocket'], autoConnect: true });

// Expose socket for debugging
window.__webrtc_socket = socket;

// Add connection debugging
socket.on('connect', () => {
	console.log('🔗 [signal] Connected to server');
});

socket.on('disconnect', () => {
	console.log('🔗 [signal] Disconnected from server');
});

socket.on('connect_error', (error) => {
	console.error('🔗 [signal] Connection error:', error);
});

function uuid() {
	return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export async function startLocalCamera(constraints) {
	const base = constraints || { video: { facingMode: { ideal: 'environment' } }, audio: false };
	try {
		return await navigator.mediaDevices.getUserMedia(base);
	} catch (e) {
		console.warn('getUserMedia failed, retrying with relaxed constraints:', e?.message);
		const fallback = { video: true, audio: false };
		return await navigator.mediaDevices.getUserMedia(fallback);
	}
}

export async function initPeerConnection(role, localStream, metrics) {
	const pc = new RTCPeerConnection({
		iceServers: [{ urls: ['stun:stun.l.google.com:19302'] }]
	});
	if (localStream) {
		for (const track of localStream.getTracks()) pc.addTrack(track, localStream);
	}
	const joinId = new URLSearchParams(location.search).get('join') || uuid();
	const channel = pc.createDataChannel('metrics');
	channel.onmessage = (e) => {
		try { const msg = JSON.parse(e.data); metrics.handleSignalMessage(msg); } catch {}
	};

	const onIce = (ev) => { if (ev.candidate) socket.emit('ice', { joinId, candidate: ev.candidate }); };
	pc.addEventListener('icecandidate', onIce);

	const cleanup = () => {
		pc.removeEventListener('icecandidate', onIce);
		pc.close();
		try { channel.close(); } catch {}
	};

	// Expose a bandwidth sampler for bench scripts: window.__webrtc_bw()
	// Returns { uplinkKbps, downlinkKbps } using getStats deltas
	if (!window.__webrtc_bw) {
		window.__webrtc_bw = async () => {
			try {
				const stats = await pc.getStats();
				let bytesSent = 0, bytesRecv = 0, ts = 0;
				stats.forEach(s => {
					if (s.type === 'outbound-rtp' && !s.isRemote && s.kind === 'video') { bytesSent += s.bytesSent || 0; ts = Math.max(ts, s.timestamp||0); }
					if (s.type === 'inbound-rtp' && !s.isRemote && s.kind === 'video') { bytesRecv += s.bytesReceived || 0; ts = Math.max(ts, s.timestamp||0); }
				});
				const prev = window.__webrtc_bw_prev || { bytesSent: 0, bytesRecv: 0, ts };
				const dt = Math.max((ts - prev.ts) / 1000, 0.001);
				const uplinkKbps = Math.max(0, Math.round(((bytesSent - prev.bytesSent) * 8) / 1000 / dt));
				const downlinkKbps = Math.max(0, Math.round(((bytesRecv - prev.bytesRecv) * 8) / 1000 / dt));
				window.__webrtc_bw_prev = { bytesSent, bytesRecv, ts };
				return { uplinkKbps, downlinkKbps };
			} catch {
				return { uplinkKbps: 0, downlinkKbps: 0 };
			}
		};
	}

	return { pc, cleanup, joinId };
}

export async function createOfferForViewer(metrics, localStream) {
	// If a local stream is provided, add it so the phone can see the viewer's camera
	const { pc, cleanup, joinId } = await initPeerConnection('viewer', localStream || null, metrics);
	
	console.log('🖥️ [viewer] Created offer with joinId:', joinId);
	
	// Set up event handlers for the viewer side
	pc.ontrack = (event) => {
		console.log('🖥️ [viewer] Received remote track:', event.track.kind);
		// Set the remote stream to the videoRef for PC to display phone's camera
		if (event.streams && event.streams[0]) {
			console.log('🖥️ [viewer] Setting remote stream to videoRef');
			// Dispatch a custom event to notify App.jsx to set the remote stream
			window.dispatchEvent(new CustomEvent('remote-stream-received', { 
				detail: { stream: event.streams[0] } 
			}));
		}
	};
	
	pc.onconnectionstatechange = () => {
		console.log('🖥️ [viewer] Connection state:', pc.connectionState);
	};
	
	pc.oniceconnectionstatechange = () => {
		console.log('🖥️ [viewer] ICE connection state:', pc.iceConnectionState);
	};
	
	// Buffer for ICE candidates that arrive before remote description is set
	const iceCandidateBuffer = [];
	let remoteDescriptionSet = false;
	
	const offer = await pc.createOffer({ offerToReceiveVideo: true, offerToReceiveAudio: true });
	await pc.setLocalDescription(offer);
	console.log('🖥️ [viewer] Sending offer with joinId:', joinId);
	socket.emit('offer', { joinId, sdp: offer });

	socket.on('answer', async ({ joinId: id, sdp }) => {
		console.log('🖥️ [viewer] Received answer with joinId:', id, 'expected:', joinId, 'sdp type:', sdp?.type);
		if (id !== joinId) {
			console.log('🖥️ [viewer] Ignoring answer with wrong joinId');
			return;
		}
		console.log('🖥️ [viewer] Processing answer, setting remote description...');
		try {
			await pc.setRemoteDescription(new RTCSessionDescription(sdp));
			remoteDescriptionSet = true;
			console.log('🖥️ [viewer] Remote description set successfully');
			
			// Process any buffered ICE candidates
			while (iceCandidateBuffer.length > 0) {
				const candidate = iceCandidateBuffer.shift();
				try {
					await pc.addIceCandidate(candidate);
					console.log('🖥️ [viewer] Added buffered ICE candidate');
				} catch (e) {
					console.log('🖥️ [viewer] Buffered ICE candidate error:', e.message);
				}
			}
		} catch (e) {
			console.error('🖥️ [viewer] Error setting remote description:', e);
		}
	});
	
	socket.on('ice', async ({ joinId: id, candidate }) => { 
		if (id === joinId) {
			if (!remoteDescriptionSet) {
				// Buffer the candidate if remote description isn't set yet
				iceCandidateBuffer.push(candidate);
				console.log('🖥️ [viewer] Buffered ICE candidate (remote description not set yet)');
			} else {
				try {
					await pc.addIceCandidate(candidate);
					console.log('🖥️ [viewer] Added ICE candidate');
				} catch (e) {
					console.log('🖥️ [viewer] ICE candidate error:', e.message);
				}
			}
		}
	});
	
	return { pc, cleanup, offer, joinId };
}

export async function handleAnswerFromPhone(pc, answer) {
	await pc.setRemoteDescription(new RTCSessionDescription(answer));
}

// Phone side flow
export async function joinAsPhone(metrics, localStream) {
	const joinId = new URLSearchParams(location.search).get('join');
	if (!joinId) throw new Error('Missing join parameter in URL');
	console.log('📱 [phone] Joining with joinId from URL:', joinId);
	
	// Create peer connection with the specific joinId from URL
	const pc = new RTCPeerConnection({
		iceServers: [{ urls: ['stun:stun.l.google.com:19302'] }]
	});
	if (localStream) {
		for (const track of localStream.getTracks()) pc.addTrack(track, localStream);
	}
	
	const channel = pc.createDataChannel('metrics');
	channel.onmessage = (e) => {
		try { const msg = JSON.parse(e.data); metrics.handleSignalMessage(msg); } catch {}
	};

	const onIce = (ev) => { if (ev.candidate) socket.emit('ice', { joinId, candidate: ev.candidate }); };
	pc.addEventListener('icecandidate', onIce);

	const cleanup = () => {
		pc.removeEventListener('icecandidate', onIce);
		pc.close();
		try { channel.close(); } catch {}
	};
	
	// Set up event handlers for the phone side
	pc.ontrack = (event) => {
		console.log('📱 [phone] Received remote track:', event.track.kind);
		// Set the remote stream to the remoteVideoRef for phone to display PC's camera
		if (event.streams && event.streams[0]) {
			console.log('📱 [phone] Setting remote stream to remoteVideoRef');
			// Dispatch a custom event to notify App.jsx to set the remote stream
			window.dispatchEvent(new CustomEvent('remote-stream-received', { 
				detail: { stream: event.streams[0] } 
			}));
		}
	};
	
	// Buffer for ICE candidates that arrive before remote description is set
	const iceCandidateBuffer = [];
	let remoteDescriptionSet = false;
	
		// Wait for matching offer with same joinId
	console.log('📱 [phone] Waiting for offer with joinId:', joinId);
	const offerPayload = await new Promise((resolve, reject) => {
		const timeout = setTimeout(() => {
			socket.off('offer', handler);
			// Create a custom timeout event that the UI can handle
			const timeoutEvent = new CustomEvent('webrtc-timeout', { 
				detail: { 
					joinId, 
					message: `Timeout waiting for offer with joinId: ${joinId}. Make sure PC is ready and QR code is scanned correctly.`,
					retry: () => {
						console.log('📱 [phone] Retrying connection...');
						// Clean up socket connection and re-emit retry event
						if (socket) {
							socket.disconnect();
							socket.connect();
						}
						// Re-emit the timeout event to trigger retry
						window.dispatchEvent(new CustomEvent('webrtc-retry', { detail: { joinId } }));
					}
				} 
			});
			window.dispatchEvent(timeoutEvent);
			reject(new Error(`Timeout waiting for offer with joinId: ${joinId}`));
		}, 30000); // 30 second timeout - give more time
		
		const handler = (payload) => {
			console.log('📱 [phone] Received offer payload:', payload);
			if (payload?.joinId === joinId) {
				clearTimeout(timeout);
				socket.off('offer', handler);
				resolve(payload);
			} else {
				console.log('📱 [phone] Ignoring offer with wrong joinId:', payload?.joinId, 'expected:', joinId);
			}
		};
		socket.on('offer', handler);
	});
	
	console.log('📱 [phone] Received offer, creating answer...');
	const offer = new RTCSessionDescription(offerPayload.sdp);
	await pc.setRemoteDescription(offer);
	remoteDescriptionSet = true;
	
	// Process any buffered ICE candidates
	while (iceCandidateBuffer.length > 0) {
		const candidate = iceCandidateBuffer.shift();
		try {
			await pc.addIceCandidate(candidate);
			console.log('📱 [phone] Added buffered ICE candidate');
		} catch (e) {
			console.log('📱 [phone] Buffered ICE candidate error:', e.message);
		}
	}
	
	const answer = await pc.createAnswer();
	await pc.setLocalDescription(answer);
	console.log('📱 [phone] Sending answer with joinId:', joinId, 'answer:', answer);
	socket.emit('answer', { joinId, sdp: answer });
	
	// Wait a moment to ensure answer is sent
	await new Promise(resolve => setTimeout(resolve, 100));
	
	socket.on('ice', async ({ joinId: id, candidate }) => { 
		if (id === joinId) {
			if (!remoteDescriptionSet) {
				// Buffer the candidate if remote description isn't set yet
				iceCandidateBuffer.push(candidate);
				console.log('📱 [phone] Buffered ICE candidate (remote description not set yet)');
			} else {
				try {
					await pc.addIceCandidate(candidate);
					console.log('📱 [phone] Added ICE candidate');
				} catch (e) {
					console.log('📱 [phone] ICE candidate error:', e.message);
				}
			}
		}
	});
	
	// Add error handling for socket
	socket.on('error', (error) => {
		console.error('📱 [phone] Socket error:', error);
	});
	
	socket.on('disconnect', (reason) => {
		console.log('📱 [phone] Socket disconnected:', reason);
	});
	
	return { pc, cleanup };
}

export { signalUrl };


