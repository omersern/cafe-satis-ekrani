import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../components/ui/ui';
import { ROUTES } from '../lib/routes';
import { cloudFetch, saveCloudPairing } from '../lib/cloudClient';

/**
 * Cihaz eşleştirme. Bulut adresi build ortamındaki VITE_API_URL üzerinden gelir.
 * İşletme kimliği + cihaz kimliği eşleşince açılış ekranına geçilir.
 */
export default function Setup() {
  const navigate = useNavigate();
  const [businessId, setBusinessId] = useState('');
  const [deviceId, setDeviceId] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    if (loading) return;
    // Enter boş kalan alana götürür
    const empty = [['businessId', businessId], ['deviceId', deviceId]].find(([, value]) => !value.trim());
    if (empty) {
      if (document.activeElement?.id === empty[0]) setError('İşletme kimliğini ve cihaz kimliğini yazın.');
      event.currentTarget.elements[empty[0]].focus();
      return;
    }

    setLoading(true);
    setError('');
    try {
      const { data } = await cloudFetch('/cafeapp/device/pair', {
        method: 'POST',
        clientId: businessId.trim(),
        deviceId: deviceId.trim(),
        skipToken: true,
        body: { device_id: deviceId.trim(), system_info: { app: 'webbek-cafe' } },
      });
      if (!data?.status) {
        throw new Error(data?.message || 'Eşleştirme başarısız');
      }
      saveCloudPairing(businessId.trim(), deviceId.trim());
      navigate(ROUTES.splash, { replace: true });
    } catch (err) {
      setError(err.message || 'İnternet bağlantınızı kontrol edin ve tekrar deneyin.');
    } finally {
      setLoading(false);
    }
  }

  const field = (id, label, value, set) => (
    <label className="fld">
      {label}
      <input id={id} value={value} disabled={loading} autoComplete="off" autoCapitalize="none" spellCheck={false} autoFocus={id === 'businessId'} onChange={(event) => { set(event.target.value); setError(''); }} />
    </label>
  );
  return (
    <main className="boot">
      <form className="boot-in" noValidate onSubmit={handleSubmit}>
        <img src="./simge.svg" alt="" />
        <h1>Bu cihazı eşleştirin</h1>
        <p className="soft">Yönetim panelinde Ayarlar, Cihazlar ekranındaki işletme kimliğini ve cihaz kimliğini yazın.</p>
        {field('businessId', 'İşletme kimliği', businessId, setBusinessId)}
        {field('deviceId', 'Cihaz kimliği', deviceId, setDeviceId)}
        {error && <p className="err" role="alert">{error}</p>}
        <Button size="lg" type="submit" loading={loading}>Cihazı eşleştir</Button>
        <small>Ürünler, masalar ve tarifeler eşleşince buluttan yüklenir.</small>
      </form>
    </main>
  );
}
