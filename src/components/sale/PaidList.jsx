import { AnimatePresence, motion } from 'motion/react';
import { Banknote, BookUser, CreditCard, Gift, Trash2 } from 'lucide-react';
import { Money, ic, low, mt, tl } from '../ui/ui';

/** Yöntem adından ikon; adlar sunucudan gelir. */
export function methodIcon(name) {
  const text = low(name);
  if (text.includes('ikram')) return Gift;
  if (text.includes('cari')) return BookUser;
  return /kart|pos|kredi|banka|havale|eft|multinet|sodexo|ticket|setcard/.test(text) ? CreditCard : Banknote;
}

/** Ödeme satırında ürün yok; hangi ürünün ödendiği işlem geçmişindeki kayıttan bulunur. */
function paidProducts(payment, history, products) {
  const log = history.find((item) => item.action === 'payment_add' && Number(item.details?.payment_id) === Number(payment.id));
  return (log?.details?.selected_products || []).map((picked) => {
    const line = products.find((product) => Number(product.id) === Number(picked.id));
    return { id: picked.id, amount: Number(picked.amount), name: picked.name || line?.name || 'Silinen ürün', price: line?.product_price };
  });
}

export default function PaidList({ payments, history, products, canRemove, disabled, onRemove }) {
  const total = payments.reduce((sum, payment) => sum + parseFloat(payment.amount), 0);
  return (
    <section className="paid" aria-label="Alınan ödemeler">
      <header><h3>Alınan ödemeler</h3><Money v={total} className="num" /></header>
      <ul>
        <AnimatePresence initial={false}>
          {payments.map((payment) => {
            const name = payment.payment_name || payment.payment_friendly_name || 'Ödeme';
            const Icon = methodIcon(name);
            const items = paidProducts(payment, history, products);
            const note = items.length && payment.note === 'Seçili ürün ödemesi' ? null : payment.note;
            return (
              <motion.li
                key={payment.id}
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0, transition: { duration: mt.duration.exit } }}
                transition={mt.spring.smooth}
              >
                <div className="pdr">
                  <Icon {...ic} />
                  <div>
                    <p><b>{name}</b><b className="num">{tl(payment.amount)}</b></p>
                    {items.map((item) => (
                      <p key={item.id}><span>{item.amount > 1 && `${item.amount} `}{item.name}</span>{item.price != null && <span className="num">{tl(item.price * item.amount)}</span>}</p>
                    ))}
                    {note && <p><span>{note}</span></p>}
                    <small title={payment.date}>{[payment.time?.slice(0, 5), payment.user_display || payment.user_initials].filter(Boolean).join(', ')}</small>
                  </div>
                  {canRemove(payment) && (
                    <button type="button" className="ib" disabled={disabled} aria-label={`${name} ${tl(payment.amount)} ödemesini kaldır`} title="Ödemeyi kaldır" onClick={() => onRemove(payment, name)}>
                      <Trash2 size={18} strokeWidth={1.75} aria-hidden />
                    </button>
                  )}
                </div>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>
    </section>
  );
}
