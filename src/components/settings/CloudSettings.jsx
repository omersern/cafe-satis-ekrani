import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { prefetchCloudStartup } from '../../lib/api';
import { clearCloudPairing } from '../../lib/cloudClient';
import { ROUTES } from '../../lib/routes';
import ConfirmDialog from '../sale/ui/ConfirmDialog';
import { Button } from '../ui/ui';
import { Box, Row } from './parts';

const Status = ({ on, yes, no }) => <span className="st" data-g={on ? '' : undefined} data-r={on ? undefined : ''}>{on ? yes : no}</span>;

export default function CloudSettings() {
  const { cloudStatus, refreshCloudStatus } = useAuth();
  const navigate = useNavigate();
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [asking, setAsking] = useState(false);

  useEffect(() => { refreshCloudStatus(); }, [refreshCloudStatus]);

  const refreshCatalog = async () => {
    setSyncing(true);
    setError('');
    setMessage('');
    try {
      const { catalog, bootstrap } = await prefetchCloudStartup();
      setMessage(`Güncellendi: ${catalog.productCount} ürün, ${bootstrap.tariffCount} tarife, ${bootstrap.stationCount} masa.`);
      await refreshCloudStatus();
    } catch (err) {
      setError(err.message || 'Buluttan veri alınamadı. İnternet bağlantınızı kontrol edin.');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <>
      <Box title="Durum">
        <Row label="Eşleşme"><Status on={cloudStatus?.paired} yes="Eşleşti" no="Eşleşmedi" /></Row>
        <Row label="Bağlantı"><Status on={cloudStatus?.online} yes="Çevrimiçi" no="Çevrimdışı" /></Row>
        <Row label="İşletme kimliği"><code>{cloudStatus?.clientId || 'Yok'}</code></Row>
        <Row label="Cihaz kimliği"><code>{cloudStatus?.deviceId || 'Yok'}</code></Row>
      </Box>
      <Box title="Veriler">
        <Row label="Ürün, tarife ve masa listesi" hint="Satış ekranındaki listeleri buluttan yeniler.">
          <Button variant="secondary" loading={syncing} disabled={!cloudStatus?.paired} onClick={refreshCatalog}>Buluttan yenile</Button>
        </Row>
        {cloudStatus?.paired && (
          <Row label="Cihaz eşleştirmesi" hint="Sıfırlayınca veriler silinmez, ilk kuruluma dönülür.">
            <Button variant="danger" onClick={() => setAsking(true)}>Sıfırla</Button>
          </Row>
        )}
      </Box>
      {message && <p className="res" role="status">{message}</p>}
      {error && <p className="err" role="alert">{error}</p>}
      <ConfirmDialog
        open={asking}
        title="Cihaz eşleştirmesi sıfırlansın mı?"
        message="Bu kasa ilk kurulum ekranına döner ve yeniden eşleştirilmesi gerekir."
        confirmLabel="Eşleştirmeyi sıfırla"
        onConfirm={() => { clearCloudPairing(); navigate(ROUTES.setup, { replace: true }); }}
        onCancel={() => setAsking(false)}
      />
    </>
  );
}
