import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { ArrowLeft, Check, Minus, Plus, Trash2, X } from 'lucide-react';
import { Button } from '@/components/arc/button/button';
import { AnimatedCounter } from '@/components/arc/animated-counter/animated-counter';
import { motionTokensV2 as mt } from '@/components/arc/lib/motion-tokens';
import useEscapeClose from '../../hooks/useEscapeClose';

export { Button, mt };

export const ic = { size: 20, strokeWidth: 1.75, 'aria-hidden': true };
export const sm = { ...ic, size: 18 };

const lira = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' });
/** ₺1.234,50 */
export const tl = (value) => lira.format(Number(value) || 0);
export const num = (value) => parseFloat(String(value ?? '').replace(',', '.')) || 0;
export const low = (value) => String(value ?? '').toLocaleLowerCase('tr-TR');

export const mob = () => matchMedia('(max-width:820px),(max-height:520px)').matches;
export const buzz = () => { try { navigator.vibrate?.(8); } catch { /* titreşim yoksa sessiz */ } };

/** Uzun basışla açılan menü parmağın altına gelebilir; kalkan parmağın dokunuşu bir satıra basmasın. */
export function swallowTap() {
  const stop = (event) => { event.preventDefault(); event.stopPropagation(); };
  const release = () => {
    removeEventListener('pointerup', release, true);
    removeEventListener('pointercancel', release, true);
    setTimeout(() => removeEventListener('click', stop, true), 100);
  };
  addEventListener('click', stop, true);
  addEventListener('pointerup', release, true);
  addEventListener('pointercancel', release, true);
}

// Odak klavyeyle mi geldi? Fareyle basılan düğmede kalan odak, Boşluk ve Enter kısayollarını yutmasın.
let byKeyboard = false;
addEventListener('keydown', (e) => { if (e.key === 'Tab' || e.key.startsWith('Arrow')) byKeyboard = true; }, true);
addEventListener('pointerdown', () => { byKeyboard = false; }, true);
/** Bu tuş, odaktaki düğmenin ya da yazı alanının kendisine mi ait? */
export const keyBelongsToTarget = (event) => {
  const target = event.target;
  if (!(target instanceof Element)) return false;
  if (target.isContentEditable || target.matches('input,textarea,select')) return true;
  return byKeyboard && Boolean(target.closest('button,a,[role^=menuitem]'));
};

/** Alttan açılan pencereyi başlığından aşağı çekip kapatma (yalnızca telefon). */
export function pull(event, element, close) {
  if (event.button || event.target.closest('button,input') || !mob() || matchMedia('(min-width:600px)').matches) return;
  const startY = event.clientY;
  const startedAt = Date.now();
  let distance = 0;
  const move = (e) => {
    distance = Math.max(0, e.clientY - startY);
    element.style.transition = 'none';
    element.style.transform = `translateY(${distance}px)`;
  };
  const up = () => {
    removeEventListener('pointermove', move);
    removeEventListener('pointerup', up);
    removeEventListener('pointercancel', up);
    element.style.transition = '';
    element.style.transform = '';
    if (distance > 110 || (distance > 30 && distance / (Date.now() - startedAt) > 0.5)) close();
  };
  addEventListener('pointermove', move);
  addEventListener('pointerup', up);
  addEventListener('pointercancel', up);
}

export const Money = ({ v, ...props }) => (
  <span {...props}><AnimatedCounter value={Number(v) || 0} prefix="₺" decimals={2} locale="tr-TR" /></span>
);

/** items: [yazı, ikon, işlem, { off, sub, red }] ya da ayırıcı için null */
function MenuItems({ items, head, ...props }) {
  const rows = items.map((item) => item || null)
    .filter((item, i, all) => item || (i && all[i - 1] && all.slice(i).some(Boolean)));
  return (
    <DropdownMenu.Portal>
      <DropdownMenu.Content className="drop" sideOffset={8} collisionPadding={12} {...props}>
        {head && <DropdownMenu.Label className="drop-h">{head}</DropdownMenu.Label>}
        {rows.map((item, i) => {
          if (!item) return <DropdownMenu.Separator key={i} className="drop-s" />;
          const [label, Icon, run, { off, sub, red } = {}] = item;
          return (
            <DropdownMenu.Item key={label} className="drop-i" data-red={red || undefined} disabled={off} onSelect={run}>
              <Icon {...sm} />
              <span>{label}{sub && <small>{sub}</small>}</span>
            </DropdownMenu.Item>
          );
        })}
      </DropdownMenu.Content>
    </DropdownMenu.Portal>
  );
}

