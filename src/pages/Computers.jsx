import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown, X } from 'lucide-react';
import { EmptyState } from '@/components/arc/empty-state/empty-state';
import { SearchField } from '@/components/arc/search-field/search-field';
import { Button, Chips, Head, Loading, Top, low, pull, sm } from '../components/ui/ui';
import useEscapeClose from '../hooks/useEscapeClose';
import { formatDateTime, getComputerHealth, listComputerCrashes } from '../lib/api';
import { isClientOnline } from '../lib/clientOnline';

const REFRESH_MS = 5000;
const PAGE_SIZE = 25;
const HOT = 90;
const HOUR = 3600_000;
const KINDS = { bluescreen: 'Mavi ekran', power_loss: 'Elektrik veya donma', power_button: 'Güç tuşu', unknown: 'Haber vermeden' };
const PERIODS = [[7, 'Son 7 gün'], [30, 'Son 30 gün'], [90, 'Son 90 gün'], [0, 'Tüm kayıtlar']];
const COLUMNS = [
  ['name', 'Bilgisayar'], ['on', 'Durum'], ['cpu', 'İşlemci'], ['ram', 'Bellek'], ['down', 'Ağ indirme', 'r'], ['up', 'Ağ yükleme', 'r'],
  ['uptime', 'Açık kaldığı', 'r'], ['crashCount', 'Çökme', 'r'],
];
const CRASH_COLUMNS = [['name', 'Bilgisayar'], ['kind', 'Ne oldu'], ['time', 'Ne zaman'], ['code', 'Hata kodu'], [null, 'Olası neden'], [null, 'Önceki yük']];

const decimal = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 });
const percent = (value) => (value == null ? '–' : `%${value}`);
const speed = (kbps) => (kbps == null ? '–' : `${decimal.format(kbps / 1000)} Mbps`);
/** Uzun hata adı alt çizgiden bölünsün */
const breakable = (name) => name.replaceAll('_', '_\u200b');
const gb = (mb) => (mb ? `${Math.round(mb / 1024)} GB` : null);
const duration = (ms) => {
  if (ms == null || ms < 0) return '–';
  const minutes = Math.floor(ms / 60_000);
  const [days, hours] = [Math.floor(minutes / 1440), Math.floor(minutes / 60) % 24];
  if (days) return `${days} g ${hours} sa`;
  return hours ? `${hours} sa ${minutes % 60} dk` : `${minutes} dk`;
};
const average = (rows, key) => {
  const values = rows.map((row) => row[key]).filter((value) => value != null);
  return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : null;
};

/** Boş değerler yön ne olursa olsun sonda kalır; eşitler ada göre dizilir. */
function sortRows(rows, key, dir) {
  const sign = dir === 'asc' ? 1 : -1;
  const byName = (a, b) => a.name.localeCompare(b.name, 'tr', { numeric: true });
  return [...rows].sort((a, b) => {
    if (key === 'name') return sign * byName(a, b);
    if (a[key] == null || b[key] == null) return (a[key] == null) - (b[key] == null) || byName(a, b);
    return sign * (Number(a[key]) - Number(b[key])) || byName(a, b);
  });
}

function toRow(pc) {
  const on = isClientOnline(pc);
  const metrics = (on && pc.metrics) || {};
  return {
    ...pc, on, cpu: metrics.cpu, ram: metrics.ram, ramTotalMb: metrics.ramTotalMb, down: metrics.downKbps, up: metrics.upKbps,
    uptime: metrics.bootAt ? Date.now() - new Date(metrics.bootAt).getTime() : null,
    codeReady: pc.metrics?.codeReady,
    hot: metrics.cpu >= HOT || metrics.ram >= HOT,
  };
}

function Load({ value, label, sub }) {
  return (
    <td className={value >= HOT ? 'num hot' : 'num'} data-l={label}>
      <span className="ld">
        <span>{percent(value)}{value != null && sub && <small> {sub}</small>}</span>
        {value != null && <span className="bar2" aria-hidden><i style={{ transform: `scaleX(${value / 100})` }} /></span>}
      </span>
    </td>
  );
}

