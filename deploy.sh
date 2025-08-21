#!/bin/bash

echo "🚀 Deploying WebRTC + ML Demo with Docker"
echo "=========================================="

# Check if Docker is installed
if ! command -v docker &> /dev/null; then
    echo "❌ Docker is not installed. Please install Docker first."
    exit 1
fi

# Check if Docker Compose is installed
if ! command -v docker-compose &> /dev/null; then
    echo "❌ Docker Compose is not installed. Please install Docker Compose first."
    exit 1
fi

# Check if .env file exists
if [ ! -f "server/.env" ]; then
    echo "⚠️  server/.env file not found. Creating from template..."
    cp server/env.example server/.env
    echo "📝 Please edit server/.env and add your Hugging Face API key"
    echo "   Then run this script again."
    exit 1
fi

# Stop existing containers
echo "🛑 Stopping existing containers..."
docker-compose down

# Build and start containers
echo "🔨 Building Docker images..."
docker-compose build --no-cache

echo "🚀 Starting containers..."
docker-compose up -d

# Wait for services to be ready
echo "⏳ Waiting for services to start..."
sleep 10

# Check health
echo "🏥 Checking service health..."
if curl -f http://localhost/health > /dev/null 2>&1; then
    echo "✅ Frontend is healthy"
else
    echo "❌ Frontend health check failed"
fi

if curl -f http://localhost:8080/health > /dev/null 2>&1; then
    echo "✅ Backend is healthy"
else
    echo "❌ Backend health check failed"
fi

echo ""
echo "🎉 Deployment Complete!"
echo "======================"
echo "🌐 Frontend: http://localhost"
echo "🔧 Backend: http://localhost:8080"
echo "📊 Health: http://localhost/health"
echo ""
echo "📱 To test mobile connection:"
echo "   1. Open http://localhost on your computer"
echo "   2. Scan the QR code with your phone"
echo "   3. Allow camera access on both devices"
echo ""
echo "🔍 To view logs:"
echo "   docker-compose logs -f"
echo ""
echo "🛑 To stop:"
echo "   docker-compose down"
