import { Maximize, Minimize } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { queueCommand } from '../lib/api';
import { getCloudScreenWsUrl } from '../lib/cloudClient';
import { Button, Loading, Modal, ModalHead, ic } from './ui/ui';

const RECONNECT_MIN_MS = 1000;
const RECONNECT_MAX_MS = 10000;
const STALLED_MS = 5000;

export default function ScreenViewerModal({ computer, onClose }) {
  const [hasFrame, setHasFrame] = useState(false);
  const [fps, setFps] = useState(0);
  const [error, setError] = useState('');
  const [connected, setConnected] = useState(false);
  const [controlling, setControlling] = useState(false);
  const [frameSize, setFrameSize] = useState({ width: 0, height: 0 });
  const ratio = frameSize.height ? frameSize.width / frameSize.height : 16 / 9;
  const shellRef = useRef(null);
  const canvasRef = useRef(null);
  const imageSurfaceRef = useRef(null);
  const cursorRef = useRef(null);
  const socketRef = useRef(null);
  const moveFrameRef = useRef(0);
  const pendingMoveRef = useRef(null);

  const send = useCallback((payload) => {
    const socket = socketRef.current;
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(payload));
  }, []);

  useEffect(() => {
    let cancelled = false;
    let revealed = false;
    let decoding = false;
    let pendingFrame = null;
    let serverStopsStream = false;
    let lastFrameAt = 0;
    let waitingSince = performance.now();
    let retryDelay = RECONNECT_MIN_MS;
    let reconnectTimer;
    let fpsFrames = 0;
    let fpsStarted = performance.now();

    const ack = () => send({ type: 'ack' });

    const requestStream = async () => {
      try {
        const result = await queueCommand({ machineId: computer.machineId, commandType: 'screen_stream_start' });
        if (!cancelled && !result?.status) setError(result?.message || 'Ekran yayını komutu istemciye gönderilemedi.');
      } catch {
        if (!cancelled) setError('Ekran yayını komutu istemciye gönderilemedi.');
      }
    };

    // Her kare onaylanır; sunucu yeni kareyi onaya göre yollar, görüntü geriden gelmez.
    const drawLatest = async () => {
      if (decoding || !pendingFrame) return;
      const frame = pendingFrame;
      pendingFrame = null;
      decoding = true;
      try {
        const bitmap = await createImageBitmap(new Blob([frame], { type: 'image/jpeg' }));
        const canvas = canvasRef.current;
        if (!cancelled && canvas) {
          // Ölçü şimdi okunur: React güncellemeyi close() sonrasında çalıştırabilir, o zaman bitmap 0x0 döner ve pencere zıplar.
          const { width, height } = bitmap;
          if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
          }
          setFrameSize((current) => (
            current.width === width && current.height === height ? current : { width, height }
          ));
          canvas.getContext('2d', { alpha: false })?.drawImage(bitmap, 0, 0);
          if (!revealed) {
            revealed = true;
            setHasFrame(true);
          }
          setError((current) => (current ? '' : current));
          fpsFrames += 1;
        }
        bitmap.close();
      } catch {
        // bozuk kare atlanır, sonraki kare çizilir
      } finally {
        decoding = false;
        if (!cancelled) {
          ack();
          drawLatest();
        }
      }
    };

    const onMessage = ({ data }) => {
      if (typeof data !== 'string') {
        lastFrameAt = performance.now();
        retryDelay = RECONNECT_MIN_MS;
        if (pendingFrame) ack(); // çizilmeden yerine yenisi geldi
        pendingFrame = data;
        drawLatest();
        return;
      }
      try {
        const message = JSON.parse(data);
        if (message.type === 'hello') serverStopsStream = Boolean(message.managesStream);
        if (message.type === 'control-status') {
          setControlling(Boolean(message.granted));
          if (message.reason) setError(message.reason);
        }
      } catch { /* geçersiz kontrol mesajı */ }
    };

    const connect = async () => {
      const screenUrl = await getCloudScreenWsUrl(computer.machineId);
      if (cancelled) return;
      const socket = new WebSocket(screenUrl);
      socketRef.current = socket;
      socket.binaryType = 'arraybuffer';
      socket.onopen = () => {
        waitingSince = performance.now();
        setConnected(true);
        requestStream();
      };
      socket.onmessage = onMessage;
      socket.onclose = () => {
        if (cancelled) return;
        setConnected(false);
        setControlling(false);
        setError('Canlı görüntü bağlantısı koptu, yeniden bağlanılıyor…');
        reconnectTimer = setTimeout(connect, retryDelay);
        retryDelay = Math.min(RECONNECT_MAX_MS, retryDelay * 2);
      };
    };
    connect();

    // İstemci saniyede en az bir kare yollar; kesilirse yayını yeniden iste.
    const watchdog = setInterval(() => {
      const now = performance.now();
      setFps(Math.round(fpsFrames * 1000 / (now - fpsStarted)));
      fpsFrames = 0;
      fpsStarted = now;
      if (socketRef.current?.readyState !== WebSocket.OPEN) return;
      if (now - Math.max(lastFrameAt, waitingSince) < STALLED_MS) return;
      waitingSince = now;
      setError('İstemciden görüntü gelmiyor, yayın yeniden isteniyor…');
      requestStream();
    }, 1000);

    return () => {
      cancelled = true;
      clearInterval(watchdog);
      clearTimeout(reconnectTimer);
      send({ type: 'release' });
      socketRef.current?.close();
      socketRef.current = null;
      if (moveFrameRef.current) cancelAnimationFrame(moveFrameRef.current);
      moveFrameRef.current = 0;
      // Yeni API son izleyici çıkınca yayını kendisi durdurur.
      if (!serverStopsStream) {
        queueCommand({ machineId: computer.machineId, commandType: 'screen_stream_stop' }).catch(() => {});
      }
    };
  }, [computer.machineId, send]);

  useEffect(() => {
    if (!controlling) return undefined;
    const onKey = (event) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      event.preventDefault();
      event.stopPropagation();
      send({ type: 'input', event: { kind: event.type, code: event.code } });
    };
    // Pencere değişince keyup gelmez; uzak bilgisayarda tuş basılı kalmasın.
    const onBlur = () => send({ type: 'input', event: { kind: 'releaseall' } });
    // React'in wheel dinleyicisi pasif olduğundan preventDefault için doğrudan bağlanır.
    const surface = imageSurfaceRef.current;
    let wheelDelta = 0;
    let wheelFrame = 0;
    let wheelPoint = null;
    const onWheel = (event) => {
      event.preventDefault();
      const point = position(event);
      if (!point) return;
      wheelPoint = point;
      wheelDelta += event.deltaMode === 1 ? event.deltaY * 33 : event.deltaY;
      if (wheelFrame) return;
      wheelFrame = requestAnimationFrame(() => {
        wheelFrame = 0;
        send({ type: 'input', event: { kind: 'wheel', deltaY: Math.round(wheelDelta), ...wheelPoint } });
        wheelDelta = 0;
      });
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKey, true);
    window.addEventListener('blur', onBlur);
    surface?.addEventListener('wheel', onWheel, { passive: false });
    // Tam ekranda Esc, Alt+Tab ve Windows tuşu da uzak bilgisayara gider (Chrome/Edge).
    navigator.keyboard?.lock?.().catch(() => {});
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKey, true);
      window.removeEventListener('blur', onBlur);
      surface?.removeEventListener('wheel', onWheel);
      if (wheelFrame) cancelAnimationFrame(wheelFrame);
      navigator.keyboard?.unlock?.();
    };
  }, [controlling, send]);

  function position(event) {
    const surface = imageSurfaceRef.current;
    if (!surface) return null;
    const rect = surface.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)),
    };
  }

  function placeCursor(event) {
    const surface = imageSurfaceRef.current;
    const cursor = cursorRef.current;
    if (!surface || !cursor) return;
    const rect = surface.getBoundingClientRect();
    cursor.style.transform = `translate(${event.clientX - rect.left}px, ${event.clientY - rect.top}px) translate(-50%, -50%)`;
    cursor.style.display = 'block';
  }

  function pointer(event, kind) {
    if (!controlling) return;
    const point = position(event);
    if (!point) return;
    event.preventDefault();
    if (kind === 'move') placeCursor(event);
    if (kind === 'move') {
      pendingMoveRef.current = point;
      if (moveFrameRef.current) return;
      moveFrameRef.current = requestAnimationFrame(() => {
        moveFrameRef.current = 0;
        const latest = pendingMoveRef.current;
        if (latest) send({ type: 'input', event: { kind, ...latest } });
      });
    } else {
      pendingMoveRef.current = point;
      send({ type: 'input', event: { kind, button: event.button, ...point } });
    }
  }

  const [full, setFull] = useState(false);
  useEffect(() => {
    const sync = () => setFull(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  const fullLabel = full ? 'Tam ekrandan çık' : 'Tam ekran';

  function toggleControl() {
    send({ type: controlling ? 'release' : 'takeover' });
    if (controlling) {
      setControlling(false);
      if (cursorRef.current) cursorRef.current.style.display = 'none';
    }
  }

  return (
    <Modal title={`${computer.name} ekranı`} className="view" escape={!controlling} onClose={onClose}>
      <div className="view-in" ref={shellRef}>
        <ModalHead
          title={computer.name}
          sub={[connected ? 'Bağlı' : 'Bağlantı yok', connected && hasFrame && (fps > 1 ? `saniyede ${fps} kare` : 'ekran sabit')].filter(Boolean).join(', ')}
          onClose={onClose}
        >
          <Button variant={controlling ? 'secondary' : 'primary'} disabled={!connected || !hasFrame} onClick={toggleControl}>{controlling ? 'Yönetimi bırak' : 'Yönetimi devral'}</Button>
          <Button variant="secondary" iconOnly aria-label={fullLabel} title={fullLabel} onClick={() => (full ? document.exitFullscreen() : shellRef.current?.requestFullscreen?.())}>{full ? <Minimize {...ic} /> : <Maximize {...ic} />}</Button>
        </ModalHead>
        <div className="scr" data-c={controlling || undefined}>
          <div
            ref={imageSurfaceRef}
            className="scr-v"
            style={{ width: `min(100cqw, 100cqh * ${ratio})`, aspectRatio: ratio, visibility: hasFrame ? 'visible' : 'hidden' }}
            tabIndex={controlling ? 0 : -1}
            onPointerMove={(e) => pointer(e, 'move')}
            onPointerDown={(e) => { e.currentTarget.focus(); e.currentTarget.setPointerCapture?.(e.pointerId); pointer(e, 'down'); }}
            onPointerUp={(e) => pointer(e, 'up')}
            onContextMenu={(e) => { if (controlling) e.preventDefault(); }}
            onPointerCancel={(e) => pointer(e, 'up')}
          >
            <canvas ref={canvasRef} />
            <span ref={cursorRef} className="scr-m" />
          </div>
          {!hasFrame && <Loading>Ekran görüntüsü bekleniyor</Loading>}
          {error && <p className="scr-e" role="status">{error}</p>}
        </div>
        <footer className="soft view-f">{controlling ? 'Fare ve klavye bu bilgisayara gidiyor. Escape de oraya gönderilir.' : 'Ekranı izliyorsunuz. İşlem yapmak için yönetimi devralın.'}</footer>
      </div>
    </Modal>
  );
}
