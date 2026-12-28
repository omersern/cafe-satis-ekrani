import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight, ChefHat, Clock, History, MoreHorizontal, Percent, Play, Plus, Printer, RotateCcw, Tag, Ticket, Trash2, UserPlus, UserRound,
} from 'lucide-react';
import { formatDiscountLabel } from '../../lib/additionDiscount';
import { cloudFetch } from '../../lib/cloudClient';
import { elapsedSeconds, hms, remainingSeconds } from '../../lib/sessionTime';
import { Button, Drop, Head, Money, mt, sm, tl } from '../ui/ui';
import CartItem from './CartItem';
import { customerLabel } from './modals/AddCustomerModal';

const DOUBLE_TAP_MS = 500;
const CONFIRM_MS = 3000;
const EXTEND_MINUTES = [15, 30, 60];

export function SessionSection({ counter, session, isPc, manageLabel, onManage, onExtend, onCampaigns }) {
  const [, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const timer = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, []);

  const left = remainingSeconds(counter);
  const state = counter.pausedAt ? 'paused' : left == null ? 'open' : left <= 0 ? 'over' : left <= 600 ? 'low' : 'run';
  const caption = { paused: 'duraklatıldı', open: 'sınırsız', over: 'süre doldu', low: 'kaldı', run: 'kaldı' }[state];
  const extend = async (options) => {
    setBusy(true);
    await onExtend(options);
    setBusy(false);
  };

  return (
    <section className="sess" data-s={state}>
      <div>
        <span className="sess-t">{left < 0 && '+'}{hms(left ?? elapsedSeconds(counter))}</span>
        <small>{caption}</small>
        <i className="grow" />
        {manageLabel && <button type="button" className="pill" aria-label={manageLabel} onClick={onManage}><Clock {...sm} />Oturum</button>}
      </div>
      {session?.durationMinutes != null && !counter.campaign && (
        <div className="ext" role="group" aria-label="Süre ekle">
          {EXTEND_MINUTES.map((minutes) => (
            <button key={minutes} type="button" disabled={busy} aria-label={`${minutes} dakika ekle`} onClick={() => extend({ additionalMinutes: minutes })}>+{minutes} dk</button>
          ))}
          {isPc && <button type="button" disabled={busy} onClick={() => extend({ unlimited: true })}>Sınırsız</button>}
        </div>
      )}
      {onCampaigns && <button type="button" className="row add" onClick={onCampaigns}><Ticket {...sm} /><span>{counter.campaign ? 'Kampanya kartları' : 'Kampanya kartı tak'}</span></button>}
    </section>
  );
}

