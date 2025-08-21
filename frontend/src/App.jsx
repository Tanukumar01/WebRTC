import React, { useEffect, useMemo, useRef, useState } from 'react';
import { initPeerConnection, startLocalCamera, createOfferForViewer, handleAnswerFromPhone, joinAsPhone } from './utils/webrtc.js';
import { drawOverlay } from './utils/overlay.js';
import { InferenceWasm } from './utils/inference-wasm.js';
import { TransformersDetr } from './utils/inference-transformers.js';
import { LightweightInference } from './utils/inference-lightweight.js';
import { ServerInferenceClient } from './utils/inference-server.js';
import { MetricsCollector } from './utils/metrics.js';
import { generateJoinQR } from './utils/qrcode.js';
import VideoCanvas from './components/VideoCanvas.jsx';
import MetricsPanel from './components/MetricsPanel.jsx';
import QRJoin from './components/QRJoin.jsx';

export default function App() {
	const videoRef = useRef(null);
	const canvasRef = useRef(null);
	const localVideoRef = useRef(null); // For phone to show its own camera
	const remoteVideoRef = useRef(null); // For phone to show PC's camera
	const pcLocalVideoRef = useRef(null); // For PC page to show its own camera alongside phone
	const [detections, setDetections] = useState([]);
	const [mode, setMode] = useState((new URLSearchParams(location.search)).get('mode') || 'server');
	const [currentMode, setCurrentMode] = useState((new URLSearchParams(location.search)).get('mode') || 'server');
	const [isPhone, setIsPhone] = useState(false);
	const [solo, setSolo] = useState(false);
	const [joinUrl, setJoinUrl] = useState('');
	const [initError, setInitError] = useState('');
	const [wasmLoading, setWasmLoading] = useState(false);
	const metrics = useMemo(() => new MetricsCollector(), []);
	const [fps, setFps] = useState(0);
	const [latency, setLatency] = useState({ e2eP50: 0, e2eP95: 0, serverP50: 0, netP50: 0 });
	const [cameraReady, setCameraReady] = useState(false);
	const [cameraError, setCameraError] = useState('');
	const [connectionStatus, setConnectionStatus] = useState('disconnected');
	const [timeoutPopup, setTimeoutPopup] = useState(null);
	const cleanupRef = useRef(() => {});

	// Utility function to safely set video stream
	const setVideoStreamSafely = (videoElement, stream) => {
		if (!videoElement) return;
		
		// Stop any existing stream first
		if (videoElement.srcObject) {
			videoElement.srcObject.getTracks().forEach(track => track.stop());
		}
		
		// Set new stream
		videoElement.srcObject = stream;
		
		// Wait for the video to be ready before playing
		videoElement.onloadedmetadata = () => {
			videoElement.play().catch(e => console.error('Video play error:', e));
		};
	};

	const resetPhoneState = () => {
		console.log('📱 [App] Resetting phone state...');
		cleanupRef.current?.();
		setCameraReady(false);
		setConnectionStatus('disconnected');
		setCameraError('');
		setTimeoutPopup(null);
		// Clear video elements
		if (localVideoRef.current) {
			if (localVideoRef.current.srcObject) {
				localVideoRef.current.srcObject.getTracks().forEach(track => track.stop());
			}
			localVideoRef.current.srcObject = null;
		}
		if (remoteVideoRef.current) {
			if (remoteVideoRef.current.srcObject) {
				remoteVideoRef.current.srcObject.getTracks().forEach(track => track.stop());
			}
			remoteVideoRef.current.srcObject = null;
		}
	};

	const startPhoneCamera = async () => {
		try {
			console.log('📱 [App] Starting phone camera...');
			const stream = await startLocalCamera({ 
				video: { 
					facingMode: 'environment',
					width: { ideal: 1280 },
					height: { ideal: 720 }
				}, 
				audio: false 
			});
			
			console.log('📱 [App] Camera stream obtained:', stream);
			console.log('📱 [App] Stream tracks:', stream.getTracks());
			
			if (localVideoRef.current) {
				console.log('📱 [App] Setting video srcObject...');
				// Stop any existing stream first
				if (localVideoRef.current.srcObject) {
					localVideoRef.current.srcObject.getTracks().forEach(track => track.stop());
				}
				localVideoRef.current.srcObject = stream;
				
				// Add all event listeners
				localVideoRef.current.onloadedmetadata = () => {
					console.log('📱 [App] Local video loaded, dimensions:', localVideoRef.current.videoWidth, 'x', localVideoRef.current.videoHeight);
					// Force play the video
					localVideoRef.current.play().catch(e => console.error('📱 [App] Play error:', e));
				};
				localVideoRef.current.onplay = () => {
					console.log('📱 [App] Local video started playing');
				};
				localVideoRef.current.onerror = (e) => {
					console.error('📱 [App] Local video error:', e);
				};
				localVideoRef.current.onloadeddata = () => {
					console.log('📱 [App] Local video data loaded');
				};
				localVideoRef.current.oncanplay = () => {
					console.log('📱 [App] Local video can play');
				};
				localVideoRef.current.oncanplaythrough = () => {
					console.log('📱 [App] Local video can play through');
				};
				localVideoRef.current.onstalled = () => {
					console.log('📱 [App] Local video stalled');
				};
				localVideoRef.current.onwaiting = () => {
					console.log('📱 [App] Local video waiting');
				};
				
				// Force play immediately
				console.log('📱 [App] Attempting immediate play...');
				localVideoRef.current.play().then(() => {
					console.log('📱 [App] Immediate play successful');
				}).catch(e => {
					console.error('📱 [App] Immediate play error:', e);
					// Try again after a short delay
					setTimeout(() => {
						if (localVideoRef.current) {
							localVideoRef.current.play().catch(e2 => console.error('📱 [App] Retry play error:', e2));
						}
					}, 100);
				});
				
				// Force play after delays
				setTimeout(() => {
					if (localVideoRef.current) {
						console.log('📱 [App] Attempting delayed play...');
						localVideoRef.current.play().catch(e => console.error('📱 [App] Delayed play error:', e));
					}
				}, 500);
				
				setTimeout(() => {
					if (localVideoRef.current) {
						console.log('📱 [App] Attempting long delayed play...');
						localVideoRef.current.play().catch(e => console.error('📱 [App] Long delayed play error:', e));
					}
				}, 2000);
			}
			
			// Set camera ready first so user can see their camera
			setCameraReady(true);
			setCameraError('');
			
			// Ensure video element gets the stream immediately
			if (localVideoRef.current && stream) {
				console.log('📱 [App] Setting video srcObject immediately');
				localVideoRef.current.srcObject = stream;
				localVideoRef.current.play().catch(e => console.error('📱 [App] Immediate play error:', e));
			}
			
			// Try WebRTC connection in background
			try {
				console.log('📱 [App] Attempting WebRTC connection...');
				console.log('📱 [App] Local stream tracks:', stream.getTracks());
				const { pc, cleanup } = await joinAsPhone(metrics, stream);
				cleanupRef.current = cleanup;
				
				// Expose peer connection for debugging
				window.__webrtc_pc = pc;
				
				// Note: Remote stream handling is now done via the global event listener
				// This ensures consistent handling across both phone and PC sides
				
				// Add connection state monitoring
				pc.onconnectionstatechange = () => {
					console.log('📱 [App] Connection state:', pc.connectionState);
					setConnectionStatus(pc.connectionState);
					if (pc.connectionState === 'connected') {
						console.log('📱 [App] Successfully connected to viewer!');
					}
				};
				
				pc.oniceconnectionstatechange = () => {
					console.log('📱 [App] ICE connection state:', pc.iceConnectionState);
				};
			} catch (webrtcError) {
				console.error('📱 [App] WebRTC connection failed:', webrtcError);
				// Don't show error to user, just log it
				// User can still see their camera and use object detection
			}
		} catch (e) {
			console.error('📱 [App] Camera error:', e);
			setCameraError(e?.message || 'Unable to access camera');
		}
	};

	const startViewer = async () => {
		console.log('🖥️ [App] Starting viewer...');
		try {
			// Start local camera for PC
			const stream = await startLocalCamera({ 
				video: { 
					width: { ideal: 1280 },
					height: { ideal: 720 }
				}, 
				audio: true 
			});
			
			console.log('🖥️ [App] PC camera stream obtained:', stream);
			
			if (pcLocalVideoRef.current) {
				// Stop any existing stream first
				if (pcLocalVideoRef.current.srcObject) {
					pcLocalVideoRef.current.srcObject.getTracks().forEach(track => track.stop());
				}
				pcLocalVideoRef.current.srcObject = stream;
				pcLocalVideoRef.current.muted = true;
				// Wait for the video to be ready before playing
				pcLocalVideoRef.current.onloadedmetadata = () => {
				pcLocalVideoRef.current.play().catch(e => console.error('🖥️ [App] PC camera play error:', e));
				};
			}
			
			// Create WebRTC offer for phone to join
			const { pc, cleanup, joinId } = await createOfferForViewer(metrics, stream);
			cleanupRef.current = cleanup;
			
			// Expose peer connection for debugging
			window.__webrtc_pc = pc;
			
			// Generate join URL and QR code
			const joinHref = `${window.location.origin}/?join=${joinId}&role=phone&mode=${currentMode}`;
			setJoinUrl(joinHref);
			generateJoinQR('qr-container', joinHref);
			
			console.log('🖥️ [App] Viewer started, waiting for phone connection...');
		} catch (e) {
			console.error('🖥️ [App] Viewer error:', e);
		}
	};

	const startSoloCamera = async () => {
		try {
			const stream = await startLocalCamera({ video: true, audio: false });
			if (videoRef.current) {
				// Stop any existing stream first
				if (videoRef.current.srcObject) {
					videoRef.current.srcObject.getTracks().forEach(track => track.stop());
				}
				videoRef.current.srcObject = stream;
				// Wait for the video to be ready before playing
				videoRef.current.onloadedmetadata = () => {
					videoRef.current.play().catch(e => console.error('🖥️ [App] Solo camera play error:', e));
				};
			}
			setCameraReady(true);
			setCameraError('');
		} catch (e) {
			console.error(e);
			setCameraError(e?.message || 'Unable to access camera');
		}
	};

	useEffect(() => {
		const params = new URLSearchParams(location.search);
		const role = params.get('role');
		const urlMode = params.get('mode');
		
		if (role === 'phone') setIsPhone(true); 
		else if (role === 'viewer') setIsPhone(false);
		else {
			const userAgent = navigator.userAgent.toLowerCase();
			setIsPhone(/iphone|android/.test(userAgent));
		}
		
		// Update mode from URL
		if (urlMode) {
			setMode(urlMode);
			setCurrentMode(urlMode);
		}
		
		// Desktop-only local camera mode
		// Enable solo by default on desktop when there's no join param
		const wantSolo = params.get('solo') === '1' || params.get('local') === '1' || (!isPhone && !params.get('join'));
		setSolo(wantSolo);
	
	// Listen for WebRTC timeout events
	const handleTimeout = (event) => {
		console.log('📱 [App] WebRTC timeout detected:', event.detail);
		setTimeoutPopup(event.detail);
	};
	
	const handleRetry = (event) => {
		console.log('📱 [App] WebRTC retry requested:', event.detail);
		setTimeoutPopup(null);
		// Restart the phone camera connection
		if (isPhone) {
			setTimeout(() => {
				try { 
					resetPhoneState();
					// Then restart
					startPhoneCamera(); 
				} catch (e) {
					console.error('📱 [App] Retry failed:', e);
				}
			}, 1000);
		}
	};
	
	// Listen for remote stream received event
	const handleRemoteStream = (event) => {
		console.log('📱 [App] Remote stream received:', event.detail);
		if (isPhone) {
			// Phone side: set remote stream to remoteVideoRef
			if (remoteVideoRef.current && event.detail.stream) {
				console.log('📱 [App] Setting PC stream to phone remoteVideoRef');
				setVideoStreamSafely(remoteVideoRef.current, event.detail.stream);
			}
		} else {
			// PC side: set remote stream to videoRef (phone's camera)
			if (videoRef.current && event.detail.stream) {
				console.log('🖥️ [App] Setting phone stream to PC videoRef');
				console.log('🖥️ [App] Stream tracks:', event.detail.stream.getTracks());
				setVideoStreamSafely(videoRef.current, event.detail.stream);
			}
		}
	};
	
	window.addEventListener('webrtc-timeout', handleTimeout);
	window.addEventListener('webrtc-retry', handleRetry);
	window.addEventListener('remote-stream-received', handleRemoteStream);
	
	return () => {
		window.removeEventListener('webrtc-timeout', handleTimeout);
		window.removeEventListener('webrtc-retry', handleRetry);
		window.removeEventListener('remote-stream-received', handleRemoteStream);
		
		// Clean up all video streams
		cleanupRef.current?.();
		
		// Stop all video tracks
		[videoRef, localVideoRef, remoteVideoRef, pcLocalVideoRef].forEach(ref => {
			if (ref.current && ref.current.srcObject) {
				ref.current.srcObject.getTracks().forEach(track => track.stop());
				ref.current.srcObject = null;
			}
		});
		
		// Stop any test animations
		if (window.__test_animation_id) {
			cancelAnimationFrame(window.__test_animation_id);
		}
		if (window.__phone_test_animation_id) {
			cancelAnimationFrame(window.__phone_test_animation_id);
		}
	};
	}, []);

	useEffect(() => {
		if (!videoRef.current || !canvasRef.current) return;
		const ctx = canvasRef.current.getContext('2d');
		let rafId;
		const render = () => {
			// Use local video for phone, remote video for PC
			const activeVideo = isPhone ? localVideoRef.current : videoRef.current;
			if (activeVideo && activeVideo.readyState >= 2) {
				canvasRef.current.width = activeVideo.videoWidth;
				canvasRef.current.height = activeVideo.videoHeight;
				// Draw the live video frame first so the canvas always shows video even if the <video> element fails to paint
				try {
					ctx.drawImage(activeVideo, 0, 0, canvasRef.current.width, canvasRef.current.height);
				} catch {}
				// Then draw detection boxes on top without clearing the frame
				drawOverlay(ctx, canvasRef.current, detections, { clear: false });
			}
			rafId = requestAnimationFrame(render);
		};
		rafId = requestAnimationFrame(render);
		return () => cancelAnimationFrame(rafId);
	}, [detections, isPhone]);

	useEffect(() => {
		if (isPhone) {
			// Phone side: capture camera and send to peer (auto-start; also available via button)
			// On insecure origins (http), mediaDevices may be unavailable in Android Chrome unless a flag is set.
			// We still show the button so user gesture can trigger it when available.
			try { startPhoneCamera(); } catch {}
		} else if (solo) {
			// Desktop solo mode: use local webcam, no phone required
			startSoloCamera();
		} else {
			// Viewer side: create offer, show QR for phone to join
			(async () => {
				// Start local camera on PC so the phone can see it too
				let pcLocalStream = null;
				try {
					pcLocalStream = await startLocalCamera({ video: true, audio: true });
				} catch {}
				// Fallback: show PC local camera in the main player until phone connects
				try {
					if (pcLocalStream && videoRef.current && !videoRef.current.srcObject) {
						console.log('🛟 [App] Using PC local camera as temporary main video until phone connects');
						videoRef.current.srcObject = pcLocalStream;
						await videoRef.current.play().catch(() => {});
					}
				} catch {}
				const { pc, cleanup, offer, joinId } = await createOfferForViewer(metrics, pcLocalStream);
				cleanupRef.current = cleanup;
				// Use the current page's URL to ensure consistency
				const publicOrigin = window.location.origin;
				// Use server mode for reliable object detection with mock detections
				const joinHref = `${publicOrigin}?join=${joinId}&role=phone&mode=server`;
				setJoinUrl(joinHref);
				generateJoinQR('qr-container', joinHref);
				pc.ontrack = (e) => {
					console.log('🎥 [App] Received remote stream:', e.streams[0]);
					console.log('🎥 [App] Stream tracks:', e.streams[0].getTracks());
					
					if (videoRef.current) {
						console.log('🎥 [App] Setting video srcObject for remote stream...');
						// Use the utility function to safely set the stream (replaces fallback)
						setVideoStreamSafely(videoRef.current, e.streams[0]);
						
						// Add additional event listeners for debugging
						videoRef.current.onloadedmetadata = () => {
							console.log('🎥 [App] Video metadata loaded, dimensions:', videoRef.current.videoWidth, 'x', videoRef.current.videoHeight);
						};
						videoRef.current.onplay = () => {
							console.log('🎥 [App] Video started playing');
						};
						videoRef.current.onerror = (e) => {
							console.error('🎥 [App] Video error:', e);
						};
						videoRef.current.onloadeddata = () => {
							console.log('🎥 [App] Video data loaded');
						};
						videoRef.current.oncanplay = () => {
							console.log('🎥 [App] Video can play');
						};
						videoRef.current.oncanplaythrough = () => {
							console.log('🎥 [App] Video can play through');
						};
						
						// Force play the video immediately
						console.log('🎥 [App] Attempting to play remote video...');
						videoRef.current.play().then(() => {
							console.log('🎥 [App] Remote video play successful');
						}).catch(e => {
							console.error('🎥 [App] Remote video play error:', e);
							// Try again after a short delay
							setTimeout(() => {
								if (videoRef.current) {
									videoRef.current.play().catch(e2 => console.error('🎥 [App] Retry play error:', e2));
								}
							}, 100);
						});
						
						// Force play again after delays
						setTimeout(() => {
							if (videoRef.current) {
								console.log('🎥 [App] Attempting delayed remote video play...');
								videoRef.current.play().catch(e => console.error('🎥 [App] Delayed play error:', e));
							}
						}, 500);
						
						setTimeout(() => {
							if (videoRef.current) {
								console.log('🎥 [App] Attempting long delayed remote video play...');
								videoRef.current.play().catch(e => console.error('🎥 [App] Long delayed play error:', e));
							}
						}, 2000);
					}
				};
				
				// Add connection state monitoring for viewer
				pc.onconnectionstatechange = () => {
					console.log('🖥️ [App] Viewer connection state:', pc.connectionState);
					setConnectionStatus(pc.connectionState);
				};
				window.__handlePhoneAnswer = async (answer) => {
					await handleAnswerFromPhone(pc, answer);
				};
			})();
		}
		return () => cleanupRef.current?.();
	}, [isPhone, mode, metrics, solo]);

	useEffect(() => {
		if (mode === 'lightweight') {
			let cancelled = false;
			
			const initLightweight = async () => {
				try {
					setWasmLoading(true);
					setInitError('');
					console.log('🚀 [App] Initializing lightweight inference...');
					const infer = new LightweightInference({ targetWidth: 320, targetHeight: 240, metrics });
					
					const processLoop = async () => {
						let lastTs = performance.now();
						while (!cancelled) {
							const activeVideo = isPhone ? localVideoRef.current : videoRef.current;
							if (!activeVideo || activeVideo.readyState < 2) {
								await new Promise(r => setTimeout(r, 30));
								continue;
							}
							try {
								const startTs = performance.now();
								const frameId = Math.floor(startTs);
								const result = await infer.runOnVideo(activeVideo, frameId);
								setDetections(result.detections);
								metrics.recordE2E(frameId, startTs, performance.now());
							} catch (e) {
								console.error('Lightweight inference failed:', e);
								setInitError('Lightweight inference failed: ' + e.message);
								break;
							}
							const now = performance.now();
							if (now - lastTs >= 1000) {
								setFps(metrics.getFps());
								const l = metrics.getLatencySummary();
								setLatency(l);
								lastTs = now;
							}
							const sleep = Math.max(0, 66 - (performance.now() - startTs));
							await new Promise(r => setTimeout(r, sleep));
						}
					};
					
					processLoop();
				} catch (e) {
					console.error('Lightweight initialization failed:', e);
					setInitError('Lightweight inference failed to initialize: ' + e.message);
				} finally {
					setWasmLoading(false);
				}
			};
			
			initLightweight();
			return () => { cancelled = true; };
		}
	}, [mode, metrics]);

	useEffect(() => {
		if (mode !== 'wasm') return;
		let cancelled = false;
		
		const initWasm = async () => {
			try {
				setWasmLoading(true);
				setInitError('');
				console.log('🚀 [App] Initializing browser inference...');
				let infer;
				try {
					infer = new TransformersDetr({ targetWidth: 640, targetHeight: 480, metrics, threshold: 0.5 });
					await infer.readyPromise;
					console.log('✅ [App] Using Transformers.js DETR (WASM)');
				} catch (e) {
					console.warn('⚠️ [App] DETR init failed, falling back to ONNX WASM:', e?.message);
		const inferFallback = new InferenceWasm({ targetWidth: 320, targetHeight: 240, metrics });
					await inferFallback.readyPromise;
					infer = inferFallback;
					console.log('✅ [App] Using ONNX Runtime Web fallback');
				}
				
		const processLoop = async () => {
			let lastTs = performance.now();
			while (!cancelled) {
						const activeVideo = isPhone ? localVideoRef.current : videoRef.current;
						if (!activeVideo || activeVideo.readyState < 2) {
					await new Promise(r => setTimeout(r, 30));
					continue;
				}
				try {
					const startTs = performance.now();
					const frameId = Math.floor(startTs);
							const result = await infer.runOnVideo(activeVideo, frameId);
					setDetections(result.detections);
					metrics.recordE2E(frameId, startTs, performance.now());
				} catch (e) {
					console.error('WASM/DETR inference failed:', e);
							setInitError('WASM/DETR inference failed: ' + e.message);
					break;
				}
				const now = performance.now();
				if (now - lastTs >= 1000) {
					setFps(metrics.getFps());
					const l = metrics.getLatencySummary();
					setLatency(l);
					lastTs = now;
				}
				const sleep = Math.max(0, 66 - (performance.now() - startTs));
				await new Promise(r => setTimeout(r, sleep));
			}
		};
				
		processLoop();
			} catch (e) {
				console.error('Browser inference initialization failed:', e);
				setInitError('WASM/DETR model failed to load: ' + e.message + '. Try switching to Server mode.');
				// Auto-fallback to server mode after 3 seconds
				setTimeout(() => {
					if (mode === 'wasm') {
						console.log('🔄 [App] Auto-falling back to server mode');
						setMode('server');
					}
				}, 3000);
			} finally {
				setWasmLoading(false);
			}
		};
		
		initWasm();
		return () => { cancelled = true; };
	}, [mode, metrics]);

	useEffect(() => {
		if (mode !== 'server') return;
		let cancelled = false;
		// Connect directly to backend on 8080 in dev to avoid misconfigured envs
		const inferUrl = `${location.protocol}//${location.hostname}:8080`;
		console.log('🔗 [frontend] Connecting to server:', inferUrl);
		const client = new ServerInferenceClient({ url: inferUrl, metrics, targetWidth: 320, targetHeight: 240 });
		const loop = async () => {
			let lastTs = performance.now();
			while (!cancelled) {
				const activeVideo = isPhone ? localVideoRef.current : videoRef.current;
				if (!activeVideo || activeVideo.readyState < 2) { 
					await new Promise(r => setTimeout(r, 50)); 
					continue; 
				}
				const startTs = performance.now();
				const frameId = Math.floor(startTs);
				const resp = await client.processLatestFrame(activeVideo, frameId);
				if (resp?.detections) {
					console.log('🎯 [frontend] Received detections:', resp.detections.length, 'objects');
					setDetections(resp.detections);
					metrics.recordE2E(frameId, startTs, performance.now());
				} else if (resp) {
					console.log('⚠️ [frontend] Response without detections:', resp);
				}
				const now = performance.now();
				if (now - lastTs >= 1000) {
					setFps(metrics.getFps());
					const l = metrics.getLatencySummary();
					setLatency(l);
					lastTs = now;
				}
				await new Promise(r => setTimeout(r, 16));
			}
		};
		loop();
		return () => { cancelled = true; };
	}, [mode, metrics]);

	return (
		<div className="min-h-screen">
			{/* Timeout Popup (hidden on phone) */}
			{timeoutPopup && !isPhone && (
				<div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
					<div className="bg-white rounded-lg p-6 max-w-md mx-4 shadow-xl">
						<div className="flex items-center mb-4">
							<div className="text-red-500 text-2xl mr-3">⚠️</div>
							<h3 className="text-lg font-semibold text-gray-900">Connection Timeout</h3>
						</div>
						<p className="text-gray-600 mb-4">
							{timeoutPopup.message}
						</p>
						<div className="text-sm text-gray-500 mb-4">
							<strong>Join ID:</strong> {timeoutPopup.joinId}
						</div>
						<div className="flex gap-3">
							<button 
								onClick={() => {
									timeoutPopup.retry();
									setTimeoutPopup(null);
								}}
								className="btn btn-primary flex-1"
							>
								🔄 Retry Connection
							</button>
							<button 
								onClick={() => setTimeoutPopup(null)}
								className="btn btn-outline flex-1"
							>
								❌ Close
							</button>
						</div>
					</div>
				</div>
			)}
			
			<div className="navbar bg-base-200 sticky top-0 z-10 border-b border-base-300">
				<div className="max-w-6xl w-full mx-auto">
					<div className="flex-1">
						<a className="btn btn-ghost normal-case text-xl">WebRTC + ML Demo <span className="text-primary">({currentMode})</span></a>
					</div>
					<div className="flex-none gap-2">
						<div className="join">
							<button onClick={() => { setMode('lightweight'); setCurrentMode('lightweight'); }} className={`btn join-item ${currentMode==='lightweight'?'btn-primary':''}`}>Light</button>
							<button onClick={() => { setMode('wasm'); setCurrentMode('wasm'); }} className={`btn join-item ${currentMode==='wasm'?'btn-primary':''}`}>WASM</button>
							<button onClick={() => { setMode('server'); setCurrentMode('server'); }} className={`btn join-item ${currentMode==='server'?'btn-primary':''}`}>Server</button>
						</div>
					</div>
				</div>
			</div>

			<main className="max-w-6xl mx-auto px-4 py-6 grid md:grid-cols-[1fr_360px] gap-6">
				<section>
					{/* Error alerts hidden per request */}
					{connectionStatus !== 'disconnected' && (
						<div className={`alert mb-4 ${connectionStatus === 'connected' ? 'alert-success' : 'alert-warning'}`}>
							<span>Connection: {connectionStatus}</span>
						</div>
					)}
					{isPhone && cameraReady && connectionStatus === 'camera-only' && (
						<div className="alert alert-warning mb-4">
							<span>📱 Camera Only Mode: Showing your camera. WebRTC connection disabled. Object detection still works.</span>
						</div>
					)}
					{isPhone && cameraReady && connectionStatus !== 'camera-only' && (
						<div className="alert alert-info mb-4">
							<span>📱 Phone Mode: Showing your camera + PC camera. Object detection runs on your camera.</span>
						</div>
					)}
					{!isPhone && connectionStatus === 'connected' && (
						<div className="alert alert-info mb-4">
							<span>🖥️ PC Mode: Showing phone camera. Object detection runs on phone camera.</span>
						</div>
					)}
					{isPhone && new URLSearchParams(location.search).get('join') && !cameraReady && (
						<div className="alert alert-success mb-4">
							<span>✅ Correct URL! You have the join parameter. Click "Start Camera" to begin.</span>
						</div>
					)}
					{wasmLoading ? (
						<div className="alert alert-info mb-4">
							<span className="loading loading-spinner loading-sm"></span>
							{mode === 'lightweight' ? 'Initializing lightweight detection...' : 
							 mode === 'wasm' ? 'Loading WASM model (50MB)... This may take a moment on mobile devices.' :
							 'Initializing inference...'}
						</div>
					) : null}
					{/* Main video display */}
					<div className="video-wrap rounded-xl overflow-hidden shadow-2xl">
						{isPhone && cameraReady ? (
							<>
								<video 
									ref={localVideoRef} 
									autoPlay 
									playsInline 
									muted 
									className="w-full h-full object-cover"
									style={{ backgroundColor: '#1f2937' }}
								/>
								<canvas 
									ref={canvasRef} 
									className="absolute inset-0 w-full h-full pointer-events-none z-10"
									style={{ opacity: 0.5 }}
								/>
								{/* Debug overlay */}
								<div className="absolute top-2 right-2 bg-black bg-opacity-50 text-white px-2 py-1 rounded text-xs z-20">
									📱 Phone Camera
								</div>
								{/* Debug info */}
								<div className="absolute bottom-2 left-2 bg-black bg-opacity-50 text-white px-2 py-1 rounded text-xs">
									Camera: {cameraReady ? '✅' : '❌'} | Video: {localVideoRef.current?.readyState || '?'} | Stream: {localVideoRef.current?.srcObject ? '✅' : '❌'}
								</div>
								{/* Test overlay to verify video element works */}
								{localVideoRef.current?.readyState === 0 && (
									<div className="absolute inset-0 bg-red-500 bg-opacity-50 flex items-center justify-center">
										<div className="text-white text-center">
											<div className="text-2xl mb-2">🎥</div>
											<div className="text-sm">Video not loaded</div>
											<div className="text-xs">ReadyState: {localVideoRef.current?.readyState}</div>
										</div>
									</div>
								)}
							</>
						) : (
							<>
								<video 
									ref={videoRef} 
									autoPlay 
									playsInline 
									muted={!isPhone}
									className="w-full h-full object-cover"
									style={{ 
										backgroundColor: '#000',
										minHeight: '480px',
										display: 'block',
										position: 'relative',
										zIndex: 1,
										border: '2px solid red'
									}}
									onLoadStart={() => console.log('🎥 [App] Video load started')}
									onLoadedMetadata={() => {
										console.log('🎥 [App] Video metadata loaded');
										console.log('🎥 [App] Video dimensions:', videoRef.current?.videoWidth, 'x', videoRef.current?.videoHeight);
										console.log('🎥 [App] Video readyState:', videoRef.current?.readyState);
									}}
									onLoadedData={() => {
										console.log('🎥 [App] Video data loaded');
										console.log('🎥 [App] Video currentTime:', videoRef.current?.currentTime);
										console.log('🎥 [App] Video duration:', videoRef.current?.duration);
									}}
									onCanPlay={() => {
										console.log('🎥 [App] Video can play');
										console.log('🎥 [App] Video paused:', videoRef.current?.paused);
									}}
									onPlay={() => {
										console.log('🎥 [App] Video started playing');
										console.log('🎥 [App] Video paused:', videoRef.current?.paused);
									}}
									onPause={() => console.log('🎥 [App] Video paused')}
									onError={(e) => console.error('🎥 [App] Video error:', e)}
									onStalled={() => console.log('🎥 [App] Video stalled')}
									onWaiting={() => console.log('🎥 [App] Video waiting')}
									onSuspend={() => console.log('🎥 [App] Video suspended')}
									onAbort={() => console.log('🎥 [App] Video aborted')}
									onEmptied={() => console.log('🎥 [App] Video emptied')}
								/>
								<canvas 
									ref={canvasRef} 
									className="absolute inset-0 w-full h-full pointer-events-none z-10"
									style={{ opacity: 0.5 }}
								/>
								{/* Debug overlay for PC side */}
								{(!videoRef.current || videoRef.current.readyState < 2) && (
									<div className="absolute inset-0 bg-black bg-opacity-50 flex items-center justify-center z-20">
										<div className="text-white text-center">
											<div className="text-2xl mb-2">🎥</div>
											<div className="text-sm">Waiting for phone camera stream...</div>
											<div className="text-xs">
												ReadyState: {videoRef.current?.readyState || '?'} | 
												Stream: {videoRef.current?.srcObject ? '✅' : '❌'} |
												Connection: {connectionStatus}
											</div>
										</div>
									</div>
								)}
							</>
						)}
					</div>
					
					{/* Phone side: Show both local and remote video */}
					{isPhone && cameraReady && (
						<div className="mt-4 grid grid-cols-2 gap-4">
							<div className="video-wrap rounded-lg overflow-hidden shadow-lg relative">
								<video 
									ref={localVideoRef} 
									autoPlay 
									playsInline 
									muted 
									className="w-full h-full object-cover"
									style={{ backgroundColor: '#000' }}
								/>
								<div className="absolute top-2 left-2 bg-black bg-opacity-50 text-white px-2 py-1 rounded text-sm">
									📱 My Camera
								</div>
							</div>
							<div className="video-wrap rounded-lg overflow-hidden shadow-lg relative">
								<video 
									ref={remoteVideoRef} 
									autoPlay 
									playsInline 
									className="w-full h-full object-cover"
									style={{ backgroundColor: '#000' }}
								/>
								<div className="absolute top-2 left-2 bg-black bg-opacity-50 text-white px-2 py-1 rounded text-sm">
									🖥️ PC Camera
								</div>
							</div>
						</div>
					)}
					{!isPhone && (
						<div className="mt-3 space-y-2">
							<button className="btn btn-primary" onClick={startViewer}>Start Camera</button>
							<button className="btn" onClick={() => { try { videoRef.current.muted = false; videoRef.current.play(); } catch {} }}>Enable Audio</button>
							<button className="btn btn-info" onClick={() => {
								console.log('🖥️ [App] Checking WebRTC status...');
								console.log('🖥️ [App] videoRef:', videoRef.current);
								console.log('🖥️ [App] videoRef srcObject:', videoRef.current?.srcObject);
								console.log('🖥️ [App] pcLocalVideoRef:', pcLocalVideoRef.current);
								console.log('🖥️ [App] pcLocalVideoRef srcObject:', pcLocalVideoRef.current?.srcObject);
								
								// Test if we can manually set a test stream
								if (videoRef.current) {
									const canvas = document.createElement('canvas');
									canvas.width = 640;
									canvas.height = 480;
									const ctx = canvas.getContext('2d');
									ctx.fillStyle = '#0000ff';
									ctx.fillRect(0, 0, canvas.width, canvas.height);
									ctx.fillStyle = '#ffff00';
									ctx.fillText('PHONE TEST', 50, 50);
									
									const stream = canvas.captureStream(30);
									videoRef.current.srcObject = stream;
									videoRef.current.play().catch(e => console.error('🖥️ [App] Test stream play error:', e));
								}
								
								// Check if we have a peer connection
								if (window.__webrtc_pc) {
									console.log('🖥️ [App] Peer connection state:', window.__webrtc_pc.connectionState);
									console.log('🖥️ [App] ICE connection state:', window.__webrtc_pc.iceConnectionState);
								}
							}}>Check Status</button>
							<button 
								className="btn btn-warning" 
								onClick={() => {
									console.log('🖥️ [App] Test PC video element');
									console.log('🖥️ [App] Current joinId:', new URLSearchParams(location.search).get('join'));
									console.log('🖥️ [App] Socket connected:', window.__webrtc_socket?.connected);
									if (videoRef.current) {
										console.log('🖥️ [App] Video element:', videoRef.current);
										console.log('🖥️ [App] Video readyState:', videoRef.current.readyState);
										console.log('🖥️ [App] Video srcObject:', videoRef.current.srcObject);
										console.log('🖥️ [App] Video paused:', videoRef.current.paused);
										
										// Create a test video stream
										const canvas = document.createElement('canvas');
										canvas.width = 640;
										canvas.height = 480;
										const ctx = canvas.getContext('2d');
										
										let x = 0;
										let animationId = null;
										const draw = () => {
											ctx.fillStyle = '#0000ff';
											ctx.fillRect(0, 0, canvas.width, canvas.height);
											ctx.fillStyle = '#ffff00';
											ctx.fillRect(x, 100, 100, 100);
											x = (x + 2) % canvas.width;
											
											if (videoRef.current) {
												const stream = canvas.captureStream(30);
												// Stop any existing stream first
												if (videoRef.current.srcObject) {
													videoRef.current.srcObject.getTracks().forEach(track => track.stop());
												}
												videoRef.current.srcObject = stream;
												// Wait for the video to be ready before playing
												videoRef.current.onloadedmetadata = () => {
												videoRef.current.play().catch(e => console.error('🖥️ [App] Test video play error:', e));
												};
											}
											
											animationId = requestAnimationFrame(draw);
										};
										
										// Stop any existing animation
										if (window.__test_animation_id) {
											cancelAnimationFrame(window.__test_animation_id);
										}
										window.__test_animation_id = animationId;
										draw();
									}
								}}
							>
								🎨 Test PC Video
							</button>
							<button 
								className="btn btn-info" 
								onClick={() => {
									console.log('🔍 [App] Video Debug Info:');
									console.log('🔍 [App] videoRef:', videoRef.current);
									if (videoRef.current) {
										console.log('🔍 [App] Video readyState:', videoRef.current.readyState);
										console.log('🔍 [App] Video srcObject:', videoRef.current.srcObject);
										console.log('🔍 [App] Video paused:', videoRef.current.paused);
										console.log('🔍 [App] Video dimensions:', videoRef.current.videoWidth, 'x', videoRef.current.videoHeight);
										console.log('🔍 [App] Video currentTime:', videoRef.current.currentTime);
										console.log('🔍 [App] Video duration:', videoRef.current.duration);
										
										// Check if there's a stream and what tracks it has
										if (videoRef.current.srcObject) {
											const stream = videoRef.current.srcObject;
											console.log('🔍 [App] Stream tracks:', stream.getTracks());
											stream.getTracks().forEach((track, index) => {
												console.log(`🔍 [App] Track ${index}:`, {
													kind: track.kind,
													enabled: track.enabled,
													muted: track.muted,
													readyState: track.readyState,
													id: track.id
												});
											});
										}
									}
									console.log('🔍 [App] Connection status:', connectionStatus);
									console.log('🔍 [App] WebRTC PC:', window.__webrtc_pc);
									if (window.__webrtc_pc) {
										console.log('🔍 [App] PC connection state:', window.__webrtc_pc.connectionState);
										console.log('🔍 [App] PC ICE state:', window.__webrtc_pc.iceConnectionState);
									}
								}}
							>
								🔍 Debug Video
							</button>
							<button 
								className="btn btn-success" 
								onClick={() => {
									if (videoRef.current) {
										console.log('▶️ [App] Force playing video...');
										videoRef.current.play().then(() => {
											console.log('▶️ [App] Video play successful');
										}).catch(e => {
											console.error('▶️ [App] Video play failed:', e);
										});
									}
								}}
							>
								▶️ Force Play
							</button>
						</div>
					)}

					{/* PC side: show both PC local and Phone remote */}
					{!isPhone && (
						<div className="mt-4 grid grid-cols-2 gap-4">
							<div className="video-wrap rounded-lg overflow-hidden shadow-lg relative">
								<video ref={pcLocalVideoRef} autoPlay playsInline muted className="w-full h-full object-cover" style={{ backgroundColor: '#000' }} />
								<div className="absolute top-2 left-2 bg-black bg-opacity-50 text-white px-2 py-1 rounded text-sm">🖥️ My PC Camera</div>
							</div>
							<div className="video-wrap rounded-lg overflow-hidden shadow-lg relative">
								<video ref={videoRef} autoPlay playsInline className="w-full h-full object-cover" style={{ backgroundColor: '#000' }} />
								<div className="absolute top-2 left-2 bg-black bg-opacity-50 text-white px-2 py-1 rounded text-sm">📱 Phone Camera</div>
							</div>
						</div>
					)}
					{isPhone && !cameraReady && (
						<div className="mt-4 space-y-3">
							{!new URLSearchParams(location.search).get('join') ? (
								<div className="alert alert-error">
									<span><strong>❌ Wrong URL!</strong> You need to scan the QR code from the PC or use the full join URL. Current URL: {window.location.href}</span>
								</div>
							) : null}
							{/* Camera warning hidden per request */}
							<button className="btn btn-primary" onClick={startPhoneCamera}>Start Camera</button>
							<button className="btn btn-success" onClick={() => {
								console.log('📱 [App] Testing phone camera display...');
								if (localVideoRef.current) {
									// Create a test pattern
									const canvas = document.createElement('canvas');
									canvas.width = 640;
									canvas.height = 480;
									const ctx = canvas.getContext('2d');
									
									let x = 0;
									let animationId = null;
									const draw = () => {
										ctx.fillStyle = '#ff0000';
										ctx.fillRect(0, 0, canvas.width, canvas.height);
										ctx.fillStyle = '#00ff00';
										ctx.fillRect(x, 100, 100, 100);
										x = (x + 2) % canvas.width;
										
										if (localVideoRef.current) {
											const stream = canvas.captureStream(30);
											// Stop any existing stream first
											if (localVideoRef.current.srcObject) {
												localVideoRef.current.srcObject.getTracks().forEach(track => track.stop());
											}
											localVideoRef.current.srcObject = stream;
											// Wait for the video to be ready before playing
											localVideoRef.current.onloadedmetadata = () => {
											localVideoRef.current.play().catch(e => console.error('📱 [App] Test video play error:', e));
											};
										}
										
										animationId = requestAnimationFrame(draw);
									};
									
									// Stop any existing animation
									if (window.__phone_test_animation_id) {
										cancelAnimationFrame(window.__phone_test_animation_id);
									}
									window.__phone_test_animation_id = animationId;
									draw();
								}
							}}>Test Camera</button>
							<button className="btn btn-warning" onClick={() => {
								console.log('📱 [App] Checking phone WebRTC status...');
								if (window.__webrtc_pc) {
									console.log('📱 [App] Phone peer connection state:', window.__webrtc_pc.connectionState);
									console.log('📱 [App] Phone ICE connection state:', window.__webrtc_pc.iceConnectionState);
									console.log('📱 [App] Phone signaling state:', window.__webrtc_pc.signalingState);
								} else {
									console.log('📱 [App] No peer connection found');
								}
							}}>Check Connection</button>
						</div>
					)}
				</section>
				<aside className="space-y-4">
					<div className="card bg-base-200 border border-base-300">
						<div className="card-body">
							<h2 className="card-title">Metrics</h2>
							<MetricsPanel fps={fps} latency={latency} />
						</div>
					</div>
					{!isPhone && !solo && (
						<div className="card bg-base-200 border border-base-300">
							<div className="card-body">
								<h2 className="card-title">📱 Join from phone</h2>
								<div className="alert alert-info mb-3">
									<span><strong>Instructions:</strong> Scan this QR code with your phone's camera or copy the URL below</span>
								</div>
								<QRJoin joinUrl={joinUrl} />
								<div id="qr-container" className="mt-3"></div>
							</div>
						</div>
					)}
				</aside>
			</main>
		</div>
	);
}


