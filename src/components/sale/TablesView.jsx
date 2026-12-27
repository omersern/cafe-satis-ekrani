import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Banknote, Clock, Lock, LockOpen, Monitor, Play, Power, RotateCw, Ticket } from 'lucide-react';
import { EmptyState } from '@/components/arc/empty-state/empty-state';
import { getSettings, getTablesState, queueCommand, wakeComputer } from '../../lib/api';
import { saleApi } from '../../lib/saleApi';
import {
  canTransferFromTable,
  evaluateTransferTarget,
  getTableAdditionId,
  tableHasActiveSession,
} from '../../lib/tableTransfer';
import { isTimerTable } from '../../lib/stationTypes';
import { hasCampaigns, tableHasCard } from '../../lib/campaigns';
import { isClientOnline } from '../../lib/clientOnline';
import { indexTimers, toTables } from '../../lib/tableState';
import useEscapeClose from '../../hooks/useEscapeClose';
import ScreenViewerModal from '../ScreenViewerModal';
import { Button, Chips, Loading, MenuAt, buzz, ic, sm, swallowTap } from '../ui/ui';
import BulkActions from './BulkActions';
import TableTile, { tableStatus } from './TableTile';
import { useLoginRequests } from './LoginRequestsNotifier';

const DRAG_THRESHOLD_PX = 8;
const TOUCH_ARM_MS = 220;
const LONG_PRESS_MS = 600;
const CATEGORY_SWITCH_MS = 350;
const DOUBLE_CLICK_MS = 350;
const EDGE_SCROLL_PX = 48;
const ALL = 'all';
const WAITING = 'wait';
const WAITING_STATUSES = new Set(['over', 'req', 'bill', 'low']);

