const kmFmt = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 1, minimumFractionDigits: 1 });

/** 12345 m → "12,3 km". */
export function formatKm(meters: number): string {
  return `${kmFmt.format(meters / 1000)} km`;
}

/** 1500 s → "25 min"; 4000 s → "1 h 7 min". */
export function formatMinutes(seconds: number): string {
  const min = Math.round(seconds / 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const rest = min % 60;
  return rest ? `${h} h ${rest} min` : `${h} h`;
}

/** Diferencia contra la mejor: "+1,2 km · +4 min". */
export function formatDelta(deltaMeters: number, deltaSeconds: number): string {
  const km = `${deltaMeters >= 0 ? '+' : '−'}${kmFmt.format(Math.abs(deltaMeters) / 1000)} km`;
  const m = Math.round(deltaSeconds / 60);
  const min = `${m >= 0 ? '+' : '−'}${Math.abs(m)} min`;
  return `${km} · ${min}`;
}

/** epoch ms → "15:42" (hora local). */
export function formatTime(ms: number): string {
  return new Date(ms).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false });
}
