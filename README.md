# WebRTC + ML Demo

A real-time object detection demo using WebRTC for video streaming and cloud-based ML inference.

## 🚀 Quick Start

### Option 1: One-command start (Docker)
```bash
# Start with WASM mode (default)
./start.sh

# Start with server mode
MODE=server ./start.sh

# Start with ngrok for phone access
./start.sh --ngrok
```

### Option 2: Development mode
```bash
# Install dependencies
npm run install:all

# Setup API key (optional but recommended)
npm run setup

# Start both frontend and backend
npm run dev
```

Then open http://localhost:5173

## 📱 Phone Join Instructions

### Method 1: QR Code (Recommended)
1. Open the app on your laptop: http://localhost:5173
2. Look for the QR code in the right sidebar under "Join from phone"
3. Scan the QR code with your phone's camera app
4. Allow camera and microphone permissions when prompted

### Method 2: Direct URL
1. Find your computer's IP address (shown in the app)
2. On your phone, open: `http://YOUR_IP:5173/?join=XXXXX&role=phone&mode=server`
3. Allow camera and microphone permissions

### Troubleshooting Phone Connection
- **Same WiFi**: Ensure phone and laptop are on the same network
- **Firewall**: Allow ports 5173 and 8080 in Windows Firewall
- **Android HTTP**: Enable Chrome flag "Insecure origins treated as secure" for your IP
- **Alternative**: Use `./start.sh --ngrok` for public URL access

## 🎯 Modes

### Server Mode (Recommended)
- Uses cloud-based inference via Hugging Face API
- No local model files needed
- Better performance and accuracy
- Requires API key for real inference

### WASM Mode
- Runs inference in browser using WebAssembly
- Requires model files to be downloaded
- Falls back to server mode automatically if models unavailable
- Good for offline/low-resource scenarios

## 📊 Benchmarking

Run performance benchmarks:

**Linux/Mac:**
```bash
# 30-second WASM mode benchmark
./bench/run_bench.sh --duration 30 --mode wasm

# 30-second server mode benchmark  
./bench/run_bench.sh --duration 30 --mode server
```

**Windows:**
```powershell
# 30-second WASM mode benchmark
powershell -ExecutionPolicy Bypass -File bench/run_bench.ps1 -Duration 30 -Mode wasm

# 30-second server mode benchmark
powershell -ExecutionPolicy Bypass -File bench/run_bench.ps1 -Duration 30 -Mode server
```

This generates `metrics.json` with:
- FPS (frames per second)
- E2E latency (P50 and P95)
- Server and network latency
- Bandwidth usage (uplink/downlink)

## 🔧 Current Issues & Solutions

### 1. WASM Model Loading Error
**Problem**: "WASM model missing or failed to load. Falling back to server mode."

**Solution**: This is expected behavior. The app automatically falls back to server mode when WASM models aren't available. This is actually better for most users since it uses cloud inference.

### 2. API Key Missing
**Problem**: Server shows "No valid API key provided! Running in mock mode"

**Solution**: 
1. Get a free API key from [Hugging Face](https://huggingface.co/settings/tokens)
2. Run `npm run setup` to create the .env file
3. Edit `server/.env` and replace `your_api_key_here` with your actual API key
4. Restart the server

### 3. Camera Not Working
**Problem**: "Cannot read properties of undefined (reading 'getUserMedia')"

**Solution**:
- **Desktop**: Use `http://localhost:5173/?solo=1&mode=server` for local camera
- **Phone**: Ensure same WiFi network and allow camera permissions
- **Android HTTP**: Enable Chrome flag for insecure origins

## 📁 Project Structure

```
├── frontend/          # React app with WebRTC
├── server/           # Node.js Express server
├── bench/            # Benchmark scripts
├── docker-compose.yml # Docker setup
├── start.sh          # One-command start script
├── package.json      # Root package.json for running both
├── setup-api.js      # API key setup helper
└── README.md         # This file
```

## 🔑 API Configuration

### Hugging Face Inference API (Recommended)
1. Sign up at [Hugging Face](https://huggingface.co)
2. Get your API key from [Settings > Tokens](https://huggingface.co/settings/tokens)
3. Add to `server/.env`:
   ```
   HUGGINGFACE_API_KEY=hf_your_actual_key_here
   MODEL_NAME=facebook/detr-resnet-50
   ```

### Mock Mode (No API Key)
- Works without any API key
- Shows realistic mock detections
- Good for testing the UI and WebRTC functionality

## 🛠️ Development

```bash
# Install all dependencies
npm run install:all

# Start development servers
npm run dev

# Build for production
npm run build

# Start production servers
npm start
```

## 🐛 Troubleshooting

### Server won't start
- Check if port 8080 is available
- Ensure all dependencies are installed: `npm run install:all`

### Frontend won't load
- Check the correct port in terminal output (usually 5173)
- Ensure backend is running on port 8080

### No detections showing
- Check browser console for errors
- Verify API key is set correctly
- Try refreshing the page

### Phone can't connect
- Check firewall settings for ports 5173 and 8080
- Ensure same WiFi network
- Try ngrok: `./start.sh --ngrok`

## 📊 Performance

- **Server Mode**: ~100-200ms latency, high accuracy
- **Mock Mode**: ~10-50ms latency, fake detections
- **WASM Mode**: ~50-100ms latency, requires model download

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test thoroughly
5. Submit a pull request

## 📄 License

MIT License - see LICENSE file for details.


