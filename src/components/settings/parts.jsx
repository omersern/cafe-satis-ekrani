import { Opt } from '../ui/ui';

export const Row = ({ label, hint, children }) => (
  <div className="srow"><span><b>{label}</b>{hint && <small>{hint}</small>}</span><i className="grow" />{children}</div>
);
export const Box = ({ title, children }) => (
  <section className="group"><header><h2>{title}</h2></header><div className="sheet">{children}</div></section>
);
/** items: [değer, ad, açıklama]; küçük resim stil dosyasındaki preview-değer sınıfından */
export const Pick = ({ label, preview, items, value, onChange }) => (
  <div className="pick" role="group" aria-label={label}>
    {items.map(([key, name, hint]) => (
      <Opt key={key} on={value === key} onClick={() => onChange(key)}>
        <span className={`pv ${preview}-${key}`} aria-hidden><i /><i /><i /></span>
        <span>{name}{hint && <small>{hint}</small>}</span>
      </Opt>
    ))}
  </div>
);
