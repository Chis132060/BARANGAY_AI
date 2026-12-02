import { Suspense } from "react";
import { LoginForm } from "@/components/login-form";
import Link from "next/link";
import { PreAuthWelcome } from "@/components/auth/PreAuthWelcome";

export default function LoginPage() {
  return (
    <PreAuthWelcome>
      <main className="flex min-h-[100dvh] min-w-0 flex-col items-center justify-start bg-white px-4 py-8 sm:justify-center sm:py-12">
        <div className="w-full max-w-sm space-y-5">
          {/* Logo area */}
          <div className="flex flex-col items-center text-center">
            <img src="/logo.png" alt="Smart Barangay Logo" className="h-16 w-auto mb-3 object-contain" />
            <h1 className="text-2xl font-bold text-slate-900">Smart Barangay</h1>
            <p className="text-sm text-slate-600 mt-1">Sign in to your account</p>
          </div>

          <Suspense fallback={<div className="h-40 flex items-center justify-center text-sm text-slate-400">Loading sign in...</div>}>
            <LoginForm />
          </Suspense>

          <p className="text-center text-sm text-slate-600">
            Don&apos;t have an account?{" "}
            <Link href="/register" className="text-blue-600 font-semibold hover:underline">
              Register
            </Link>
          </p>

          {/* Guest Mode Divider */}
          <div className="flex items-center gap-3">
            <div className="flex-1 h-px bg-slate-200" />
            <span className="text-sm text-slate-400 font-medium">or</span>
            <div className="flex-1 h-px bg-slate-200" />
          </div>

          <Link
            href="/chat"
            className="w-full flex items-center justify-center gap-3 rounded-2xl border border-blue-200 bg-white px-4 py-3 text-left transition-all hover:border-blue-400 hover:bg-blue-50/40 min-h-[44px]"
          >
            <img
              src="/ate-sora.jpg"
              alt="Ate Sora"
              className="h-10 w-10 shrink-0 rounded-full object-cover ring-2 ring-blue-100"
            />
            <span className="min-w-0">
              <span className="block text-sm font-bold text-slate-900">Continue as Guest</span>
              <span className="mt-0.5 block text-xs text-slate-600">Public barangay guide · sign in for full access</span>
            </span>
          </Link>
        </div>
      </main>
    </PreAuthWelcome>
  );
}

