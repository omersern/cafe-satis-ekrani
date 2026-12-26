/** Süre sayacı ya da oturum: duraklatmalar düşülmüş geçen saniye. */
export function elapsedSeconds(counter, now = Date.now()) {
  if (!counter?.startedAt) return 0;
  const pausedNow = counter.pausedAt ? Math.max(0, (now - new Date(counter.pausedAt).getTime()) / 1000) : 0;
  const passed = (now - new Date(counter.startedAt).getTime()) / 1000 - Number(counter.pausedSeconds || 0) - pausedNow;
  return Math.max(0, Math.floor(passed), Number(counter.elapsedSeconds || 0));
}

export const plannedMinutes = (counter) => {
  const minutes = counter?.durationMinutes ?? counter?.plannedMinutes;
  return minutes == null ? null : Number(minutes);
};

/** Kalan saniye; süre sınırı yoksa null, süre aşıldıysa eksi. */
export function remainingSeconds(counter, now = Date.now()) {
  const minutes = plannedMinutes(counter);
  return minutes == null ? null : minutes * 60 - elapsedSeconds(counter, now);
}

export function hms(total) {
  const seconds = Math.abs(Math.floor(total));
  const h = Math.floor(seconds / 3600);
  const mm = String(Math.floor((seconds % 3600) / 60)).padStart(2, '0');
  const ss = String(seconds % 60).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function hourMinute(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
}
