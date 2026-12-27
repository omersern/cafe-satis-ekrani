import { useEffect, useState } from 'react';
import useEscapeClose from '../../../hooks/useEscapeClose';
import { listTariffs, startTableTimer } from '../../../lib/api';
import { Button, Head, Loading, Opt, tl } from '../../ui/ui';

const DURATIONS = [
  { label: 'Sınırsız', value: null },
  { label: '30 dk', value: 30 },
  { label: '1 saat', value: 60 },
  { label: '2 saat', value: 120 },
];

function nowHHMM() {
  const date = new Date();
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function timeToIso(value) {
  if (!value) return new Date().toISOString();
  const [hours, minutes] = value.split(':').map(Number);
  const date = new Date();
  date.setHours(hours || 0, minutes || 0, 0, 0);
  return date.getTime() > Date.now() ? new Date().toISOString() : date.toISOString();
}

export default function StartTableModal({
  tableId, tableName, isPc = false, deviceType, additionId = null, request, requestLabel, requestBusy, onApprove, onReject, onClose, onStarted, onSkip, onCampaigns, onError,
}) {
  const [tariffs, setTariffs] = useState([]);
  const [tariffId, setTariffId] = useState('');
  const [startTime, setStartTime] = useState(nowHHMM());
  const [minutes, setMinutes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  // Masa seçilince açılan panelde Escape yok; yanlışlıkla masadan çıkılmasın.
  useEscapeClose(busy || onSkip ? undefined : onClose);

  useEffect(() => {
    if (isPc) setMinutes(null);
  }, [isPc, tableId]);

  useEffect(() => {
    let active = true;
    listTariffs(deviceType ? { serviceType: deviceType } : {})
      .then((response) => {
        if (!active) return;
        const list = response?.data || [];
        setTariffs(list);
        setTariffId(String(list.find((item) => item.isDefault)?.id || list[0]?.id || ''));
      })
      .catch(() => onError?.('Tarifeler yüklenemedi.'))
      .finally(() => active && setLoading(false));
    return () => { active = false; };
  }, [deviceType, onError]);

  const handleStart = async () => {
    if (!tariffId) return onError?.('Tarife seçin.');
    setBusy(true);
    try {
      const response = await startTableTimer(tableId, {
        tariffId: Number(tariffId),
        startedAt: timeToIso(startTime),
        plannedMinutes: isPc ? minutes : null,
      });
      if (!response?.status) throw new Error(response?.message || 'Masa açılamadı');
      onStarted?.(response.data.additionId);
    } catch (error) {
      onError?.(error?.message || 'Masa açılamadı');
    } finally {
      setBusy(false);
    }
  };

  const tariff = tariffs.find((item) => String(item.id) === String(tariffId));

  return (
    <form className="pane-form" onSubmit={(event) => { event.preventDefault(); if (!busy) handleStart(); }}>
      <Head title={tableName || 'Masa'} sub={request ? `Müşteri giriş istiyor, ${requestLabel}` : additionId ? `Adisyon ${additionId}, süre başlatılacak` : 'Boş masa'} back={onSkip ? undefined : onClose} close={onSkip ? onClose : undefined} />
      <div className="pb">
        {isPc && (
          <fieldset disabled={busy}>
            <legend>Süre</legend>
            <div className="opts four">
              {DURATIONS.map((option) => <Opt key={option.label} on={minutes === option.value} onClick={() => setMinutes(option.value)}>{option.label}</Opt>)}
            </div>
          </fieldset>
        )}
        <fieldset disabled={busy}>
          <legend>Tarife</legend>
          {loading ? <Loading /> : (
            <div className="opts">
              {tariffs.map((item) => (
                <Opt key={item.id} on={String(tariffId) === String(item.id)} onClick={() => setTariffId(String(item.id))}>
                  <span>{item.name}</span>
                  <span className="num soft">{tl(item.hourlyRate)} / saat</span>
                </Opt>
              ))}
            </div>
          )}
          {!loading && !tariffs.length && <p className="err">Bu servis tipi için tarife bulunamadı.</p>}
        </fieldset>
        <label className="fld row2"><span>Başlangıç saati</span><input type="time" value={startTime} disabled={busy} onChange={(event) => setStartTime(event.target.value)} /></label>
      </div>
      <footer className="pf">
        {isPc && minutes > 0 && tariff && <div className="kv"><span>{DURATIONS.find((option) => option.value === minutes).label} için yaklaşık</span><span className="num">{tl(Number(tariff.hourlyRate) * minutes / 60)}</span></div>}
        {request && (
          <div className="two">
            <Button variant="secondary" size="lg" disabled={requestBusy} onClick={onReject}>Reddet</Button>
            <Button size="lg" loading={requestBusy} onClick={onApprove}>İsteği onayla</Button>
          </div>
        )}
        <Button size="lg" type="submit" variant={request ? 'secondary' : 'primary'} loading={busy} disabled={!tariffId}>{request ? 'Bu ayarlarla aç' : 'Masayı aç'}</Button>
        {onCampaigns && <Button variant="secondary" size="lg" disabled={busy} onClick={onCampaigns}>Kampanyayla aç</Button>}
        {onSkip && <Button variant="ghost" disabled={busy} onClick={onSkip}>Süre başlatmadan ürün ekle</Button>}
      </footer>
    </form>
  );
}
