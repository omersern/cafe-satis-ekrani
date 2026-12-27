import { useEffect, useState } from 'react';
import { Lock, LockOpen, Monitor } from 'lucide-react';
import { endSession, extendSession, listComputers, queueCommand } from '../lib/api';
import { elapsedSeconds, hms, hourMinute, remainingSeconds } from '../lib/sessionTime';
import { stationTypeLabel } from '../lib/stationTypes';
import ScreenViewerModal from './ScreenViewerModal';
import { Button, Modal, ModalHead, keyBelongsToTarget, sm, tl } from './ui/ui';

const EXTEND = [15, 30, 60];

export default function SessionActionsModal({ computer, session, onClose, onChanged, onClosedWithReceipt }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [closePromptOpen, setClosePromptOpen] = useState(false);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const [liveLastSeen, setLiveLastSeen] = useState(computer?.lastSeenAt ?? null);
  const machineId = computer?.machineId;
  useEffect(() => {
    if (!machineId) return undefined;
    setLiveLastSeen(computer?.lastSeenAt ?? null);
    let alive = true;
    const poll = async () => {
      try {
        const res = await listComputers();
        const row = (res?.data || []).find((c) => String(c.machineId) === String(machineId));
        if (alive && row?.lastSeenAt) setLiveLastSeen(row.lastSeenAt);
      } catch { /* sessiz geç */ }
    };
    poll();
    window.addEventListener('wpos:tables-refresh', poll);
    return () => {
      alive = false;
      window.removeEventListener('wpos:tables-refresh', poll);
    };
  }, [machineId]);

  useEffect(() => {
    if (!closePromptOpen || busy) return undefined;
    const handleEnter = (event) => {
      if (event.key !== 'Enter' || event.repeat || keyBelongsToTarget(event)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      closeSession();
    };
    window.addEventListener('keydown', handleEnter, true);
    return () => window.removeEventListener('keydown', handleEnter, true);
  }, [closePromptOpen, busy]);

  if (!computer || !session) return null;

  const awaiting = session.status === 'awaiting_payment';
  const paused = Boolean(session.isPaused || session.pausedAt);
  const seconds = elapsedSeconds(session, now);
  const left = remainingSeconds(session, now);
  const planned = session.durationMinutes ? Number(session.durationMinutes) : null;
  const danger = awaiting || (left != null && left <= 600);
  const total = (session.timeAmount || 0) + (session.productTotal || 0);
  const isClient = Boolean(machineId);
  const online = isClient && liveLastSeen && (now - new Date(liveLastSeen).getTime()) < 25000;
  const who = session.memberUsername || ({ member: 'Üye', authority: 'Yetkili' }[session.sessionType] || 'Misafir');

  async function run(action) {
    setBusy(true); setError('');
    try { await action(); await onChanged?.(); } catch (err) { setError(err.message || 'İşlem başarısız'); } finally { setBusy(false); }
  }
  const command = (commandType, payload) => run(async () => {
    const res = await queueCommand({ machineId: computer.machineId, commandType, payload });
    if (!res?.status) throw new Error(res?.message || 'Komut gönderilemedi');
  });
  const closeSession = (powerAction = null) => run(async () => {
    setClosePromptOpen(false);
    const res = await endSession(computer.machineId, powerAction
      ? { lockAfter: false, powerAction }
      : {});
    if (!res?.status) throw new Error(res?.message);
    res?.data?.receipt && onClosedWithReceipt ? onClosedWithReceipt(res.data.receipt) : onClose();
  });

  const extend = (options) => run(async () => {
    const response = await extendSession(machineId, options);
    if (!response?.status) throw new Error(response?.message || 'Süre eklenemedi');
  });

  return (
    <>
      <Modal title={`${computer.name} oturumu`} onClose={busy ? undefined : onClose}>
        <ModalHead title={computer.name} sub={`${stationTypeLabel(computer.deviceType)}, ${hourMinute(session.startedAt ?? session.started_at)} başladı, ${who}`} onClose={busy ? undefined : onClose}>
          <span className="st" data-r={awaiting ? '' : undefined} data-g={!awaiting && !paused ? '' : undefined}>{awaiting ? 'Hesap bekliyor' : paused ? 'Duraklatıldı' : 'Oturum açık'}</span>
        </ModalHead>
        <div className="mb">
          {isClient && !online && !awaiting && <p className="hint warn">Bilgisayara ulaşılamıyor.</p>}
          {error && <p className="err" role="alert">{error}</p>}
          <div className="duo">
            <div><small>{left == null ? 'Geçen süre' : left < 0 ? 'Aşılan süre' : 'Kalan süre'}</small><b className="num" data-r={danger ? '' : undefined}>{hms(left ?? seconds)}</b></div>
            <div><small>Güncel hesap</small><b className="num">{tl(total)}</b></div>
          </div>
          {planned && (
            <div className="prog">
              <span className="bar2"><i style={{ transform: `scaleX(${Math.min(1, seconds / 60 / planned)})` }} /></span>
              <small className="num">{Math.floor(seconds / 60)} / {planned} dk</small>
            </div>
          )}
          {session.durationMinutes != null && (
            <div>
              <h3>Süre ekle</h3>
              <div className="ext">
                {EXTEND.map((minutes) => <button key={minutes} type="button" disabled={busy} onClick={() => extend({ additionalMinutes: minutes })}>+{minutes} dk</button>)}
                {computer.deviceType === 'pc' && <button type="button" disabled={busy} onClick={() => extend({ unlimited: true })}>Sınırsız</button>}
              </div>
            </div>
          )}
          {isClient && (
            <div>
              <h3>Bilgisayar</h3>
              <div className="wrap">
                <button type="button" className="pill" onClick={() => setViewerOpen(true)}><Monitor {...sm} />Ekranı aç</button>
                <button type="button" className="pill" disabled={busy || awaiting} onClick={() => command('lock')}><Lock {...sm} />Kilitle</button>
                <button type="button" className="pill" disabled={busy || awaiting} onClick={() => command('unlock')}><LockOpen {...sm} />Kilidi aç</button>
              </div>
            </div>
          )}
        </div>
        <footer className="mf">
          <Button variant="secondary" size="lg" disabled={busy} onClick={onClose}>Kapat</Button>
          <Button variant="danger" size="lg" loading={busy} onClick={() => (computer.deviceType === 'pc' ? setClosePromptOpen(true) : closeSession())}>Hesabı kapat</Button>
        </footer>
      </Modal>
      {closePromptOpen && (
        <Modal title="Hesabı kapat" className="ask" onClose={() => setClosePromptOpen(false)}>
          <h2>{computer.name} hesabı kapatılsın mı?</h2>
          <p>Bilgisayar açık kalsın mı, yeniden başlasın mı, kapansın mı?</p>
          <Button size="lg" autoFocus onClick={() => closeSession()}>Yalnızca hesabı kapat</Button>
          <div className="two">
            <Button variant="secondary" size="lg" onClick={() => closeSession('restart')}>Yeniden başlat</Button>
            <Button variant="danger" size="lg" onClick={() => closeSession('shutdown')}>Bilgisayarı kapat</Button>
          </div>
          <Button variant="ghost" onClick={() => setClosePromptOpen(false)}>Vazgeç</Button>
        </Modal>
      )}
      {viewerOpen && <ScreenViewerModal computer={computer} onClose={() => setViewerOpen(false)} />}
    </>
  );
}
