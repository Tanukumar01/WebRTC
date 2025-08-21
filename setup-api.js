#!/usr/bin/env node

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

console.log('🔧 WebRTC + ML Demo - API Setup');
console.log('================================\n');

const envPath = path.join(__dirname, 'server', '.env');
const envExamplePath = path.join(__dirname, 'server', 'env.example');

// Check if .env already exists
if (fs.existsSync(envPath)) {
    const envContent = fs.readFileSync(envPath, 'utf8');
    if (envContent.includes('your_api_key_here')) {
        console.log('⚠️  Found .env file but API key is not set.');
        console.log('   Please edit server/.env and add your Hugging Face API key.\n');
    } else {
        console.log('✅ API key is already configured in server/.env');
        console.log('   You can now run: npm run dev\n');
        process.exit(0);
    }
} else {
    // Copy from example
    if (fs.existsSync(envExamplePath)) {
        fs.copyFileSync(envExamplePath, envPath);
        console.log('📝 Created server/.env from template');
    } else {
        // Create basic .env
        const basicEnv = `# Hugging Face API Configuration
# Get your API key from: https://huggingface.co/settings/tokens
HUGGINGFACE_API_KEY=your_api_key_here

# Model Configuration
MODEL_NAME=ultralytics/yolov5

# Server Configuration
PORT=8080
`;
        fs.writeFileSync(envPath, basicEnv);
        console.log('📝 Created server/.env file');
    }
}

console.log('\n📋 Next Steps:');
console.log('1. Get your Hugging Face API key from: https://huggingface.co/settings/tokens');
console.log('2. Edit server/.env and replace "your_api_key_here" with your actual API key');
console.log('3. Run: npm run dev');
console.log('\n💡 The app will work in mock mode without an API key, but real inference requires one.\n');
