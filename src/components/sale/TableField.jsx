import { useState } from 'react';
import { ChevronRight, X } from 'lucide-react';
import { LayoutGroup } from 'motion/react';
import { groupByCategory } from '../../lib/tableState';
import { Button, Chips, Modal, ModalHead, sm } from '../ui/ui';
import TableTile from './TableTile';

const ALL = 'all';
const none = () => {};

/** Masa seçme alanı: masalar ekranındaki kutuları kategorileriyle pencerede açar. */
export default function TableField({ title, tables, categories, timers, value, placeholder, disabled, onChange }) {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState(ALL);
  const selected = tables.find((item) => String(item.id) === String(value));
  const groups = groupByCategory(tables, categories);
  // Paket değişince seçili kategori boşalabilir
  const shown = groups.some(([item]) => String(item.id) === String(category)) ? category : ALL;
  const categoryName = selected && groups.find(([, list]) => list.includes(selected))[0].name;
  const pick = (id) => { onChange(id); setOpen(false); };

  return (
    <div className="fld">
      <span>Masa</span>
      <div className="tbf">
        <button type="button" aria-haspopup="dialog" aria-label={`Masa: ${selected ? selected.name : placeholder}`} disabled={disabled} onClick={() => setOpen(true)}>
          {selected ? <span><b>{selected.name}</b><small>{[categoryName, timers[selected.id] && 'dolu'].filter(Boolean).join(', ')}</small></span> : <span>{placeholder}</span>}
          <ChevronRight {...sm} />
        </button>
        {selected && <Button variant="ghost" iconOnly aria-label="Masa seçimini kaldır" disabled={disabled} onClick={() => onChange('')}><X {...sm} /></Button>}
      </div>
      {open && (
        <Modal title={title} className="tbf-m" onClose={() => setOpen(false)}>
          <ModalHead title={title} sub={selected ? `Seçili: ${selected.name}` : placeholder} onClose={() => setOpen(false)} />
          {/* Arkadaki masalar ekranının seçim çerçevesi bu kutulara uçmasın */}
          <LayoutGroup id="table-field">
            {groups.length > 1 && (
              <Chips label="Masa kategorisi" value={shown} onChange={setCategory} items={[[ALL, 'Tümü'], ...groups.map(([item]) => [item.id, item.name])]} />
            )}
            <div className="mb">
              {groups.filter(([item]) => shown === ALL || String(item.id) === String(shown)).map(([item, list]) => (
                <section key={item.id} className="group">
                  <header><h2>{item.name}</h2></header>
                  <div className="grid">
                    {list.map((table) => (
                      <TableTile
                        key={table.id}
                        table={table}
                        timer={timers[table.id] || null}
                        remaining={table.additions[0]?.remaining}
                        requests={[]}
                        selected={table === selected}
                        onPick={() => pick(String(table.id))}
                        onOpen={none}
                        onDown={none}
                        onMenu={none}
                      />
                    ))}
                  </div>
                </section>
              ))}
              {!groups.length && <p className="soft">Uygun masa yok.</p>}
            </div>
          </LayoutGroup>
        </Modal>
      )}
    </div>
  );
}
