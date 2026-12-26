import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { NotebookPen, Plus, Search, SlidersHorizontal } from 'lucide-react';
import { AnimatedCounter } from '@/components/arc/animated-counter/animated-counter';
import { EmptyState } from '@/components/arc/empty-state/empty-state';
import { SearchField } from '@/components/arc/search-field/search-field';
import { getChildCategories, getProductsForCategory, getRootCategories, normalizeParentId } from '../../lib/categoryTree';
import { Chips, Loading, buzz, ic, low, swallowTap, tl } from '../ui/ui';

const ALL = 'all';
const LONG_PRESS_MS = 500;
const MARK_MS = 2600;
export const isBundleProduct = (product) => product.is_bundle === true || Number(product.is_bundle) === 1;

/** Dokunuş ürünü ekler; sağ tık, uzun basış ya da köşedeki düğme not ve adet açar. */
const Product = memo(({ product, marked, count, kind, onAdd, onOptions }) => {
  const press = useRef({});
  const start = (event) => {
    press.current.fired = false;
    if (event.pointerType !== 'touch') return;
    press.current.timer = setTimeout(() => { press.current.fired = true; swallowTap(); buzz(); onOptions(product); }, LONG_PRESS_MS);
  };
  const stop = () => clearTimeout(press.current.timer);
  return (
    <div className="prod-w" data-marked={marked || undefined} onContextMenu={(event) => { event.preventDefault(); if (!press.current.fired) onOptions(product); }}>
      <button
        type="button"
        className="prod"
        data-has={count || undefined}
        onPointerDown={start}
        onPointerUp={stop}
        onPointerLeave={stop}
        onPointerCancel={stop}
        onClick={() => { if (!press.current.fired) onAdd(product); press.current.fired = false; }}
      >
        <b>
          {product.name}
          {kind === 'variant' && <SlidersHorizontal size={15} strokeWidth={1.75} role="img" aria-label="seçenekli" />}
        </b>
        <span className="num">{kind === 'bundle' && 'Menü, '}{tl(product.sell_price)}</span>
        <i className="cnt" aria-label={count ? `${count} adet eklendi` : undefined}>
          {count ? <AnimatedCounter value={count} locale="tr-TR" /> : <Plus size={18} strokeWidth={1.75} aria-hidden />}
        </i>
      </button>
      {!kind && (
        <button type="button" className="prod-n" tabIndex={-1} aria-label={`${product.name}, not ve adet`} title="Not ve adet" onClick={() => onOptions(product)}>
          <NotebookPen size={16} strokeWidth={1.75} aria-hidden />
        </button>
      )}
    </div>
  );
});

