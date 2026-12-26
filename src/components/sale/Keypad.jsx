import { useCallback, useEffect, useRef } from 'react';
import { Delete } from 'lucide-react';
import { buzz, ic, keyBelongsToTarget } from '../ui/ui';

const FRACTIONS = [1, 2, 3];

/**
 * Ekrandaki tuş takımı ve aynı işi yapan klavye: rakamlar, nokta/virgül, Backspace, Delete, Enter.
 * Değer dışarıdan geldiyse (mevcut fiyat, kalan tutar) ilk rakam onun üstüne yazar.
 * fraction/onFraction verilirse 1/1, 1/2, 1/3 düğmeleri de çıkar.
 */
export default function Keypad({
  value,
  onValueChange,
  disabled = false,
  integerOnly = false,
  keyboard = true,
  onEnter,
  fraction,
  onFraction,
}) {
  const typed = useRef(null);

  const applyKey = useCallback((key) => {
    if (disabled) return;
    const emit = (next) => { typed.current = next; onValueChange(next); };
    const current = String(value);
    if (key === 'C') { emit('0'); return; }
    if (key === '<') { emit(current.slice(0, -1) || '0'); return; }
    const base = current === typed.current ? current : '0';
    if (key === '.') {
      if (!integerOnly && !base.includes('.')) emit(`${base}.`);
      return;
    }
    if (/\.\d\d$/.test(base) || base.length >= 12) return;
    emit(base === '0' ? key : base + key);
  }, [disabled, integerOnly, onValueChange, value]);

  useEffect(() => {
    if (disabled || !keyboard) return undefined;
    const onKeyDown = (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey || event.defaultPrevented) return;
      if (event.target instanceof Element && event.target.matches('input,textarea,select,[contenteditable]')) return;
      if (document.querySelector('dialog[open],[role=menu],.npop')) return;
      if (event.key === 'Enter') {
        if (!onEnter || keyBelongsToTarget(event)) return;
        event.preventDefault();
        if (!event.repeat) onEnter();
        return;
      }
      const key = /^\d$/.test(event.key) ? event.key : { ',': '.', '.': '.', Backspace: '<', Delete: 'C' }[event.key];
      if (!key) return;
      event.preventDefault();
      applyKey(key);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [applyKey, disabled, keyboard, onEnter]);

  const button = (key) => (
    <button
      key={key}
      type="button"
      className={key === 'C' ? 'fr' : undefined}
      disabled={disabled}
      aria-label={{ '<': 'Son rakamı sil', C: 'Temizle', '.': 'Virgül' }[key]}
      onClick={() => { buzz(); applyKey(key); }}
    >
      {key === '<' ? <Delete {...ic} /> : key === '.' ? ',' : key}
    </button>
  );
  const part = (n) => (
    <button key={`f${n}`} type="button" className="fr" disabled={disabled} aria-pressed={fraction === n} aria-label={n === 1 ? 'Kalanın tamamı' : `Kalanın ${n} de 1'i`} onClick={() => onFraction(n)}>
      1/{n}
    </button>
  );
  const last = integerOnly ? 'C' : '.';
  const rows = [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], [last, '0', '<']];

  return (
    <div className="keys" data-wide={onFraction ? '' : undefined}>
      {rows.map((row, i) => [...row.map(button), onFraction && (i < 3 ? part(FRACTIONS[i]) : button('C'))])}
    </div>
  );
}
