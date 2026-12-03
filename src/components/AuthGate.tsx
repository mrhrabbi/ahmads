import { signInWithEmailAndPassword, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  ArrowRight,
  Check,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  LogOut,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { auth, googleProvider } from '../firebase';
import { ADMIN_EMAIL, formatDisplayLoginId, resolveLoginEmail, type Language } from '../types';

interface AuthGateProps {
  lang: Language;
  onToggleLang: () => void;
  unauthorizedUser?: User | null;
}

export function AuthGate({ lang, onToggleLang, unauthorizedUser }: AuthGateProps) {
  const [userIdInput, setUserIdInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isUnauthorizedDomain, setIsUnauthorizedDomain] = useState(false);
  const [copiedDomain, setCopiedDomain] = useState(false);
  const [logoSrc, setLogoSrc] = useState('https://ahmads.com.my/ahmads-logo-v2.png');

  const isMs = lang === 'ms';
  const currentHost = typeof window !== 'undefined' ? window.location.hostname : '';

  const handleCopyDomain = async () => {
    if (!currentHost) return;
    try {
      await navigator.clipboard.writeText(currentHost);
      setCopiedDomain(true);
      setTimeout(() => setCopiedDomain(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  const cleanInput = userIdInput.trim().toLowerCase();
  const isGoogleLoginDetected =
    cleanInput === ADMIN_EMAIL || cleanInput.endsWith('@gmail.com');

  const handleLoginSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsUnauthorizedDomain(false);

    if (!cleanInput) {
      setErrorMsg(isMs ? 'Sila masukkan ID Pengguna anda.' : 'Please enter your User ID.');
      return;
    }

    if (isGoogleLoginDetected) {
      setLoading(true);
      try {
        googleProvider.setCustomParameters({
          prompt: 'select_account',
          login_hint: cleanInput,
        });
        await signInWithPopup(auth, googleProvider);
      } catch (err) {
        const code = (err as { code?: string })?.code || '';
        const msg = err instanceof Error ? err.message : String(err);
        if (code === 'auth/unauthorized-domain' || msg.includes('auth/unauthorized-domain')) {
          setIsUnauthorizedDomain(true);
          setErrorMsg(
            isMs
              ? `Domain ini (${currentHost}) belum disahkan dalam Firebase Authentication.`
              : `This domain (${currentHost}) is not yet listed under Authorized Domains in Firebase Authentication.`,
          );
        } else if (code === 'auth/popup-blocked') {
          setErrorMsg(
            isMs
              ? 'Pop-up log masuk disekat oleh pelayar anda. Sila benarkan pop-up dan cuba lagi.'
              : 'Sign-in popup was blocked by your browser. Please allow popups and try again.',
          );
        } else if (code !== 'auth/popup-closed-by-user') {
          setErrorMsg(msg || 'Unable to complete Google sign-in.');
        }
      } finally {
        setLoading(false);
      }
      return;
    }

    const authEmail = resolveLoginEmail(cleanInput);
    if (!authEmail) {
      setErrorMsg(isMs ? 'Sila masukkan ID Pengguna yang sah.' : 'Please enter your assigned User ID.');
      return;
    }
    if (!passwordInput) {
      setErrorMsg(isMs ? 'Sila masukkan kata laluan anda.' : 'Please enter your password.');
      return;
    }

    setLoading(true);
    try {
      await signInWithEmailAndPassword(auth, authEmail, passwordInput);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        setErrorMsg(
          isMs
            ? 'ID Pengguna atau kata laluan tidak sah. Sila semak dengan admin.'
            : 'Invalid User ID or password. Please check with admin.',
        );
      } else if (code === 'auth/operation-not-allowed') {
        setErrorMsg(
          isMs
            ? 'Log masuk Emel/Kata Laluan belum diaktifkan dalam Konsol Firebase.'
            : 'Email/Password sign-in is not enabled in Firebase Authentication Console.',
        );
      } else {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to sign in.');
      }
    } finally {
      setLoading(false);
    }
  };

  if (unauthorizedUser) {
    const shownId = formatDisplayLoginId(unauthorizedUser.email || '');
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 sm:p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-7 sm:p-8 space-y-5">
          <div className="flex items-center justify-between">
            <div className="w-10 h-10 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <button
              type="button"
              onClick={onToggleLang}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
            >
              {lang === 'en' ? 'BM' : 'EN'}
            </button>
          </div>

          <div className="space-y-2">
            <h1 className="text-xl font-semibold text-slate-900">
              {isMs ? 'Akses Pengguna Diperlukan' : 'Assigned User Access Required'}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              {isMs
                ? `ID Pengguna anda (${shownId}) dinyahaktifkan atau belum diluluskan oleh Super Admin.`
                : `Your User ID (${shownId}) is disabled or not assigned yet.`}
            </p>
          </div>

          <button
            type="button"
            onClick={() => signOut(auth)}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            <span>{isMs ? 'Kembali ke Log Masuk' : 'Back to Login'}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 sm:p-6">
      <div className="max-w-sm w-full bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-5">
        <div className="flex items-center justify-between gap-3">
          <img
            src={logoSrc}
            alt="Ahmads Warehouse"
            referrerPolicy="no-referrer"
            onError={() => {
              if (logoSrc !== '/ahmads-logo-v2.png') {
                setLogoSrc('/ahmads-logo-v2.png');
              }
            }}
            className="h-9 w-auto object-contain"
          />
          <button
            type="button"
            onClick={onToggleLang}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {lang === 'en' ? 'BM' : 'EN'}
          </button>
        </div>

        <h1 className="font-display text-xl font-bold text-slate-900 tracking-tight">
          {isMs ? 'Log Masuk Ahmads Warehouse' : 'Ahmads Warehouse Login'}
        </h1>

        <form onSubmit={handleLoginSubmit} className="space-y-3.5">
          <div>
            <label
              htmlFor="staff-userid-input"
              className="flex items-center gap-1.5 text-xs font-medium text-slate-700 mb-1"
            >
              <UserCheck className="w-3.5 h-3.5 text-blue-700" />
              <span>{isMs ? 'ID Pengguna' : 'User ID'}</span>
            </label>
            <input
              id="staff-userid-input"
              type="text"
              required
              autoComplete="username"
              value={userIdInput}
              onChange={(e) => setUserIdInput(e.target.value.replace(/\s+/g, ''))}
              placeholder="User ID"
              className="w-full px-3 py-2.5 text-sm font-mono border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {!isGoogleLoginDetected && (
            <div>
              <label
                htmlFor="staff-password-input"
                className="flex items-center gap-1.5 text-xs font-medium text-slate-700 mb-1"
              >
                <KeyRound className="w-3.5 h-3.5 text-blue-700" />
                <span>{isMs ? 'Kata Laluan' : 'Password'}</span>
              </label>
              <div className="relative">
                <input
                  id="staff-password-input"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="••••••"
                  className="w-full pl-3 pr-10 py-2.5 text-sm font-mono border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="p-1.5 text-slate-400 hover:text-slate-700 absolute right-1.5 top-1/2 -translate-y-1/2"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 space-y-2">
              <p className="font-medium">{errorMsg}</p>
              {isUnauthorizedDomain && currentHost && (
                <div className="pt-1 space-y-1.5 text-slate-700">
                  <p>
                    {isMs
                      ? 'Tambah domain ini dalam Firebase Console → Authentication → Settings → Authorized domains:'
                      : 'Add this domain in Firebase Console → Authentication → Settings → Authorized domains:'}
                  </p>
                  <div className="flex items-center justify-between gap-2 bg-white border border-red-200 rounded-md px-2.5 py-1.5">
                    <span className="font-mono text-[11px] text-slate-900 truncate">
                      {currentHost}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyDomain}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-blue-700 hover:underline shrink-0"
                    >
                      {copiedDomain ? (
                        <>
                          <Check className="w-3 h-3" />
                          <span>{isMs ? 'Disalin' : 'Copied'}</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>{isMs ? 'Salin' : 'Copy'}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
          >
            <Lock className="w-4 h-4" />
            <span>
              {loading
                ? isMs
                  ? 'Sedang log masuk...'
                  : 'Signing in...'
                : isMs
                  ? 'Log Masuk'
                  : 'Login'}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