export default function TablesView({
  setCurrentView,
  onSelect,
  // Satış görünümü açılacak: ağır işler animasyondan önce bitsin
  onOpening,
  beforeTransfer,
  onError,
  onNotice,
  onConfirm,
  onTransferred,
  canMoveTables = false,
  refreshKey = 0,
  // { id, remaining }: sağdaki açık adisyon
  cart = null,
  onManageSession,
  onManageTimer,
  onCampaigns,
  onPay,
  onTableDoubleClick,
  canStartTimer = false,
  canStopTimer = false,
  focusTableId = null,
  // { source, additionId }: "Taşı" düğmesinden gelindi, dokunulan masaya taşınır
  moving = null,
  onMove,
  onMoveEnd,
}) {
  const login = useLoginRequests();
  const [categories, setCategories] = useState([]);
  const [tables, setTables] = useState([]);
  const [timers, setTimers] = useState({});
  const [category, setCategory] = useState(ALL);
  const [loading, setLoading] = useState(true);
  const [, setTick] = useState(0);
  const [picked, setPicked] = useState(null);
  const [menu, setMenu] = useState(null);
  const [viewer, setViewer] = useState(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [autoOpenSale, setAutoOpenSale] = useState(true);
  const [drag, setDrag] = useState(null); // { source, additionId, over }
  const [transferring, setTransferring] = useState(false);
  const scrollRef = useRef(null);
  const ghostRef = useRef(null);
  const pressRef = useRef(null);
  const skipClickUntil = useRef(0);
  const selectTimer = useRef(null);
  const live = useRef({});

  const timerOf = (table) => (table ? timers[table.id] || null : null);
  const requestsOf = (table) => login.requests.filter((item) => table.machineId && String(item.machineId) === String(table.machineId));
  const active = drag || moving;

  useEffect(() => {
    getSettings()
      .then((response) => setAutoOpenSale(String(response?.data?.auto_open_sale_on_table_select) !== 'false'))
      .catch(() => {});
  }, []);

  // Seçili masa sağdaki adisyonla anında değişir, diğerleri masa durumuyla birlikte gelir
  const remainingOf = (table) => {
    const id = getTableAdditionId(table, timerOf(table));
    if (id && String(id) === String(cart?.id)) return cart.remaining;
    return table.additions.find((item) => String(item.id) === String(id))?.remaining;
  };

  const refresh = async () => {
    try {
      const state = await getTablesState();
      if (!state?.status) throw new Error(state?.message || 'Masa durumu alınamadı.');
      const stations = state.data?.stations || [];
      setTables(toTables(stations, state.data?.sessions || [], state.data?.additions || []));
      setTimers(indexTimers(state.data?.timers));
      const listed = state.data?.categories || [];
      setCategories(listed.length ? listed : [...new Map(stations.filter((item) => item.categoryId != null)
        .map((item) => [Number(item.categoryId), { id: item.categoryId, name: item.categoryName || `Kategori ${item.categoryId}` }])).values()]);
    } catch (error) {
      console.error(error);
      onError?.('Masalar yüklenemedi.');
    } finally {
      setLoading(false);
    }
  };
  live.current.refresh = refresh;

  useEffect(() => {
    live.current.refresh();
    let timer = null;
    const presence = setInterval(() => live.current.refresh(), 15000);
    const onRefresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => live.current.refresh(), 250);
    };
    window.addEventListener('wpos:tables-refresh', onRefresh);
    return () => {
      clearTimeout(timer);
      clearTimeout(selectTimer.current);
      clearInterval(presence);
      window.removeEventListener('wpos:tables-refresh', onRefresh);
    };
  }, []);

  useEffect(() => { if (refreshKey > 0) live.current.refresh(); }, [refreshKey]);

  // Süre sayaçları canlı akar. Ekran yönetimi açıkken bütün masaları yeniden çizmek fareyi geciktirir.
  useEffect(() => {
    if (viewer) return undefined;
    const timer = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, [viewer]);

  // Seçili masa listede görünür olsun
  useEffect(() => {
    setPicked(null);
    if (!focusTableId || loading) return;
    scrollRef.current?.querySelector(`[data-table-id="${CSS.escape(String(focusTableId))}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [focusTableId, loading]);

  useEffect(() => { if (moving) setCategory(ALL); }, [moving]);
  useEscapeClose(moving && !drag ? onMoveEnd : undefined);

  // İmleç kökten verilir: CSS'te :has(.ghost) her değişiklikte bütün sayfayı yeniden hesaplatıyordu
  useEffect(() => {
    document.documentElement.toggleAttribute('data-drag', Boolean(drag));
    return () => document.documentElement.removeAttribute('data-drag');
  }, [Boolean(drag)]);

  const evaluate = (source, target) => evaluateTransferTarget({
    sourceTableId: source.id,
    sourceDeviceType: source.deviceType,
    sourceHasActiveSession: tableHasActiveSession(source, source.timer || timerOf(source)),
    sourceHasCampaign: tableHasCard(source.id),
    target,
    targetHasActiveSession: tableHasActiveSession(target, timerOf(target)),
  });

  const transfer = async (source, target, additionId) => {
    if (transferring) return;
    if (evaluate(source, target).disabled) {
      onError?.(`${target.name} uygun değil, taşınmadı.`);
      return;
    }
    setTransferring(true);
    try {
      await beforeTransfer?.();
      const response = await saleApi('/app/addition/transfer', {
        method: 'POST',
        body: JSON.stringify({ addition_id: additionId, target_table_id: target.id, target_type: 'cafe_station' }),
      });
      if (!response.status) throw new Error(response.message || 'Taşıma başarısız.');
      onMoveEnd?.();
      await onTransferred?.(response.data, response.data?.held_cards ? response.message : null);
      live.current.refresh();
    } catch (error) {
      onError?.(error.message || 'Adisyon taşınamadı.');
    } finally {
      setTransferring(false);
    }
  };

  /** Masayı seçer: açık adisyonu yüklenir, yoksa sağdaki panelde masa açılır. */
  const select = async (table, { openSale = autoOpenSale } = {}) => {
    clearTimeout(selectTimer.current);
    setPicked(table.id);
    if (await onSelect(table, timerOf(table)) === false) { setPicked(null); return; }
    if (!openSale) return;
    // Adisyon bir karede çizilsin, görünüm sonraki karede kaysın
    await onOpening?.();
    setCurrentView?.('hizli-satis');
  };

  const pick = (table) => {
    if (Date.now() < skipClickUntil.current) return;
    if (moving) { transfer(moving.source, table, moving.additionId); return; }
    // Çift tıklama ödemeyi açar; tek tıklama onu bekler ama seçim hemen işaretlenir.
    clearTimeout(selectTimer.current);
    setPicked(table.id);
    selectTimer.current = setTimeout(() => select(table), DOUBLE_CLICK_MS);
  };

  const openByDoubleClick = (table) => {
    if (moving || requestsOf(table).length || Date.now() < skipClickUntil.current) return;
    clearTimeout(selectTimer.current);
    onTableDoubleClick?.(table, timerOf(table));
  };

  const openMenu = (table, at) => {
    clearTimeout(selectTimer.current);
    if (active) return;
    if (pressRef.current?.touch) swallowTap();
    buzz();
    skipClickUntil.current = Date.now() + 350;
    setMenu({ table, at });
  };

  // Sürükleme: fare 8px, dokunmatik kısa basılı tutma. Basılı tutmaya devam = sağ tık menüsü.
  const press = (event, table) => {
    if (event.button || active || transferring || pressRef.current) return;
    const touch = event.pointerType === 'touch';
    const timer = timerOf(table);
    const current = {
      table,
      additionId: canMoveTables && canTransferFromTable(table, timer) ? getTableAdditionId(table, timer) : null,
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      touch,
      armed: !touch,
      timers: [],
    };
    if (touch) {
      current.timers.push(setTimeout(() => { current.armed = true; }, TOUCH_ARM_MS));
      current.timers.push(setTimeout(() => {
        if (current.started) return;
        openMenu(table, { x: current.x, y: current.y });
        pressRef.current = null;
      }, LONG_PRESS_MS));
    }
    pressRef.current = current;
  };

  live.current = { ...live.current, tables, evaluate, transfer, setCategory };

  useEffect(() => {
    const stop = () => {
      const current = pressRef.current;
      if (!current) return;
      pressRef.current = null;
      current.timers.forEach(clearTimeout);
      clearTimeout(current.categoryTimer);
      if (current.started) {
        skipClickUntil.current = Date.now() + 350;
        setDrag(null);
      }
    };

    const move = (event) => {
      const current = pressRef.current;
      if (!current || event.pointerId !== current.pointerId) return;
      const { clientX: x, clientY: y } = event;
      if (!current.started) {
        if (Math.hypot(x - current.x, y - current.y) < DRAG_THRESHOLD_PX) return;
        if (!current.armed || !current.additionId) { stop(); return; }
        current.started = true;
        setDrag({ source: current.table, additionId: current.additionId, over: null });
      }
      current.at = { x, y };
      if (ghostRef.current) ghostRef.current.style.transform = `translate(${x}px,${y}px)`;

      const element = document.elementFromPoint(x, y);
      const overId = element?.closest('[data-table-id]')?.dataset.tableId ?? null;
      if (overId !== current.over) {
        current.over = overId;
        setDrag((value) => (value ? { ...value, over: overId } : value));
      }
      const chip = element?.closest('[data-cat]')?.dataset.cat ?? null;
      if (chip !== current.chip) {
        current.chip = chip;
        clearTimeout(current.categoryTimer);
        if (chip && chip !== WAITING) current.categoryTimer = setTimeout(() => live.current.setCategory(chip), CATEGORY_SWITCH_MS);
      }
      const list = scrollRef.current;
      const rect = list?.getBoundingClientRect();
      if (rect && y < rect.top + EDGE_SCROLL_PX) list.scrollBy(0, -14);
      else if (rect && y > rect.bottom - EDGE_SCROLL_PX) list.scrollBy(0, 14);
    };

    const up = (event) => {
      const current = pressRef.current;
      if (!current || event.pointerId !== current.pointerId) return;
      const now = live.current;
      const target = current.started && now.tables.find((item) => String(item.id) === current.over);
      stop();
      if (target && target.id !== current.table.id) now.transfer(current.table, target, current.additionId);
    };
    const touchMove = (event) => { if (pressRef.current?.armed) event.preventDefault(); };
    const escape = (event) => {
      if (event.key !== 'Escape' || !pressRef.current?.started) return;
      event.stopImmediatePropagation();
      stop();
    };

    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', stop);
    window.addEventListener('touchmove', touchMove, { passive: false });
    window.addEventListener('keydown', escape, true);
    return () => {
      stop();
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', stop);
      window.removeEventListener('touchmove', touchMove);
      window.removeEventListener('keydown', escape, true);
    };
  }, []);

  const send = async (table, action, done) => {
    try {
      const response = action === 'wake'
        ? await wakeComputer(table)
        : await queueCommand({ machineId: table.machineId, commandType: action });
      if (!response?.status) throw new Error(response?.message);
      onNotice?.(`${table.name}, ${done}`);
    } catch (error) {
      onError?.(error.message || (action === 'wake' ? 'WOL paketi gönderilemedi' : 'Bilgisayar komutu gönderilemedi'));
    }
  };

  const manageOf = (table) => {
    if (table.session) return () => onManageSession(table, table.session);
    const timer = timerOf(table);
    return timer && canStopTimer ? () => onManageTimer({ ...table, timer }) : null;
  };
  const startOf = (table) => (!table.session && !timerOf(table) && isTimerTable(table) && canStartTimer
    ? () => select(table, { openSale: false })
    : null);

  const menuItems = (table) => {
    const timer = timerOf(table);
    const additionId = getTableAdditionId(table, timer);
    const manage = manageOf(table);
    const start = startOf(table);
    const warning = table.session || timer ? 'Bu bilgisayarda açık oturum var.' : null;
    const pc = table.deviceType !== 'pc' ? [] : isClientOnline(table) ? [
      ['Ekranı görüntüle', Monitor, () => setViewer(table)],
      table.status === 'locked'
        ? ['Kilidi aç', LockOpen, () => send(table, 'unlock', 'kilidi açılıyor')]
        : ['Kilitle', Lock, () => send(table, 'lock', 'kilitleniyor')],
      null,
      ['Yeniden başlat', RotateCw, () => onConfirm({
        title: `${table.name} yeniden başlatılsın mı?`,
        message: warning || 'Bilgisayar kısa süre kapanıp açılır.',
        confirmLabel: 'Yeniden başlat',
        tone: 'primary',
        onConfirm: () => send(table, 'restart', 'yeniden başlatılıyor'),
      })],
      ['Bilgisayarı kapat', Power, () => onConfirm({
        title: `${table.name} kapatılsın mı?`,
        message: warning || 'Yeniden açmak için ağdan uyandırabilirsiniz.',
        confirmLabel: 'Bilgisayarı kapat',
        onConfirm: () => send(table, 'shutdown', 'kapatılıyor'),
      }), { red: true }],
    ] : [
      ['Ağdan uyandır', Power, () => send(table, 'wake', 'uyandırma paketi gönderildi'), { off: !table.macAddress, sub: table.macAddress ? null : 'MAC adresi bulunamadı' }],
    ];
    return [
      additionId && ['Ödeme al', Banknote, () => onPay(table, timer)],
      additionId && canMoveTables && ['Masayı taşı', ArrowRight, () => onMove({ source: { ...table, timer }, additionId })],
      start && ['Masayı aç', Play, start],
      manage && ['Oturumu yönet', Clock, manage],
      hasCampaigns() && isTimerTable(table) && ['Kampanya', Ticket, () => onCampaigns(table)],
      null,
      ...pc,
    ].filter((item) => item !== false && item !== undefined && (item !== null || pc.length));
  };

  const pcTables = useMemo(() => tables.filter((table) => table.deviceType === 'pc'), [tables]);
  const isOccupied = useCallback((table) => Boolean(table.session || table.additions.length || timers[table.id]), [timers]);
  const statusOf = (table) => tableStatus(table, timerOf(table), requestsOf(table)[0]);

  if (loading) return <Loading>Masalar yükleniyor</Loading>;
  if (!tables.length) {
    return <div className="scroll"><EmptyState title="Henüz masa yok" description="Yönetim panelinden bir masa ekleyin." /></div>;
  }

  const waiting = tables.filter((table) => WAITING_STATUSES.has(statusOf(table)));
  const shownCategory = category === WAITING && !waiting.length ? ALL : category;
  const shown = tables.filter((table) => shownCategory === ALL
    || (shownCategory === WAITING ? waiting.includes(table) : Number(table.categoryId) === Number(shownCategory)));
  const groups = categories.map((item) => [item, shown.filter((table) => Number(table.categoryId) === Number(item.id))]);
  const rest = shown.filter((table) => !categories.some((item) => Number(item.id) === Number(table.categoryId)));
  if (rest.length) groups.push([{ id: 'rest', name: 'Diğer' }, rest]);
  const overTable = drag?.over != null && String(drag.source.id) !== drag.over && tables.find((item) => String(item.id) === drag.over);

  return (
    <>
      {moving ? (
        <div className="hint" role="status">
          <ArrowRight {...ic} />
          <span><b>{moving.source.name}</b> nereye taşınsın?</span>
          <i className="grow" />
          <Button variant="secondary" size="sm" onClick={onMoveEnd}>Taşımayı bırak</Button>
        </div>
      ) : (
        <div className="sub">
          <Chips
            label="Masa kategorisi"
            value={shownCategory}
            onChange={setCategory}
            items={[
              [ALL, 'Tümü'],
              ...categories.map((item) => [item.id, item.name]),
              ...(waiting.length ? [[WAITING, <>Bekleyen <em>{waiting.length}</em></>]] : []),
            ]}
          />
          <i className="grow" />
          <span className="legend"><i />{tables.filter(isOccupied).length} dolu</span>
          {pcTables.length > 0 && <button type="button" className="pill" aria-label="Toplu işlemler" onClick={() => setBulkOpen(true)}><Monitor {...sm} /><span>Toplu işlemler</span></button>}
        </div>
      )}
      <div className="scroll" ref={scrollRef}>
        {groups.map(([item, list]) => list.length > 0 && (
          <section key={item.id} className="group" data-all={shownCategory === ALL || undefined}>
            <header><h2>{item.name}</h2></header>
            <div className="grid">
              {list.map((table) => {
                const isSource = active && String(table.id) === String(active.source.id);
                const target = active && !isSource && !evaluate(active.source, table).disabled;
                return (
                  <TableTile
                    key={table.id}
                    table={table}
                    timer={timerOf(table)}
                    remaining={remainingOf(table)}
                    requests={requestsOf(table)}
                    selected={String(picked ?? focusTableId) === String(table.id)}
                    target={target || undefined}
                    dim={Boolean(active) && !isSource && !target}
                    hot={target && drag?.over === String(table.id)}
                    lifted={Boolean(drag) && isSource}
                    requestLabel={login.durationLabel}
                    requestBusy={login.busyId != null && requestsOf(table).some((request) => request.id === login.busyId)}
                    onApprove={login.approve}
                    onReject={login.reject}
                    onPick={() => pick(table)}
                    onOpen={() => openByDoubleClick(table)}
                    onDown={(event) => press(event, table)}
                    onMenu={(at) => openMenu(table, at)}
                    onManage={manageOf(table)}
                    onStart={startOf(table)}
                  />
                );
              })}
            </div>
          </section>
        ))}
        {!shown.length && <p className="soft none">Bu kategoride henüz masa yok.</p>}
      </div>

      {drag && (
        <div
          className="ghost"
          ref={(element) => {
            ghostRef.current = element;
            const at = pressRef.current?.at;
            if (element && at) element.style.transform = `translate(${at.x}px,${at.y}px)`;
          }}
        >
          <div>
            <b>{drag.source.name}</b>
            <span>{overTable ? (evaluate(drag.source, overTable).disabled ? 'Bu masa uygun değil' : `${overTable.name} masasına bırak`) : 'Bir masaya sürükleyin'}</span>
          </div>
        </div>
      )}
      {menu && (
        <MenuAt
          at={menu.at}
          head={(
            <>
              <b>{menu.table.name}</b>
              {menu.table.deviceType === 'pc' && <small>{[isClientOnline(menu.table) ? 'Çevrimiçi' : 'Çevrimdışı', menu.table.ipAddress].filter(Boolean).join(', ')}</small>}
            </>
          )}
          items={menuItems(menu.table)}
          onClose={() => setMenu(null)}
        />
      )}
      {bulkOpen && <BulkActions tables={pcTables} isBusy={isOccupied} onConfirm={onConfirm} onClose={() => setBulkOpen(false)} />}
      {viewer && <ScreenViewerModal computer={viewer} onClose={() => setViewer(null)} />}
    </>
  );
}
