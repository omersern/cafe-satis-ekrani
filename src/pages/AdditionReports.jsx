import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight, RotateCcw } from 'lucide-react';
import { EmptyState } from '@/components/arc/empty-state/empty-state';
import { SearchField } from '@/components/arc/search-field/search-field';
import ConfirmDialog from '../components/sale/ui/ConfirmDialog';
import { Button, Head, Loading, Top, pull, sm, tl } from '../components/ui/ui';
import { useAuth } from '../context/AuthContext';
import useEscapeClose from '../hooks/useEscapeClose';
import { apiJson } from '../lib/api';
import { PERMS } from '../lib/permissions';
import { ROUTES } from '../lib/routes';
import { saleApi } from '../lib/saleApi';

const tableLabel = (addition) => [addition?.table_category, addition?.table_name].filter(Boolean).join(', ') || 'Hızlı satış';

const closedAt = (addition) => (addition.closed_time || addition.time)?.slice(0, 5) || '';

export default function AdditionReports() {
  const [rows, setRows] = useState([]);
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState(''); // listelenen arama
  const [confirmReopen, setConfirmReopen] = useState(false);
  const [reopening, setReopening] = useState(false);
  const navigate = useNavigate();
  const { can } = useAuth();
  const [pagination, setPagination] = useState({ page: 1, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  useEscapeClose(() => setDetail(null), Boolean(detail));

  const load = useCallback(async (nextPage = 1, term = '') => {
    setLoading(true);
    setError('');
    try {
      const query = new URLSearchParams({ page: String(nextPage), limit: '50' });
      if (term.trim()) query.set('search', term.trim());
      const { data } = await apiJson(`/app/reports/list?${query}`, { method: 'GET' });
      if (!data?.status) throw new Error(data?.message || 'Adisyonlar alınamadı.');
      setRows(data.data || []);
      setPagination(data.pagination || { page: nextPage, total: 0, totalPages: 1 });
    } catch (err) {
      setError(err?.message || 'Adisyonlar alınamadı.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(1, ''); }, [load]);
  const find = (value) => { setSearch(value); setTerm(value); load(1, value); };

  const loadDetail = async (addition) => {
    setDetail({ addition, data: null });
    setDetailLoading(true);
    try {
      const { data } = await apiJson('/app/reports/detail', {
        method: 'POST',
        body: JSON.stringify({ addition_id: addition.id }),
      });
      if (!data?.status) throw new Error(data?.message || 'Detay alınamadı.');
      setDetail({ addition, data: data.data });
    } catch (err) {
      setError(err?.message || 'Adisyon detayı alınamadı.');
    } finally {
      setDetailLoading(false);
    }
  };

  /** Kapalı adisyonu düzenleme modunda satış ekranında açar. */
  const reopen = async (id) => {
    setReopening(true);
    setError('');
    try {
      await saleApi('/app/addition/reopen', { method: 'POST', body: JSON.stringify({ addition_id: id }) });
      await Promise.all(['table_id', 'table_id_name', 'table_category_name', 'station_meta'].map((key) => window.env.removeKey(key)));
      await window.env.addKey('addition_id', id);
      await window.env.addKey('is_edit_mode', true);
      navigate(ROUTES.sale);
    } catch (err) {
      setError(err.message || 'Adisyon yeniden açılamadı.');
      setReopening(false);
    }
  };

  const shown = detail?.data?.addition || detail?.addition;
  return (
    <main className="main">
      <Top
        title="Adisyonlar"
        right={(
          <form className="w240" role="search" onSubmit={(event) => { event.preventDefault(); find(search); }}>
            <SearchField
              label="Adisyon numarası"
              placeholder="Numara yazıp Enter"
              inputMode="numeric"
              enterKeyHint="search"
              value={search}
              onValueChange={(value) => { if (!value && term) find(''); else setSearch(value); }}
              autoComplete="off"
            />
          </form>
        )}
      />
      <div className="split" data-d={detail ? '' : undefined} onClick={(event) => { if (event.target === event.currentTarget) setDetail(null); }}>
        <div className="scroll">
          {error && <p className="err" role="alert"><span>{error}</span><Button variant="secondary" size="sm" onClick={() => load(pagination.page, term)}>Tekrar dene</Button></p>}
          <div className="sheet tbl bl">
            {rows.length > 0 && (
              <table>
                <thead><tr><th>No</th><th>Kapanış</th><th>Masa</th><th className="r">Ürün</th><th className="hide">Ödeme</th><th className="r">Tutar</th><th>Durum</th></tr></thead>
                <tbody>
                  {rows.map((addition) => (
                    <tr key={addition.id} data-on={detail?.addition.id === addition.id || undefined} onClick={() => loadDetail(addition)}>
                      <td><button type="button" className="lnk num" aria-label={`Adisyon ${addition.id} detayı`}>{addition.id}</button></td>
                      <td className="num">{closedAt(addition)}</td>
                      <td>{tableLabel(addition)}</td>
                      <td className="num r">{addition.product_count ?? 0}</td>
                      <td className="hide">{addition.payment_methods || <span className="soft">Alınmadı</span>}</td>
                      <td className="num r">{tl(addition.total_sales)}</td>
                      <td>{Number(addition.status) === 0 ? <span className="st" data-o="">Açık</span> : <span className="st">Kapalı</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {loading && !rows.length && <Loading />}
            {!loading && !rows.length && (
              <div className="none2">
                <EmptyState
                  title={term ? `${term} numaralı adisyon bulunamadı` : 'Bugün kapanan adisyon yok'}
                  description={term ? 'Numarayı kontrol edin ya da aramayı temizleyin.' : 'Hesabı kapanan adisyonlar burada listelenir.'}
                  action={term ? <Button variant="secondary" onClick={() => find('')}>Aramayı temizle</Button> : undefined}
                />
              </div>
            )}
          </div>
          {rows.length > 0 && (
            <div className="pager">
              <span className="soft num">{pagination.total} kayıt, sayfa {pagination.page} / {pagination.totalPages}</span>
              <i className="grow" />
              <Button variant="secondary" disabled={loading || pagination.page <= 1} onClick={() => load(pagination.page - 1, term)}><ChevronLeft {...sm} />Önceki</Button>
              <Button variant="secondary" disabled={loading || pagination.page >= pagination.totalPages} onClick={() => load(pagination.page + 1, term)}>Sonraki<ChevronRight {...sm} /></Button>
            </div>
          )}
        </div>
        {detail && (
          <section
            key={detail.addition.id}
            className="det"
            aria-label={`Adisyon ${detail.addition.id}`}
            onPointerDown={(event) => { if (event.target.closest('.ph')) pull(event, event.currentTarget, () => setDetail(null)); }}
          >
            <Head title={`Adisyon ${detail.addition.id}`} sub={[tableLabel(shown), closedAt(detail.addition)].filter(Boolean).join(', ')} close={() => setDetail(null)} />
            <div className="pb">
              {detailLoading && <Loading />}
              {!detailLoading && detail.data && (
                <>
                  <div className="dl">
                    <h3>Ürünler</h3>
                    {detail.data.products?.map((product) => (
                      <div key={product.id} className="kv">
                        <span>{Number(product.amount) !== 1 && `${Number(product.amount)} `}{product.product_name}{product.variant_display && <small>{product.variant_display}</small>}</span>
                        <span className="num">{tl(Number(product.price) * Number(product.amount))}</span>
                      </div>
                    ))}
                  </div>
                  <div className="dl">
                    <h3>Ödemeler</h3>
                    {detail.data.payments?.map((payment) => (
                      <div key={payment.id} className="kv"><span>{payment.payment_method_name || 'Ödeme'}</span><span className="num">{tl(payment.amount)}</span></div>
                    ))}
                    {!detail.data.payments?.length && <p className="soft">Ödeme alınmadı.</p>}
                  </div>
                </>
              )}
            </div>
            <footer className="pf">
              <div className="sum"><span>Toplam</span><b className="num tot">{tl(detail.addition.total_sales)}</b></div>
              {can(PERMS.SELL_PRODUCTS) && Number(detail.addition.status) === 1 && (
                <Button variant="secondary" size="lg" loading={reopening} onClick={() => setConfirmReopen(true)}><RotateCcw {...sm} />Yeniden aç</Button>
              )}
            </footer>
          </section>
        )}
      </div>
      <ConfirmDialog
        open={confirmReopen && Boolean(detail)}
        title={`Adisyon ${detail?.addition.id} yeniden açılsın mı?`}
        message="Satış ekranında düzenleme modunda açılır. İsterseniz eski haline döndürebilirsiniz."
        confirmLabel="Yeniden aç"
        tone="primary"
        onConfirm={() => reopen(detail.addition.id)}
        onCancel={() => setConfirmReopen(false)}
      />
    </main>
  );
}
