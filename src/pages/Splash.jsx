import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/ui';
import { prefetchCloudStartup } from '../lib/api';
import { ROUTES } from '../lib/routes';
import { clearCloudPairing, getCloudStatus } from '../lib/cloudClient';

function isDeviceInactiveError(text) {
  if (!text) return false;
  const n = String(text).toLowerCase();
  return (
    n.includes('device not found') ||
    n.includes('inactive') ||
    n.includes('eşleşmemiş') ||
    n.includes('not paired') ||
    n.includes('cihaz')
  );
}

/**
 * Açılış splash — paired değilse Setup; paired ise buluttan bootstrap → Metro
 */
export default function Splash() {
  const navigate = useNavigate();
  const [message, setMessage] = useState('Başlatılıyor');
  const [percent, setPercent] = useState(null);
  const [showActions, setShowActions] = useState(false);
  const [fatal, setFatal] = useState(false);
  const [deviceInactive, setDeviceInactive] = useState(false);
  const [retryToken, setRetryToken] = useState(0);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      setFatal(false);
      setDeviceInactive(false);
      setShowActions(false);
      setPercent(12);
      setMessage('Başlatılıyor');

      try {
        setMessage('Cihaz kontrol ediliyor');
        setPercent(25);
        const statusRes = { data: await getCloudStatus() };
        if (cancelled) return;

        if (!statusRes.data?.paired) {
          navigate(ROUTES.setup, { replace: true });
          return;
        }

        if (!statusRes.data.online) {
          setMessage('İnternet yok. Bağlantı gelince tekrar deneyin.');
          setFatal(true);
          setShowActions(true);
          setPercent(null);
          return;
        }

        setMessage('Ürünler, masalar ve tarifeler indiriliyor');
        setPercent(55);
        const boot = await prefetchCloudStartup();
        if (cancelled) return;

        setMessage(
          `Hazır: ${boot.catalog.productCount} ürün, ${boot.bootstrap.tariffCount} tarife, ${boot.bootstrap.stationCount} masa`
        );
        setPercent(100);
        if (cancelled) return;
        navigate(ROUTES.metro, { replace: true });
      } catch (err) {
        if (cancelled) return;
        console.error('[splash]', err);
        const failMessage = err?.message || 'Bağlantı hatası. Tekrar deneyin.';
        setMessage(failMessage);
        setDeviceInactive(isDeviceInactiveError(failMessage));
        setFatal(true);
        setShowActions(true);
        setPercent(null);
      }
    }

    run();
    return () => {
      cancelled = true;
    };
  }, [navigate, retryToken]);

  async function handleNewDevice() {
    try {
      clearCloudPairing();
    } catch {
      // ignore
    }
    navigate(ROUTES.setup, { replace: true });
  }

  return (
    <main className="boot">
      <div className="boot-in">
        <img src="./simge.svg" alt="" />
        <h1>{fatal ? 'Başlatılamadı' : 'WPOS açılıyor'}</h1>
        <p className={fatal ? 'err' : 'soft'} role="status">{message}</p>
        {!fatal && <span className="bar2" role="progressbar" aria-label="Açılış" aria-valuenow={percent ?? undefined}><i style={{ transform: `scaleX(${(percent ?? 30) / 100})` }} /></span>}
        {showActions && (
          <>
            {deviceInactive
              ? <Button size="lg" onClick={handleNewDevice}>Yeni cihaz kimliği ile giriş yap</Button>
              : <Button size="lg" onClick={() => setRetryToken((v) => v + 1)}>Tekrar dene</Button>}
            {!deviceInactive && <Button variant="secondary" size="lg" onClick={handleNewDevice}>Eşleştirmeyi sıfırla</Button>}
          </>
        )}
      </div>
    </main>
  );
}
