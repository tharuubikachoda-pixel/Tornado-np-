import React, {useEffect, useState} from 'react';
import {WifiOff} from 'lucide-react';

export const OfflineIndicator: React.FC = () => {
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );

  useEffect(() => {
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  if (online) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 left-1/2 z-[80] flex -translate-x-1/2 items-center gap-2 rounded-xl border border-amber-500/40 bg-[#0B1220] px-3.5 py-2 text-xs font-semibold text-amber-200 shadow-lg lg:bottom-5"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-400" />
      <span>You are offline — showing saved data</span>
    </div>
  );
};
