import { useState } from 'react';
import { Check, Power, RotateCw } from 'lucide-react';
import { queueCommand, wakeComputer } from '../../lib/api';
import { isClientOnline } from '../../lib/clientOnline';
import { Button, Modal, ModalHead, sm } from '../ui/ui';

const ACTIONS = {
  wake: { ask: 'uyandırılsın', label: 'Uyandır', Icon: Power, variant: 'secondary' },
  restart: { ask: 'yeniden başlatılsın', label: 'Yeniden başlat', Icon: RotateCw, variant: 'secondary' },
  shutdown: { ask: 'kapatılsın', label: 'Kapat', Icon: Power, variant: 'danger' },
};

const canRun = (table, action) => (action === 'wake'
  ? Boolean(table.macAddress) && !isClientOnline(table)
  : isClientOnline(table));

/** Seçilen bilgisayarlara toplu uyandırma, yeniden başlatma ve kapatma. */
export default function BulkActions({ tables, isBusy, onConfirm, onClose }) {
  const [selected, setSelected] = useState(() => new Set());
  const [running, setRunning] = useState(null);
  const [result, setResult] = useState('');

  const chosen = tables.filter((table) => selected.has(table.id));
  const allSelected = tables.length > 0 && chosen.length === tables.length;
  const select = (list) => { setResult(''); setSelected(new Set(list.map((table) => table.id))); };
  const toggle = (table) => select(selected.has(table.id) ? chosen.filter((item) => item !== table) : [...chosen, table]);

  const run = async (action, eligible) => {
    setRunning(action);
    setResult('');
    const results = await Promise.allSettled(eligible.map(async (table) => {
      const response = action === 'wake'
        ? await wakeComputer(table)
        : await queueCommand({ machineId: table.machineId, commandType: action });
      if (!response?.status) throw new Error(response?.message || 'İşlem gönderilemedi');
    }));
    const succeeded = results.filter((item) => item.status === 'fulfilled').length;
    const failed = results.length - succeeded;
    const skipped = chosen.length - eligible.length;
    setResult(`${succeeded} bilgisayara komut gönderildi${skipped ? `, uygun olmayan ${skipped} bilgisayar atlandı` : ''}${failed ? `, ${failed} işlem başarısız oldu` : ''}.`);
    setRunning(null);
  };

  const ask = (action) => {
    const eligible = chosen.filter((table) => canRun(table, action));
    const busy = eligible.filter(isBusy).length;
    onConfirm({
      title: `${eligible.length} bilgisayar ${ACTIONS[action].ask} mı?`,
      message: action !== 'wake' && busy
        ? `Seçilenlerin ${busy} tanesinde açık oturum var.`
        : 'Komut yalnızca uygun durumdaki bilgisayarlara gider.',
      confirmLabel: ACTIONS[action].label,
      tone: action === 'shutdown' ? 'danger' : 'primary',
      onConfirm: () => run(action, eligible),
    });
  };

  const close = running ? undefined : onClose;
  return (
    <Modal title="Toplu işlemler" className="big-m" onClose={close}>
      <ModalHead title="Toplu işlemler" sub={`${chosen.length} / ${tables.length} bilgisayar seçildi`} onClose={onClose} />
      <div className="mb">
        <div className="wrap">
          <Button variant="secondary" disabled={Boolean(running)} onClick={() => select(allSelected ? [] : tables)}>{allSelected ? 'Seçimi temizle' : 'Tümünü seç'}</Button>
          <Button variant="secondary" disabled={Boolean(running)} onClick={() => select((chosen.length ? chosen : tables).filter((table) => !isBusy(table)))}>Açık masaları çıkar</Button>
        </div>
        <div className="pcs">
          {tables.map((table) => (
            <button key={table.id} type="button" className="pc" role="checkbox" aria-checked={selected.has(table.id)} disabled={Boolean(running)} onClick={() => toggle(table)}>
              <span>
                <b>{table.name}</b>
                <small>{[isClientOnline(table) ? 'Çevrimiçi' : 'Çevrimdışı', table.ipAddress].filter(Boolean).join(', ')}</small>
                {!table.macAddress && <small>MAC adresi yok</small>}
              </span>
              <i className="grow" />
              {isBusy(table) && <span className="st" data-r="">Dolu</span>}
              <span className="bx">{selected.has(table.id) && <Check size={14} strokeWidth={3} />}</span>
            </button>
          ))}
        </div>
        {result && <p role="status" className="res"><Check {...sm} />{result}</p>}
      </div>
      <footer className="mf three-b">
        {Object.entries(ACTIONS).map(([action, { label, Icon, variant }]) => {
          const count = chosen.filter((table) => canRun(table, action)).length;
          return (
            <Button key={action} variant={variant} size="lg" loading={running === action} disabled={!count || Boolean(running)} onClick={() => ask(action)}>
              <Icon {...sm} />{label}, {count}
            </Button>
          );
        })}
      </footer>
    </Modal>
  );
}
