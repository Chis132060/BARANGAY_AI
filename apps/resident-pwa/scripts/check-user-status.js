#!/usr/bin/env node
/**
 * Check user email confirmation status in Supabase
 * Usage: node scripts/check-user-status.js <email>
 */

const { createClient } = require('@supabase/supabase-js');

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://pedevaqxrudflvostpja.supabase.co';
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!serviceKey) {
  console.error('❌ SUPABASE_SERVICE_ROLE_KEY not set');
  process.exit(1);
}

const email = process.argv[2];
if (!email) {
  console.error('Usage: node scripts/check-user-status.js <email>');
  process.exit(1);
}

const supabase = createClient(url, serviceKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
});

async function checkUser() {
  console.log(`\n🔍 Checking user: ${email}\n`);
  
  try {
    // Get user from auth
    const { data: { users }, error } = await supabase.auth.admin.listUsers();
    
    if (error) {
      console.error('❌ Error listing users:', error.message);
      return;
    }
    
    const user = users.find(u => u.email === email);
    
    if (!user) {
      console.log('❌ User not found in auth system');
      return;
    }
    
    console.log('📧 Email:', user.email);
    console.log('🆔 User ID:', user.id);
    console.log('📅 Created:', new Date(user.created_at).toLocaleString());
    console.log('✅ Email Confirmed:', user.email_confirmed_at ? new Date(user.email_confirmed_at).toLocaleString() : '❌ NOT CONFIRMED');
    console.log('📱 Phone:', user.phone || 'N/A');
    console.log('🔐 Role:', user.app_metadata?.role || 'N/A');
    console.log('📊 Confirmation Sent:', user.confirmation_sent_at ? new Date(user.confirmation_sent_at).toLocaleString() : 'N/A');
    console.log('🔗 Last Sign In:', user.last_sign_in_at ? new Date(user.last_sign_in_at).toLocaleString() : 'Never');
    
    // Check resident profile
    const { data: resident, error: residentError } = await supabase
      .from('residents')
      .select('id, first_name, last_name, verification_status')
      .eq('user_id', user.id)
      .maybeSingle();
    
    if (residentError) {
      console.log('\n⚠️  Could not fetch resident profile:', residentError.message);
    } else if (resident) {
      console.log('\n👤 Resident Profile:');
      console.log('   Name:', resident.first_name, resident.last_name);
      console.log('   Status:', resident.verification_status);
    } else {
      console.log('\n⚠️  No resident profile found');
    }
    
    // Provide action items
    console.log('\n' + '━'.repeat(60));
    
    if (!user.email_confirmed_at) {
      console.log('\n⚠️  EMAIL NOT CONFIRMED');
      console.log('\n📋 Action Required:');
      console.log('   1. User must check email inbox for confirmation link');
      console.log('   2. OR use "Forgot password / confirm email" to resend');
      console.log('   3. OR manually confirm in Supabase Dashboard:');
      console.log('      Authentication → Users → Select user → Confirm email');
      console.log('\n💡 To manually confirm this user:');
      console.log(`   Run: node scripts/confirm-user-email.js ${email}`);
    } else {
      console.log('\n✅ EMAIL CONFIRMED - User can login');
    }
    
  } catch (err) {
    console.error('❌ Error:', err.message);
  }
}

checkUser();
