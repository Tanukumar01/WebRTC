#!/usr/bin/env bash
set -euo pipefail

MODE=${MODE:-wasm}
NGROK=false
for arg in "$@"; do
	if [[ "$arg" == "--ngrok" ]]; then NGROK=true; fi
done

echo "Starting WebRTC + ML Demo in ${MODE} mode"

if [[ "$NGROK" == "true" ]]; then
	echo "Starting ngrok for public access..."
	if ! command -v ngrok &> /dev/null; then
		echo "ngrok not found. Install from https://ngrok.com/download"
		exit 1
	fi
	
	# Start ngrok for both frontend and backend
	ngrok http 5173 > /dev/null 2>&1 &
	ngrok http 8080 > /dev/null 2>&1 &
	
	echo "ngrok started. Check ngrok dashboard for public URLs"
	echo "Use the frontend URL for phone access"
fi

if [[ "$MODE" == "server" ]]; then
	echo "Starting server + frontend (server inference mode)"
	docker compose up --build
else
	echo "Starting frontend (WASM inference mode). Server still starts for signaling."
	docker compose up --build
fi


