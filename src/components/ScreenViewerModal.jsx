import { useCallback, useEffect, useRef, useState } from 'react';
import { queueCommand } from '../lib/api';
import { getCloudScreenWsUrl } from '../lib/cloudClient';
import useEscapeClose from '../hooks/useEscapeClose';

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
  useEscapeClose(onClose, !controlling);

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
          if (canvas.width !== bitmap.width || canvas.height !== bitmap.height) {
            canvas.width = bitmap.width;
            canvas.height = bitmap.height;
          }
          setFrameSize((current) => (
            current.width === bitmap.width && current.height === bitmap.height
              ? current
              : { width: bitmap.width, height: bitmap.height }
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

  function toggleControl() {
    send({ type: controlling ? 'release' : 'takeover' });
    if (controlling) {
      setControlling(false);
      if (cursorRef.current) cursorRef.current.style.display = 'none';
    }
  }

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-3"
      style={{ position: 'fixed', inset: 0, zIndex: 100 }}
      role="dialog"
      aria-modal="true"
    >
      <div
        ref={shellRef}
        className="screen-viewer-shell flex flex-col overflow-hidden rounded-2xl shadow-2xl"
        style={{
          width: 'calc(100vw - 1.5rem)',
          height: 'calc(100vh - 1.5rem)',
          maxWidth: '1800px',
          minWidth: 0,
          minHeight: 'min(480px, calc(100vh - 1.5rem))',
          backgroundColor: 'var(--app-card-bg)',
        }}
      >
        <header className="screen-viewer-header flex h-[68px] shrink-0 items-center gap-4 px-5 sm:px-6">
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-base font-semibold tracking-tight">{computer.name}</h2>
            <div className="screen-viewer-meta mt-1 flex items-center gap-3 text-xs">
              <span className="inline-flex items-center gap-1.5"><i className={`h-1.5 w-1.5 rounded-full ${connected ? 'bg-emerald-400' : 'bg-red-400'}`} />{connected ? 'Bağlı' : 'Bağlantı yok'}</span>
              {connected && hasFrame && <span>{fps > 1 ? `${fps} FPS` : 'Ekran sabit'}</span>}{controlling && <span className="font-semibold text-[var(--app-accent)]">Uzaktan kontrol etkin</span>}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button className={`screen-viewer-control-btn min-h-10 rounded-lg px-4 text-sm font-semibold ${controlling ? 'is-active' : ''}`} onClick={toggleControl} disabled={!connected || !hasFrame}>{controlling ? 'Yönetimi bırak' : 'Yönetimi devral'}</button>
            <button className="screen-viewer-secondary-btn min-h-10 rounded-lg px-4 text-sm font-semibold" onClick={() => shellRef.current?.requestFullscreen?.()}>Tam ekran</button>
            <button className="screen-viewer-close-btn grid h-10 w-10 place-items-center rounded-lg text-lg" onClick={onClose} aria-label="Kapat">✕</button>
          </div>
        </header>
        <main className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black" style={{ flex: '1 1 0%', minHeight: 0, backgroundColor: '#000', containerType: 'size' }}>
          <div
            ref={imageSurfaceRef}
            className={`relative shrink-0 overflow-hidden ${controlling ? 'cursor-none ring-2 ring-inset ring-blue-500/70' : ''}`}
            style={{ width: `min(100cqw, 100cqh * ${ratio})`, aspectRatio: ratio, visibility: hasFrame ? 'visible' : 'hidden' }}
            tabIndex={controlling ? 0 : -1}
            onPointerMove={(e) => pointer(e, 'move')}
            onPointerDown={(e) => { e.currentTarget.focus(); e.currentTarget.setPointerCapture?.(e.pointerId); pointer(e, 'down'); }}
            onPointerUp={(e) => pointer(e, 'up')}
            onContextMenu={(e) => { if (controlling) e.preventDefault(); }}
            onPointerCancel={(e) => pointer(e, 'up')}
          >
            <canvas ref={canvasRef} className="h-full w-full select-none" />
            <span
              ref={cursorRef}
              className="pointer-events-none absolute left-0 top-0 z-10 hidden h-3.5 w-3.5 rounded-full border-2 border-white bg-sky-500 shadow"
            />
          </div>
          {!hasFrame && <div className="absolute inset-0 grid place-items-center"><div className="text-center"><span className="mx-auto block h-7 w-7 animate-spin rounded-full border-2 border-zinc-700 border-t-blue-400" /><p className="mt-3 text-sm text-zinc-400">Client yayını başlatılıyor…</p></div></div>}
          {controlling && <div className="pointer-events-none absolute left-4 top-4 rounded-full border border-blue-400/30 bg-blue-500/90 px-3 py-1.5 text-xs font-semibold shadow-lg">Kontrol sizde</div>}
          {error && <span className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-lg border border-white/10 bg-zinc-900/95 px-4 py-2 text-xs text-zinc-300 shadow-xl">{error}</span>}
        </main>
        <footer className="screen-viewer-footer flex min-h-11 shrink-0 items-center justify-between gap-4 px-5 text-xs"><span>{controlling ? 'Fare ve klavye girişleri uzak bilgisayara gönderiliyor.' : 'Ekranı izliyorsunuz. İşlem yapmak için yönetimi devralın.'}</span>{controlling && <span>ESC uzak bilgisayara gönderilir</span>}</footer>
      </div>
    </div>
  );
}
