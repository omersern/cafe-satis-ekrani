import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Bell, BellOff, LifeBuoy, LogIn, MonitorX, Usb } from 'lucide-react';
import {
  clearAllNotifications,
  listNotifications,
  markNotificationRead,
} from '../lib/api';
import useEscapeClose from '../hooks/useEscapeClose';
import { Button, ic, mob, mt } from './ui/ui';
import ConfirmDialog from './sale/ui/ConfirmDialog';
import { useLoginRequests } from './sale/LoginRequestsNotifier';

const TYPES = {
  support: ['Destek', LifeBuoy],
  crash: ['Bilgisayar çöktü', MonitorX],
  usb_connected: ['USB takıldı', Usb],
  usb_disconnected: ['USB çıkarıldı', Usb],
};

function playDing() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(740, ctx.currentTime);
    o.frequency.setValueAtTime(980, ctx.currentTime + 0.07);
    g.gain.setValueAtTime(0.001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.3);
    o.connect(g);
    g.connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.31);
    o.onended = () => ctx.close();
  } catch { /* sessiz */ }
}

function formatTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('tr-TR', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
  }).format(date);
}

/** Zil düğmesi ve bildirim penceresi. Bilgisayar giriş istekleri de en üstte görünür. */
export default function NotificationsBell() {
  const login = useLoginRequests();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const buttonRef = useRef(null);
  const panelRef = useRef(null);
  const seenUnread = useRef(new Set());

  const unread = items.filter((item) => !item.readAt);
  const count = unread.length + login.requests.length;

  const refresh = useCallback(async () => {
    try {
      const res = await listNotifications();
      const list = res?.data || [];
      const fresh = list.filter((item) => !item.readAt);
      if (fresh.some((item) => !seenUnread.current.has(item.id))) playDing();
      seenUnread.current = new Set(fresh.map((item) => item.id));
      setItems(list);
    } catch { /* sessiz */ }
  }, []);

  useEffect(() => {
    refresh();
    window.addEventListener('wpos:notifications-refresh', refresh);
    return () => window.removeEventListener('wpos:notifications-refresh', refresh);
  }, [refresh]);

  useEscapeClose(open ? () => { setOpen(false); buttonRef.current?.focus(); } : undefined);
  useEffect(() => {
    if (!open) return undefined;
    panelRef.current?.focus();
    const outside = (event) => {
      if (!event.target.closest('.npop,.bell,.nscrim,dialog,.notes')) setOpen(false);
    };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [open]);

  const handleRead = async (list) => {
    try {
      await Promise.all(list.filter((item) => !item.readAt).map((item) => markNotificationRead(item.id)));
      await refresh();
    } catch { /* sessiz */ }
  };

  const handleClearAll = async () => {
    if (busy || items.length === 0) return;
    setBusy(true);
    try {
      await clearAllNotifications();
      seenUnread.current = new Set();
      setItems([]);
    } catch { /* sessiz */ } finally {
      setBusy(false);
    }
  };

  const phone = mob();
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="bell"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={count > 0 ? `Bildirimler, ${count} yeni` : 'Bildirimler'}
        onClick={() => setOpen((value) => !value)}
      >
        <Bell {...ic} />
        {count > 0 && <em>{count > 9 ? '9+' : count}</em>}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div key="scrim" className="nscrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)} />
        )}
        {open && (
          <motion.div
            key="panel"
            ref={panelRef}
            tabIndex={-1}
            className="npop"
            role="dialog"
            aria-label="Bildirimler"
            initial={phone ? { y: '100%' } : { opacity: 0, scale: 0.97, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ ...(phone ? { y: '100%' } : { opacity: 0, scale: 0.99 }), transition: { duration: mt.duration.exit } }}
            transition={mt.spring.smooth}
          >
            <i className="grab" aria-hidden />
            <header>
              <h2>Bildirimler</h2>
              <i className="grow" />
              {unread.length > 0 && <button type="button" onClick={() => handleRead(items)}>Okundu say</button>}
              {items.length > 0 && <button type="button" disabled={busy} onClick={() => setAsking(true)}>Tümünü sil</button>}
            </header>
            <ul>
              {login.requests.map((request) => (
                <li key={`r${request.id}`} className="nq">
                  <LogIn {...ic} />
                  <div>
                    <b>{request.computerName || request.machineId} giriş istiyor</b>
                    <small>{login.durationLabel(request.durationMinutes)}</small>
                    <div className="two">
                      <Button disabled={login.busyId === request.id} onClick={() => login.approve(request)}>Onayla</Button>
                      <Button variant="secondary" disabled={login.busyId === request.id} onClick={() => login.reject(request)}>Reddet</Button>
                    </div>
                  </div>
                </li>
              ))}
              {items.map((item) => {
                const [label, Icon] = TYPES[item.type] || ['Bildirim', Bell];
                return (
                  <li key={item.id} data-new={!item.readAt || undefined}>
                    <button type="button" className="nb" onClick={() => handleRead([item])}>
                      <Icon {...ic} />
                      <span>
                        <b>{item.title}</b>
                        {item.body && <small>{item.body}</small>}
                        <small>{label}, <time dateTime={item.createdAt}>{formatTime(item.createdAt)}</time></small>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            {count === 0 && items.length === 0
              ? <p className="soft none"><BellOff size={22} strokeWidth={1.5} aria-hidden />Henüz bildirim yok</p>
              : <p className="soft nfoot">Okunan bildirimler 3 saat sonra otomatik silinir.</p>}
          </motion.div>
        )}
      </AnimatePresence>
      <ConfirmDialog
        open={asking}
        title="Bütün bildirimler silinsin mi?"
        message={`${items.length} bildirim silinir. Bu işlem geri alınamaz.`}
        confirmLabel="Bildirimleri sil"
        onConfirm={handleClearAll}
        onCancel={() => setAsking(false)}
      />
    </>
  );
}