export default function ProductGrid({ categories, products, variantGroups, bundleGroups, counts, active, loading, onAdd, onOptions }) {
  // Kutular sabit işlev alır: sepet değişince yalnız adedi değişen ürün yeniden çizilir
  const latest = useRef({});
  latest.current = { onAdd, onOptions };
  const [add, options] = useMemo(() => [(product) => latest.current.onAdd(product), (product) => latest.current.onOptions(product)], []);
  const [rootId, setRootId] = useState(ALL);
  const [childId, setChildId] = useState(null);
  const [query, setQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [mark, setMark] = useState(null);
  const fieldRef = useRef(null);
  const scrollRef = useRef(null);
  const origin = useRef(null);

  const roots = useMemo(() => getRootCategories(categories), [categories]);
  const kinds = useMemo(() => {
    const map = new Map();
    variantGroups.forEach((group) => map.set(Number(group.product_id), 'variant'));
    bundleGroups.forEach((group) => map.set(Number(group.product_id), 'bundle'));
    products.forEach((product) => { if (isBundleProduct(product)) map.set(Number(product.id), 'bundle'); });
    return map;
  }, [products, variantGroups, bundleGroups]);

  // Katalog yenilenince kaybolan kategori seçili kalmasın
  const root = roots.find((item) => Number(item.id) === Number(rootId));
  const children = root ? getChildCategories(categories, root.id) : [];
  const child = children.find((item) => Number(item.id) === Number(childId));
  const term = low(query.trim());

  const groups = useMemo(() => {
    const list = (root ? [root] : roots).map((item) => [
      item.id,
      child?.name || item.name,
      getProductsForCategory(products, categories, child?.id ?? item.id, item.id),
    ]);
    if (!root) {
      const listed = new Set(list.flatMap(([, , items]) => items));
      const rest = products.filter((product) => !listed.has(product));
      if (rest.length) list.push(['rest', 'Diğer', rest]);
    }
    return list;
  }, [products, categories, roots, root, child]);
  const empty = groups.every(([, , items]) => !items.length);

  const sections = useMemo(() => groups.map(([id, name, items]) => items.length > 0 && (
    <section key={id} className="group">
      <header><h2>{term && child ? `${root.name}, ${name}` : name}</h2></header>
      <div className="grid p">
        {items.map((product) => (
          <Product
            key={product.id}
            product={product}
            marked={mark?.id === product.id}
            kind={kinds.get(Number(product.id))}
            count={counts.get(Number(product.id)) || 0}
            onAdd={add}
            onOptions={options}
          />
        ))}
      </div>
    </section>
  )), [groups, kinds, counts, mark, term, root, child, add, options]);

  const missing = term && !products.some((product) => low(product.name).includes(term));

  // Arama listeyi süzmez: ürünün kategorisini açar, ürünü gösterip işaretler. Silinince önceki kategoriye döner.
  const find = (value) => {
    setQuery(value);
    const text = low(value.trim());
    if (!text) {
      if (origin.current) { setRootId(origin.current.rootId); setChildId(origin.current.childId); }
      origin.current = null;
      setMark(null);
      return;
    }
    origin.current ??= { rootId, childId };
    const product = products.find((item) => low(item.name) === text)
      || products.find((item) => low(item.name).startsWith(text))
      || products.find((item) => low(item.name).includes(text));
    if (!product) { setMark(null); return; }
    const category = categories.find((item) => Number(item.id) === Number(product.category_id));
    const parentId = normalizeParentId(category?.parent_id);
    setRootId(parentId ?? category?.id ?? ALL);
    setChildId(parentId ? category.id : null);
    setMark({ id: product.id });
  };
  const pick = (nextRoot, nextChild) => {
    origin.current = null;
    setRootId(nextRoot);
    setChildId(nextChild);
    setQuery('');
    setMark(null);
  };

  // Ekrandan çıkınca arama ve kategori başa döner
  useEffect(() => {
    if (active) return undefined;
    const timer = setTimeout(() => {
      pick(ALL, null);
      setSearching(false);
      if (scrollRef.current) scrollRef.current.scrollTop = 0;
    }, 400);
    return () => clearTimeout(timer);
  }, [active]);

  useEffect(() => {
    if (!mark) return undefined;
    document.querySelectorAll('.sub .chips [aria-pressed=true]').forEach((chip) => chip.scrollIntoView({ block: 'nearest', inline: 'center' }));
    scrollRef.current.querySelector('[data-marked]')?.scrollIntoView({
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      block: 'center',
    });
    const timer = setTimeout(() => setMark(null), MARK_MS);
    return () => clearTimeout(timer);
  }, [mark]);

  return (
    <>
      <div className="sub find" data-so={searching || term ? '' : undefined}>
        <button type="button" className="sico" aria-label="Ürün ara" onClick={() => { flushSync(() => setSearching(true)); fieldRef.current.querySelector('input').focus(); }}><Search {...ic} /></button>
        <Chips label="Kategori" value={root?.id ?? ALL} onChange={(id) => pick(id, null)} items={[[ALL, 'Tümü'], ...roots.map((item) => [item.id, item.name])]} />
        <div className="sf" ref={fieldRef}>
          <SearchField label="Ürün ara" placeholder="Ürün ara" value={query} onValueChange={find} autoComplete="off" />
        </div>
        <button type="button" className="sx" onClick={() => { setSearching(false); find(''); }}>Vazgeç</button>
      </div>
      {children.length > 0 && (
        <div className="sub sub2">
          <Chips label="Alt kategori" value={child?.id ?? ALL} onChange={(id) => pick(root.id, id === ALL ? null : id)} items={[[ALL, 'Hepsi'], ...children.map((item) => [item.id, item.name])]} />
        </div>
      )}
      <div className="scroll" ref={scrollRef}>
        {missing && <p className="soft miss" role="status">“{query.trim()}” bulunamadı</p>}
        {loading && !products.length ? <Loading>Ürünler yükleniyor</Loading> : empty ? (
          <EmptyState title="Bu kategoride ürün yok" description="Ürünleri yönetim panelinden ekleyebilirsiniz." />
        ) : sections}
      </div>
    </>
  );
}
