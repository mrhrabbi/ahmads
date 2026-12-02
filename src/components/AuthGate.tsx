import { signInWithPopup, signOut, type User } from 'firebase/auth';
import { ArrowRight, Check, Copy, Lock, LogOut, ShieldAlert, UserCheck } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { auth, googleProvider } from '../firebase';
import { ADMIN_EMAIL, type Language } from '../types';

interface AuthGateProps {
  lang: Language;
  onToggleLang: () => void;
  unauthorizedUser?: User | null;
}

export function AuthGate({ lang, onToggleLang, unauthorizedUser }: AuthGateProps) {
  const [assignedId, setAssignedId] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isUnauthorizedDomain, setIsUnauthorizedDomain] = useState(false);
  const [copiedDomain, setCopiedDomain] = useState(false);
  const [logoSrc, setLogoSrc] = useState('https://ahmads.com.my/ahmads-logo-v2.png');

  const isBn = lang === 'bn';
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

  const handleSignIn = async (e?: FormEvent) => {
    e?.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    setIsUnauthorizedDomain(false);

    const trimmedId = assignedId.trim().toLowerCase();
    try {
      if (trimmedId && trimmedId.includes('@')) {
        googleProvider.setCustomParameters({
          login_hint: trimmedId,
          prompt: 'select_account',
        });
      } else {
        googleProvider.setCustomParameters({
          prompt: 'select_account',
        });
      }

      const cred = await signInWithPopup(auth, googleProvider);
      const signedEmail = (cred.user.email || '').trim().toLowerCase();
      if (trimmedId && trimmedId.includes('@') && signedEmail !== trimmedId) {
        await signOut(auth);
        setErrorMsg(
          isBn
            ? `আপনি "${trimmedId}" দিয়ে লগইন করতে চেয়েছেন, কিন্তু "${signedEmail}" সিলেক্ট হয়েছে। অনুগ্রহ করে সঠিক অ্যাসাইনড ID দিয়ে লগইন করুন।`
            : `Entered User ID (${trimmedId}) does not match the signed-in Google account (${signedEmail}). Please select your assigned ID.`,
        );
      }
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const msg = err instanceof Error ? err.message : String(err);
      if (code === 'auth/unauthorized-domain' || msg.includes('auth/unauthorized-domain')) {
        setIsUnauthorizedDomain(true);
        setErrorMsg(
          isBn
            ? `এই ডোমেইনটি (${currentHost}) Firebase Authentication-এ অনুমোদিত নয়।`
            : `This domain (${currentHost}) is not yet listed under Authorized Domains in Firebase Authentication.`,
        );
      } else if (code === 'auth/popup-blocked') {
        setErrorMsg(
          isBn
            ? 'ব্রাউজার সাইন-ইন পপআপ ব্লক করেছে। পপআপ Allow করে আবার চেষ্টা করুন।'
            : 'Sign-in popup was blocked by your browser. Please allow popups and try again.',
        );
      } else if (code !== 'auth/popup-closed-by-user') {
        setErrorMsg(msg || 'Unable to complete login. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  if (unauthorizedUser) {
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
              {lang === 'en' ? 'বাংলা' : 'EN'}
            </button>
          </div>

          <div className="space-y-2">
            <h1 className="text-xl font-semibold text-slate-900">
              {isBn ? 'অ্যাক্সেস অনুমোদিত নয়' : 'Assigned User Access Required'}
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              {isBn
                ? `আপনার আইডি (${unauthorizedUser.email}) এখনো সুপার অ্যাডমিন (${ADMIN_EMAIL}) দ্বারা অনুমোদিত হয়নি বা নিষ্ক্রিয় আছে। অনুগ্রহ করে সুপার অ্যাডমিনকে আপনার User ID যোগ করতে বলুন।`
                : `Your ID (${unauthorizedUser.email}) is not active in the user list managed by Super Admin (${ADMIN_EMAIL}). Ask Super Admin to assign your User ID first.`}
            </p>
          </div>

          <button
            type="button"
            onClick={() => signOut(auth)}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            <span>{isBn ? 'অন্য User ID দিয়ে লগইন' : 'Switch User ID'}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4 sm:p-6">
      <div className="max-w-sm w-full bg-white border border-slate-200 rounded-xl p-6 sm:p-8 space-y-6">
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
            {lang === 'en' ? 'বাংলা' : 'EN'}
          </button>
        </div>

        <div className="space-y-1">
          <h1 className="font-display text-xl font-bold text-slate-900 tracking-tight">
            {isBn ? 'Ahmads Warehouse লগইন' : 'Ahmads Warehouse Login'}
          </h1>
          <p className="text-xs text-slate-500">
            {isBn
              ? 'সুপার অ্যাডমিন প্রদত্ত User ID (ইমেইল) দিয়ে লগইন করুন।'
              : 'Sign in using your assigned User ID (Google Email).'}
          </p>
        </div>

        <form onSubmit={handleSignIn} className="space-y-4">
          <div>
            <label
              htmlFor="assigned-user-id-input"
              className="flex items-center gap-1.5 text-xs font-medium text-slate-700 mb-1.5"
            >
              <UserCheck className="w-3.5 h-3.5 text-blue-700" />
              <span>{isBn ? 'অ্যাসাইনড User ID (ইমেইল)' : 'Assigned User ID (Email)'}</span>
            </label>
            <input
              id="assigned-user-id-input"
              type="email"
              value={assignedId}
              onChange={(e) => setAssignedId(e.target.value)}
              placeholder="user@gmail.com"
              autoComplete="email"
              className="w-full px-3 py-2.5 text-sm font-mono border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 space-y-2">
              <p className="font-medium">{errorMsg}</p>
              {isUnauthorizedDomain && currentHost && (
                <div className="pt-1 space-y-1.5 text-slate-700">
                  <p>
                    {isBn
                      ? 'Firebase Console → Authentication → Settings → Authorized domains-এ এই ডোমেইনটি যোগ করুন:'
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
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy</span>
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
                ? isBn
                  ? 'লগইন হচ্ছে...'
                  : 'Signing in...'
                : isBn
                  ? 'লগইন করুন'
                  : 'Login with Google'}
            </span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
