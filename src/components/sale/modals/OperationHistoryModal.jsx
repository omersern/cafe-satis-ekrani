import useEscapeClose from '../../../hooks/useEscapeClose';
import { buildBundleDisplay, buildVariantDisplay } from '../../../lib/additionFormat';
import { Head, tl } from '../../ui/ui';

function tableLabel(category, name) {
  if (!name) return 'Masasız';
  return category ? `${category} / ${name}` : name;
}

function eventTime(item) {
  if (item.date || item.time) return [item.date, item.time].filter(Boolean).join(' ');
  if (!item.occurred_at) return '';
  const date = new Date(item.occurred_at);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString('tr-TR');
}

const labels = {
  created: 'Adisyon açıldı',
  product_sale: 'Ürün satışı',
  product_add: 'Ürün eklendi',
  product_remove: 'Ürün silindi',
  product_qty_change: 'Ürün adedi değişti',
  product_price_change: 'Ürün fiyatı değişti',
  payment: 'Ödeme alındı',
  payment_add: 'Ödeme alındı',
  payment_delete: 'Ödeme silindi',
  discount_apply: 'Genel iskonto uygulandı',
  discount_clear: 'Genel iskonto kaldırıldı',
  settings_change: 'Adisyon ayarları değiştirildi',
  print: 'Fiş yazdırıldı',
  table_transfer: 'Masaya taşındı',
  cancel: 'Adisyon iptal edildi',
  reopen: 'Adisyon yeniden açıldı',
  restore: 'Adisyon geri yüklendi',
};

const money = tl;

function bundleDisplay(value) {
  if (Array.isArray(value)) return buildBundleDisplay(value);
  try { return buildBundleDisplay(JSON.parse(value || '[]')); } catch { return null; }
}

function eventDetail(item, variantGroups, variants) {
  const detail = item.details && typeof item.details === 'object' ? item.details : item;
  if (item.action === 'table_transfer') {
    return `${tableLabel(detail.from_table_category, detail.from_table_name)} masasından ${tableLabel(detail.to_table_category, detail.to_table_name)} masasına`;
  }
  if (item.action === 'product_qty_change') return `${detail.product_name || 'Ürün'}, ${detail.old_amount} adetten ${detail.new_amount} adede`;
  if (item.action === 'product_price_change') return `${detail.product_name || 'Ürün'}, ${money(detail.old_price)} yerine ${money(detail.new_price)}`;
  if (['product_add', 'product_remove', 'product_sale'].includes(item.action)) {
    return `${detail.product_name || 'Ürün'}, ${detail.amount || 1} adet${detail.price != null ? `, ${money(detail.price)}` : ''}`;
  }
  if (['payment', 'payment_add', 'payment_delete'].includes(item.action)) {
    return `${detail.payment_method_name || 'Ödeme'}, ${money(detail.amount)}`;
  }
  if (item.action === 'discount_apply') return `${detail.discount_type === 'percent' ? `%${detail.discount_value}` : money(detail.discount_value)}, ${money(detail.discount_amount)} indirim`;
  if (item.action === 'settings_change' && detail.field === 'name') return `Yeni ad: ${detail.new_name || 'Adsız'}, eskisi: ${detail.old_name || 'Adsız'}`;
  if (item.action === 'settings_change' && detail.field === 'customer_add') return 'Müşteri eklendi';
  if (item.action === 'settings_change' && detail.field === 'customer_remove') return 'Müşteri kaldırıldı';
  if (item.action === 'print' && detail.total != null) return `${detail.product_count || 0} ürün, ${money(detail.total)}`;
  return null;
}

const PRODUCT_ACTIONS = ['product_add', 'product_remove', 'product_sale'];

export default function OperationHistoryModal({ history = [], variantGroups = [], variants = [], onClose }) {
  useEscapeClose(onClose);
  return (
    <>
      <Head title="İşlem geçmişi" sub={`${history.length} işlem`} back={onClose} />
      <div className="pb">
        {!history.length && <p className="soft pad">Bu adisyonda kayıtlı işlem bulunmuyor.</p>}
        <ol className="log">
          {history.map((item, index) => {
            const detail = item.details && typeof item.details === 'object' ? item.details : item;
            const extras = PRODUCT_ACTIONS.includes(item.action) ? [
              buildVariantDisplay(detail.variants || detail.selected_variants, variantGroups, variants),
              bundleDisplay(detail.bundle_data),
              detail.note && `Not: ${detail.note}`,
            ] : [];
            return (
              <li key={`${item.occurred_at || item.date || ''}-${index}`}>
                <span>
                  <b>{labels[item.action] || item.label || item.action || 'İşlem'}</b>
                  {[eventDetail(item), ...extras, item.user_display].filter(Boolean).map((line, i) => <small key={i}>{line}</small>)}
                </span>
                <time className="num">{eventTime(item)}</time>
              </li>
            );
          })}
        </ol>
      </div>
    </>
  );
}
