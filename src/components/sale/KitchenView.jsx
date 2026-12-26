import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Clock, MoreHorizontal, X } from 'lucide-react';
import { saleApi } from '../../lib/saleApi';
import { Button, Chips, Drop, Loading, ic, mob, mt } from '../ui/ui';

// [durum, sütun başlığı, buraya geçiren düğme]
const COLUMNS = [
  ['pending', 'Yeni sipariş'],
  ['preparing', 'Hazırlanıyor', 'Hazırlamaya başla'],
  ['ready', 'Hazır', 'Hazır'],
  ['served', 'Teslim edildi', 'Teslim edildi'],
];
const ACTIONS = Object.fromEntries(COLUMNS.map(([status, , action]) => [status, action]));

const VALID_TRANSITIONS = {
  pending: ['preparing', 'ready', 'served'],
  preparing: ['ready', 'served'],
  ready: ['served'],
  served: [],
};
const CANCELLABLE = ['pending', 'preparing'];
const LATE_MINUTES = 15;

export default function KitchenView({ onStatusChange, onError, onConfirm }) {
  const [kitchenOrders, setKitchenOrders] = useState([]);
  const [column, setColumn] = useState('pending');
  const [isLoading, setIsLoading] = useState(true);
  const [busyKey, setBusyKey] = useState(null);
  const [now, setNow] = useState(Date.now);
  const boardRef = useRef(null);
  const scrollTimer = useRef(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(timer);
  }, []);

  const loadKitchenOrders = useCallback(async (initial = false) => {
    try {
      if (initial) setIsLoading(true);
      const response = await saleApi('/app/kitchen/orders', { method: 'GET' });
      setKitchenOrders(response.data || []);
    } catch {
      if (initial) setKitchenOrders([]);
    } finally {
      if (initial) setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadKitchenOrders(true);
    const refresh = () => loadKitchenOrders(false);
    window.addEventListener('wpos:kitchen-refresh', refresh);
    return () => window.removeEventListener('wpos:kitchen-refresh', refresh);
  }, [loadKitchenOrders]);

  const handleBulkStatusChange = async (orderIds, newStatus) => {
    try {
      for (const orderId of orderIds) {
        await saleApi('/app/kitchen/status', {
          method: 'POST',
          body: JSON.stringify({ order_id: orderId, status: newStatus }),
        });
      }
      await loadKitchenOrders(false);
      onStatusChange?.();
    } catch (error) {
      onError?.(error.message);
    }
  };

  const handleCancelOrder = (orderIds) => {
    onConfirm?.({
      title: 'Sipariş iptal edilsin mi?',
      message: 'Sipariş mutfak listesinden kaldırılır.',
      confirmLabel: 'Siparişi iptal et',
      onConfirm: () => handleBulkStatusChange(orderIds, 'cancelled'),
    });
  };

  const change = async (key, ids, status) => {
    if (busyKey) return;
    setBusyKey(key);
    await handleBulkStatusChange(ids, status);
    setBusyKey(null);
  };

  const countOf = (status) => kitchenOrders.filter((order) => order.status === status).length;

  // Telefonda sütunlar yan yana kayar, üstteki seçim onu izler
  const showColumn = (status) => {
    setColumn(status);
    const board = boardRef.current;
    board.scrollTo({ left: COLUMNS.findIndex(([key]) => key === status) * board.clientWidth, behavior: 'smooth' });
  };
  const handleScroll = (event) => {
    const board = event.currentTarget;
    clearTimeout(scrollTimer.current);
    scrollTimer.current = setTimeout(() => {
      const next = COLUMNS[Math.round(board.scrollLeft / board.clientWidth)];
      if (mob() && next) setColumn(next[0]);
    }, 90);
  };

  if (isLoading) return <Loading>Siparişler yükleniyor</Loading>;

  return (
    <>
      <div className="kt">
        <Chips label="Sipariş durumu" value={column} onChange={showColumn} items={COLUMNS.map(([key, label]) => [key, <>{label} <em className="num">{countOf(key)}</em></>])} />
      </div>
      <div className="board" ref={boardRef} onScroll={handleScroll}>
        {COLUMNS.map(([status, label]) => {
          const orders = kitchenOrders.filter((order) => order.status === status)
            .sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
          return (
            <section key={status} className="col" aria-label={label}>
              <header><h2>{label}</h2><span className="num">{orders.length}</span></header>
              <div className="col-b">
                <AnimatePresence initial={false} mode="popLayout">
                  {orders.map((order) => {
                    const items = order.items || [];
                    const ids = items.map((item) => item.id);
                    const key = `${order.id}-${ids[0]}`;
                    const minutes = Math.floor((now - new Date(order.created_at)) / 60000);
                    const [next, ...others] = VALID_TRANSITIONS[status];
                    const menu = [
                      ...others.map((target) => [ACTIONS[target], Check, () => change(key, ids, target)]),
                      ...(CANCELLABLE.includes(status) ? [null, ['Siparişi iptal et', X, () => handleCancelOrder(ids), { red: true }]] : []),
                    ];
                    return (
                      <motion.article
                        key={key}
                        layout="position"
                        className="tick"
                        data-late={(status !== 'served' && minutes >= LATE_MINUTES) || undefined}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, transition: { duration: mt.duration.exit } }}
                        transition={mt.spring.smooth}
                      >
                        <header>
                          <b>{order.order_method === 'quick' ? 'Hızlı satış' : order.table_name}</b>
                          <small>{order.id}</small>
                          <i className="grow" />
                          <span className="num" title={new Date(order.created_at).toLocaleString('tr-TR')}>
                            <Clock size={15} strokeWidth={1.75} aria-hidden />
                            {minutes < 1 ? 'Şimdi' : minutes < 60 ? `${minutes} dk` : new Date(order.created_at).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </header>
                        <ul>
                          {items.map((item) => (
                            <li key={item.id}>
                              <b className="num">{item.quantity}</b>
                              <span>
                                {item.product_name}
                                {item.variations?.length > 0 && <small>{item.variations.join(', ')}</small>}
                                {item.note && <em>{item.note}</em>}
                              </span>
                            </li>
                          ))}
                        </ul>
                        {next && (
                          <footer>
                            {menu.length > 0 && <Drop align="start" trigger={<Button variant="ghost" iconOnly aria-label="Diğer işlemler"><MoreHorizontal {...ic} /></Button>} items={menu} />}
                            <Button variant={status === 'pending' ? 'primary' : 'secondary'} loading={busyKey === key} onClick={() => change(key, ids, next)}>{ACTIONS[next]}</Button>
                          </footer>
                        )}
                      </motion.article>
                    );
                  })}
                </AnimatePresence>
                {!orders.length && <p className="soft none">{status === 'served' ? 'Son 1 saatte teslim edilen yok' : 'Sipariş yok'}</p>}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
}
