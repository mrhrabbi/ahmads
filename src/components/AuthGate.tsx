import { signInWithPopup, signOut, type User } from 'firebase/auth';
import { ArrowRight, Boxes, Check, Copy, Lock, LogOut, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { auth, googleProvider } from '../firebase';
import type { Language } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthGateProps {
  lang: Language;
  onToggleLang: () => void;
  unauthorizedUser?: User | null;
}

export function AuthGate({ lang, onToggleLang, unauthorizedUser }: AuthGateProps) {
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isUnauthorizedDomain, setIsUnauthorizedDomain] = useState(false);
  const [copiedDomain, setCopiedDomain] = useState(false);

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

  const handleSignIn = async () => {
    setLoading(true);
    setErrorMsg(null);
    setIsUnauthorizedDomain(false);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const msg = err instanceof Error ? err.message : String(err);
      if (code === 'auth/unauthorized-domain' || msg.includes('auth/unauthorized-domain')) {
        setIsUnauthorizedDomain(true);
        setErrorMsg(
          lang === 'bn'
            ? `এই ডোমেইনটি (${currentHost}) Firebase Authentication-এ অনুমোদিত নয়।`
            : `This domain (${currentHost}) is not yet listed under Authorized Domains in Firebase Authentication.`,
        );
      } else if (code === 'auth/popup-blocked') {
        setErrorMsg(
          lang === 'bn'
            ? 'ব্রাউজার সাইন-ইন পপআপ ব্লক করেছে। অনুগ্রহ করে পপআপ Allow করে আবার চেষ্টা করুন।'
            : 'Sign-in popup was blocked by your browser. Please allow popups and try again.',
        );
      } else {
        setErrorMsg(msg || 'Unable to complete Google sign-in. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  if (unauthorizedUser) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-8">
          <div className="w-10 h-10 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-700 mb-5">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <h1 className="text-xl font-semibold text-slate-900 mb-2">
            {lang === 'bn' ? 'টিম অ্যাক্সেস অনুমোদিত নয়' : 'Team Access Required'}
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed mb-4">
            {lang === 'bn'
              ? `আপনার অ্যাকাউন্ট (${unauthorizedUser.email}) এখনো ৫ জন ওয়্যারহাউস ইউজারের তালিকায় যুক্ত নেই। অ্যাডমিনকে আপনার ইমেইলটি টিম স্লটে যোগ করতে বলুন।`
              : `Your account (${unauthorizedUser.email}) is not assigned to one of the 5 warehouse team slots. Ask the warehouse admin to add your email under Team Access.`}
          </p>
          <div className="flex items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => signOut(auth)}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-4 h-4" />
              {lang === 'bn' ? 'অন্য অ্যাকাউন্টে সাইন ইন' : 'Switch Google Account'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between p-6 md:p-10">
      <div className="flex items-center justify-between max-w-5xl w-full mx-auto gap-4">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          GodownFlow
        </span>
        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton lang={lang} />
          <button
            type="button"
            onClick={onToggleLang}
            className="px-3 py-1.5 min-h-[36px] text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
          >
            {lang === 'en' ? 'বাংলা' : 'English'}
          </button>
        </div>
      </div>

      <main className="max-w-5xl w-full mx-auto my-12 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        <div className="lg:col-span-7 space-y-6">
          <p className="text-xs font-medium text-blue-700 tracking-wide">
            {lang === 'bn'
              ? 'ওয়্যারহাউস ইনভেন্টরি · আউটলেট ডেলিভারি · ৫-ইউজার টিম'
              : 'Warehouse Inventory · Outlet Dispatch · 5-User Operations'}
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-slate-900 tracking-tight leading-tight text-balance">
            {lang === 'bn'
              ? 'স্টক ইন, স্টক আউট, লো-স্টক অ্যালার্ট ও আউটলেট রিপোর্ট এক জায়গায়'
              : 'Stock In, Outlet Dispatch, Low-Stock Alerts, and Daily Reports in One Place'}
          </h1>
          <p className="text-base text-slate-600 leading-relaxed max-w-xl">
            {lang === 'bn'
              ? 'আপনার ওয়্যারহাউসের সব ক্যাটাগরির পণ্য পরিচালনা করুন, কোন আউটলেটে প্রতিদিন কতগুলো মাল গেল তা ট্র্যাক করুন এবং এক ক্লিকে Excel/PDF রিপোর্ট ডাউনলোড করুন।'
              : 'Track inventory across categories, monitor daily and combined outlet deliveries, catch low-stock SKUs before stockouts, and export Excel-ready reports for your 5-person warehouse team.'}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-slate-200">
            <div className="pt-3">
              <p className="text-sm font-semibold text-slate-900">
                {lang === 'bn' ? 'রিয়েল-টাইম স্টক লেজার' : 'Live Stock Ledger'}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {lang === 'bn'
                  ? 'স্টক ইন ও আউট সাথে সাথে ব্যালেন্স আপডেট করে।'
                  : 'Atomic Stock In and Stock Out updates with full audit trail.'}
              </p>
            </div>
            <div className="pt-3">
              <p className="text-sm font-semibold text-slate-900">
                {lang === 'bn' ? 'দৈনিক ও মোট আউটলেট হিসাব' : 'Daily & All-Outlet Matrix'}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {lang === 'bn'
                  ? 'প্রতিদিনের এবং সব আউটলেটের ডেলিভারি একসাথে দেখুন।'
                  : 'Compare per-outlet daily deliveries alongside combined totals.'}
              </p>
            </div>
            <div className="pt-3">
              <p className="text-sm font-semibold text-slate-900">
                {lang === 'bn' ? '৫ জন টিম মেম্বার' : '5-User Team Access'}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {lang === 'bn'
                  ? 'অ্যাডমিন, ম্যানেজার ও অপারেটর একসাথে কাজ করতে পারবেন।'
                  : 'Role-managed access for up to 5 warehouse staff members.'}
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="bg-white border border-slate-200 rounded-xl p-8">
            <div className="w-10 h-10 rounded-lg bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-700 mb-6">
              <Boxes className="w-5 h-5" />
            </div>
            <h2 className="text-xl font-semibold text-slate-900 mb-2">
              {lang === 'bn' ? 'ওয়্যারহাউস অ্যাকাউন্টে প্রবেশ করুন' : 'Sign in to Warehouse Workspace'}
            </h2>
            <p className="text-sm text-slate-600 mb-6">
              {lang === 'bn'
                ? 'নিরাপদ টিম অ্যাক্সেসের জন্য আপনার অনুমোদিত Google অ্যাকাউন্ট ব্যবহার করুন।'
                : 'Use your authorized Google account to sync live inventory and outlet dispatches.'}
            </p>

            {errorMsg && (
              <div className="mb-4 p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800 space-y-2">
                <p className="font-medium">{errorMsg}</p>
                {isUnauthorizedDomain && currentHost && (
                  <div className="pt-1 space-y-2 text-slate-700">
                    <p>
                      {lang === 'bn'
                        ? 'সমাধান: Firebase Console → Authentication → Settings → Authorized domains-এ গিয়ে নিচের ডোমেইনটি যোগ করুন:'
                        : 'Fix: In Firebase Console → Authentication → Settings → Authorized domains, add this domain:'}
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
              type="button"
              onClick={handleSignIn}
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap"
            >
              <Lock className="w-4 h-4" />
              <span>
                {loading
                  ? lang === 'bn'
                    ? 'সাইন ইন হচ্ছে...'
                    : 'Signing in...'
                  : lang === 'bn'
                    ? 'Google দিয়ে সাইন ইন করুন'
                    : 'Sign in with Google'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </main>

      <footer className="max-w-5xl w-full mx-auto text-xs text-slate-500 flex items-center justify-between border-t border-slate-200 pt-4">
        <span>GodownFlow Warehouse Operations</span>
        <span>5-User Real-Time Inventory Sync</span>
      </footer>
    </div>
  );
}
