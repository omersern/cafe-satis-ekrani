const STORAGE_KEY = 'station_types';

// Sunucudan ilk yanıt gelene kadar (veya eski API'de) kullanılan varsayılanlar.
let types = [
  { value: 'pc', label: 'PC', timed: true },
  { value: 'playstation', label: 'PlayStation', timed: true },
  { value: 'vr', label: 'VR', timed: true },
  { value: 'bilardo', label: 'Bilardo', timed: true },
  { value: 'masatenisi', label: 'Masa Tenisi', timed: true },
  { value: 'masa', label: 'Masa', timed: false },
];
try {
  const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
  if (Array.isArray(saved)) types = saved;
} catch { /* varsayılanlarla devam */ }

/** Masa durumu ve tarife yanıtlarıyla gelen güncel listeyi saklar. */
export function setStationTypes(next) {
  if (!Array.isArray(next)) return;
  types = next;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(next)); } catch { /* bellekteki yeter */ }
}

function findType(deviceType) {
  const value = String(deviceType || '').toLowerCase();
  return types.find((type) => type.value === value) || null;
}

export function stationTypeLabel(deviceType, fallback = 'Masa') {
  return findType(deviceType)?.label || fallback;
}

export function stationTypeOrder(deviceType) {
  const index = types.findIndex((type) => type.value === deviceType);
  return index < 0 ? 999 : index;
}

/** Süreyle ücretlendirilen masa mı? Listede olmayan eski tiplerde eski kural geçerli. */
export function isTimerTable(table) {
  const raw = table?.deviceType || table?.device_type;
  if (!raw) return false;
  const type = findType(raw);
  if (type) return Boolean(type.timed);
  return !['masa', 'table', 'genel'].includes(String(raw).toLowerCase().replace(/[\s_-]/g, ''));
}
