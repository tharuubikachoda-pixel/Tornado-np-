import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt(): Promise<void>;
}

declare global {
  interface Window {
    __tornadoDeferredPrompt?: BeforeInstallPromptEvent | null;
  }
}

// Capture beforeinstallprompt immediately so it is never missed before React mounts
window.addEventListener('beforeinstallprompt', (event: Event) => {
  event.preventDefault();
  window.__tornadoDeferredPrompt = event as BeforeInstallPromptEvent;
});

window.addEventListener('appinstalled', () => {
  window.__tornadoDeferredPrompt = null;
});

// Register service worker for instant home-screen install and offline caching
registerSW({
  immediate: true,
  onRegisterError() {
    // Silent fallback when running inside restricted preview iframes
  },
});

createRoot(document.getElementById('root')!).render(<App />);
