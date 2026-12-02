import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useState } from 'react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import type { Language } from '../types';

export function PWAInstallButton({ lang }: { lang: Language }) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
      >
        {isInstallable ? (
          <Download className="w-3.5 h-3.5 text-blue-700" />
        ) : (
          <Smartphone className="w-3.5 h-3.5 text-blue-700" />
        )}
        <span>{lang === 'bn' ? 'অ্যান্ড্রয়েড অ্যাপ' : 'Install App'}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-sm w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                {isIOS
                  ? lang === 'bn'
                    ? 'iPhone / iPad-এ ইনস্টল করুন'
                    : 'Install on iPhone / iPad'
                  : lang === 'bn'
                    ? 'Android ফোনে অ্যাপ হিসেবে ইনস্টল করুন'
                    : 'Install as an Android App'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1 text-slate-400 hover:text-slate-900"
                aria-label="Close install instructions"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="text-sm text-slate-600 space-y-2 list-decimal list-inside">
                <li>
                  {lang === 'bn'
                    ? 'Safari ব্রাউজারের নিচে Share বাটনে ট্যাপ করুন।'
                    : 'Tap the Share button in the Safari toolbar.'}
                </li>
                <li>
                  {lang === 'bn'
                    ? 'নিচে স্ক্রল করে "Add to Home Screen" সিলেক্ট করুন।'
                    : 'Scroll down and tap "Add to Home Screen".'}
                </li>
              </ol>
            ) : (
              <ol className="text-sm text-slate-600 space-y-2 list-decimal list-inside">
                <li>
                  {lang === 'bn'
                    ? 'আপনার Android ফোনের Chrome ব্রাউজারে এই অ্যাপের লিংকটি সরাসরি খুলুন।'
                    : 'Open the Shared App URL directly in Google Chrome on your Android phone.'}
                </li>
                <li>
                  {lang === 'bn'
                    ? 'উপরের ডানে Chrome মেনু (⋮) ট্যাপ করে "Install app" বা "Add to Home screen" সিলেক্ট করুন।'
                    : 'Tap the Chrome menu (⋮) in the top right and choose "Install app" or "Add to Home screen".'}
                </li>
                <li>
                  {lang === 'bn'
                    ? 'হোম স্ক্রিনে Ahmads Warehouse আইকন যুক্ত হয়ে যাবে এবং ফুল-স্ক্রিন Android অ্যাপ হিসেবে চলবে।'
                    : 'Ahmads Warehouse will install onto your home screen and launch as a full-screen standalone Android app.'}
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
            >
              {lang === 'bn' ? 'বুঝেছি' : 'Got it'}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator({ lang }: { lang: Language }) {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 lg:bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-700 px-3.5 py-2 text-xs font-medium text-white shadow-md no-print">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>
        {lang === 'bn'
          ? 'অফলাইন মোড — নেটওয়ার্ক ফিরলে ডেটা সিঙ্ক হবে।'
          : 'Offline Mode — Cached view active until reconnected.'}
      </span>
    </div>
  );
}