function SortHead({ columns, sort, dir, onSort }) {
  return (
    <thead>
      <tr>
        {columns.map(([key, label, className]) => {
          const active = key && key === sort;
          const Icon = active ? (dir === 'asc' ? ArrowUp : ArrowDown) : ChevronsUpDown;
          return (
            <th key={label} className={className} aria-sort={active ? (dir === 'asc' ? 'ascending' : 'descending') : undefined}>
              {key ? <button type="button" className="sort" data-on={active || undefined} onClick={() => onSort(key)}>{label}<Icon size={14} aria-hidden /></button> : label}
            </th>
          );
        })}
      </tr>
    </thead>
  );
}

/** Telefonda tablo başlığı görünmediği için sıralama buradan seçilir. */
const SortSelect = ({ columns, sort, dir, onChange }) => (
  <label className="fld only-m">
    <select aria-label="Sıralama" value={`${sort}:${dir}`} onChange={(event) => onChange(...event.target.value.split(':'))}>
      {columns.filter(([key]) => key).flatMap(([key, label]) => [
        <option key={`${key}a`} value={`${key}:asc`}>{label}, artan</option>,
        <option key={`${key}d`} value={`${key}:desc`}>{label}, azalan</option>,
      ])}
    </select>
  </label>
);

const Pager = ({ page, totalPages, total, unit, disabled, onPage }) => totalPages > 1 && (
  <div className="pager" onClick={(event) => { if (event.target.closest('button')) event.currentTarget.closest('.scroll').scrollTo(0, 0); }}>
    <span className="soft num">{total} {unit}, sayfa {page} / {totalPages}</span>
    <i className="grow" />
    <Button variant="secondary" disabled={disabled || page <= 1} onClick={() => onPage(page - 1)}><ChevronLeft {...sm} />Önceki</Button>
    <Button variant="secondary" disabled={disabled || page >= totalPages} onClick={() => onPage(page + 1)}>Sonraki<ChevronRight {...sm} /></Button>
  </div>
);

const nextDir = (state, key) => (state.sort === key ? (state.dir === 'asc' ? 'desc' : 'asc') : key === 'name' ? 'asc' : 'desc');