export function Drop({ trigger, items, side = 'bottom', align = 'end', open: openProp, onOpenChange }) {
  const [ownOpen, setOwnOpen] = useState(false);
  const open = openProp ?? ownOpen;
  const setOpen = onOpenChange ?? setOwnOpen;
  // Radix parmak değer değmez açar; telefonda menü parmağın altına geldiği için kalkan parmak bir satıra basardı.
  // Dokunmada parmak kalkınca aç.
  const touched = useRef(false);
  return (
    <DropdownMenu.Root modal={mob()} open={open} onOpenChange={setOpen}>
      <DropdownMenu.Trigger
        asChild
        onPointerDown={(event) => {
          touched.current = event.pointerType !== 'mouse';
          if (touched.current) event.preventDefault();
        }}
        onClick={() => {
          if (touched.current) setOpen(!open);
          touched.current = false;
        }}
      >
        {trigger}
      </DropdownMenu.Trigger>
      <MenuItems items={items} side={side} align={align} />
    </DropdownMenu.Root>
  );
}

/** Sağ tıklanan noktada açılan menü */
export const MenuAt = ({ at, head, items, onClose }) => (
  <DropdownMenu.Root open modal={mob()} onOpenChange={(open) => !open && onClose()}>
    <DropdownMenu.Trigger asChild>
      <i style={{ position: 'fixed', left: at.x, top: at.y, width: 1, height: 1 }} />
    </DropdownMenu.Trigger>
    <MenuItems items={items} head={head} align="start" sideOffset={2} />
  </DropdownMenu.Root>
);

export const Chips = ({ label, items, value, onChange }) => (
  <div className="chips" role="group" aria-label={label}>
    {items.map(([key, text]) => (
      <button key={key} type="button" data-cat={key} aria-pressed={String(value) === String(key)} onClick={() => onChange(key)}>
        {String(value) === String(key) && <motion.i layoutId={`chip-${label}`} className="chip-on" transition={mt.spring.morph} />}
        <span>{text}</span>
      </button>
    ))}
  </div>
);

export const Opt = ({ on, children, ...props }) => (
  <button type="button" className="opt" aria-pressed={Boolean(on)} {...props}>
    <span className="opt-in">{children}</span>
    <Check className="opt-c" size={16} strokeWidth={2.25} aria-hidden />
  </button>
);

export const Step = ({ lead, n, set, min = 1, max = 99, name, del, onTap, disabled }) => (
  <span className="step">
    {lead || (
      <button type="button" aria-label={n > min || !del ? `${name} azalt` : `${name} sil`} disabled={disabled || (n <= min && !del)} onClick={() => (n > min ? set(n - 1) : del())}>
        {n > min || !del ? <Minus {...sm} /> : <Trash2 {...sm} />}
      </button>
    )}
    {onTap
      ? <button type="button" className="num" title="Adedi yaz" aria-label={`${name}, ${n} adet, adedi yaz`} onClick={onTap}><AnimatedCounter value={n} locale="tr-TR" /></button>
      : <span className="num"><AnimatedCounter value={n} locale="tr-TR" /></span>}
    <button type="button" aria-label={`${name} artır`} disabled={disabled || n >= max} onClick={() => set(n + 1)}><Plus {...sm} /></button>
  </span>
);

/** Sağ panelin başlığı */
export const Head = ({ title, sub, back, close, more }) => (
  <header className="ph">
    {back && <Button variant="ghost" iconOnly aria-label="Geri dön" onClick={back}><ArrowLeft {...ic} /></Button>}
    <div><h2>{title}</h2>{sub && <p>{sub}</p>}</div>
    <i className="grow" />
    {more}
    {close && <Button variant="ghost" iconOnly aria-label="Kapat" onClick={close}><X {...ic} /></Button>}
  </header>
);

/** Sayfa başlığı */
export const Top = ({ title, children, right }) => (
  <header className="ptop"><h1>{title}</h1>{children}<i className="grow" />{right}</header>
);

export const Switch = ({ on, onChange, label, disabled }) => (
  <button type="button" role="switch" className="sw" aria-checked={Boolean(on)} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}><i /></button>
);

export const Loading = ({ children = 'Yükleniyor' }) => (
  <div className="load" role="status"><i aria-hidden />{children}</div>
);

/** Pencere. onClose verilmezse (işlem sürerken) kapanmaz. Escape yalnızca en üsttekini kapatır. */
export function Modal({ title, onClose, escape = true, className = '', children }) {
  const ref = useRef(null);
  const close = () => onClose?.();
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  useEscapeClose(close, escape);
  return (
    <dialog
      ref={ref}
      className={`modal ${className}`}
      aria-label={title}
      onCancel={(e) => { e.preventDefault(); if (escape) close(); }}
      onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}
      onPointerDown={(e) => { if (onClose && e.target.closest('.mh,.grab,.ask>h2')) pull(e, ref.current, close); }}
    >
      <i className="grab" aria-hidden />
      {children}
    </dialog>
  );
}

/** Pencere başlığı */
export const ModalHead = ({ title, sub, onClose, children }) => (
  <header className="mh">
    <div><h2>{title}</h2>{sub && <p>{sub}</p>}</div>
    <i className="grow" />
    {children}
    {onClose && <Button variant="ghost" iconOnly aria-label="Kapat" onClick={onClose}><X {...ic} /></Button>}
  </header>
);
