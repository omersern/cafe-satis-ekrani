import { motion } from 'motion/react';
import { Clock, Lock, MoreHorizontal, Play, Ticket, WifiOff } from 'lucide-react';
import { elapsedSeconds, hms, plannedMinutes, remainingSeconds } from '../../lib/sessionTime';
import { isClientOnline } from '../../lib/clientOnline';
import { stationTypeLabel } from '../../lib/stationTypes';
import { ic, mt, tl } from '../ui/ui';

const LOW_SECONDS = 10 * 60;

/** Uzatma sonrası gecikmiş oturum kaydına karşı: sayaç akıyorsa hesap beklemiyor. */
function isAwaitingPayment(session, timer) {
  return session?.status === 'awaiting_payment' && !(timer && !timer.pausedAt);
}

/** free | order | auth | open | run | low | over | paused | bill | req */
export function tableStatus(table, timer, request) {
  if (request) return 'req';
  if (isAwaitingPayment(table.session, timer)) return 'bill';
  const counter = timer || table.session;
  if (!counter) return table.additions[0] ? 'order' : 'free';
  if (table.session?.sessionType === 'authority') return 'auth';
  if (counter.pausedAt) return 'paused';
  if (timer?.endedCampaign) return 'bill';
  const left = remainingSeconds(counter);
  if (left == null) return 'open';
  if (left <= 0) return 'over';
  return left <= LOW_SECONDS ? 'low' : 'run';
}

const CAPTIONS = {
  free: 'Boş', order: 'Dolu', auth: 'Yetkili', open: 'Dolu', run: 'Dolu', low: 'Bitiyor', over: 'Süre doldu', paused: 'Duraklatıldı', bill: 'Hesap bekliyor',
};

/** Yalnız değişen rakam yeniden girer; her saniye çizilen listede sayaç bileşeni ağır kalıyor. */
function Amount({ v }) {
  const chars = [...tl(v)];
  return <span className="tile-p num">{chars.map((char, i) => <i key={`${chars.length - i}${char}`}>{char}</i>)}</span>;
}

export default function TableTile({
  table, timer, remaining, requests, selected, target, dim, hot, lifted,
  requestLabel, requestBusy, onApprove, onReject,
  onPick, onOpen, onDown, onMenu, onManage, onStart,
}) {
  const request = requests[0];
  const status = tableStatus(table, timer, request);
  const counter = timer || table.session || null;
  const occupied = Boolean(counter || table.additions[0]);
  const isClient = table.deviceType === 'pc' && Boolean(table.machineId);
  const offline = isClient && !isClientOnline(table);
  const locked = table.status === 'locked';
  const left = counter ? remainingSeconds(counter) : null;
  const planned = plannedMinutes(counter);
  const caption = target ? (occupied ? 'Masaya katıl' : 'Buraya taşı') : timer?.endedCampaign && status === 'bill' ? 'Kartı bitti' : status === 'req' ? requestLabel(request.durationMinutes) : CAPTIONS[status];
  const time = counter ? `${left < 0 ? '+' : ''}${hms(left ?? elapsedSeconds(counter))}` : null;
  const quick = onManage ? ['Oturumu yönet', Clock, onManage] : onStart ? ['Masayı aç', Play, onStart] : null;
  const QuickIcon = quick?.[1];

  return (
    <div
      className="tile-w"
      data-table-id={table.id}
      data-lift={lifted || undefined}
      onPointerDown={(event) => { if (!event.target.closest('[data-act]')) onDown(event); }}
      onContextMenu={(event) => { event.preventDefault(); onMenu({ x: event.clientX, y: event.clientY }); }}
    >
      <button
        type="button"
        className="tile"
        data-s={status}
        data-busy={occupied || undefined}
        data-dim={dim || undefined}
        data-target={target || undefined}
        data-hot={hot || undefined}
        aria-pressed={selected}
        aria-disabled={dim || undefined}
        aria-label={[
          table.name, stationTypeLabel(table.deviceType), caption, time && `${left > 0 ? 'kalan' : 'süre'} ${time}`,
          occupied && remaining != null && `ödenecek ${tl(remaining)}`, timer?.campaign && 'kampanya kartlı', locked && 'kilitli', isClient && (offline ? 'program kapalı' : 'çevrimiçi'),
        ].filter(Boolean).join(', ')}
        onClick={onPick}
        onDoubleClick={(event) => { event.preventDefault(); onOpen(); }}
        onKeyDown={(event) => {
          if (event.key !== 'ContextMenu' && !(event.key === 'F10' && event.shiftKey)) return;
          event.preventDefault();
          const rect = event.currentTarget.getBoundingClientRect();
          onMenu({ x: rect.left + 24, y: rect.top + 24 });
        }}
      >
        <span className="tile-f">{caption}</span>
        {time ? <span className="tile-t">{time}</span> : status !== 'req' && <small className="tile-k">{stationTypeLabel(table.deviceType)}</small>}
        <span className="tile-h">
          <b style={{ '--n': table.name.length }}>{table.name}</b>
          {isClient && !offline && <i className="on-dot" title="Çevrimiçi" />}
          {offline && <WifiOff size={16} strokeWidth={1.75} role="img" aria-label="Program kapalı" />}
          {timer?.campaign && <Ticket size={16} strokeWidth={1.75} role="img" aria-label="Kampanya kartlı" />}
          {locked && <Lock size={15} strokeWidth={1.75} role="img" aria-label="Kilitli" />}
        </span>
        {occupied && remaining != null && status !== 'req' && <Amount v={remaining} />}
        {planned > 0 && <span className="bar"><i style={{ transform: `scaleX(${left <= 0 ? 1 : Math.min(1, left / (planned * 60))})` }} /></span>}
        {selected && <motion.i layoutId="table-on" className="tile-on" transition={mt.spring.morph} />}
      </button>
      {requests.length > 1 && <em className="tile-n" aria-label={`${requests.length} bekleyen giriş talebi`}>{requests.length > 9 ? '9+' : requests.length}</em>}
      {quick && !target && !dim && status !== 'req' && (
        <button type="button" className="tile-q" data-act aria-label={`${table.name}, ${quick[0].toLocaleLowerCase('tr-TR')}`} title={quick[0]} onClick={quick[2]}><QuickIcon {...ic} /></button>
      )}
      <button
        type="button"
        className="tile-m"
        data-act
        aria-label={`${table.name} işlemleri`}
        onClick={(event) => { const rect = event.currentTarget.getBoundingClientRect(); onMenu({ x: rect.left, y: rect.bottom }); }}
      >
        <MoreHorizontal {...ic} />
      </button>
      {status === 'req' && !target && !dim && (
        <div className="req" data-act>
          <button type="button" disabled={requestBusy} aria-label={`${table.name} giriş isteğini onayla`} onClick={() => onApprove(request)}>Onayla</button>
          <button type="button" disabled={requestBusy} aria-label={`${table.name} giriş isteğini reddet`} onClick={() => onReject(request)}>Reddet</button>
        </div>
      )}
    </div>
  );
}
