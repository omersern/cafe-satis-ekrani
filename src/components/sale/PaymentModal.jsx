import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'motion/react';
import { Checkbox } from '@/components/arc/checkbox/checkbox';
import SegmentedControl from '@/components/arc/segmented-control/segmented-control';
import useEscapeClose from '../../hooks/useEscapeClose';
import { openCashDrawer } from '../../lib/api';
import { cloudFetch } from '../../lib/cloudClient';
import { saleApi } from '../../lib/saleApi';
import { recomputePaidFromPayments, splitRemaining } from '../../lib/splitBill';
import { loadSplitBillPlan, removeSplitBillPlan, saveSplitBillPlan } from '../../lib/splitBillStore';
import { Button, Head, Loading, Money, Opt, Step, ic, keyBelongsToTarget, low, mt, num, tl } from '../ui/ui';
import Keypad from './Keypad';
import PaidList, { methodIcon } from './PaidList';

const nameOf = (method) => method?.friendly_name || method?.name || '';
const isMethod = (method, name) => ['name', 'friendly_name'].some((key) => low(method?.[key]).trim() === name);
const isCurrentAccountMethod = (method) => isMethod(method, 'cari');
const isGiftMethod = (method) => Number(method?.id) === 4 || low(nameOf(method)).includes('ikram');
const round = (value) => Math.round(value * 100) / 100;

async function additionHasCustomer(additionId) {
  const { data } = await cloudFetch('/app/addition/customer/list', {
    method: 'POST',
    body: JSON.stringify({ addition_id: additionId }),
  });
  // Müşterisi olmayan adisyonda data boş dizi gelir; hiç yoksa yetki veya sunucu hatasıdır.
  if (!Array.isArray(data?.data)) {
    throw new Error(data?.message || 'Müşteri kontrolü yapılamadı.');
  }
  return data.data.length > 0;
}

async function readComplimentaryTypes() {
  const raw = await window.env.getKey('complimentaryTypes');
  if (typeof raw !== 'string') return Array.isArray(raw) ? raw : [];
  try { return JSON.parse(raw); } catch { return []; }
}

/** 1234.5 yazılırken "1.234,5" görünür. */
function typedText(value) {
  const [whole, cents] = String(value).split('.');
  return `₺${Number(whole || 0).toLocaleString('tr-TR')}${cents == null ? '' : `,${cents}`}`;
}

