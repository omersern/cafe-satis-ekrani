import { useEffect, useState } from 'react';
import { listTableTimers, stopTableTimer } from '../../../lib/api';
import { elapsedSeconds, hms, hourMinute } from '../../../lib/sessionTime';
import { Button, Modal, ModalHead, tl } from '../../ui/ui';

export default function TimerTableModal({ table, canStop = false, onClose, onChanged, onNotice, onError }) {
  const [timer, setTimer] = useState(table?.timer);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const response = await listTableTimers();
        const timers = response?.data || {};
        const keys = [table?.cloudId, table?.id, table?.localId].filter((value) => value != null);
        const next = keys.map((key) => timers[key] || timers[String(key)]).find(Boolean);
        if (active && next) setTimer(next);
      } catch { /* Son bilinen değer görünür kalır. */ }
    };
    refresh();
    window.addEventListener('wpos:tables-refresh', refresh);
    return () => {
      active = false;
      window.removeEventListener('wpos:tables-refresh', refresh);
    };
  }, [table?.id]);

  if (!table || !timer) return null;
  const seconds = elapsedSeconds(timer, now);
  const elapsedMinutes = Math.floor(seconds / 60);

  const stop = async () => {
    setBusy(true);
    try {
      const response = await stopTableTimer(table.id);
      if (!response?.status) throw new Error(response?.message || 'Masa durdurulamadı');
      await onChanged?.();
      const result = response.data;
      if (result && timer.campaign) onNotice?.(`${table.name} kapandı, kampanya kartları beklemede`);
      else if (result) onNotice?.(`${table.name}, ${result.minutes} dakika, ${tl(result.amount)} adisyona eklendi.`);
      onClose();
    } catch (error) { onError?.(error?.message || 'İşlem başarısız'); }
    finally { setBusy(false); }
  };

  const planned = Number(timer.plannedMinutes) || null;

  return (
    <Modal title={`${table.name} oturumu`} onClose={busy ? undefined : onClose}>
      <ModalHead title={table.name} sub={`${timer.tariffName || 'Süreli masa'}, ${hourMinute(timer.startedAt ?? timer.started_at)} başladı`} onClose={busy ? undefined : onClose}>
        <span className="st" data-g={timer.pausedAt ? undefined : ''}>{timer.pausedAt ? 'Duraklatıldı' : 'Oturum açık'}</span>
      </ModalHead>
      <div className="mb">
        <div className="duo">
          <div><small>Geçen süre</small><b className="num">{hms(seconds)}</b></div>
          <div><small>Güncel tutar</small><b className="num">{tl(timer.amount)}</b></div>
        </div>
        {planned && (
          <div className="prog">
            <span className="bar2"><i style={{ transform: `scaleX(${Math.min(1, elapsedMinutes / planned)})` }} /></span>
            <small className="num">{elapsedMinutes} / {planned} dk</small>
          </div>
        )}
      </div>
      <footer className="mf">
        <Button variant="secondary" size="lg" disabled={busy} onClick={onClose}>Kapat</Button>
        {canStop && <Button variant="danger" size="lg" loading={busy} onClick={stop}>{timer.campaign ? 'Masayı kapat' : 'Süreyi durdur'}</Button>}
      </footer>
    </Modal>
  );
}
