#!/usr/bin/env node
/**
 * Manually confirm a user's email in Supabase
 * Usage: node scripts/confirm-user-email.js <email>
 */

const https = require('https');

const url = 'https://pedevaqxrudflvostpja.supabase.co';
const serviceKey = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBlZGV2YXF4cnVkZmx2b3N0cGphIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImlhdCI6MTc4Mzc1MTE5MCwiZXhwIjoyMDk5MzI3MTkwfQ.gAErHPnkHSQ3SI3oQK4iqyvBaLMBp-nf1hGpsgjijgg';

const email = process.argv[2];
if (!email) {
  console.error('Usage: node scripts/confirm-user-email.js <email>');
  process.exit(1);
}

console.log(`\n🔍 Looking up user: ${email}...\n`);

// Step 1: List all users and find the target
const listOptions = {
  hostname: 'pedevaqxrudflvostpja.supabase.co',
  path: '/auth/v1/admin/users',
  method: 'GET',
  headers: {
    'apikey': serviceKey,
    'Authorization': `Bearer ${serviceKey}`,
    'Content-Type': 'application/json'
  }
};

const listReq = https.request(listOptions, (res) => {
  let data = '';
  
  res.on('data', (chunk) => {
    data += chunk;
  });
  
  res.on('end', () => {
    try {
      const response = JSON.parse(data);
      const users = response.users || [];
      const user = users.find(u => u.email === email);
      
      if (!user) {
        console.error(`❌ User not found: ${email}`);
        console.error(`\n💡 Did you mean one of these?`);
        users.slice(0, 5).forEach(u => console.log(`   - ${u.email}`));
        process.exit(1);
      }
      
      console.log('✅ User found:');
      console.log(`   ID: ${user.id}`);
      console.log(`   Email: ${user.email}`);
      console.log(`   Created: ${new Date(user.created_at).toLocaleString()}`);
      console.log(`   Confirmed: ${user.email_confirmed_at ? 'YES ✅' : 'NO ❌'}`);
      
      if (user.email_confirmed_at) {
        console.log('\n✅ Email already confirmed! User can login.');
        process.exit(0);
      }
      
      // Step 2: Confirm the email
      console.log(`\n📧 Confirming email for user...`);
      
      const confirmData = JSON.stringify({
        email_confirm: true
      });
      
      const confirmOptions = {
        hostname: 'pedevaqxrudflvostpja.supabase.co',
        path: `/auth/v1/admin/users/${user.id}`,
        method: 'PUT',
        headers: {
          'apikey': serviceKey,
          'Authorization': `Bearer ${serviceKey}`,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(confirmData)
        }
      };
      
      const confirmReq = https.request(confirmOptions, (confirmRes) => {
        let confirmResData = '';
        
        confirmRes.on('data', (chunk) => {
          confirmResData += chunk;
        });
        
        confirmRes.on('end', () => {
          if (confirmRes.statusCode === 200) {
            console.log('\n✅ SUCCESS! Email confirmed.');
            console.log(`\n📋 Next steps:`);
            console.log(`   1. User can now login at: http://localhost:5173/login`);
            console.log(`   2. Use credentials:`);
            console.log(`      Email: ${email}`);
            console.log(`      Password: (the password they registered with)`);
            console.log(`\n✅ Login should now work!`);
          } else {
            console.error(`\n❌ Failed to confirm email (${confirmRes.statusCode}):`, confirmResData);
          }
        });
      });
      
      confirmReq.on('error', (e) => {
        console.error(`❌ Error confirming email:`, e.message);
      });
      
      confirmReq.write(confirmData);
      confirmReq.end();
      
    } catch (err) {
      console.error('❌ Error parsing response:', err.message);
    }
  });
});

listReq.on('error', (e) => {
  console.error(`❌ Error listing users:`, e.message);
});

listReq.end();
