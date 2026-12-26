import { useCallback, useEffect, useMemo, useState } from 'react';
import SegmentedControl from '@/components/arc/segmented-control/segmented-control';
import useEscapeClose from '../../../hooks/useEscapeClose';
import { saleApi } from '../../../lib/saleApi';
import {
  computeCartTotals,
  computeMaxDiscountAmount,
  formatDiscountLabel,
  getMaxAdditionDiscountPercent,
  validateDiscountInput,
} from '../../../lib/additionDiscount';
import Keypad from '../Keypad';
import { Button, Head, Money, Opt, tl } from '../../ui/ui';

const PRESETS = { percent: [5, 10, 15, 20], amount: [25, 50, 100, 200] };

export default function DiscountModal({
  addition,
  products,
  onClose,
  onUpdated,
  onError,
}) {
  const initialType = addition?.discount_type === 'amount' ? 'amount' : 'percent';
  const initialValue = addition?.discount_value
    ? String(addition.discount_value).replace('.', ',')
    : '';

  const [discountType, setDiscountType] = useState(initialType);
  const [value, setValue] = useState(initialValue);
  const [maxPercent, setMaxPercent] = useState(100);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  useEscapeClose(loading ? undefined : onClose);

  useEffect(() => {
    let active = true;
    getMaxAdditionDiscountPercent({ fresh: true }).then((max) => {
      if (active) setMaxPercent(max);
    });
    return () => { active = false; };
  }, []);

  const subtotal = useMemo(
    () => computeCartTotals({ products, addition, payments: [] }).subtotal,
    [products, addition],
  );

  const maxDiscountAmount = useMemo(
    () => computeMaxDiscountAmount(subtotal, maxPercent),
    [subtotal, maxPercent],
  );

  const preview = useMemo(() => {
    const normalized = value.replace(',', '.');
    const validation = validateDiscountInput(subtotal, discountType, normalized, maxPercent);
    if (!validation.ok) {
      return { ok: false, message: validation.message, discountAmount: 0, total: subtotal };
    }
    return {
      ok: true,
      discountAmount: validation.discountAmount,
      total: Math.max(0, subtotal - validation.discountAmount),
    };
  }, [value, discountType, subtotal, maxPercent]);

  const hasExistingDiscount = Boolean(addition?.discount_type && parseFloat(addition?.discount_amount) > 0);
  const typed = parseFloat(value.replace(',', '.')) || 0;
  const change = (next) => { setValue(String(next).replace('.', ',')); setError(''); };
  const changeType = (type) => { setDiscountType(type); setValue(''); setError(''); };
  const canSubmit = !loading && preview.ok && typed > 0;

  const handleSubmit = useCallback(async () => {
    const normalized = value.replace(',', '.');
    const validation = validateDiscountInput(subtotal, discountType, normalized, maxPercent);
    if (!validation.ok) {
      setError(validation.message);
      return;
    }

    setLoading(true);
    setError('');
    try {
      await saleApi('/app/addition/discount/apply', {
        method: 'POST',
        body: JSON.stringify({
          addition_id: addition.id,
          discount_type: discountType,
          discount_value: parseFloat(normalized),
        }),
      });
      onUpdated(addition.id);
      onClose();
    } catch (err) {
      onError?.(err.message);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [addition.id, discountType, maxPercent, onClose, onError, onUpdated, subtotal, value]);

  const handleClear = async () => {
    setLoading(true);
    setError('');
    try {
      await saleApi('/app/addition/discount/apply', {
        method: 'POST',
        body: JSON.stringify({
          addition_id: addition.id,
          discount_type: null,
          discount_value: 0,
        }),
      });
      onUpdated(addition.id);
      onClose();
    } catch (err) {
      onError?.(err.message);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const message = error || (typed > 0 && !preview.ok ? preview.message : '');

  return (
    <>
      <Head title="İndirim" sub={`Ara toplam ${tl(subtotal)}, en fazla yüzde ${maxPercent}`} back={onClose} />
      <div className="pb pay">
        <div className="due">
          <b className="due-n num" data-type="" aria-live="polite">{discountType === 'percent' ? `%${value || 0}` : `₺${value || 0}`}</b>
          <small>{preview.ok && typed > 0 ? `${tl(preview.discountAmount)} indirim, en fazla ${tl(maxDiscountAmount)}` : `En fazla ${tl(maxDiscountAmount)} indirim yapılabilir`}</small>
        </div>
        <SegmentedControl
          fullWidth
          label="İndirim türü"
          value={discountType}
          onValueChange={changeType}
          options={[{ value: 'percent', label: 'Yüzde' }, { value: 'amount', label: 'Tutar' }]}
        />
        <div className="opts quick">
          {PRESETS[discountType].filter((amount) => validateDiscountInput(subtotal, discountType, amount, maxPercent).ok).map((amount) => (
            <Opt key={amount} on={typed === amount} disabled={loading} onClick={() => change(amount)}>{discountType === 'percent' ? `%${amount}` : `₺${amount}`}</Opt>
          ))}
        </div>
        <Keypad
          value={(value || '0').replace(',', '.')}
          onValueChange={change}
          integerOnly={discountType === 'percent'}
          disabled={loading}
          onEnter={canSubmit ? handleSubmit : undefined}
        />
      </div>
      <footer className="pf">
        {message && <div className="err" role="alert">{message}</div>}
        {hasExistingDiscount && <div className="kv"><span>Mevcut indirim</span><span>{formatDiscountLabel(addition)}</span></div>}
        <div className="sum"><span>Yeni toplam</span><Money v={preview.total} className="big" /></div>
        <div className="two">
          {hasExistingDiscount && <Button variant="secondary" size="lg" disabled={loading} onClick={handleClear}>Kaldır</Button>}
          <Button size="lg" loading={loading} disabled={!canSubmit} onClick={handleSubmit}>İndirimi uygula</Button>
        </div>
      </footer>
    </>
  );
}
