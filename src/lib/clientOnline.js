// İstemci ~5 sn'de bir register eder. Masa listesi anlık yenilenmediği için
// lastSeen anlık yaşlanır; eşik bir kaç kaçırılmış nabzı tolere eder.
const OFFLINE_AFTER_MS = 45000;

export function isClientOnline(table) {
  if (!table.machineId || !table.lastSeenAt) return false;
  return Date.now() - new Date(table.lastSeenAt).getTime() < OFFLINE_AFTER_MS;
}
