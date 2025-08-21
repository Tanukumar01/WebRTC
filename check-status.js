#!/usr/bin/env node

console.log('🔍 WebRTC + ML Demo - Status Check');
console.log('==================================\n');

async function checkServer() {
    try {
        console.log('1. Checking server health...');
        const response = await fetch('http://localhost:8080/health');
        const data = await response.json();
        
        if (data.status === 'ok') {
            console.log('   ✅ Server is running on port', data.server.port);
            console.log('   📊 API configured:', data.api.configured);
            console.log('   🤖 Model:', data.api.model);
        } else {
            console.log('   ❌ Server health check failed');
        }
    } catch (error) {
        console.log('   ❌ Server not responding:', error.message);
    }
}

async function checkAPI() {
    try {
        console.log('\n2. Testing API connection...');
        const response = await fetch('http://localhost:8080/test-api');
        const data = await response.json();
        
        if (data.status === 'success') {
            console.log('   ✅ API connection successful');
            console.log('   🤖 Model:', data.model);
        } else {
            console.log('   ⚠️  API connection failed:', data.message);
            if (data.configured) {
                console.log('   💡 API key is configured but connection failed');
                console.log('   🔧 Try a different model or check your API key');
            } else {
                console.log('   💡 API key not configured - running in mock mode');
            }
        }
    } catch (error) {
        console.log('   ❌ API test failed:', error.message);
    }
}

async function checkFrontend() {
    try {
        console.log('\n3. Checking frontend...');
        const response = await fetch('http://localhost:5174');
        
        if (response.ok) {
            console.log('   ✅ Frontend is running on port 5174');
        } else {
            console.log('   ⚠️  Frontend responded with status:', response.status);
        }
    } catch (error) {
        console.log('   ❌ Frontend not responding:', error.message);
        console.log('   💡 Make sure you ran: npm run dev');
    }
}

async function main() {
    await checkServer();
    await checkAPI();
    await checkFrontend();
    
    console.log('\n📋 Summary:');
    console.log('===========');
    console.log('• If all checks pass: Your app is ready! 🎉');
    console.log('• If API fails: The app will work in mock mode');
    console.log('• If server fails: Run "npm run dev" again');
    console.log('• If frontend fails: Check the correct port in terminal');
    
    console.log('\n🌐 Open your browser to: http://localhost:5174');
    console.log('📱 Scan the QR code with your phone to join!');
}

main().catch(console.error);
