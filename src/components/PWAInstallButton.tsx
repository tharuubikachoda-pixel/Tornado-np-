import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  MoreVertical,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'banner' | 'menu-row';
  apkUrl?: string;
  className?: string;
}

function getSafeApkUrl(raw?: string): string | null {
  const trimmed = (raw || '').trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return null;
}

function getInstallUrl(): string {
  if (typeof window === 'undefined') return '/';
  return window.location.href;
}

function getChromeIntentUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const scheme = parsed.protocol.replace(':', '');
    return `intent://${parsed.host}${parsed.pathname}${parsed.search}#Intent;scheme=${scheme};package=com.android.chrome;end`;
  } catch {
    return null;
  }
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'compact',
  apkUrl,
  className = '',
}) => {
  const { canPromptInstall, isInstalled, isIOS, isAndroid, isInIframe, installing, install } =
    usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const cleanApkUrl = getSafeApkUrl(apkUrl);

  if (isInstalled) {
    if (variant === 'menu-row') {
      return (
        <div
          className={`flex items-center justify-between gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-3 text-xs text-emerald-300 ${className}`}
        >
          <span className="flex items-center gap-2 font-semibold">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            App installed on home screen
          </span>
        </div>
      );
    }
    return null;
  }

  const triggerApkDownload = (url: string) => {
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'TornadoNp.apk');
    link.rel = 'noopener noreferrer';
    link.target = '_blank';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setFeedback('Starting APK download...');
  };

  const handleInstallClick = async () => {
    setFeedback(null);
    // Prioritize direct 1-tap Home Screen installation whenever the browser supports it
    if (canPromptInstall) {
      const outcome = await install();
      if (outcome === 'accepted') {
        setFeedback('Added! Open Tornado Np from your home screen.');
        return;
      }
      if (outcome === 'dismissed') {
        return;
      }
    }
    // If admin configured a direct APK link and native prompt isn't available, download it
    if (cleanApkUrl) {
      triggerApkDownload(cleanApkUrl);
      return;
    }
    setShowGuide(true);
  };

  const handleCopyLink = async () => {
    const url = getInstallUrl();
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const installUrl = getInstallUrl();
  const chromeIntentUrl = isAndroid ? getChromeIntentUrl(installUrl) : null;

  const renderTrigger = () => {
    if (variant === 'banner') {
      return (
        <button
          type="button"
          onClick={handleInstallClick}
          disabled={installing}
          data-testid="pwa-install-banner"
          className={`group flex w-full items-center justify-between gap-3 rounded-2xl border border-cyan-500/30 bg-[#0C1520] px-4 py-3 text-left transition hover:border-cyan-400/70 active:scale-[0.99] cursor-pointer disabled:opacity-60 ${className}`}
        >
          <div className="flex min-w-0 items-center gap-3">
            <img
              src="/pwa-192x192.png"
              alt="Tornado Np app icon"
              className="h-11 w-11 shrink-0 rounded-xl border border-cyan-500/35 object-cover"
            />
            <div className="min-w-0">
              <div className="font-display text-sm font-bold text-white truncate">
                Download Tornado Np
              </div>
              <div className="text-[11px] text-cyan-200/80 truncate">
                Add straight to your home screen · Rooms &amp; alerts
              </div>
            </div>
          </div>
          <span className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-cyan-500 px-3.5 text-xs font-extrabold text-[#060B11] transition group-hover:bg-cyan-400">
            <Download className="h-3.5 w-3.5" />
            {installing ? 'Adding...' : 'Download'}
          </span>
        </button>
      );
    }

    if (variant === 'menu-row') {
      return (
        <button
          type="button"
          onClick={handleInstallClick}
          disabled={installing}
          data-testid="pwa-install-menu-row"
          className={`flex w-full min-h-[48px] items-center justify-between gap-3 rounded-xl border border-cyan-500/30 bg-cyan-500/10 px-3.5 py-2.5 text-left transition hover:bg-cyan-500/20 cursor-pointer disabled:opacity-60 ${className}`}
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-cyan-500 text-[#060B11]">
              <Smartphone className="h-4 w-4" />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-white truncate">
                Download App
              </span>
              <span className="block text-[11px] text-cyan-200/75 truncate">
                Add Tornado Np straight to your home screen
              </span>
            </span>
          </span>
          <Download className="h-4 w-4 shrink-0 text-cyan-300" />
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={handleInstallClick}
        disabled={installing}
        data-testid="pwa-install-button"
        className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-cyan-500/35 bg-[#0C1520] px-2.5 text-xs font-bold text-cyan-300 transition hover:bg-cyan-500 hover:text-[#060B11] cursor-pointer disabled:opacity-60 ${className}`}
      >
        <Download className="h-3.5 w-3.5 shrink-0" />
        <span className="hidden sm:inline">{installing ? 'Adding...' : 'Download'}</span>
      </button>
    );
  };

  return (
    <>
      {renderTrigger()}
      {feedback && (
        <div className="mt-1.5 text-[11px] font-medium text-emerald-300">{feedback}</div>
      )}

      {showGuide &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[120] flex items-end justify-center bg-black/80 p-3 pb-5 sm:items-center sm:p-4"
            onClick={() => setShowGuide(false)}
            role="dialog"
            aria-modal="true"
            aria-label="Add Tornado Np to Home Screen"
          >
          <div
            className="w-full max-w-md rounded-2xl border border-cyan-500/30 bg-[#0C1520] p-5 text-slate-100 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="Tornado Np"
                  className="h-12 w-12 rounded-xl border border-cyan-500/40 object-cover"
                />
                <div>
                  <h3 className="font-display text-base font-bold text-white">
                    Add Tornado Np to Home Screen
                  </h3>
                  <p className="text-xs text-cyan-200/80">
                    Direct app icon on your phone · Full-screen
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 text-slate-400 hover:bg-white/5 hover:text-white cursor-pointer"
                aria-label="Close install guide"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isInIframe && (
              <div className="mt-4 rounded-xl border border-cyan-500/30 bg-cyan-500/10 p-3 text-xs text-cyan-100">
                <p className="leading-relaxed">
                  Browser blocks direct home-screen install inside a preview window. Open Tornado Np
                  in its own browser tab, then tap <strong>Download</strong> again.
                </p>
                <a
                  href={installUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2.5 flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl bg-cyan-500 px-3 text-xs font-extrabold text-[#060B11] transition hover:bg-cyan-400"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open in Browser to Install
                </a>
              </div>
            )}

            <div className="mt-4 space-y-2.5 text-xs text-slate-200">
              {isIOS ? (
                <>
                  <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-[#060B11] p-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-cyan-500/20 font-mono text-[11px] font-bold text-cyan-300">
                      1
                    </span>
                    <div className="leading-relaxed">
                      In <strong>Safari</strong>, tap the{' '}
                      <span className="inline-flex items-center gap-1 font-semibold text-cyan-300">
                        <Share className="h-3.5 w-3.5" /> Share
                      </span>{' '}
                      button at the bottom.
                    </div>
                  </div>
                  <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-[#060B11] p-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-cyan-500/20 font-mono text-[11px] font-bold text-cyan-300">
                      2
                    </span>
                    <div className="leading-relaxed">
                      Tap <strong>Add to Home Screen</strong> → <strong>Add</strong>. Tornado Np
                      appears directly on your home screen.
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-[#060B11] p-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-cyan-500/20 font-mono text-[11px] font-bold text-cyan-300">
                      1
                    </span>
                    <div className="leading-relaxed">
                      Tap browser menu{' '}
                      <span className="inline-flex items-center gap-0.5 font-semibold text-cyan-300">
                        <MoreVertical className="h-3.5 w-3.5" /> (3 dots)
                      </span>{' '}
                      in Chrome, Edge, or Brave.
                    </div>
                  </div>
                  <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-[#060B11] p-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-cyan-500/20 font-mono text-[11px] font-bold text-cyan-300">
                      2
                    </span>
                    <div className="leading-relaxed">
                      Tap <strong>Install app</strong> or <strong>Add to Home screen</strong> →
                      Tornado Np appears right on your home screen.
                    </div>
                  </div>
                  {chromeIntentUrl && !isInIframe && (
                    <a
                      href={chromeIntentUrl}
                      className="flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-cyan-500/35 bg-cyan-500/10 px-3 text-xs font-bold text-cyan-200 transition hover:bg-cyan-500/20"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Open directly in Chrome
                    </a>
                  )}
                </>
              )}
            </div>

            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={handleCopyLink}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#060B11] px-3 text-xs font-semibold text-slate-200 transition hover:border-cyan-400/50 hover:text-white cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    Copied!
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy Link
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="min-h-[44px] flex-1 rounded-xl bg-gradient-to-r from-cyan-500 to-sky-400 text-sm font-extrabold text-[#060B11] transition hover:from-cyan-400 hover:to-sky-300 cursor-pointer"
              >
                Got it
              </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
