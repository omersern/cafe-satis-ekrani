import { useCallback, useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import HourlyChart from '../components/metro/HourlyChart';
import { Button, Loading, Top } from '../components/ui/ui';
import { apiJson } from '../lib/api';
import { usePermissions } from '../hooks/usePermissions';
import { ROUTES } from '../lib/routes';

const EMPTY_DAY = Array.from({ length: 24 }, (_, hour) => ({ hour: `${String(hour).padStart(2, '0')}:00`, amount: 0, sales: 0 }));

const Stat = ({ label, value, sub, good }) => (
  <div>
    <span>{label}</span>
    <b className="num">{value}</b>
    {sub && <small data-g={good || undefined}>{sub}</small>}
  </div>
);

export default function Metro() {
  const navigate = useNavigate();
  const { hasPermission, ready: permissionsReady } = usePermissions();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      setError('');
      const [salesResponse, dashboardResponse] = await Promise.all([
        apiJson('/app/metro/total_sales', { method: 'GET' }),
        apiJson('/app/metro/dashboard', { method: 'GET' }),
      ]);
      const salesResult = salesResponse.data;
      const dashboardResult = dashboardResponse.data;
      if (!salesResponse.response.ok || !salesResult?.status || !salesResult.data) {
        throw new Error(salesResult?.message || 'Ciro bilgisi buluttan alınamadı');
      }
      if (!dashboardResponse.response.ok || !dashboardResult?.status || !dashboardResult.data) {
        throw new Error(dashboardResult?.message || 'Dashboard bilgisi buluttan alınamadı');
      }

      const sales = salesResult.data;
      const dashboard = dashboardResult.data;
      setData({
        sales: {
          ciro: sales.total_payments,
          totalPayments: sales.total_payments,
          totalSales: sales.total_sales,
          ciroHedefUp: Boolean(sales.ciro_hedef_up),
        },
        day: sales.day_status ? { status: 'open', source: 'cloud' } : null,
        kitchenPendingCount: Number(dashboard.kitchenPendingCount || 0),
        lowStocks: dashboard.lowStocks || [],
        hourlyTrend: dashboard.hourlyTrend || [],
      });
    } catch (err) {
      console.error(err);
      setError(err?.message || 'Bulut verilerine bağlanılamadı');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!permissionsReady || !hasPermission('reports.sales')) return undefined;
    refresh();
    window.addEventListener('wpos:tables-refresh', refresh);
    window.addEventListener('wpos:kitchen-refresh', refresh);
    return () => {
      window.removeEventListener('wpos:tables-refresh', refresh);
      window.removeEventListener('wpos:kitchen-refresh', refresh);
    };
  }, [refresh, permissionsReady, hasPermission]);

  if (!permissionsReady) return <main className="main"><Loading /></main>;
  if (!hasPermission('reports.sales')) return <Navigate to={ROUTES.sale} replace />;

  const sales = data?.sales || {};
  const waiting = loading && !data;
  return (
    <main className="main">
      <Top title="Genel bakış" />
      <div className="scroll narrow">
        {error && <p className="err" role="alert"><span>{error}</span><Button variant="secondary" size="sm" onClick={refresh}>Tekrar dene</Button></p>}
        {!loading && !error && !data?.day && (
          <div className="hint warn">
            <span><b>Gün başlatılmadı.</b> Satış ekranı ve bilgisayar oturumları kapalı.</span>
            <i className="grow" />
            <Button variant="secondary" size="sm" onClick={() => navigate(ROUTES.day)}>Gün işlemlerine git</Button>
          </div>
        )}
        {waiting ? <Loading /> : (
          <>
            <div className="stats">
              <Stat label="Günlük ciro" value={sales.ciro || '₺0,00'} sub={sales.ciroHedefUp ? 'Hedef geçildi' : null} good />
              <Stat label="Toplam satış" value={sales.totalSales || '₺0,00'} sub={`${sales.totalPayments || '₺0,00'} ödeme`} />
              <Stat label="Mutfak" value={data?.kitchenPendingCount || 0} sub="bekleyen sipariş" />
              <Stat label="Düşük stok" value={data?.lowStocks?.length || 0} sub="ürün uyarıda" />
            </div>
            <section className="group">
              <header><h2>Saatlik satış</h2></header>
              <div className="sheet"><HourlyChart data={data?.hourlyTrend?.length ? data.hourlyTrend : EMPTY_DAY} /></div>
            </section>
          </>
        )}
      </div>
    </main>
  );
}
