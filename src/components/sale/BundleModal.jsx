import { useEffect, useMemo, useState } from 'react';
import useEscapeClose from '../../hooks/useEscapeClose';
import { Button, Head, Opt, Step, tl } from '../ui/ui';

function isTruthyFlag(value) {
  return value === 1 || value === true || value === '1';
}

export default function BundleModal({
  product,
  onClose,
  onSubmit,
  bundleGroups,
  bundleOptions,
  bundleFixedItems = [],
  allProducts,
}) {
  const [quantity, setQuantity] = useState(1);
  const [note, setNote] = useState('');
  const [validationError, setValidationError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedOptions, setSelectedOptions] = useState({});

  const handleClose = isSubmitting ? undefined : onClose;
  useEscapeClose(handleClose);

  const productGroups = useMemo(
    () => bundleGroups
      .filter((g) => Number(g.product_id) === Number(product.id))
      .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0)),
    [bundleGroups, product.id],
  );

  const productFixedItems = useMemo(
    () => bundleFixedItems
      .filter((f) => Number(f.product_id) === Number(product.id))
      .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0)),
    [bundleFixedItems, product.id],
  );

  useEffect(() => {
    const initial = {};
    productGroups.forEach((group) => {
      const options = bundleOptions.filter((o) => Number(o.group_id) === Number(group.id));
      if (isTruthyFlag(group.is_multiple)) {
        initial[group.id] = [];
      } else if (options.length === 1 && isTruthyFlag(group.is_required)) {
        initial[group.id] = options[0].product_id;
      }
    });
    setSelectedOptions(initial);
  }, [productGroups, bundleOptions]);

  const bundlePrice = parseFloat(product.sell_price) || 0;

  const normalTotal = useMemo(() => {
    let sum = productFixedItems.reduce((acc, item) => {
      const price = parseFloat(item.product_price ?? allProducts.find((p) => p.id == item.included_product_id)?.sell_price ?? 0);
      return acc + (Number.isFinite(price) ? price : 0);
    }, 0);

    productGroups.forEach((group) => {
      const selected = selectedOptions[group.id];
      if (!selected) return;
      const ids = Array.isArray(selected) ? selected : [selected];
      ids.forEach((productId) => {
        const option = bundleOptions.find(
          (o) => Number(o.group_id) === Number(group.id) && Number(o.product_id) === Number(productId),
        );
        const price = parseFloat(option?.product_price ?? allProducts.find((p) => p.id == productId)?.sell_price ?? 0);
        sum += Number.isFinite(price) ? price : 0;
      });
    });

    return sum;
  }, [productFixedItems, productGroups, selectedOptions, bundleOptions, allProducts]);

  const savings = Math.max(0, normalTotal - bundlePrice);

  const handleOptionSelect = (groupId, productId, isMultiple) => {
    setSelectedOptions((prev) => {
      if (isMultiple) {
        const current = prev[groupId] || [];
        const updated = current.some((id) => Number(id) === Number(productId))
          ? current.filter((id) => Number(id) !== Number(productId))
          : [...current, productId];
        return { ...prev, [groupId]: updated.length > 0 ? updated : undefined };
      }
      if (Number(prev[groupId]) === Number(productId)) {
        return { ...prev, [groupId]: undefined };
      }
      return { ...prev, [groupId]: productId };
    });
  };

  const buildBundleData = () => {
    const bundleData = productFixedItems.map((item) => ({
      group_id: null,
      group_name: 'Dahil',
      product_id: item.included_product_id,
      product_name: item.product_name || allProducts.find((p) => p.id == item.included_product_id)?.name || '',
      is_fixed: true,
    }));

    productGroups.forEach((group) => {
      const selected = selectedOptions[group.id];
      if (!selected) return;
      const ids = Array.isArray(selected) ? selected : [selected];
      ids.forEach((productId) => {
        const option = bundleOptions.find(
          (o) => Number(o.group_id) === Number(group.id) && Number(o.product_id) === Number(productId),
        );
        const catalogProduct = allProducts.find((p) => p.id == productId);
        bundleData.push({
          group_id: group.id,
          group_name: group.name,
          product_id: productId,
          product_name: option?.product_name || catalogProduct?.name || '',
        });
      });
    });

    return bundleData;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSubmitting) return;
    const missingRequired = productGroups.filter((group) => {
      if (!isTruthyFlag(group.is_required)) return false;
      const selected = selectedOptions[group.id];
      if (isTruthyFlag(group.is_multiple)) {
        return !selected || !selected.length;
      }
      return !selected;
    });

    if (missingRequired.length > 0) {
      setValidationError(`Zorunlu seçim: ${missingRequired.map((group) => group.name).join(', ')}`);
      return;
    }

    if (productGroups.length === 0 && productFixedItems.length === 0) {
      setValidationError('Bu menü için içerik tanımlanmamış.');
      return;
    }

    setValidationError('');
    setIsSubmitting(true);
    try {
      await onSubmit(product.id, quantity, {}, bundlePrice, note, buildBundleData());
    } catch {
      // hata üst bileşende gösterilir
    } finally {
      setIsSubmitting(false);
    }
  };

  const hasContent = productGroups.length > 0 || productFixedItems.length > 0;

  return (
    <form className="pane-form" onSubmit={handleSubmit}>
      <Head title={product.name} sub={`Menü, ${tl(bundlePrice)}`} back={onClose} />
      <div className="pb">
        {!hasContent && <p className="soft">Bu menü için içerik tanımlanmamış.</p>}
        {productFixedItems.length > 0 && (
          <fieldset>
            <legend>Menüye dahil</legend>
            <p className="soft">{productFixedItems.map((item) => item.product_name).join(', ')}</p>
          </fieldset>
        )}
        {productGroups.map((group) => {
          const isMultiple = isTruthyFlag(group.is_multiple);
          const selected = selectedOptions[group.id];
          return (
            <fieldset key={group.id} disabled={isSubmitting}>
              <legend>
                {group.name}
                <small>{isTruthyFlag(group.is_required) ? ' zorunlu' : ''}{isMultiple ? ' birden fazla seçilebilir' : ''}</small>
              </legend>
              <div className="opts">
                {bundleOptions
                  .filter((option) => Number(option.group_id) === Number(group.id))
                  .sort((x, y) => (x.sort ?? 0) - (y.sort ?? 0))
                  .map((option) => {
                    const price = parseFloat(option.product_price ?? 0);
                    return (
                      <Opt
                        key={option.id}
                        on={isMultiple
                          ? (selected || []).some((id) => Number(id) === Number(option.product_id))
                          : Number(selected) === Number(option.product_id)}
                        onClick={() => handleOptionSelect(group.id, option.product_id, isMultiple)}
                      >
                        <span>{option.product_name}</span>
                        {price > 0 && <span className="num soft">{tl(price)}</span>}
                      </Opt>
                    );
                  })}
              </div>
            </fieldset>
          );
        })}
        <label className="fld">
          Sipariş notu, isteğe bağlı
          <input value={note} maxLength={100} disabled={isSubmitting} autoComplete="off" onChange={(event) => setNote(event.target.value.slice(0, 100))} />
        </label>
      </div>
      <footer className="pf">
        {validationError && <div className="err" role="alert">{validationError}</div>}
        {savings > 0 && <div className="kv"><span>Ayrı ayrı {tl(normalTotal)}</span><span className="num">{tl(savings)} tasarruf</span></div>}
        <div className="kv mid"><span>Adet</span><Step n={quantity} set={setQuantity} max={999} disabled={isSubmitting} name="Adet" /></div>
        <Button size="lg" type="submit" loading={isSubmitting} disabled={!hasContent}>{tl(bundlePrice * quantity)} ekle</Button>
      </footer>
    </form>
  );
}