/** Son bir saatin kullanımı. Üstüne gelince o dakikanın değeri okunur. */
function Spark({ label, field, history, now }) {
  const [hover, setHover] = useState(null);
  const points = history.filter((row) => row[field] != null).map((row) => ({ ...row, x: 300 * (1 - (now - row.at) / HOUR), y: 58 - row[field] * 0.56 }));
  const path = points.map((point, i) => `${i && point.at - points[i - 1].at < 180_000 ? 'L' : 'M'}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join('');
  const shown = hover && points.find((point) => point.at === hover);
  const peak = points.length ? Math.max(...points.map((point) => point[field])) : null;
  const move = (event) => {
    const box = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * 300;
    setHover(points.reduce((best, point) => (!best || Math.abs(point.x - x) < Math.abs(best.x - x) ? point : best), null)?.at ?? null);
  };
  return (
    <div className="spark">
      <div className="kv">
        <span>{label}</span>
        <span className="num">{shown ? `${new Date(shown.at).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}, ${percent(shown[field])}` : points.length > 1 && `En yüksek ${percent(peak)}`}</span>
      </div>
      {points.length > 1 ? (
        <svg viewBox="0 0 300 60" preserveAspectRatio="none" role="img" aria-label={`${label}, son bir saat, en yüksek ${percent(peak)}`} onPointerMove={move} onPointerLeave={() => setHover(null)}>
          <path className="ax" d="M0 58H300M0 30H300M0 2H300" />
          <path className="ln" d={path} />
          {shown && <path className="cur" d={`M${shown.x} 0V60`} />}
        </svg>
      ) : <p className="soft">Grafik birkaç dakika içinde dolmaya başlar.</p>}
    </div>
  );
}

function Detail({ pc, history, onClose, onAllCrashes }) {
  const [crashes, setCrashes] = useState(null);
  const { machineId, crashCount } = pc;
  useEffect(() => {
    let alive = true;
    listComputerCrashes({ machineId, days: 0 }).then((res) => { if (alive) setCrashes(res?.status ? res : { data: [] }); }).catch(() => { if (alive) setCrashes({ data: [] }); });
    return () => { alive = false; };
  }, [machineId, crashCount]);
  const facts = [
    ['Açık kaldığı süre', duration(pc.uptime)],
    ['Bellek', gb(pc.ramTotalMb)],
    ['Ağ indirme', pc.on && speed(pc.down)],
    ['Ağ yükleme', pc.on && speed(pc.up)],
    ['Bilgisayar adı', pc.hostname],
    ['IP adresi', pc.ipAddress],
    ['MAC adresi', pc.macAddress],
    ['Son görülme', pc.lastSeenAt && formatDateTime(pc.lastSeenAt)],
    ['Mavi ekran kodu', pc.codeReady === false ? 'Okunamaz (Legacy)' : pc.codeReady ? 'Okunabiliyor' : 'Henüz okunmadı'],
  ].filter(([, value]) => value && value !== '–');
  return (
    <section className="det" aria-label={pc.name} onPointerDown={(event) => { if (event.target.closest('.ph')) pull(event, event.currentTarget, onClose); }}>
      <Head title={pc.name} sub={[pc.categoryName, pc.on ? 'Açık' : 'Kapalı'].filter(Boolean).join(', ')} close={onClose} />
      <div className="pb">
        {pc.on && (
          <div className="dl">
            <div className="duo">
              <div><small>İşlemci</small><b className="num" data-r={pc.cpu >= HOT ? '' : undefined}>{percent(pc.cpu)}</b></div>
              <div><small>Bellek</small><b className="num" data-r={pc.ram >= HOT ? '' : undefined}>{percent(pc.ram)}</b></div>
            </div>
          </div>
        )}
        <div className="dl">
          <h3>Son bir saat</h3>
          {history ? ['İşlemci', 'Bellek'].map((label, i) => <Spark key={label} label={label} field={i ? 'ram' : 'cpu'} history={history} now={Date.now()} />) : <Loading />}
        </div>
        <div className="dl">
          <h3>Bilgiler</h3>
          {facts.map(([label, value]) => <div key={label} className="kv"><span>{label}</span><span className="num">{value}</span></div>)}
        </div>
        <div className="dl">
          <h3>Çökmeler</h3>
          {!crashes && <Loading />}
          {crashes?.data.length === 0 && <p className="soft">Kayıtlı çökme yok.</p>}
          {crashes?.data.slice(0, 5).map((crash) => (
            <div key={crash.id} className="kv"><span>{crash.label}{crash.code && <small>{crash.codeName ? breakable(crash.codeName) : 'Hata kodu'} ({crash.code})</small>}</span><span className="num">{formatDateTime(crash.occurredAt)}</span></div>
          ))}
          {crashes?.pagination?.total > 5 && <Button variant="secondary" onClick={onAllCrashes}>{crashes.pagination.total} kaydın tümünü gör</Button>}
        </div>
      </div>
    </section>
  );
}

function Usage({ rows, search, selected, onSelect, onClearSearch }) {
  const [view, setView] = useState({ filter: 'all', category: '', sort: 'name', dir: 'asc', page: 1 });
  const change = (patch) => setView((old) => ({ ...old, page: 1, ...patch }));
  useEffect(() => { setView((old) => ({ ...old, page: 1 })); }, [search]);

  const categories = [...new Set(rows.map((pc) => pc.categoryName).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'tr'));
  const term = low(search.trim());
  const found = rows.filter((pc) => (!view.category || pc.categoryName === view.category)
    && (!term || [pc.name, pc.hostname, pc.ipAddress, pc.macAddress].some((value) => low(value).includes(term))));
  const filters = {
    all: ['Hepsi', () => true], on: ['Açık', (pc) => pc.on], off: ['Kapalı', (pc) => !pc.on],
    hot: ['Zorlanan', (pc) => pc.hot], crash: ['Çöken', (pc) => pc.crashCount > 0],
  };
  const list = sortRows(found.filter(filters[view.filter][1]), view.sort, view.dir);
  const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  const page = Math.min(view.page, totalPages);
  const online = rows.filter((pc) => pc.on);
  const noCode = rows.filter((pc) => pc.codeReady === false).map((pc) => pc.name);
  const filtered = view.filter !== 'all' || view.category || term;

  return (
    <>
      <div className="stats">
        <div><span>Açık bilgisayar</span><b className="num">{online.length} / {rows.length}</b></div>
        <div><span>Ortalama işlemci</span><b className="num">{percent(average(online, 'cpu'))}</b></div>
        <div><span>Ortalama bellek</span><b className="num">{percent(average(online, 'ram'))}</b></div>
        <div><span>Toplam ağ indirme</span><b className="num">{speed(online.reduce((sum, pc) => sum + (pc.down || 0), 0))}</b></div>
      </div>
      <div className="flt">
        <Chips
          label="Bilgisayar durumu"
          value={view.filter}
          onChange={(filter) => change({ filter })}
          items={Object.entries(filters).map(([key, [label, test]]) => [key, `${label} ${found.filter(test).length}`])}
        />
        <i className="grow" />
        {categories.length > 1 && (
          <label className="fld">
            <select aria-label="Kategori" value={view.category} onChange={(event) => change({ category: event.target.value })}>
              <option value="">Tüm kategoriler</option>
              {categories.map((name) => <option key={name}>{name}</option>)}
            </select>
          </label>
        )}
        <SortSelect columns={COLUMNS} sort={view.sort} dir={view.dir} onChange={(sort, dir) => change({ sort, dir })} />
      </div>
      <div className="sheet tbl trf hlt">
        {list.length > 0 ? (
          <table>
            <SortHead columns={COLUMNS} sort={view.sort} dir={view.dir} onSort={(key) => change({ sort: key, dir: nextDir(view, key) })} />
            <tbody>
              {list.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((pc) => (
                <tr key={pc.id} data-on={selected === pc.machineId || undefined} onClick={() => onSelect(pc.machineId)}>
                  <td><button type="button" className="lnk" aria-label={`${pc.name} ayrıntıları`}>{pc.name}</button>{pc.categoryName && <small> {pc.categoryName}</small>}</td>
                  <td><span className="st" data-g={pc.on ? '' : undefined}>{pc.on ? 'Açık' : 'Kapalı'}</span></td>
                  <Load label="İşlemci" value={pc.cpu} />
                  <Load label="Bellek" value={pc.ram} sub={gb(pc.ramTotalMb)} />
                  <td className="num r" data-l="Ağ indirme">{speed(pc.down)}</td>
                  <td className="num r" data-l="Ağ yükleme">{speed(pc.up)}</td>
                  <td className="num r" data-l="Açık kaldığı">{duration(pc.uptime)}</td>
                  <td className="num r" data-l="Çökme">{pc.crashCount > 0 ? <span className="st" data-r="">{pc.crashCount}</span> : '0'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="none2">
            <EmptyState
              title={filtered ? 'Uyan bilgisayar yok' : 'Bağlı bilgisayar yok'}
              description={filtered ? 'Aramayı ya da filtreyi değiştirin.' : 'Client kurulu bilgisayarlar masaya eşlenince burada görünür.'}
              action={filtered ? <Button variant="secondary" onClick={() => { change({ filter: 'all', category: '' }); onClearSearch(); }}>Filtreleri temizle</Button> : undefined}
            />
          </div>
        )}
      </div>
      <Pager page={page} totalPages={totalPages} total={list.length} unit="bilgisayar" onPage={(next) => change({ page: next })} />
      {rows.length > 0 && (
        <p className="soft">
          Çökme sayısı son 30 gündür. Mavi ekran kodu {rows.filter((pc) => pc.codeReady).length} bilgisayardan okunabiliyor.
          {noCode.length > 0 && ` Legacy (BIOS) açıldığı için okunamayan: ${noCode.join(', ')}. Kod için UEFI ile açılmalı.`}
        </p>
      )}
    </>
  );
}

/** only: yalnız bu bilgisayarın bütün kayıtları */
function Crashes({ search, only, selected, onSelect, onClearSearch, onClearOnly }) {
  const [view, setView] = useState({ kind: '', machineId: only?.machineId || '', days: only ? 0 : 30, sort: 'time', dir: 'desc', page: 1, search });
  const change = (patch) => setView((old) => ({ ...old, page: 1, ...patch }));
  const [state, setState] = useState({ loading: true });

  useEffect(() => {
    const timer = setTimeout(() => setView((old) => (old.search === search ? old : { ...old, page: 1, search })), 250);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      setState((old) => ({ ...old, loading: true }));
      let result;
      try { result = await listComputerCrashes(view); } catch { /* aşağıda bildirilir */ }
      if (!alive) return;
      setState((old) => (result?.status ? { ...result } : { ...old, loading: false, error: result?.message || 'Çökme kayıtları alınamadı. Bağlantıyı kontrol edin.' }));
    };
    load();
    window.addEventListener('wpos:notifications-refresh', load);
    return () => { alive = false; window.removeEventListener('wpos:notifications-refresh', load); };
  }, [view]);

  const { data: rows, kinds = {}, pagination, loading, error } = state;
  const filtered = view.kind || view.search.trim();
  return (
    <>
      <div className="flt">
        <Chips
          label="Çökme türü"
          value={view.kind}
          onChange={(kind) => change({ kind })}
          items={[['', `Hepsi ${Object.values(kinds).reduce((sum, count) => sum + count, 0)}`], ...Object.entries(KINDS).map(([key, label]) => [key, `${label} ${kinds[key] || 0}`])]}
        />
        <i className="grow" />
        {only && <Button variant="secondary" aria-label={`${only.name} filtresini kaldır`} onClick={onClearOnly}>{only.name}<X {...sm} /></Button>}
        <label className="fld">
          <select aria-label="Dönem" value={view.days} onChange={(event) => change({ days: Number(event.target.value) })}>
            {PERIODS.map(([days, label]) => <option key={days} value={days}>{label}</option>)}
          </select>
        </label>
        <SortSelect columns={CRASH_COLUMNS} sort={view.sort} dir={view.dir} onChange={(sort, dir) => change({ sort, dir })} />
      </div>
      {error && <p className="err" role="alert"><span>{error}</span><Button variant="secondary" size="sm" onClick={() => change({})}>Tekrar dene</Button></p>}
      {!rows && loading && <Loading />}
      {rows && (
        <div className="sheet tbl trf hlt" aria-busy={loading || undefined}>
          {rows.length > 0 ? (
            <table>
              <SortHead columns={CRASH_COLUMNS} sort={view.sort} dir={view.dir} onSort={(key) => change({ sort: key, dir: nextDir(view, key) })} />
              <tbody>
                {rows.map((crash) => (
                  <tr key={crash.id} data-on={selected === crash.machineId || undefined} onClick={() => onSelect(crash.machineId)}>
                    <td><button type="button" className="lnk" aria-label={`${crash.computerName || crash.machineId} ayrıntıları`}>{crash.computerName || crash.machineId}</button></td>
                    <td><span className="st" data-r={crash.kind === 'bluescreen' ? '' : undefined}>{crash.label}</span></td>
                    <td className="num" data-l="Zaman">{formatDateTime(crash.occurredAt)}</td>
                    <td data-l="Hata kodu">{crash.code ? <span className="cod"><b className="num">{crash.code}</b>{crash.codeName && <small> {breakable(crash.codeName)}</small>}</span> : '–'}</td>
                    <td data-l="Olası neden">{crash.cause || '–'}</td>
                    <td className="num" data-l="Önceki yük">{crash.cpu == null && crash.ram == null ? '–' : `İşlemci ${percent(crash.cpu)}, bellek ${percent(crash.ram)}`}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="none2">
              <EmptyState
                title={filtered ? 'Uyan kayıt yok' : 'Bu dönemde çöken bilgisayar yok'}
                description={filtered ? 'Aramayı, türü ya da dönemi değiştirin.' : 'Mavi ekran veren ya da aniden kapanan bilgisayarlar burada listelenir.'}
                action={filtered ? <Button variant="secondary" onClick={() => { change({ kind: '' }); onClearSearch(); }}>Filtreleri temizle</Button> : undefined}
              />
            </div>
          )}
        </div>
      )}
      {rows && pagination && <Pager {...pagination} unit="kayıt" disabled={loading} onPage={(page) => change({ page })} />}
    </>
  );
}

/** Bilgisayarların anlık kullanımı, ayrıntıları ve çökme kayıtları. */
export default function Computers() {
  const [data, setData] = useState(null);
  const [history, setHistory] = useState({});
  const [error, setError] = useState('');
  const [tab, setTab] = useState('usage');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(null);
  const [only, setOnly] = useState(null);
  const close = useCallback(() => setSelected(null), []);

  useEffect(() => {
    let alive = true;
    let timer;
    const refresh = async () => {
      if (!document.hidden) {
        try {
          const res = await getComputerHealth(selected);
          if (!alive) return;
          if (!res?.status) throw new Error(res?.message);
          setData(res.data);
          setHistory({ id: selected, rows: res.data.history });
          setError('');
        } catch {
          if (alive) setError('Bilgisayar bilgileri alınamadı. Bağlantı gelince kendiliğinden yenilenir.');
        }
      }
      if (alive) timer = setTimeout(refresh, REFRESH_MS);
    };
    refresh();
    return () => { alive = false; clearTimeout(timer); };
  }, [selected]);

  const rows = useMemo(() => (data?.computers || []).map(toRow), [data]);
  const pc = selected && rows.find((row) => row.machineId === selected);
  useEscapeClose(close, Boolean(pc));

  return (
    <main className="main">
      <Top
        title="Bilgisayarlar"
        right={(
          <div className="w240" role="search">
            <SearchField label="Bilgisayar ara" placeholder={tab === 'usage' ? 'Ad, IP veya MAC' : 'Ad veya hata kodu'} value={search} onValueChange={setSearch} autoComplete="off" />
          </div>
        )}
      >
        <Chips label="Görünüm" value={tab} onChange={(next) => { setTab(next); setOnly(null); }} items={[['usage', 'Kullanım'], ['crashes', 'Çökmeler']]} />
      </Top>
      <div className="split" data-d={pc ? '' : undefined} onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
        <div className="scroll cmp">
          {error && <p className="err" role="alert">{error}</p>}
          {tab === 'crashes' && <Crashes key={only?.machineId} only={only} onClearOnly={() => setOnly(null)} search={search} selected={pc?.machineId} onSelect={setSelected} onClearSearch={() => setSearch('')} />}
          {tab === 'usage' && !data && !error && <Loading />}
          {tab === 'usage' && data && <Usage rows={rows} search={search} selected={pc?.machineId} onSelect={setSelected} onClearSearch={() => setSearch('')} />}
        </div>
        {pc && (
          <Detail
            key={pc.machineId}
            pc={pc}
            history={history.id === pc.machineId ? history.rows : null}
            onClose={close}
            onAllCrashes={() => { setSearch(''); setOnly(pc); setTab('crashes'); close(); }}
          />
        )}
      </div>
    </main>
  );
}
