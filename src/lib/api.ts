export function formatMoney(amount: number, currency = 'Rs. '): string {
  const rounded = Math.round(amount * 100) / 100;
  return `${currency}${rounded.toLocaleString('en-IN')}`;
}

export function formatDateTime(iso: string): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-IN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatTimeRemaining(iso: string): string {
  const target = new Date(iso).getTime();
  const diff = target - Date.now();
  if (Number.isNaN(target)) return 'Scheduled';
  if (diff <= 0) return 'Live Now';
  const mins = Math.floor(diff / 60000);
  const hrs = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hrs >= 24) {
    const days = Math.floor(hrs / 24);
    return `${days}d ${hrs % 24}h left`;
  }
  if (hrs > 0) return `${hrs}h ${remMins}m left`;
  return `${remMins}m left`;
}
