import { useCallback, useState } from 'react';
import useEscapeClose from '../../../hooks/useEscapeClose';
import { saleApi } from '../../../lib/saleApi';
import Keypad from '../Keypad';
import { Button, Head, tl } from '../../ui/ui';

export default function PriceChangeModal({
  product, additionId, onClose, onUpdated, onError,
}) {
  const [newPrice, setNewPrice] = useState(String(product.product_price));
  const [loading, setLoading] = useState(false);
  useEscapeClose(loading ? undefined : onClose);

  const handleSubmit = useCallback(async () => {
    if (loading || parseFloat(newPrice) < 0) return;
    setLoading(true);
    try {
      await saleApi('/app/addition/product/change', {
        method: 'POST',
        body: JSON.stringify({
          type: 'price',
          addition_id: additionId,
          product_id: product.id,
          price: parseFloat(newPrice) || 0,
        }),
      });
      onUpdated(additionId);
      onClose();
    } catch (error) {
      onError?.(error.message);
    } finally {
      setLoading(false);
    }
  }, [additionId, loading, newPrice, onClose, onError, onUpdated, product.id]);

  return (
    <>
      <Head title="Fiyat değiştir" sub={`${product.name}, şu an ${tl(product.product_price)}`} back={onClose} />
      <div className="pb">
        <div className="due"><b className="due-n num" data-type="" aria-live="polite">{tl(newPrice)}</b></div>
        <Keypad value={newPrice} onValueChange={setNewPrice} disabled={loading} onEnter={handleSubmit} />
      </div>
      <footer className="pf"><Button size="lg" loading={loading} onClick={handleSubmit}>Fiyatı değiştir</Button></footer>
    </>
  );
}
