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
        <span>{lang === 'ms' ? 'Pasang Aplikasi' : 'Install App'}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-sm w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                {isIOS
                  ? lang === 'ms'
                    ? 'Pasang di iPhone / iPad'
                    : 'Install on iPhone / iPad'
                  : lang === 'ms'
                    ? 'Pasang sebagai Aplikasi Android'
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
                  {lang === 'ms'
                    ? 'Ketik butang Kongsi (Share) di bar Safari.'
                    : 'Tap the Share button in the Safari toolbar.'}
                </li>
                <li>
                  {lang === 'ms'
                    ? 'Tatal ke bawah dan ketik "Add to Home Screen".'
                    : 'Scroll down and tap "Add to Home Screen".'}
                </li>
              </ol>
            ) : (
              <ol className="text-sm text-slate-600 space-y-2 list-decimal list-inside">
                <li>
                  {lang === 'ms'
                    ? 'Buka pautan aplikasi ini dalam Google Chrome pada telefon Android anda.'
                    : 'Open the Shared App URL directly in Google Chrome on your Android phone.'}
                </li>
                <li>
                  {lang === 'ms'
                    ? 'Ketik menu Chrome (⋮) di penjuru kanan atas dan pilih "Install app".'
                    : 'Tap the Chrome menu (⋮) in the top right and choose "Install app" or "Add to Home screen".'}
                </li>
                <li>
                  {lang === 'ms'
                    ? 'Ahmads Warehouse akan dipasang ke skrin utama anda.'
                    : 'Ahmads Warehouse will install onto your home screen and launch as a full-screen standalone Android app.'}
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2.5 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
            >
              {lang === 'ms' ? 'Faham' : 'Got it'}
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
        {lang === 'ms'
          ? 'Mod Luar Talian — Paparan cache aktif sehingga sambungan pulih.'
          : 'Offline Mode — Cached view active until reconnected.'}
      </span>
    </div>
  );
}
