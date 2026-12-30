import { useState } from 'react';
import { MoreVertical, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'subtle';
}

export function PWAInstallButton({
  variant = 'header',
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        return;
      }
      return;
    }
    setShowGuide(true);
  };

  const buttonClasses =
    variant === 'header'
      ? 'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-teal-700 text-xs font-semibold text-white hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0'
      : 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0';

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={buttonClasses}
      >
        <Smartphone className="w-3.5 h-3.5" />
        Install
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40"
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-guide-title"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm bg-white border border-slate-200 rounded-xl shadow-lg p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-0.5">
                <h2
                  id="install-guide-title"
                  className="text-base font-semibold text-slate-900"
                >
                  Add to home screen
                </h2>
                <p className="text-xs text-slate-500">
                  Install Student Expense App for quick one-tap access.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install instructions"
                className="p-1 rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 text-sm text-slate-700 list-decimal list-inside">
                <li>
                  Tap the{' '}
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
                    <Share className="w-3.5 h-3.5 inline text-teal-700" />
                    Share
                  </span>{' '}
                  button in Safari.
                </li>
                <li>
                  Scroll down and tap{' '}
                  <strong className="text-slate-900">Add to Home Screen</strong>.
                </li>
                <li>
                  Tap <strong className="text-slate-900">Add</strong> in the top
                  right corner.
                </li>
              </ol>
            ) : (
              <div className="space-y-3 text-sm text-slate-700">
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-slate-900">
                    Android / Chrome / Edge
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Open the browser menu{' '}
                    <MoreVertical className="w-3.5 h-3.5 inline text-slate-500 -mt-0.5" />{' '}
                    and select <strong className="text-slate-900">Install app</strong>{' '}
                    or <strong className="text-slate-900">Add to Home screen</strong>.
                  </p>
                </div>
                <div className="space-y-1 pt-2 border-t border-slate-100">
                  <p className="text-xs font-semibold text-slate-900">
                    iPhone / iPad (Safari)
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Tap{' '}
                    <Share className="w-3.5 h-3.5 inline text-teal-700 -mt-0.5" />{' '}
                    <strong className="text-slate-900">Share</strong>, then choose{' '}
                    <strong className="text-slate-900">Add to Home Screen</strong>.
                  </p>
                </div>
                <div className="space-y-1 pt-2 border-t border-slate-100">
                  <p className="text-xs font-semibold text-slate-900">
                    Mac (Safari)
                  </p>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Choose <strong className="text-slate-900">File → Add to Dock</strong>{' '}
                    from the menu bar.
                  </p>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2 rounded-lg bg-slate-100 text-sm font-medium text-slate-800 hover:bg-slate-200 transition-colors"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
