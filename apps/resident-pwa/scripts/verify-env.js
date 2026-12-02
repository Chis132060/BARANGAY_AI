#!/usr/bin/env node
/**
 * Environment Variables Verification Script
 * Run this before starting the dev server to ensure all required env vars are set
 */

const fs = require('fs');
const path = require('path');

// ANSI color codes
const colors = {
  reset: '\x1b[0m',
  green: '\x1b[32m',
  red: '\x1b[31m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
};

function log(message, color = 'reset') {
  console.log(`${colors[color]}${message}${colors.reset}`);
}

function checkEnvFile() {
  const envPath = path.join(__dirname, '..', '.env.local');
  
  log('\n🔍 Checking Environment Configuration...', 'cyan');
  log('━'.repeat(50), 'blue');
  
  if (!fs.existsSync(envPath)) {
    log('❌ CRITICAL: .env.local file not found!', 'red');
    log('\n📝 To fix this:', 'yellow');
    log('1. Copy .env.example to .env.local:', 'yellow');
    log('   cp apps/resident-pwa/.env.example apps/resident-pwa/.env.local', 'cyan');
    log('2. Configure your Supabase credentials in .env.local', 'yellow');
    log('3. Restart the dev server', 'yellow');
    process.exit(1);
  }
  
  log('✅ .env.local file exists', 'green');
  
  // Load .env.local
  const envContent = fs.readFileSync(envPath, 'utf-8');
  const envVars = {};
  
  envContent.split('\n').forEach(line => {
    const match = line.match(/^([A-Z_]+)=(.+)$/);
    if (match) {
      envVars[match[1]] = match[2];
    }
  });
  
  // Check required variables
  const required = {
    'NEXT_PUBLIC_SUPABASE_URL': 'Supabase Project URL',
    'NEXT_PUBLIC_SUPABASE_ANON_KEY': 'Supabase Anonymous Key',
    'SUPABASE_SERVICE_ROLE_KEY': 'Supabase Service Role Key (Server-side operations)',
  };
  
  log('\n📋 Required Environment Variables:', 'cyan');
  
  let allValid = true;
  
  for (const [key, description] of Object.entries(required)) {
    const value = envVars[key];
    
    if (!value || value.startsWith('your-') || value.startsWith('https://your-project')) {
      log(`❌ ${key}: Missing or placeholder value`, 'red');
      log(`   Description: ${description}`, 'yellow');
      allValid = false;
    } else {
      const preview = value.length > 50 ? value.substring(0, 47) + '...' : value;
      log(`✅ ${key}: ${preview}`, 'green');
    }
  }
  
  // Check optional variables
  const optional = {
    'NEXT_PUBLIC_API_BASE_URL': 'Backend API URL',
    'GEMINI_API_KEY': 'Google Gemini API Key (for TTS)',
    'NEXT_PUBLIC_FCM_VAPID_KEY': 'Firebase Cloud Messaging VAPID Key',
  };
  
  log('\n📦 Optional Environment Variables:', 'cyan');
  
  for (const [key, description] of Object.entries(optional)) {
    const value = envVars[key];
    
    if (!value || value.startsWith('your_') || value.startsWith('your-')) {
      log(`⚠️  ${key}: Not configured`, 'yellow');
      log(`   Description: ${description}`, 'yellow');
    } else {
      const preview = value.length > 50 ? value.substring(0, 47) + '...' : value;
      log(`✅ ${key}: ${preview}`, 'green');
    }
  }
  
  log('\n━'.repeat(50), 'blue');
  
  if (allValid) {
    log('✅ Environment configuration is valid!', 'green');
    log('🚀 You can now start the dev server with: npm run dev', 'cyan');
    return true;
  } else {
    log('❌ Environment configuration is INVALID!', 'red');
    log('⚠️  Please configure missing variables in .env.local', 'yellow');
    process.exit(1);
  }
}

// Run the check
checkEnvFile();
