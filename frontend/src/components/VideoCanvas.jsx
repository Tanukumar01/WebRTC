import React, { useEffect } from 'react';

export default function VideoCanvas({ videoRef, canvasRef, muted = false }) {
	useEffect(() => {
		if (!videoRef.current) return;
		videoRef.current.playsInline = true;
		videoRef.current.muted = muted;
		videoRef.current.autoplay = true;
	}, [videoRef]);

	return (
		<div className="video-wrap">
			<video 
				ref={videoRef} 
				className="video w-full h-full object-cover" 
				style={{ backgroundColor: '#000' }}
			/>
			<canvas ref={canvasRef} className="overlay" />
			
			{/* Debug overlay to show video status */}
			{(!videoRef.current || videoRef.current.readyState < 2) && (
				<div className="absolute inset-0 bg-black bg-opacity-50 flex items-center justify-center">
					<div className="text-white text-center">
						<div className="text-2xl mb-2">🎥</div>
						<div className="text-sm">Waiting for video stream...</div>
						<div className="text-xs">
							ReadyState: {videoRef.current?.readyState || '?'} | 
							Stream: {videoRef.current?.srcObject ? '✅' : '❌'}
						</div>
					</div>
				</div>
			)}
		</div>
	);
}