export default function Cart({
  cart,
  tableInfo,
  station,
  cartTotals,
  variantGroups,
  variants,
  isEditMode,
  timerActionLabel,
  onTimerAction,
  onExtend,
  onCampaigns,
  onItemAmountChange,
  onRemoveItem,
  onCancelAddition,
  deletionBlocked = false,
  onExitEditMode,
  onPriceChangeClick,
  onAmountClick,
  onCustomerClick,
  onSettingsClick,
  onDiscountClick,
  onPaymentClick,
  onKitchenSend,
  onMove,
  onOperationHistoryClick,
  onShowProducts,
  productsVisible,
  onClose,
  onPrint,
}) {
  const { addition } = cart;
  const [customers, setCustomers] = useState([]);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let active = true;
    cloudFetch('/app/addition/customer/list', { method: 'POST', body: JSON.stringify({ addition_id: addition.id }) })
      .then(({ data }) => { if (active) setCustomers(Array.isArray(data?.data) ? data.data : []); })
      .catch(() => {});
    return () => { active = false; };
  }, [addition.id]);

  // Üç noktaya iki kez basınca düğme kırmızı silme onayına döner; basılmazsa eski haline gelir
  const [menu, setMenu] = useState(false);
  const [asking, setAsking] = useState(0); // onayın çıktığı an
  const dots = useRef(null);
  useEffect(() => {
    if (!menu || deletionBlocked) return undefined;
    const opened = Date.now();
    // Telefonda açık menü altındaki düğmeye basmayı engeller, o yüzden basılan yere bakılır
    const again = (event) => {
      const box = dots.current?.getBoundingClientRect();
      if (!box || Date.now() - opened > DOUBLE_TAP_MS) return;
      if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) return;
      setMenu(false);
      setAsking(Date.now());
    };
    window.addEventListener('pointerdown', again, true);
    return () => window.removeEventListener('pointerdown', again, true);
  }, [menu, deletionBlocked]);
  useEffect(() => {
    if (!asking) return undefined;
    const timer = setTimeout(() => setAsking(0), CONFIRM_MS);
    return () => clearTimeout(timer);
  }, [asking]);
  const deleteLabel = isEditMode ? 'Adisyonu iptal et' : 'Adisyonu sil';

  const sendToKitchen = async () => {
    setSending(true);
    await onKitchenSend();
    setSending(false);
  };

  const session = station?.session || null;
  const counter = cart.timer || station?.timer || session;
  const title = addition.name || tableInfo?.name || (isEditMode ? 'Düzenleme' : 'Hızlı satış');
  const place = tableInfo && [tableInfo.category, title !== tableInfo.name && tableInfo.name].filter(Boolean).join(', ');
  const names = customers.map(customerLabel);
  const discountLabel = formatDiscountLabel(addition);
  const { subtotal, unroundedSubtotal, roundingDifference, discount, paid, remaining } = cartTotals;
  const rounded = Math.abs(roundingDifference) >= 0.01;

  return (
    <>
      <Head
        title={title}
        sub={[place, `Adisyon ${addition.id}`].filter(Boolean).join(', ')}
        close={onClose}
        more={(
          <button type="button" className="cus" data-has={names.length ? '' : undefined} aria-label={names.length ? `Müşteriler: ${names.join(', ')}` : undefined} onClick={onCustomerClick}>
            {names.length ? <UserRound {...sm} /> : <UserPlus {...sm} />}
            <span>{names[0] || 'Müşteri seç'}</span>
            {names.length > 1 && <b>+{names.length - 1}</b>}
          </button>
        )}
      />
      <div className="pb flush">
        {isEditMode && (
          <div className="hint edit-h">
            <span>Kapalı adisyonu düzenliyorsunuz.</span>
            <Button variant="secondary" size="sm" onClick={onExitEditMode}>Eski haline döndür</Button>
          </div>
        )}
        {counter && (
          <SessionSection
            counter={counter}
            session={session}
            isPc={station?.deviceType === 'pc'}
            manageLabel={timerActionLabel}
            onManage={onTimerAction}
            onExtend={onExtend}
            onCampaigns={onCampaigns}
          />
        )}
        {!counter && timerActionLabel && (
          <button type="button" className="row add" onClick={onTimerAction}><Play {...sm} /><span>{timerActionLabel}, süreyi başlat</span></button>
        )}
        {!counter && onCampaigns && (
          <button type="button" className="row add" onClick={onCampaigns}><Ticket {...sm} /><span>Kampanya kartı tak</span></button>
        )}
        <ul className="lines">
          <AnimatePresence initial={false}>
            {cart.products.map((product) => (
              <motion.li
                key={product.id}
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0, transition: { duration: mt.duration.exit } }}
                transition={mt.spring.smooth}
              >
                <CartItem
                  product={product}
                  variantGroups={variantGroups}
                  variants={variants}
                  onAmountChange={onItemAmountChange}
                  onAmountClick={onAmountClick}
                  onRemove={onRemoveItem}
                  onPriceChange={onPriceChangeClick}
                  locked={Boolean(cart.timer) && Number(product.id) === Number(cart.timer.timeLineId)}
                />
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
        <button type="button" className="row add" data-m={productsVisible || undefined} onClick={onShowProducts}><Plus {...sm} /><span>Ürün ekle</span></button>
        {productsVisible && !cart.products.length && <p className="soft pad">Ürüne dokunun, buraya eklenir.</p>}
      </div>
      <footer className="pf">
        <div className="tools">
          {!isEditMode && (
            <>
              {onDiscountClick && <button type="button" onClick={onDiscountClick}><Percent {...sm} />İndirim</button>}
              {onMove && <button type="button" onClick={onMove}><ArrowRight {...sm} />Taşı</button>}
              <button type="button" onClick={onPrint}><Printer {...sm} />Yazdır</button>
            </>
          )}
          {asking && !deletionBlocked ? (
            <button
              type="button"
              className="sq sure"
              aria-label={deleteLabel}
              title={deleteLabel}
              // İkinci dokunuşun devamı ya da üçüncü bir dokunuş onay sayılmaz
              onClick={() => { if (Date.now() - asking > DOUBLE_TAP_MS) { setAsking(0); onCancelAddition(); } }}
            >
              <Trash2 {...sm} />
            </button>
          ) : <Drop
            side="top"
            open={menu}
            onOpenChange={setMenu}
            trigger={<button ref={dots} type="button" className="sq" aria-label="Diğer işlemler"><MoreHorizontal {...sm} /></button>}
            items={[
              ...(isEditMode ? [['Eski haline döndür', RotateCcw, onExitEditMode]] : [
                ['Adisyona ad ver', Tag, onSettingsClick],
                ['İşlem geçmişi', History, onOperationHistoryClick],
              ]),
              null,
              [deleteLabel, Trash2, onCancelAddition, {
                red: true, off: deletionBlocked, sub: deletionBlocked ? 'Önce açık oturumu kapatın' : null,
              }],
            ]}
          />}
        </div>
        {(discount > 0 || paid > 0 || rounded) && <div className="kv"><span>Ara toplam</span><span className="num">{tl(subtotal)}</span></div>}
        {rounded && <div className="kv"><span>Yuvarlama, {tl(unroundedSubtotal)} yerine</span><span className="num">{roundingDifference > 0 ? '+' : '−'}{tl(Math.abs(roundingDifference))}</span></div>}
        {discount > 0 && <div className="kv"><span>İndirim{addition.discount_type === 'percent' && discountLabel ? `, ${discountLabel}` : ''}</span><span className="num">−{tl(discount)}</span></div>}
        {paid > 0 && <div className="kv"><span>Alınan ödeme</span><span className="num">−{tl(paid)}</span></div>}
        <div className="sum"><span>{paid > 0 ? 'Kalan' : 'Toplam'}</span><Money v={remaining} className="big" /></div>
        <div className="two">
          {tableInfo && cart.products.length > 0 && <Button variant="secondary" size="lg" loading={sending} onClick={sendToKitchen}><ChefHat {...sm} />Mutfağa gönder</Button>}
          <Button size="lg" onClick={onPaymentClick}>{remaining > 0 ? 'Ödeme al' : cart.timer?.campaign ? 'Masayı kapat' : paid > 0 ? 'Ödemeleri yönet' : 'Ödeme al'}</Button>
        </div>
      </footer>
    </>
  );
}
