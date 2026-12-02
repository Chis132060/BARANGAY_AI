# Quick Fix Reference - Authentication Issues

## 🚨 "Cannot reach sign-in service" Error

### Symptoms
- Error message on login page: "Cannot reach the sign-in service. Check your internet connection and try again."
- Login form doesn't even attempt network request
- Dev server running but authentication fails

### Root Cause
Missing `.env.local` file → Supabase client can't initialize

### Quick Fix (2 minutes)

```bash
# 1. Navigate to resident PWA directory
cd apps/resident-pwa

# 2. Create .env.local from template
cp .env.example .env.local

# 3. Configure Supabase credentials in .env.local
# (Get these from Supabase Dashboard → Project Settings → API)
NEXT_PUBLIC_SUPABASE_URL=https://your-project.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key

# 4. Verify configuration
npm run verify-env

# 5. Restart dev server
# Press Ctrl+C to stop, then:
npm run dev
```

### Verification

**Expected output after fix:**
```
  ▲ Next.js 14.2.35
  - Local:        http://localhost:5173
  - Environments: .env.local  ← Should see this!
 ✓ Ready in 22.6s
```

**Test the fix:**
1. Open http://localhost:5173/login
2. Should see login form without error message
3. Try logging in with valid credentials
4. Should authenticate successfully

---

## 🔧 Other Common Issues

### Issue: "Invalid login credentials"
**Cause:** Wrong username/password  
**Fix:** Check credentials, reset password if needed

### Issue: "Confirm your registration email"
**Cause:** Email not verified  
**Fix:** Click "Forgot password / confirm email" to resend verification

### Issue: "This is an admin account"
**Cause:** Admin trying to login to resident portal  
**Fix:** Use admin portal at http://localhost:3000 instead

### Issue: Dev server not starting
**Cause:** Port 5173 already in use  
**Fix:**
```powershell
# Windows
Get-Process -Id (Get-NetTCPConnection -LocalPort 5173).OwningProcess | Stop-Process

# Then restart
npm run dev
```

---

## 📞 Need Help?

**Check these files:**
- `docs/ENVIRONMENT_FIX_REPORT.md` - Detailed technical analysis
- `docs/ISSUE_RESOLUTION_SUMMARY.md` - Full resolution report
- `apps/resident-pwa/.env.example` - Environment variable template

**Run diagnostics:**
```bash
npm run verify-env     # Check environment configuration
npm run type-check     # Check TypeScript errors
npm run test:routes    # Test API routes
```

**Still stuck?**
1. Check if Supabase project is online
2. Verify CORS settings in Supabase dashboard
3. Clear browser cache and cookies
4. Try incognito/private browsing mode
5. Check browser console for errors (F12 → Console tab)

---

**Last Updated:** 2025-01-02  
**Version:** 1.0  
**Status:** ✅ TESTED AND VERIFIED
