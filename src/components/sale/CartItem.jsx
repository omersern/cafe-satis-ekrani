import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Check, Pencil, Trash2 } from 'lucide-react';
import { buildBundleDisplay, buildVariantDisplay, splitProductNoteLines } from '../../lib/additionFormat';
import { Step, buzz, ic, sm, tl } from '../ui/ui';

const SWIPE_DELETE_PX = -90;
const CONFIRM_MS = 3000;
const RAPID_TAP_MS = 400;

function bundleText(product) {
  let data = product.bundle_data;
  if (typeof data === 'string') {
    try { data = JSON.parse(data); } catch { data = null; }
  }
  return buildBundleDisplay(data) || product.bundle_display || null;
}

/** Dokunmatikte satır sola kaydırılınca silme onayı açılır. */
function Swipe({ onDelete, children }) {
  const moved = useRef(false);
  const [dragging, setDragging] = useState(false);
  if (!matchMedia('(pointer:coarse)').matches && !document.documentElement.hasAttribute('data-touch')) return children;
  return (
    <>
      <span className="swd" data-on={dragging || undefined} aria-hidden><Trash2 {...ic} />Sil</span>
      <motion.div
        className="sw-r"
        drag="x"
        dragDirectionLock
        dragSnapToOrigin
        dragConstraints={{ left: -120, right: 0 }}
        dragElastic={{ left: 0.15, right: 0 }}
        onDragStart={() => { moved.current = true; setDragging(true); }}
        onDragTransitionEnd={() => setDragging(false)}
        onDragEnd={(event, info) => {
          setTimeout(() => { moved.current = false; }, 50);
          if (info.offset.x < SWIPE_DELETE_PX) { buzz(); onDelete(); }
        }}
        onClickCapture={(event) => { if (moved.current) { event.stopPropagation(); event.preventDefault(); } }}
      >
        {children}
      </motion.div>
    </>
  );
}

export default function CartItem({ product, variantGroups, variants, onAmountChange, onAmountClick, onRemove, onPriceChange, locked = false }) {
  const amount = Number(product.amount);
  const price = parseFloat(product.product_price) || 0;
  const details = [
    buildVariantDisplay(product.selected_variants, variantGroups, variants) || product.variant_display,
    bundleText(product),
    ...splitProductNoteLines(product.note),
  ].filter(Boolean);

  // İlk dokunuş onay ister, ikincisi siler; dokunulmazsa eski haline döner
  const [asking, setAsking] = useState(false);
  const lowered = useRef(0);
  useEffect(() => {
    if (!asking) return undefined;
    const timer = setTimeout(() => setAsking(false), CONFIRM_MS);
    return () => clearTimeout(timer);
  }, [asking]);
  const change = (next) => {
    setAsking(false);
    if (next < amount) lowered.current = Date.now();
    onAmountChange(product, next);
  };
  const ask = () => {
    // Adedi hızlı hızlı azaltan parmak 1'e inince silmeye geçmesin
    if (Date.now() - lowered.current < RAPID_TAP_MS) { lowered.current = Date.now(); return; }
    setAsking(true);
  };

  if (locked) {
    return (
      <div className="ln">
        <span className="nm"><b>{product.name}</b>{details.map((line) => <small key={line}>{line}</small>)}</span>
        <span className="num">{tl(price * amount)}</span>
      </div>
    );
  }
  return (
    <Swipe onDelete={() => setAsking(true)}>
      <div className="ln it">
        <button type="button" className="nm" title="Fiyatı değiştir" aria-label={`${product.name}, ${tl(price)}, fiyatı değiştir`} onClick={() => onPriceChange(product)}>
          <b>{product.name}</b>
          {details.map((line, i) => <small key={i} title={line}>{line}</small>)}
          <small className="num prc">{tl(price)}<Pencil size={12} aria-hidden /></small>
        </button>
        <Step
          n={amount}
          max={9999}
          name={product.name}
          set={change}
          del={ask}
          onTap={() => onAmountClick(product)}
          lead={asking && (
            <button
              type="button"
              className="sure"
              aria-label={`${product.name} silinsin, onayla`}
              title="Silmek için tekrar basın"
              onBlur={() => setAsking(false)}
              onKeyDown={(event) => { if (event.repeat) event.preventDefault(); }}
              onClick={() => { setAsking(false); onRemove(product); }}
            >
              <Check {...sm} strokeWidth={2.5} />
            </button>
          )}
        />
        <span className="num amt">{tl(price * amount)}</span>
      </div>
    </Swipe>
  );
}
