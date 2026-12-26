import { useEffect, useMemo, useState } from 'react';
import useEscapeClose from '../../hooks/useEscapeClose';
import { Button, Head, Opt, Step, tl } from '../ui/ui';

/** Seçenekli ürün; seçeneği olmayan üründe yalnızca not ve adet. */
export default function VariantModal({ product, onClose, onSubmit, variantGroups, variants }) {
  const [quantity, setQuantity] = useState(1);
  const [selectedVariants, setSelectedVariants] = useState({});
  const [note, setNote] = useState('');
  const [validationError, setValidationError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleClose = isSubmitting ? undefined : onClose;
  useEscapeClose(handleClose);

  const productVariantGroups = useMemo(
    () => variantGroups.filter((vg) => vg.product_id === product.id),
    [variantGroups, product.id],
  );

  useEffect(() => {
    const initial = {};
    productVariantGroups.forEach((group) => {
      if (group.is_multiple) initial[group.id] = [];
    });
    setSelectedVariants(initial);
  }, [productVariantGroups]);

  const calculatePrice = () => {
    let price = parseFloat(product.sell_price);
    Object.entries(selectedVariants).forEach(([groupId, variantIds]) => {
      if (Array.isArray(variantIds)) {
        variantIds.forEach((variantId) => {
          const variant = variants.find((v) => v.id === variantId);
          if (variant) price += parseFloat(variant.price_modifier);
        });
      } else if (variantIds) {
        const variant = variants.find((v) => v.id === variantIds);
        if (variant) price += parseFloat(variant.price_modifier);
      }
    });
    return price;
  };

  const handleVariantSelect = (groupId, variantId, isMultiple) => {
    setSelectedVariants((prev) => {
      if (isMultiple) {
        const current = prev[groupId] || [];
        const updated = current.includes(variantId)
          ? current.filter((id) => id !== variantId)
          : [...current, variantId];
        return { ...prev, [groupId]: updated.length > 0 ? updated : undefined };
      }
      if (prev[groupId] === variantId) {
        return { ...prev, [groupId]: undefined };
      }
      return { ...prev, [groupId]: variantId };
    });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSubmitting) return;
    const missingRequired = productVariantGroups.filter(
      (group) => group.is_required && !selectedVariants[group.id],
    );
    if (missingRequired.length > 0) {
      setValidationError(`Zorunlu seçim: ${missingRequired.map((group) => group.name).join(', ')}`);
      return;
    }
    setValidationError('');
    setIsSubmitting(true);
    try {
      await onSubmit(product.id, quantity, selectedVariants, calculatePrice(), note);
    } catch {
      // hata üst bileşende gösterilir
    } finally {
      setIsSubmitting(false);
    }
  };

  const total = calculatePrice() * quantity;

  return (
    <form className="pane-form" onSubmit={handleSubmit}>
      <Head title={product.name} sub={tl(product.sell_price)} back={onClose} />
      <div className="pb">
        {[...productVariantGroups].sort((x, y) => x.sort_order - y.sort_order).map((group) => (
          <fieldset key={group.id} disabled={isSubmitting}>
            <legend>
              {group.name}
              <small>{group.is_required == 1 ? ' zorunlu' : ''}{group.is_multiple == 1 ? ' birden fazla seçilebilir' : ''}</small>
            </legend>
            <div className="opts">
              {variants.filter((variant) => variant.group_id === group.id).sort((x, y) => x.sort_order - y.sort_order).map((variant) => {
                const selected = group.is_multiple
                  ? (selectedVariants[group.id] || []).includes(variant.id)
                  : selectedVariants[group.id] === variant.id;
                const extra = parseFloat(variant.price_modifier);
                return (
                  <Opt key={variant.id} on={selected} onClick={() => handleVariantSelect(group.id, variant.id, group.is_multiple)}>
                    <span>{variant.name}</span>
                    {extra !== 0 && <span className="num soft">{extra > 0 ? '+' : ''}{tl(extra)}</span>}
                  </Opt>
                );
              })}
            </div>
          </fieldset>
        ))}
        <label className="fld">
          Sipariş notu, isteğe bağlı
          <input value={note} maxLength={100} disabled={isSubmitting} placeholder="Ör. az buzlu" autoComplete="off" onChange={(event) => setNote(event.target.value.slice(0, 100))} />
        </label>
      </div>
      <footer className="pf">
        {validationError && <div className="err" role="alert">{validationError}</div>}
        <div className="kv mid"><span>Adet</span><Step n={quantity} set={setQuantity} max={999} disabled={isSubmitting} name="Adet" /></div>
        <Button size="lg" type="submit" loading={isSubmitting}>{tl(total)} ekle</Button>
      </footer>
    </form>
  );
}
