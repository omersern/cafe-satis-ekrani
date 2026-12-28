/** Sayaçları masa numarasına göre dizer. */
export function indexTimers(raw) {
  const map = {};
  Object.entries(raw || {}).forEach(([key, timer]) => {
    if (!timer || typeof timer !== 'object') return;
    if (!Array.isArray(raw)) map[key] = timer;
    const id = timer.tableId ?? timer.stationId ?? timer.table_id ?? timer.station_id;
    if (id != null) map[id] = timer;
  });
  return map;
}

/** [kategori, masalar] çiftleri, kategori sırasıyla; kategorisizler sonda. Boş kategori gelmez. */
export function groupByCategory(tables, categories) {
  const inside = (category) => tables.filter((table) => Number(table.categoryId) === Number(category.id));
  const groups = categories.map((category) => [category, inside(category)]);
  groups.push([{ id: 'rest', name: 'Diğer' }, tables.filter((table) => !categories.some((item) => Number(item.id) === Number(table.categoryId)))]);
  return groups.filter(([, list]) => list.length);
}

/** Sunucudaki istasyon, oturum ve adisyonları tek masa kaydında birleştirir. */
export function toTables(stations, sessions, additions) {
  return stations.map((station) => {
    const id = station.id;
    const machineId = station.edgeMachineId;
    const here = sessions.filter((item) => String(item.stationId) === String(id));
    // Normal kayıtta hem masa hem fiziksel PC eşleşir. Eski hatalı taşıma
    // kayıtlarında station_id başka masaya geçmiş olsa bile fiziksel PC'de
    // açık oturum varsa masa boş gösterilmemeli.
    const session = here.find((item) => machineId && String(item.machineId) === String(machineId))
      || here[0]
      || (machineId ? sessions.find((item) => String(item.machineId) === String(machineId)) : null);
    return {
      ...station,
      localId: id,
      cloudId: id,
      machineId,
      deviceType: station.deviceType || 'table',
      additions: additions.filter((addition) => Number(addition.table_id ?? addition.table?.id) === Number(id)),
      session,
    };
  });
}