export default function PaymentModal({
  additionId,
  title,
  cartTotals,
  history = [],
  products = [],
  initialMethodId = null,
  onClose,
  onCustomer,
  paymentMethods,
  onPaymentSuccess,
  onError,
  onNotice,
  onConfirm,
  onBusyChange,
  // Cihazda ödeme alma kapalıyken: yalnızca Cari'ye yazılabilir.
  currentAccountOnly = false,
}) {
  const visibleMethods = currentAccountOnly ? paymentMethods.filter(isCurrentAccountMethod) : paymentMethods;
  const defaultMethodId = (visibleMethods.find((method) => isMethod(method, 'nakit')) || visibleMethods[0])?.id ?? null;
  const { remaining } = cartTotals;

  const [mode, setMode] = useState('typed'); // typed | items | split
  const [methodId, setMethodId] = useState(initialMethodId ?? defaultMethodId);
  const [typed, setTyped] = useState(null); // null: kalan tutar ya da kesri
  const [fraction, setFraction] = useState(1);
  const [picked, setPicked] = useState({}); // satır -> adet
  const [shareIndex, setShareIndex] = useState(null);
  const [splitPlan, setSplitPlan] = useState(null);
  const [payable, setPayable] = useState([]);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isPaying, setIsPaying] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [giftTypes, setGiftTypes] = useState([]);
  const [giftType, setGiftType] = useState(null);
  const [giftNote, setGiftNote] = useState('');
  const busy = isPaying || isRefreshing;
  useEscapeClose(onClose, !busy);

  const method = visibleMethods.find((item) => Number(item.id) === Number(methodId)) || null;
  const isGift = isGiftMethod(method);
  const pickedList = payable.filter((item) => picked[item.id] > 0).map((item) => ({ id: item.id, amount: Math.min(picked[item.id], item.amount) }));
  const pickedTotal = round(pickedList.reduce((sum, item) => sum + parseFloat(payable.find((row) => row.id === item.id).product_price) * item.amount, 0));
  const openShares = splitPlan ? splitPlan.shares.map((share, index) => [share, index]).filter(([, index]) => !splitPlan.paid[index]) : [];
  const paidShareCount = splitPlan ? splitPlan.shares.length - openShares.length : 0;
  const activeShare = openShares.find(([, index]) => index === shareIndex) || openShares[0] || null;
  const amount = round({
    items: pickedTotal,
    split: Math.min(activeShare?.[0] ?? 0, remaining),
    typed: typed === null ? remaining / (fraction || 1) : num(typed),
  }[mode]);

  const refreshPaymentData = useCallback(async () => {
    try {
      const body = JSON.stringify({ addition_id: additionId });
      const [productsResponse, paymentsResponse] = await Promise.all([
        saleApi('/app/addition/payments/products/get', { method: 'POST', body, skipLoading: true }),
        saleApi('/app/addition/payments/get', { method: 'POST', body, skipLoading: true }),
      ]);
      setPayable(productsResponse.data?.filtered?.filter((item) => item.amount > 0) || []);
      setPayments(paymentsResponse.data || []);
      return paymentsResponse.data || [];
    } catch (err) {
      setError(err.message || 'Ödeme bilgileri alınamadı.');
      return null;
    } finally {
      setLoading(false);
    }
  }, [additionId]);

  // Açılış: ödemeler, ürünler ve yarım kalmış hesap bölme planı
  useEffect(() => {
    let active = true;
    (async () => {
      const [list, stored] = await Promise.all([refreshPaymentData(), loadSplitBillPlan(additionId)]);
      if (!active || !stored || !list) return;
      const paid = recomputePaidFromPayments(stored.shares, list, stored.baselinePaymentCount ?? 0);
      if (!paid.includes(true)) return;
      setSplitPlan({ ...stored, paid });
      setMode('split');
    })();
    readComplimentaryTypes().then((types) => {
      if (!active) return;
      setGiftTypes(types);
      setGiftType(types[0]?.id ?? null);
    }).catch(() => {});
    return () => { active = false; };
  }, [additionId, refreshPaymentData]);

  useEffect(() => { onBusyChange?.(busy); }, [busy, onBusyChange]);
  useEffect(() => () => onBusyChange?.(false), [onBusyChange]);
  useEffect(() => { if (splitPlan) saveSplitBillPlan(additionId, splitPlan); }, [additionId, splitPlan]);

  // Kalan tutar değiştiyse (ürün eklendi, başka ödeme alındı) ödenmemiş paylar yeniden bölünür.
  const openTotal = round(openShares.reduce((sum, [share]) => sum + share, 0));
  useEffect(() => {
    if (busy || loading || !splitPlan || remaining <= 0 || Math.abs(openTotal - remaining) < 0.011) return;
    setSplitPlan((plan) => splitRemaining(plan, remaining, Math.max(1, openShares.length), payments.length));
  }, [busy, loading, splitPlan, remaining, openTotal, openShares.length, payments.length]);

  const dropSplitPlan = () => {
    setSplitPlan(null);
    setShareIndex(null);
    removeSplitBillPlan(additionId);
  };

  const changeMode = (next) => {
    setError('');
    if (next === 'split' && !splitPlan) setSplitPlan(splitRemaining(null, remaining, 2, payments.length));
    if (next !== 'split' && splitPlan && !paidShareCount) dropSplitPlan();
    if (next === 'typed') fill(1);
    setMode(next);
  };
  const fill = (part) => { setTyped(null); setFraction(part); setError(''); };
  const type = (value) => {
    const over = num(value) > remaining;
    if (mode !== 'typed') changeMode('typed');
    setTyped(over ? String(remaining) : value);
    setFraction(0);
    setError(over ? `En fazla kalan tutar yazılabilir: ${tl(remaining)}` : '');
  };
  const pickMethod = (next) => {
    setMethodId(next.id);
    setError('');
    if (isGiftMethod(next) && mode !== 'items') changeMode('items');
  };
  const pickItem = (item, count) => { setPicked((current) => ({ ...current, [item.id]: count })); setError(''); };

  const send = () => {
    if (isGift) {
      return saleApi('/app/addition/payments/complimentary/products', {
        method: 'POST',
        body: JSON.stringify({
          addition_id: additionId,
          selected_products: pickedList,
          complimentary_type_id: String(giftType),
          complimentary_note: giftNote.trim(),
        }),
        skipLoading: true,
      });
    }
    if (mode === 'items') {
      return saleApi('/app/addition/payments/products/pay', {
        method: 'POST',
        body: JSON.stringify({ addition_id: additionId, payment_type: methodId, selected_products: pickedList }),
        skipLoading: true,
      });
    }
    return saleApi('/app/addition/payments/add', {
      method: 'POST',
      body: JSON.stringify({ addition_id: additionId, payment_type: methodId, amount }),
      skipLoading: true,
    });
  };

  const payLock = useRef(false);
  const handlePay = async () => {
    if (payLock.current || busy) return;
    if (currentAccountOnly && !method) { setError('Bu cihazda ödeme alma kapalı ve Cari ödeme yöntemi tanımlı değil.'); return; }
    if (!method) { setError('Ödeme yöntemi seçin.'); return; }
    if (isGift && mode !== 'items') { setError('Tutar bazlı ikram alınamaz, ürün seçerek ilerleyin.'); return; }
    if (!(amount > 0)) { setError(mode === 'items' ? 'Önce ürün seçin.' : 'Tutarı yazın.'); return; }
    if (isGift && giftType == null) { setError('İkram tipini seçin.'); return; }
    if (isGift && !giftNote.trim()) { setError('İkram notunu yazın.'); return; }

    payLock.current = true;
    setIsPaying(true);
    setError('');
    try {
      if (isCurrentAccountMethod(method) && !await additionHasCustomer(additionId)) {
        setError('customer');
        return;
      }
      const response = await send();
      if (!isGift && Number(methodId) === 2) openCashDrawer().catch(console.error);
      if (response.print_warning) onError(response.print_warning);
      if (response.close === 1) {
        await onPaymentSuccess(true);
        return;
      }
      if (mode === 'split' && activeShare) {
        const [, index] = activeShare;
        setSplitPlan((plan) => ({ ...plan, paid: plan.paid.map((paid, i) => paid || i === index) }));
        setShareIndex(null);
      }
      setPicked({});
      setGiftNote('');
      setTyped(null);
      setFraction(1);
      onNotice(isGift ? `${tl(amount)} ikram edildi` : `${tl(amount)} alındı`);
      await refreshPaymentData();
      await onPaymentSuccess(false);
    } catch (err) {
      setError(err.message || 'Ödeme alınamadı.');
    } finally {
      payLock.current = false;
      setIsPaying(false);
    }
  };

  const handleRemovePayment = (payment, name) => onConfirm({
    title: 'Ödeme kaldırılsın mı?',
    message: `${name}, ${tl(payment.amount)} adisyondan kaldırılır.`,
    confirmLabel: 'Ödemeyi kaldır',
    onConfirm: async () => {
      setIsRefreshing(true);
      setError('');
      try {
        await saleApi('/app/addition/payments/delete', {
          method: 'POST',
          body: JSON.stringify({ payment_id: payment.id, addition_id: additionId }),
          skipLoading: true,
        });
        const index = payments.findIndex((item) => item.id === payment.id);
        const list = await refreshPaymentData();
        if (list) {
          // Kişi ödemesi silindiyse o kişi yeniden "kalan" olur.
          setSplitPlan((plan) => {
            if (!plan) return null;
            const baselinePaymentCount = Math.max(0, (plan.baselinePaymentCount ?? 0) - (index < (plan.baselinePaymentCount ?? 0) ? 1 : 0));
            return { ...plan, baselinePaymentCount, paid: recomputePaidFromPayments(plan.shares, list, baselinePaymentCount) };
          });
        }
        await onPaymentSuccess(false);
      } catch (err) {
        setError(err.message || 'Ödeme kaldırılamadı.');
      } finally {
        setIsRefreshing(false);
      }
    },
  });

  // Enter ödemeyi alır, Boşluk kalan tutarı yazar. Rakamlar Keypad'de.
  const keys = useRef({});
  keys.current = { pay: remaining > 0 ? handlePay : undefined, fillRemaining: () => { if (mode !== 'items' || !pickedList.length) { changeMode('typed'); fill(1); } }, busy };
  useEffect(() => {
    const onKey = (event) => {
      if (event.key !== 'Enter' && event.code !== 'Space') return;
      if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented || keyBelongsToTarget(event)) return;
      if (document.querySelector('dialog[open],[role=menu],.npop')) return;
      event.preventDefault();
      const now = keys.current;
      if (event.repeat || now.busy) return;
      if (event.key === 'Enter') now.pay?.();
      else now.fillRemaining();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const appElement = useMemo(() => document.querySelector('.app'), []);
  const paidList = payments.length > 0 && (
    <PaidList
      payments={payments}
      history={history}
      products={products}
      disabled={busy}
      canRemove={(payment) => !currentAccountOnly || Number(payment.payment_type) === Number(defaultMethodId)}
      onRemove={handleRemovePayment}
    />
  );
  const beside = paidList && appElement && createPortal(
    <motion.div className="paidx" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} transition={mt.spring.smooth}>{paidList}</motion.div>,
    appElement,
  );

  if (remaining <= 0 && !isPaying) {
    return (
      <>
        <Head title="Ödemeler" sub={title} back={onClose} />
        <div className="pb">
          <div className="due"><b className="due-n num"><Money v={0} /></b><small>Kalan yok</small></div>
          {loading && <Loading />}
          {paidList && <div className="paid-m">{paidList}</div>}
          {error && <div className="err" role="alert">{error}</div>}
          {!loading && !payments.length && <p className="soft pad">Ödenecek tutar yok. Önce ürün ekleyin.</p>}
        </div>
        {beside}
      </>
    );
  }

  const typing = mode === 'typed' && typed !== null;
  const text = typing ? typedText(typed) : tl(amount);

  return (
    <>
      <Head title="Ödeme" sub={title} back={busy ? () => {} : onClose} />
      <div className="pb pay">
        <div className="due">
          <b className="due-n num" data-len={text.length > 12 ? 'l' : text.length > 9 ? 'm' : undefined} data-type={typing || undefined} aria-live="polite">
            {typing ? text : <Money v={amount} />}
          </b>
          <small>{amount === remaining ? 'Kalanın tamamı' : `Kalan ${tl(remaining)}`}</small>
        </div>
        {currentAccountOnly && <p className="soft">Bu cihazda ödeme alma kapalı. Yalnızca Cari&apos;ye yazabilirsiniz.</p>}
        <div className="opts meth" role="group" aria-label="Ödeme yöntemi">
          {visibleMethods.map((item) => {
            const Icon = methodIcon(nameOf(item));
            return (
              <Opt key={item.id} on={method === item} disabled={busy} onClick={() => pickMethod(item)}>
                <Icon {...ic} /><span>{nameOf(item)}</span>
              </Opt>
            );
          })}
        </div>
        <SegmentedControl
          fullWidth
          label="Ödeme şekli"
          value={mode}
          onValueChange={changeMode}
          options={[{ value: 'typed', label: 'Tutar' }, { value: 'items', label: 'Ürün seç' }, { value: 'split', label: 'Hesabı böl' }]}
        />
        <div className="kp" hidden={mode !== 'typed'}>
          <Keypad
            value={typed ?? String(amount)}
            onValueChange={type}
            disabled={busy}
            keyboard={mode !== 'items' || !pickedList.length}
            fraction={fraction}
            onFraction={fill}
          />
        </div>
        {mode === 'items' && (
          <div className="picks">
            {loading && <Loading />}
            {!loading && !payable.length && <p className="soft pad">Ödenecek ürün bulunmuyor.</p>}
            {payable.map((item) => {
              const max = Number(item.amount);
              const count = picked[item.id] || 0;
              return (
                <div key={item.id}>
                  <Checkbox
                    label={[item.name, item.variant_display, max > 1 && `${max} adet`].filter(Boolean).join(', ')}
                    checked={count > 0}
                    disabled={busy}
                    onCheckedChange={(checked) => pickItem(item, checked ? max : 0)}
                  />
                  {count > 0 && max > 1
                    ? <Step n={count} max={max} name={item.name} disabled={busy} set={(next) => pickItem(item, next)} />
                    : <span className="num">{tl(item.product_price * max)}</span>}
                </div>
              );
            })}
          </div>
        )}
        {isGift && mode === 'items' && (
          <div className="gift">
            <div className="wrap" role="group" aria-label="İkram tipi">
              {giftTypes.map((item) => (
                <button key={item.id} type="button" className="pill" title={item.description || undefined} aria-pressed={giftType === item.id} onClick={() => { setGiftType(item.id); setError(''); }}>{item.name}</button>
              ))}
            </div>
            <label className="fld">
              İkram notu
              <textarea rows={2} maxLength={500} value={giftNote} placeholder="Neden ikram edildi" onChange={(event) => { setGiftNote(event.target.value); setError(''); }} />
            </label>
          </div>
        )}
        {mode === 'split' && splitPlan && (
          <div className="splt">
            <div className="kv mid">
              <span>{paidShareCount ? 'Kalan kişi' : 'Kaç kişi'}{paidShareCount > 0 && <small>{paidShareCount} kişi ödedi</small>}</span>
              <Step
                n={Math.max(1, openShares.length)}
                min={paidShareCount ? 1 : 2}
                max={99 - paidShareCount}
                name="Kişi"
                disabled={busy}
                set={(people) => { setSplitPlan((plan) => splitRemaining(plan, remaining, people, payments.length)); setShareIndex(null); }}
              />
            </div>
            <div className="wrap shares" role="group" aria-label="Hangi kişi ödüyor?">
              {splitPlan.shares.map((share, index) => (
                <button key={index} type="button" className="pill" disabled={splitPlan.paid[index] || busy} aria-pressed={activeShare?.[1] === index} onClick={() => setShareIndex(index)}>
                  <span>{index + 1}. kişi</span><span className="num soft">{splitPlan.paid[index] ? 'ödedi' : tl(share)}</span>
                </button>
              ))}
            </div>
            {paidShareCount > 0 && <Button variant="ghost" size="sm" disabled={busy} onClick={() => { dropSplitPlan(); setMode('typed'); fill(1); }}>Bölmeyi bırak</Button>}
          </div>
        )}
        {paidList && <div className="paid-m">{paidList}</div>}
      </div>
      <footer className="pf">
        {error && (
          <div className="err" role="alert">
            {error === 'customer'
              ? <><span>Cari ödeme için müşteri gerekli.</span><Button variant="secondary" size="sm" onClick={() => onCustomer(methodId)}>Müşteri seç</Button></>
              : error}
          </div>
        )}
        <Button size="lg" loading={isPaying} disabled={isRefreshing} onClick={handlePay}>
          {amount > 0 ? `${tl(amount)} ${isGift ? 'ikram et' : 'al'}` : 'Ödeme al'}
        </Button>
      </footer>
      {beside}
    </>
  );
}
