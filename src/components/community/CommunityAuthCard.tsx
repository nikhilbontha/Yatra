'use client';

import React, { useState } from 'react';
import { CheckCircle2, LogIn, Mail, ShieldCheck } from 'lucide-react';
import { getSupabaseClient } from '@/lib/supabase';
import { Capacitor } from '@capacitor/core';
import { useCommunityTheme } from './CommunityThemeContext';

interface CommunityAuthCardProps {
  onAuthenticated: () => void;
}

export const CommunityAuthCard: React.FC<CommunityAuthCardProps> = ({ onAuthenticated }) => {
  const { darkMode } = useCommunityTheme();
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [needsVerification, setNeedsVerification] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const sb = getSupabaseClient();
    if (!sb) {
      setError('Cloud authentication is not configured.');
      return;
    }
    setLoading(true);
    try {
      if (mode === 'forgot') {
        const redirectTo =
          typeof window !== 'undefined' ? `${window.location.origin}/community` : undefined;
        const { error: resetErr } = await sb.auth.resetPasswordForEmail(email.trim(), {
          redirectTo,
        });
        if (resetErr) throw resetErr;
        setNotice('Password reset link sent! Check your email inbox.');
        return;
      }

      if (mode === 'signup') {
        const { data, error: signUpErr } = await sb.auth.signUp({
          email: email.trim(),
          password,
          options: {
            data: { full_name: fullName.trim() || email.split('@')[0] },
            emailRedirectTo:
              typeof window !== 'undefined' ? `${window.location.origin}/community` : undefined,
          },
        });
        if (signUpErr) throw signUpErr;
        if (!data.session) {
          setNeedsVerification(true);
          setNotice('Verification link sent to your email. Verify your inbox, then sign in.');
          return;
        }
        onAuthenticated();
        return;
      }

      const { data, error: loginErr } = await sb.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (loginErr) {
        if (/email not confirmed/i.test(loginErr.message)) {
          setNeedsVerification(true);
        }
        throw loginErr;
      }
      if (data.session) {
        onAuthenticated();
      }
    } catch (err: any) {
      setError(err?.message || 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    const sb = getSupabaseClient();
    if (!sb || !email.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const { error: resendErr } = await sb.auth.resend({
        type: 'signup',
        email: email.trim(),
      });
      if (resendErr) throw resendErr;
      setNotice('Verification email resent! Please check your inbox.');
    } catch (err: any) {
      setError(err?.message || 'Could not resend verification email.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    const sb = getSupabaseClient();
    if (!sb) return;
    setLoading(true);
    setError(null);
    try {
      const isNative = typeof window !== 'undefined' && Capacitor.isNativePlatform();
      const redirectTo = isNative
        ? 'com.nikdhara.app://auth/callback'
        : typeof window !== 'undefined'
          ? `${window.location.origin}/community`
          : undefined;
      const { error: oauthErr } = await sb.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo },
      });
      if (oauthErr) throw oauthErr;
    } catch (err: any) {
      setError(err?.message || 'Google sign-in failed.');
      setLoading(false);
    }
  };

  const cardClass = darkMode
    ? 'border-[#1E3B32] bg-[#0F231E] text-[#F5EFE2]'
    : 'border-[#E2D5BD] bg-white text-[#0B3528]';
  const inputClass = darkMode
    ? 'bg-[#091512] border-[#1E3B32] text-[#F5EFE2]'
    : 'bg-[#FAF5EA] border-[#E2D5BD] text-[#0B3528]';

  return (
    <div className={`rounded-3xl border p-5 sm:p-6 space-y-4 shadow-xs ${cardClass}`}>
      <div className="space-y-1">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-[#167946]">
          <ShieldCheck className="w-3.5 h-3.5" />
          <span>NIKDHARA Account</span>
        </div>
        <h2 className="text-lg font-black font-serif">
          {mode === 'login'
            ? 'Sign in to NIKDHARA Community'
            : mode === 'signup'
              ? 'Create your Traveller Account'
              : 'Reset your password'}
        </h2>
        <p className="text-xs opacity-75">
          Sign in with your existing NIKDHARA Email or Google account.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 text-rose-800 px-3 py-2 text-xs font-bold">
          {error}
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 text-emerald-900 px-3 py-2 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {needsVerification && email.trim() && (
        <button
          type="button"
          onClick={handleResendVerification}
          disabled={loading}
          className="text-xs font-bold text-[#0F5B44] underline cursor-pointer"
        >
          Resend verification email
        </button>
      )}

      <form onSubmit={handleSubmit} className="space-y-3">
        {mode === 'signup' && (
          <div>
            <label className="block text-[11px] font-bold mb-1">Full Name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g. Aarav Sharma"
              className={`w-full rounded-xl border px-3 py-2 text-xs font-medium ${inputClass}`}
            />
          </div>
        )}
        <div>
          <label className="block text-[11px] font-bold mb-1">Email</label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@example.com"
            className={`w-full rounded-xl border px-3 py-2 text-xs font-medium ${inputClass}`}
          />
        </div>
        {mode !== 'forgot' && (
          <div>
            <label className="block text-[11px] font-bold mb-1">Password</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className={`w-full rounded-xl border px-3 py-2 text-xs font-medium ${inputClass}`}
            />
          </div>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full py-2.5 rounded-full bg-[#0F5B44] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <LogIn className="w-3.5 h-3.5" />
          <span>
            {loading
              ? 'Please wait...'
              : mode === 'login'
                ? 'Sign In'
                : mode === 'signup'
                  ? 'Create Account'
                  : 'Send Reset Link'}
          </span>
        </button>
      </form>

      {mode !== 'forgot' && (
        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={loading}
          className={`w-full py-2.5 rounded-full border text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer ${
            darkMode ? 'border-[#1E3B32] hover:bg-white/5' : 'border-[#E2D5BD] hover:bg-[#FAF5EA]'
          }`}
        >
          <Mail className="w-3.5 h-3.5" />
          <span>Continue with Google</span>
        </button>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs font-bold">
        {mode === 'login' ? (
          <>
            <button
              type="button"
              onClick={() => setMode('signup')}
              className="text-[#0F5B44] dark:text-amber-300 underline cursor-pointer"
            >
              Need an account? Sign Up
            </button>
            <button
              type="button"
              onClick={() => setMode('forgot')}
              className="opacity-75 hover:opacity-100 underline cursor-pointer"
            >
              Forgot password?
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setMode('login')}
            className="text-[#0F5B44] dark:text-amber-300 underline cursor-pointer"
          >
            Back to Sign In
          </button>
        )}
      </div>
    </div>
  );
};
