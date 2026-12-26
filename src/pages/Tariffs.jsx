import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { EmptyState } from '@/components/arc/empty-state/empty-state';
import { Button, Loading, Top, sm, tl } from '../components/ui/ui';
import { listTariffs } from '../lib/api';
import { stationTypeLabel, stationTypeOrder } from '../lib/stationTypes';

function groupTariffs(rows) {
  const groups = new Map();
  for (const tariff of rows) {
    const key = tariff.serviceType || 'general';
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        label: key === 'general' ? 'Tüm masa türleri' : stationTypeLabel(key, key),
        rows: [],
      });
    }
    groups.get(key).rows.push(tariff);
  }
  return Array.from(groups.values()).sort((a, b) =>
    stationTypeOrder(a.key) - stationTypeOrder(b.key) || a.label.localeCompare(b.label, 'tr'));
}

/** Salt okunur tarife listesi. Tanım ve düzenleme yönetim panelinde. */
export default function Tariffs() {
  const [rows, setRows] = useState([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      setError('');
      setLoading(true);
      const res = await listTariffs();
      setRows(res?.data || []);
    } catch (err) {
      console.error(err);
      setError('Tarifeler yüklenemedi. İnternet bağlantınızı ve cihaz eşleşmesini kontrol edin.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return (
    <main className="main">
      <Top title="Tarifeler" right={<Button variant="secondary" loading={loading && rows.length > 0} onClick={refresh}><RefreshCw {...sm} />Yenile</Button>} />
      <div className="scroll narrow">
        <p className="soft">Tarifeler burada yalnızca görüntülenir. Değiştirmek için yönetim panelini kullanın.</p>
        {error && <p className="err" role="alert">{error}</p>}
        {loading && !rows.length && <Loading />}
        {!loading && !error && !rows.length && <EmptyState title="Henüz tarife yok" description="Yönetim panelinden tarife ekleyip Yenile düğmesine basın." />}
        {groupTariffs(rows).map((group) => (
          <section key={group.key} className="group">
            <header><h2>{group.label}</h2><span>{group.rows.length} tarife</span></header>
            <div className="sheet tbl fix trf">
              <table>
                <thead><tr><th>Tarife</th><th className="r">Saatlik</th><th className="r">Açılış</th><th className="r">Ücretsiz</th><th className="hide">Dönem fiyatı</th></tr></thead>
                <tbody>
                  {group.rows.map((tariff) => (
                    <tr key={tariff.id}>
                      <td><b>{tariff.name}</b>{tariff.isDefault && <span className="st" data-o="">Varsayılan</span>}</td>
                      <td className="num r"><b>{tl(tariff.hourlyRate)}</b></td>
                      <td className="num r" data-l="Açılış">{Number(tariff.openingFee) ? tl(tariff.openingFee) : 'Yok'}</td>
                      <td className="num r" data-l="Ücretsiz">{tariff.freeMinutes ? `${tariff.freeMinutes} dk` : 'Yok'}</td>
                      <td className="hide" data-l="Dönem fiyatı">{tariff.schedules?.length ? `${tariff.schedules.length} dönem` : 'Yok'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
