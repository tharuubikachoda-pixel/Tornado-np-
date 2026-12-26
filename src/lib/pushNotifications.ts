const SEEN_NOTIFS_KEY = 'tornado_seen_push_ids_v1';
const PROMPT_DISMISSED_KEY = 'tornado_push_prompt_dismissed_v1';

export type DeviceNotifPermission = NotificationPermission | 'unsupported';

export function isNotificationSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function getNotificationPermission(): DeviceNotifPermission {
  if (!isNotificationSupported()) return 'unsupported';
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<DeviceNotifPermission> {
  if (!isNotificationSupported()) return 'unsupported';
  try {
    const res = await Notification.requestPermission();
    return res;
  } catch {
    return Notification.permission;
  }
}

export function isPushPromptDismissed(): boolean {
  try {
    return localStorage.getItem(PROMPT_DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

export function dismissPushPrompt(): void {
  try {
    localStorage.setItem(PROMPT_DISMISSED_KEY, '1');
  } catch {
    // ignore storage errors
  }
}

function getSeenIds(): Set<string> {
  try {
    const raw = localStorage.getItem(SEEN_NOTIFS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((x) => typeof x === 'string'));
    }
  } catch {
    // ignore
  }
  return new Set();
}

export function markNotificationIdsSeen(ids: string[]): void {
  if (ids.length === 0) return;
  try {
    const set = getSeenIds();
    for (const id of ids) set.add(id);
    const trimmed = Array.from(set).slice(-120);
    localStorage.setItem(SEEN_NOTIFS_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore
  }
}

export function hasSeenNotificationId(id: string): boolean {
  return getSeenIds().has(id);
}

export async function showDeviceNotification(params: {
  title: string;
  body: string;
  tag?: string;
  url?: string;
}): Promise<boolean> {
  if (!isNotificationSupported() || Notification.permission !== 'granted') {
    return false;
  }
  const title = params.title.trim() || 'Tornado Np';
  const options: NotificationOptions & { vibrate?: number[]; renotify?: boolean } = {
    body: params.body.trim(),
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    tag: params.tag || `tornado-${Date.now()}`,
    renotify: true,
    vibrate: [200, 100, 200],
    data: { url: params.url || '/' },
  };
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.showNotification(title, options);
        return true;
      }
    }
  } catch {
    // fall through to window Notification API
  }
  try {
    const n = new Notification(title, options);
    n.onclick = () => {
      try {
        window.focus();
      } catch {
        // ignore
      }
      n.close();
    };
    return true;
  } catch {
    return false;
  }
}
