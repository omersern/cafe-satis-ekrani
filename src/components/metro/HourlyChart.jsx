import { tl } from '../ui/ui';

/** Saat başına bir sütun. Değer, sütunun üstüne gelince ya da dokununca görünür. */
export default function HourlyChart({ data }) {
  const max = Math.max(...data.map((item) => Number(item.sales) || 0), 1);
  return (
    <div className="hc" role="group" aria-label="Saatlik satış grafiği">
      <span className="hc-m num" aria-hidden>{tl(max === 1 ? 0 : max)}</span>
      {data.map((item, index) => {
        const sales = Number(item.sales) || 0;
        return (
          <button key={item.hour} type="button" className="hc-c" aria-label={`${item.hour}, ${tl(sales)}, ${Number(item.amount) || 0} satış`}>
            <i style={{ height: `${(sales / max) * 100}%` }} data-z={sales ? undefined : ''} />
            <small aria-hidden data-l={index % 6 === 0 || index === data.length - 1 ? '' : undefined}>{item.hour}</small>
            <span className="hc-t" aria-hidden><b className="num">{tl(sales)}</b><small>{item.hour}, {Number(item.amount) || 0} satış</small></span>
          </button>
        );
      })}
    </div>
  );
}
