import { useCallback, useEffect, useState } from 'react';
import CampaignModal from '../components/sale/modals/CampaignModal';
import ConfirmDialog from '../components/sale/ui/ConfirmDialog';
import SaleToast from '../components/sale/ui/SaleToast';
import { usePermissions } from '../hooks/usePermissions';
import { CAMPAIGN_PERMISSIONS, TABLE_TIMER_PERMISSIONS } from '../lib/permissions';
import { loadSaleCatalog, readSaleCatalogCache } from '../lib/saleCatalog';

/** Kampanya satışı ve bugünün kartları, masaya bağlı olmadan */
export default function Campaigns() {
  const { hasPermission } = usePermissions();
  const [catalog, setCatalog] = useState(readSaleCatalogCache);
  const [toast, setToast] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const clearToast = useCallback(() => setToast(null), []);
  const showError = (message) => setToast({ message: String(message), tone: 'error' });

  useEffect(() => {
    if (!catalog) loadSaleCatalog().then(setCatalog).catch(() => setToast({ message: 'Ödeme yöntemleri yüklenemedi.', tone: 'error' }));
  }, [catalog]);

  return (
    <>
      <CampaignModal
        paymentMethods={catalog?.paymentMethods || []}
        can={{
          sell: hasPermission(CAMPAIGN_PERMISSIONS.SELL),
          cancel: hasPermission(CAMPAIGN_PERMISSIONS.CANCEL),
          start: hasPermission(TABLE_TIMER_PERMISSIONS.START),
          stop: hasPermission(TABLE_TIMER_PERMISSIONS.STOP),
        }}
        onChanged={() => {}}
        onNotice={(message) => setToast({ message, tone: 'success' })}
        onError={showError}
        onConfirm={setConfirm}
      />
      <ConfirmDialog open={Boolean(confirm)} {...confirm} onCancel={() => setConfirm(null)} />
      <SaleToast message={toast?.message} tone={toast?.tone} onDismiss={clearToast} />
    </>
  );
}
