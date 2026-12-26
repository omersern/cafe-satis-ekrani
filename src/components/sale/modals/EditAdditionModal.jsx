import { useCallback, useState } from 'react';
import useEscapeClose from '../../../hooks/useEscapeClose';
import { apiJson } from '../../../lib/api';
import { saleApi } from '../../../lib/saleApi';
import Keypad from '../Keypad';
import { Button, Head } from '../../ui/ui';

export default function EditAdditionModal({ onClose, onSelectAddition, onError, onConfirm }) {
  const [additionId, setAdditionId] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  useEscapeClose(isLoading ? undefined : onClose);

  const handleKeypadChange = useCallback((value) => {
    const normalized = value === '0' ? '' : value.replace(/^0+(?=\d)/, '');
    setAdditionId(normalized);
    setError('');
  }, []);

  const proceedReopen = useCallback(async (id) => {
    setIsLoading(true);
    try {
      const reopenResponse = await saleApi('/app/addition/reopen', {
        method: 'POST',
        body: JSON.stringify({ addition_id: parseInt(id, 10) }),
      });
      if (!reopenResponse.status) {
        setError(reopenResponse.message || 'Adisyon yeniden açılamadı.');
        return;
      }
      await window.env.addKey('addition_id', parseInt(id, 10));
      await window.env.addKey('is_edit_mode', true);
      onSelectAddition(parseInt(id, 10), true);
      onClose();
    } catch (err) {
      setError(err.message || 'Bir hata oluştu.');
    } finally {
      setIsLoading(false);
    }
  }, [onClose, onSelectAddition]);

  const handleSearch = useCallback(async () => {
    if (!additionId) {
      setError('Adisyon numarası girin.');
      return;
    }
    setIsLoading(true);
    setError('');
    try {
      const { data: detailResponse } = await apiJson('/app/addition/detail', {
        method: 'POST',
        body: JSON.stringify({ addition_id: parseInt(additionId, 10), include_closed: true }),
        freshToken: true,
      });

      if (!detailResponse?.status) {
        setError('Bu numarada adisyon bulunamadı.');
        return;
      }

      if (!detailResponse.data?.is_closed) {
        setError('Adisyon zaten açık. Yalnızca kapalı adisyonlar düzenlenir.');
        return;
      }

      onConfirm?.({
        title: `Adisyon ${additionId} yeniden açılsın mı?`,
        message: 'Düzenleme modunda açılır. İsterseniz eski haline döndürebilirsiniz.',
        tone: 'primary',
        confirmLabel: 'Yeniden aç',
        onConfirm: () => proceedReopen(additionId),
      });
    } catch {
      setError('İşlem başarısız. Tekrar deneyin.');
    } finally {
      setIsLoading(false);
    }
  }, [additionId, onConfirm, proceedReopen]);

  const canSubmit = !isLoading && Boolean(additionId);

  return (
    <>
      <Head title="Kapalı adisyonu düzenle" sub="Yeniden açar, ürün ekleyip çıkarabilirsiniz" back={onClose} />
      <div className="pb">
        <div className="due"><b className="due-n num" data-type="" aria-live="polite">{additionId || '0'}</b><small>Adisyon numarası</small></div>
        <Keypad value={additionId || '0'} onValueChange={handleKeypadChange} integerOnly disabled={isLoading} onEnter={canSubmit ? handleSearch : undefined} />
      </div>
      <footer className="pf">
        {error && <div className="err" role="alert">{error}</div>}
        <Button size="lg" loading={isLoading} disabled={!canSubmit} onClick={handleSearch}>Adisyonu bul</Button>
      </footer>
    </>
  );
}
