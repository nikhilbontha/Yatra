'use client';

import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogIn,
  Mail,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  User,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import {
  StoredAuthAccount,
  checkVerifiedSession,
  getRememberMePreference,
  isVaultGmailInUse,
  resendVerificationEmail,
  sendPasswordReset,
  setRememberMePreference,
  signInUser,
  signInWithGoogle,
  signUpUser,
  suggestNikdharaGmail,
  updateUserPassword,
} from '@/lib/auth';
import { DEFAULT_USER_ID, setActiveUserId } from '@/lib/user-isolation';

interface AuthViewProps {
  onAuthenticated: (account: StoredAuthAccount | null, isNewAccount?: boolean) => void;
  onContinuePersonalV1?: () => void;
  initialMode?: 'signin' | 'signup' | 'forgot' | 'verify' | 'recovery';
}

const GoogleLogoSvg = () => (
  <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
    />
    <path
      fill="#34A853"
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
    />
    <path
      fill="#EA4335"
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
    />
  </svg>
);

export const AuthView: React.FC<AuthViewProps> = ({
  onAuthenticated,
  onContinuePersonalV1,
  initialMode = 'signin',
}) => {
  const [mode, setMode] = useState<'signin' | 'signup' | 'forgot' | 'verify' | 'recovery'>(
    initialMode
  );

  // Credentials
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [vaultGmail, setVaultGmail] = useState('');
  const [vaultGmailDuplicateWarning, setVaultGmailDuplicateWarning] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [rememberMe, setRememberMe] = useState<boolean>(true);
  const [acceptedTerms, setAcceptedTerms] = useState<boolean>(true);
  const [showLegalInfo, setShowLegalInfo] = useState<'terms' | 'privacy' | null>(null);

  // Password visibility toggles
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [showCreatePassword, setShowCreatePassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [showRecoveryPassword, setShowRecoveryPassword] = useState(false);

  // UI feedback
  const [pendingVerifyEmail, setPendingVerifyEmail] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  useEffect(() => {
    setRememberMe(getRememberMePreference());
  }, []);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    let cancelled = false;
    const clean = vaultGmail.trim();
    if (!clean) {
      setVaultGmailDuplicateWarning(false);
      return;
    }
    isVaultGmailInUse(clean, email)
      .then((inUse) => {
        if (!cancelled) setVaultGmailDuplicateWarning(inUse);
      })
      .catch(() => {
        if (!cancelled) setVaultGmailDuplicateWarning(false);
      });
    return () => {
      cancelled = true;
    };
  }, [vaultGmail, email]);

  const handleRememberChange = (checked: boolean) => {
    setRememberMe(checked);
    setRememberMePreference(checked);
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setRememberMePreference(rememberMe);
    setIsSubmitting(true);
    try {
      const account = await signInUser({ email, password });
      onAuthenticated(account, false);
    } catch (err: any) {
      const msg = err?.message || 'Sign in failed';
      if (msg.toLowerCase().includes('email not confirmed')) {
        setPendingVerifyEmail(email.trim().toLowerCase());
        setMode('verify');
        setInfoMsg('Please verify your email address before signing in.');
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setRememberMePreference(rememberMe);
    setIsGoogleLoading(true);
    try {
      await signInWithGoogle();
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not sign in with Google');
      setIsGoogleLoading(false);
    }
  };

  const handleSignUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (!name.trim()) {
      setErrorMsg('Please enter your full name.');
      return;
    }
    if (!email.trim()) {
      setErrorMsg('Please enter your email address.');
      return;
    }
    if (!password || password.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    if (vaultGmail.trim() && (vaultGmailDuplicateWarning || (await isVaultGmailInUse(vaultGmail, email)))) {
      setVaultGmailDuplicateWarning(true);
      setErrorMsg(
        'This Personal Vault Gmail is already used by another account. Please create or enter a different Gmail.'
      );
      return;
    }
    if (!acceptedTerms) {
      setErrorMsg('Please agree to the Terms of Service and Privacy Policy to continue.');
      return;
    }

    setIsSubmitting(true);
    try {
      const account = await signUpUser({
        name,
        email,
        password,
        confirmPassword,
        vaultGmail,
        questionnaire: {
          interests: ['temples'],
          primaryRegion: 'temples',
          travelStyle: 'Family',
          budgetTier: 'Balanced',
          pace: 'Balanced',
          completedAt: new Date().toISOString(),
        },
      });
      if (account.requiresEmailVerification) {
        setPendingVerifyEmail(account.email);
        setMode('verify');
        setInfoMsg(
          `Verification link sent to ${account.email}. Verify your email to activate your account.`
        );
        return;
      }
      onAuthenticated(account, true);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Sign up failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setIsSubmitting(true);
    try {
      await sendPasswordReset(email);
      setInfoMsg(
        `Password reset link sent to ${email.trim().toLowerCase()}. Check your inbox and spam folder.`
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not send password reset email');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setIsSubmitting(true);
    try {
      const targetEmail = pendingVerifyEmail || email;
      await resendVerificationEmail(targetEmail);
      setInfoMsg(`Verification email re-sent to ${targetEmail}.`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not resend verification email');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCheckVerified = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setIsSubmitting(true);
    try {
      const targetEmail = (pendingVerifyEmail || email).trim().toLowerCase();
      const verifiedAcc = await checkVerifiedSession(targetEmail, password || undefined);
      if (verifiedAcc) {
        onAuthenticated(verifiedAcc, true);
        return;
      }
      setInfoMsg(
        'Email is not verified yet. Please click the verification link in your inbox, or Sign In after verifying.'
      );
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not verify session');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRecoverySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    if (newPassword.length < 6) {
      setErrorMsg('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setErrorMsg('Passwords do not match.');
      return;
    }
    setIsSubmitting(true);
    try {
      await updateUserPassword(newPassword, confirmNewPassword);
      setInfoMsg('Password updated successfully! You can now continue.');
      setMode('signin');
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not update password');
    } finally {
      setIsSubmitting(false);
    }
  };

  const switchMode = (nextMode: 'signin' | 'signup' | 'forgot') => {
    setMode(nextMode);
    setErrorMsg(null);
    setInfoMsg(null);
  };

  return (
    <div className="min-h-[90vh] flex items-center justify-center p-3 sm:p-5 bg-[#FAF5EA]/60">
      <div className="w-full max-w-[430px] rounded-[28px] border border-[#d4a359]/60 bg-[#FFFBF2] shadow-[0_24px_60px_-15px_rgba(11,53,40,0.28)] overflow-hidden flex flex-col">
        {/* Top Illustrated Scenic Hero Header */}
        <div className="relative h-44 sm:h-48 overflow-hidden bg-[#0B3528]">
          <img
            src="/images/temple-hero.jpg"
            alt="NIKDHARA Sacred Bharat Landscape"
            className="absolute inset-0 w-full h-full object-cover object-center opacity-60 scale-105"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(180deg, rgba(250,245,234,0.92) 0%, rgba(250,245,234,0.72) 48%, rgba(11,53,40,0.58) 100%)',
            }}
          />

          {/* Mountain Crest + NIKDHARA Brand & Tagline */}
          <div className="relative z-10 h-full flex flex-col items-center justify-start pt-5 px-5 text-center">
            <div className="flex items-center gap-1.5">
              <svg className="w-10 h-6 text-[#0c4030]" viewBox="0 0 100 45" fill="none" aria-hidden="true">
                <path
                  d="M10 40 L35 15 L50 28 L72 8 L95 40 Z"
                  stroke="#0c4030"
                  strokeWidth="4.5"
                  fill="none"
                />
                <path d="M72 8 L72 2" stroke="#d97706" strokeWidth="3" />
                <path d="M72 2 Q78 4 82 2 Q78 8 72 7 Z" fill="#ea580c" />
              </svg>
            </div>
            <h1 className="text-2xl sm:text-[28px] font-black text-[#0B3528] tracking-[0.12em] font-serif leading-none mt-1">
              NIKDHARA
            </h1>
            <span className="sr-only">NIKDHARA 2.0</span>
            <p className="text-[10px] sm:text-[11px] font-bold text-[#2b4c3f] tracking-[0.11em] uppercase mt-1.5 max-w-[260px] leading-snug">
              THE JOURNEY THROUGH EVERY LANDSCAPE OF BHARAT
            </p>
            <div className="flex items-center gap-2 mt-2">
              <span className="w-7 h-[1px] bg-[#d4a359]" />
              <span className="text-xs leading-none text-[#b47b18]">🪷</span>
              <span className="w-7 h-[1px] bg-[#d4a359]" />
            </div>
          </div>
        </div>

        {/* Main Cream Card Body overlapping Hero */}
        <div className="relative -mt-6 z-20 bg-[#FFFBF2] rounded-t-[26px] border-t border-[#e6d9c2] px-5 pt-4 pb-2 space-y-4">
          {/* Pill Tab Switcher for Login / Sign Up */}
          {(mode === 'signin' || mode === 'signup') && (
            <div className="grid grid-cols-2 gap-1.5 bg-[#F4ECDC] p-1 rounded-2xl border border-[#E6D9C2]">
              <button
                type="button"
                onClick={() => switchMode('signin')}
                className={`py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                  mode === 'signin'
                    ? 'bg-[#0B3528] text-white shadow-sm'
                    : 'text-[#0B3528] hover:bg-white/60'
                }`}
              >
                Login
              </button>
              <button
                type="button"
                onClick={() => switchMode('signup')}
                className={`py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                  mode === 'signup'
                    ? 'bg-[#0B3528] text-white shadow-sm'
                    : 'text-[#0B3528] hover:bg-white/60'
                }`}
              >
                Sign Up
              </button>
            </div>
          )}

          {/* Error & Info Alerts */}
          {errorMsg && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-bold text-red-700">
              {errorMsg}
            </div>
          )}
          {infoMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-bold text-emerald-800">
              {infoMsg}
            </div>
          )}

          {/* MODE 1: LOGIN */}
          {mode === 'signin' && (
            <div className="space-y-3.5">
              <div className="text-center space-y-1">
                <h2 className="text-xl font-serif font-black text-[#0B3528]">Welcome Back</h2>
                <div className="flex items-center justify-center gap-2">
                  <span className="w-8 h-[1px] bg-[#d4a359]/60" />
                  <span className="text-[11px] text-[#b47b18]">🪷</span>
                  <span className="w-8 h-[1px] bg-[#d4a359]/60" />
                </div>
                <p className="text-xs text-[#4b6057] font-medium">
                  Continue your NIKDHARA journey
                </p>
              </div>

              <form onSubmit={handleSignIn} className="space-y-3">
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#5f7268] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Enter your email"
                    aria-label="Email"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-white border border-[#dfd2ba] text-xs font-medium text-[#192722] placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#0B3528]/25 focus:border-[#0B3528]"
                  />
                </div>

                <div className="relative">
                  <Lock className="w-4 h-4 text-[#5f7268] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showLoginPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    aria-label="Password"
                    className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-white border border-[#dfd2ba] text-xs font-medium text-[#192722] placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#0B3528]/25 focus:border-[#0B3528]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPassword((prev) => !prev)}
                    aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-[#0B3528] cursor-pointer"
                  >
                    {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                <div className="flex items-center justify-between text-[11px]">
                  <label className="inline-flex items-center gap-2 text-[#2b4c3f] font-semibold cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => handleRememberChange(e.target.checked)}
                      className="w-3.5 h-3.5 rounded border-[#cbb998] accent-[#0B3528]"
                    />
                    <span>Remember me</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => switchMode('forgot')}
                    className="font-bold text-[#0F5B44] hover:underline cursor-pointer"
                  >
                    Forgot Password?
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-2.5 rounded-xl bg-[#0B3528] hover:bg-[#114a38] text-white text-xs font-black shadow-md shadow-[#0B3528]/20 flex items-center justify-center gap-2 transition-all disabled:opacity-50 cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  <span>{isSubmitting ? 'Signing In...' : 'Login'}</span>
                  <span className="sr-only">Sign In Securely</span>
                </button>
              </form>

              <div className="flex items-center gap-3 py-0.5">
                <div className="h-[1px] flex-1 bg-[#E6D9C2]" />
                <span className="text-[11px] font-semibold text-[#5f7268]">or continue with</span>
                <div className="h-[1px] flex-1 bg-[#E6D9C2]" />
              </div>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={isGoogleLoading}
                className="w-full py-2.5 rounded-xl bg-white hover:bg-[#FAF6ED] border border-[#dfd2ba] text-[#192722] text-xs font-bold shadow-2xs flex items-center justify-center gap-2.5 transition-all disabled:opacity-50 cursor-pointer"
              >
                <GoogleLogoSvg />
                <span>{isGoogleLoading ? 'Connecting to Google...' : 'Continue with Google'}</span>
              </button>

              {onContinuePersonalV1 && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveUserId(DEFAULT_USER_ID);
                    onContinuePersonalV1();
                  }}
                  className="w-full py-2 rounded-xl bg-[#F4ECDC]/70 hover:bg-[#F0E5CE] text-[#0B3528] border border-[#E6D9C2] text-[11px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Continue with Existing v1.0 Personal Data</span>
                </button>
              )}
            </div>
          )}

          {/* MODE 2: SIGN UP */}
          {mode === 'signup' && (
            <div className="space-y-3">
              <div className="text-center space-y-1">
                <h2 className="text-xl font-serif font-black text-[#0B3528]">
                  Create Your Account
                </h2>
                <div className="flex items-center justify-center gap-2">
                  <span className="w-8 h-[1px] bg-[#d4a359]/60" />
                  <span className="text-[11px] text-[#b47b18]">🪷</span>
                  <span className="w-8 h-[1px] bg-[#d4a359]/60" />
                </div>
                <p className="text-xs text-[#4b6057] font-medium">
                  Start planning, travelling and preserving your NIKDHARA journeys
                </p>
              </div>

              <form onSubmit={handleSignUpSubmit} className="space-y-2.5">
                <div className="relative">
                  <User className="w-4 h-4 text-[#5f7268] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Full Name"
                    aria-label="Full Name"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-white border border-[#dfd2ba] text-xs font-medium text-[#192722] placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#0B3528]/25 focus:border-[#0B3528]"
                  />
                </div>

                <div className="relative">
                  <Mail className="w-4 h-4 text-[#5f7268] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Email Address"
                    aria-label="Email Address"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-white border border-[#dfd2ba] text-xs font-medium text-[#192722] placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#0B3528]/25 focus:border-[#0B3528]"
                  />
                </div>

                <div className="relative">
                  <Lock className="w-4 h-4 text-[#5f7268] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showCreatePassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Create Password (min 6 chars)"
                    aria-label="Create Password"
                    className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-white border border-[#dfd2ba] text-xs font-medium text-[#192722] placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#0B3528]/25 focus:border-[#0B3528]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCreatePassword((prev) => !prev)}
                    aria-label={showCreatePassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-[#0B3528] cursor-pointer"
                  >
                    {showCreatePassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                <div className="relative">
                  <Lock className="w-4 h-4 text-[#5f7268] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm Password"
                    aria-label="Confirm Password"
                    className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-white border border-[#dfd2ba] text-xs font-medium text-[#192722] placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#0B3528]/25 focus:border-[#0B3528]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-[#0B3528] cursor-pointer"
                  >
                    {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {/* Personal Vault Gmail (Optional) */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between px-0.5">
                    <label className="text-[11px] font-bold text-[#2b4c3f]">
                      Personal Vault Gmail (Optional, 15 GB)
                    </label>
                    <button
                      type="button"
                      onClick={() => setVaultGmail(suggestNikdharaGmail(name))}
                      className="text-[10.5px] font-black text-[#0F5B44] hover:underline cursor-pointer"
                    >
                      Suggest ID
                    </button>
                  </div>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#5f7268] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      value={vaultGmail}
                      onChange={(e) => setVaultGmail(e.target.value)}
                      placeholder="namenumbernikdhara@gmail.com"
                      aria-label="Personal Vault Gmail"
                      className={`w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-white border text-xs font-medium text-[#192722] placeholder:text-gray-400 focus:outline-none focus:ring-2 ${
                        vaultGmailDuplicateWarning
                          ? 'border-amber-500 focus:ring-amber-500/25 focus:border-amber-600'
                          : 'border-[#dfd2ba] focus:ring-[#0B3528]/25 focus:border-[#0B3528]'
                      }`}
                    />
                  </div>
                  {vaultGmailDuplicateWarning && (
                    <p className="text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                      This Personal Vault Gmail is already linked to another user. Each user needs a unique vault mail — please create or enter another Gmail.
                    </p>
                  )}
                </div>

                {/* Terms & Privacy Consent */}
                <label className="flex items-start gap-2 text-[11px] text-[#2b4c3f] font-medium cursor-pointer select-none pt-0.5">
                  <input
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={(e) => setAcceptedTerms(e.target.checked)}
                    className="w-3.5 h-3.5 mt-0.5 rounded border-[#cbb998] accent-[#0B3528] shrink-0"
                  />
                  <span>
                    I agree to the{' '}
                    <button
                      type="button"
                      onClick={(ev) => {
                        ev.preventDefault();
                        setShowLegalInfo(showLegalInfo === 'terms' ? null : 'terms');
                      }}
                      className="font-bold text-[#0F5B44] underline cursor-pointer"
                    >
                      Terms of Service
                    </button>{' '}
                    and{' '}
                    <button
                      type="button"
                      onClick={(ev) => {
                        ev.preventDefault();
                        setShowLegalInfo(showLegalInfo === 'privacy' ? null : 'privacy');
                      }}
                      className="font-bold text-[#0F5B44] underline cursor-pointer"
                    >
                      Privacy Policy
                    </button>
                  </span>
                </label>

                {showLegalInfo && (
                  <div className="p-2.5 rounded-xl bg-[#FAF6ED] border border-[#E6D9C2] text-[10.5px] text-[#3b4d45] leading-relaxed">
                    {showLegalInfo === 'terms'
                      ? 'NIKDHARA stores your personal trips, budgets, memories, and documents privately for your account. You retain full ownership of all travel data.'
                      : 'Your trips, expenses, memories, and vault documents are isolated to your authenticated user ID and protected by Supabase Row Level Security.'}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-2.5 rounded-xl bg-[#0B3528] hover:bg-[#114a38] text-white text-xs font-black shadow-md shadow-[#0B3528]/20 flex items-center justify-center gap-2 transition-all disabled:opacity-50 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>{isSubmitting ? 'Creating Account...' : 'Create Account'}</span>
                </button>
              </form>

              <div className="flex items-center gap-3">
                <div className="h-[1px] flex-1 bg-[#E6D9C2]" />
                <span className="text-[11px] font-semibold text-[#5f7268]">or sign up with</span>
                <div className="h-[1px] flex-1 bg-[#E6D9C2]" />
              </div>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={isGoogleLoading}
                className="w-full py-2.5 rounded-xl bg-white hover:bg-[#FAF6ED] border border-[#dfd2ba] text-[#192722] text-xs font-bold shadow-2xs flex items-center justify-center gap-2.5 transition-all disabled:opacity-50 cursor-pointer"
              >
                <GoogleLogoSvg />
                <span>{isGoogleLoading ? 'Connecting to Google...' : 'Continue with Google'}</span>
              </button>

              <p className="text-center text-[11px] text-[#4b6057] font-medium pt-0.5">
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="font-black text-[#0F5B44] underline cursor-pointer"
                >
                  Login
                </button>
              </p>
            </div>
          )}

          {/* MODE 3: FORGOT PASSWORD */}
          {mode === 'forgot' && (
            <div className="space-y-3.5 py-1">
              <button
                type="button"
                onClick={() => switchMode('signin')}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#0F5B44] hover:underline cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to Login</span>
              </button>
              <div className="space-y-1">
                <h2 className="text-xl font-serif font-black text-[#0B3528]">Reset Password</h2>
                <p className="text-xs text-[#4b6057]">
                  Enter your registered email and we will send a secure password reset link.
                </p>
              </div>
              <form onSubmit={handleForgotSubmit} className="space-y-3">
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#5f7268] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Enter your email"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-white border border-[#dfd2ba] text-xs font-medium"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-2.5 rounded-xl bg-[#0B3528] hover:bg-[#114a38] text-white text-xs font-black shadow-md flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>{isSubmitting ? 'Sending Link...' : 'Send Reset Link'}</span>
                </button>
              </form>
            </div>
          )}

          {/* MODE 4: EMAIL VERIFICATION PENDING */}
          {mode === 'verify' && (
            <div className="space-y-3.5 py-2 text-center">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-emerald-100 text-[#0B3528] flex items-center justify-center">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h2 className="text-xl font-serif font-black text-[#0B3528]">Verify Your Email</h2>
                <p className="text-xs text-[#4b6057] leading-relaxed">
                  We sent a verification link to{' '}
                  <span className="font-bold text-[#0B3528]">{pendingVerifyEmail || email}</span>.
                  Click the link in your email to activate your account before signing in.
                </p>
              </div>
              <div className="space-y-2 pt-1">
                <button
                  type="button"
                  onClick={handleCheckVerified}
                  disabled={isSubmitting}
                  className="w-full py-2.5 rounded-xl bg-[#0B3528] text-white text-xs font-black flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>I&apos;ve Verified — Continue</span>
                </button>
                <button
                  type="button"
                  onClick={handleResendVerification}
                  disabled={isSubmitting}
                  className="w-full py-2.5 rounded-xl bg-white border border-[#dfd2ba] text-[#0B3528] text-xs font-black flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isSubmitting ? 'animate-spin' : ''}`} />
                  <span>{isSubmitting ? 'Resending...' : 'Resend Verification Email'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('signin')}
                  className="w-full py-2 rounded-xl bg-[#F4ECDC] text-[#0B3528] text-xs font-bold cursor-pointer"
                >
                  Back to Login
                </button>
              </div>
            </div>
          )}

          {/* MODE 5: PASSWORD RECOVERY (AFTER CLICKING RESET LINK) */}
          {mode === 'recovery' && (
            <div className="space-y-3.5 py-1">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider text-[#0F5B44]">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Secure Account Recovery</span>
                </div>
                <h2 className="text-xl font-serif font-black text-[#0B3528]">Set New Password</h2>
                <p className="text-xs text-[#4b6057]">
                  Choose a strong new password for your NIKDHARA account.
                </p>
              </div>
              <form onSubmit={handleRecoverySubmit} className="space-y-2.5">
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#5f7268] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showRecoveryPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="New Password (min 6 chars)"
                    className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-white border border-[#dfd2ba] text-xs font-medium"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRecoveryPassword((prev) => !prev)}
                    aria-label={showRecoveryPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-[#0B3528] cursor-pointer"
                  >
                    {showRecoveryPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#5f7268] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showRecoveryPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    placeholder="Confirm New Password"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-white border border-[#dfd2ba] text-xs font-medium"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-2.5 rounded-xl bg-[#0B3528] text-white text-xs font-black flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4" />
                  <span>{isSubmitting ? 'Updating Password...' : 'Update Password'}</span>
                </button>
              </form>
            </div>
          )}
        </div>

        {/* Bottom Bharat Heritage Silhouette Footer */}
        <div className="relative h-14 sm:h-16 w-full overflow-hidden bg-[#FFFBF2] pointer-events-none select-none">
          <img
            src="/images/temple-silhouette-clean.png"
            alt=""
            aria-hidden="true"
            className="w-full h-full object-cover object-bottom opacity-45"
          />
          <div className="absolute inset-x-0 top-0 h-5 bg-gradient-to-b from-[#FFFBF2] to-transparent" />
        </div>
      </div>
    </div>
  );
};

export default AuthView;
