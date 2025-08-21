#!/usr/bin/env node

import io from 'socket.io-client';

console.log('🧪 Testing Inference Pipeline');
console.log('=============================\n');

async function testInference() {
    try {
        // Connect to server
        console.log('1. Connecting to server...');
        const socket = io('http://localhost:8080');
        
        await new Promise((resolve, reject) => {
            socket.on('connect', () => {
                console.log('   ✅ Connected to server');
                resolve();
            });
            
            socket.on('connect_error', (error) => {
                console.log('   ❌ Connection failed:', error.message);
                reject(error);
            });
            
            setTimeout(() => reject(new Error('Connection timeout')), 5000);
        });

        // Test inference with mock frame data
        console.log('\n2. Testing inference...');
        const mockFrame = {
            frame_id: Date.now(),
            capture_ts: Date.now(),
            width: 320,
            height: 240,
            data_base64: 'SGVsbG8gV29ybGQ=' // "Hello World" in base64
        };

        const result = await new Promise((resolve, reject) => {
            socket.emit('frame', mockFrame);
            
            socket.on('inference_result', (result) => {
                console.log('   ✅ Received inference result');
                console.log('   📊 Detections:', result.detections?.length || 0);
                if (result.detections?.length > 0) {
                    console.log('   🎯 Sample detection:', result.detections[0]);
                }
                resolve(result);
            });
            
            socket.on('inference_error', (error) => {
                console.log('   ❌ Inference error:', error);
                reject(error);
            });
            
            setTimeout(() => reject(new Error('Inference timeout')), 10000);
        });

        console.log('\n3. Testing complete!');
        console.log('   📈 Model:', result.model || 'unknown');
        console.log('   🎯 Mode:', result.mode || 'real');
        console.log('   ⏱️  Latency:', result.inference_ts - result.recv_ts, 'ms');

        socket.disconnect();
        return true;

    } catch (error) {
        console.log('\n❌ Test failed:', error.message);
        return false;
    }
}

testInference().then((success) => {
    if (success) {
        console.log('\n🎉 Inference pipeline is working correctly!');
        console.log('🌐 Open http://localhost:5174 to test the full app');
    } else {
        console.log('\n🔧 Please check the server logs for more details');
    }
    process.exit(success ? 0 : 1);
});
