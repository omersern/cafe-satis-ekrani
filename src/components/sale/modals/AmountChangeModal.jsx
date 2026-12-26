import { useCallback, useState } from 'react';
import useEscapeClose from '../../../hooks/useEscapeClose';
import { saleApi } from '../../../lib/saleApi';
import Keypad from '../Keypad';
import { Button, Head } from '../../ui/ui';

export default function AmountChangeModal({
  product, additionId, onClose, onUpdated, onError,
}) {
  const [newAmount, setNewAmount] = useState(String(product.amount));
  const [loading, setLoading] = useState(false);
  useEscapeClose(loading ? undefined : onClose);

  const parsedAmount = parseInt(newAmount, 10);
  const isValid = Number.isFinite(parsedAmount) && parsedAmount >= 0;
  const unchanged = isValid && parsedAmount === product.amount;
  const canSubmit = !loading && isValid && !unchanged;

  const handleSubmit = useCallback(async () => {
    if (!canSubmit) return;
    const amount = parseInt(newAmount, 10);
    setLoading(true);
    try {
      if (amount <= 0) {
        await saleApi('/app/addition/product/remove', {
          method: 'POST',
          body: JSON.stringify({ addition_id: additionId, product_id: product.id }),
        });
      } else {
        await saleApi('/app/addition/product/change', {
          method: 'POST',
          body: JSON.stringify({
            type: 'amount',
            addition_id: additionId,
            product_id: product.id,
            amount,
          }),
        });
      }
      onUpdated(additionId);
      onClose();
    } catch (error) {
      onError?.(error.message);
    } finally {
      setLoading(false);
    }
  }, [additionId, canSubmit, newAmount, onClose, onError, onUpdated, product.id]);

  return (
    <>
      <Head title="Adet değiştir" sub={product.name} back={onClose} />
      <div className="pb">
        <div className="due"><b className="due-n num" data-type="" aria-live="polite">{isValid ? parsedAmount : 0}</b>{parsedAmount === 0 && <small>0 girilirse ürün adisyondan kaldırılır</small>}</div>
        <Keypad value={newAmount} onValueChange={setNewAmount} integerOnly disabled={loading} onEnter={handleSubmit} />
      </div>
      <footer className="pf"><Button size="lg" variant={parsedAmount === 0 ? 'danger' : 'primary'} loading={loading} disabled={!canSubmit} onClick={handleSubmit}>{parsedAmount === 0 ? 'Ürünü kaldır' : 'Adedi değiştir'}</Button></footer>
    </>
  );
}
