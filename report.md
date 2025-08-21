## Design Notes

### Overview
The system streams live video from a phone to a laptop browser using WebRTC. It supports two inference modes: in-browser (WASM) and server-side. Overlays are drawn in a canvas using normalized coordinates.

### Low-resource WASM Mode
- Quantized SSD MobileNet v1 ONNX model.
- Input downscaled to 320×240.
- Adaptive loop targets ~15 FPS using a simple sleep policy.
- Backpressure: queue size 1, only process latest frame.

### Server Mode
- Browser captures frames (RGBA), downscales to 320×240, encodes to base64, sends via Socket.IO namespace `/infer`.
- Server runs `onnxruntime-node` CPU inference and returns detection JSON.
- Same JSON contract is used in both modes.

### Backpressure
- Browser-side inference loop checks readiness and skips if busy.
- For server mode, a single in-flight frame is allowed; newer frames replace older ones.

### Metrics
- FPS based on counted frames per second.
- E2E latency measured client-side from capture to overlay.
- Server and network latency placeholders wired for future data channel timestamps.

### Tradeoffs
- SSD MobileNet used for simplicity and availability; YOLO variants could improve accuracy with more tuning.
- Socket.IO used for simplicity; WebRTC data channel could reduce overhead further.

### Improvements
- Use WebGL EP for onnxruntime-web when available.
- Implement proper server latency measurement with RTT pings and server-side timestamps.
- Replace Socket.IO in inference path with WebRTC DataChannel for lower overhead.
- Add label maps and NMS tailored to model outputs.


