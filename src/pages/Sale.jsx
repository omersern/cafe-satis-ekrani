import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ChevronRight, Layers, Plus, ReceiptText } from 'lucide-react';
import { Badge } from '@/components/arc/badge/badge';
import SegmentedControl from '@/components/arc/segmented-control/segmented-control';
import Cart, { SessionSection } from '../components/sale/Cart';
import SaleOverlayLoader from '../components/sale/SaleOverlayLoader';
import KitchenView from '../components/sale/KitchenView';
import NetworkAlert from '../components/sale/NetworkAlert';
import PaymentModal from '../components/sale/PaymentModal';
import ProductGrid, { isBundleProduct } from '../components/sale/ProductGrid';
import TablesView from '../components/sale/TablesView';
import OperationHistoryModal from '../components/sale/modals/OperationHistoryModal';
import VariantModal from '../components/sale/VariantModal';
import BundleModal from '../components/sale/BundleModal';
import AdditionSettingsModal from '../components/sale/modals/AdditionSettingsModal';
import CustomerModal from '../components/sale/modals/CustomerModal';
import EditAdditionModal from '../components/sale/modals/EditAdditionModal';
import OpenAdditionsModal from '../components/sale/modals/OpenAdditionsModal';
import PriceChangeModal from '../components/sale/modals/PriceChangeModal';
import AmountChangeModal from '../components/sale/modals/AmountChangeModal';
import DiscountModal from '../components/sale/modals/DiscountModal';
import CampaignModal from '../components/sale/modals/CampaignModal';
import StartTableModal from '../components/sale/modals/StartTableModal';
import TimerTableModal from '../components/sale/modals/TimerTableModal';
import ConfirmDialog from '../components/sale/ui/ConfirmDialog';
import SaleToast from '../components/sale/ui/SaleToast';
import { useLoginRequests } from '../components/sale/LoginRequestsNotifier';
import SessionActionsModal from '../components/SessionActionsModal';
import { Button, Head, Loading, Money, buzz, ic, keyBelongsToTarget, mob, mt, pull, sm, tl } from '../components/ui/ui';
import useNetworkStatus from '../hooks/useNetworkStatus';
import useSaleLoading from '../hooks/useSaleLoading';
import { purgeLegacyDraftKeys } from '../lib/additionFormat';
import { runSaleTransaction } from '../lib/saleLoading';
import { removeSplitBillPlan } from '../lib/splitBillStore';
import { applyTimeLineRounding, computeCartTotals } from '../lib/additionDiscount';
import { hasCampaigns } from '../lib/campaigns';
import { ADDITION_PERMISSIONS, CAMPAIGN_PERMISSIONS, TABLE_PERMISSIONS, TABLE_TIMER_PERMISSIONS } from '../lib/permissions';
import { usePermissions } from '../hooks/usePermissions';
import {
  endSession,
  extendSession,
  filterTariffsByServiceType,
  getPaymentPermission,
  getTablesState,
  listActiveSessions,
  listTableTimers,
  listTariffs,
  startTableTimer,
  stopTableTimer,
} from '../lib/api';
import { isTimerTable } from '../lib/stationTypes';
import { saleApi, saleApiJson } from '../lib/saleApi';
import { loadSaleCatalog, refreshSaleCatalog, readSaleCatalogCache } from '../lib/saleCatalog';
import { indexTimers, toTables } from '../lib/tableState';
import { getTableAdditionId } from '../lib/tableTransfer';

const VIEWS = ['hizli-satis', 'masalar', 'mutfak'];
const EMPTY_CATALOG = {
  categories: [], products: [], variantGroups: [], variants: [], bundleGroups: [], bundleOptions: [], bundleFixedItems: [], paymentMethods: [],
};
const viewMotion = {
  enter: (direction) => ({ opacity: 0, x: 56 * direction }),
  show: { opacity: 1, x: 0 },
  leave: (direction) => ({ opacity: 0, x: -32 * direction, transition: { duration: mt.duration.exit } }),
};

export default function Sale() {
  const location = useLocation();
  const [currentView, setView] = useState(location.state?.view || VIEWS[0]);
  const direction = useRef(1);
  const gridRef = useRef(null);
  const [pendingKitchenOrders, setPendingKitchenOrders] = useState(0);
  const [isEditMode, setIsEditMode] = useState(false);
  const [tableInfo, setTableInfo] = useState(null);
  const [selectedStation, setSelectedStation] = useState(null);

  const [catalog, setCatalog] = useState(() => readSaleCatalogCache() || EMPTY_CATALOG);
  const [catalogReady, setCatalogReady] = useState(() => Boolean(readSaleCatalogCache()));

  const [cart, setCart] = useState(null);
  const [switching, setSwitching] = useState(false);
  const cartRef = useRef(null);
  const getAdditionDetailsRef = useRef(null);
  const additionDetailsInFlightRef = useRef(null);
  const lastAdditionDetailsRef = useRef(null);
  const additionDetailsVersionRef = useRef(0);
  const tariffListRef = useRef({ at: 0, list: [] });
  const [activeModal, setActiveModal] = useState(null);
  const [modalData, setModalData] = useState({});
  const [sheet, setSheet] = useState(false); // yalnızca telefon: panel alttan açık mı
  const [moving, setMoving] = useState(null);
  const paneRef = useRef(null);

  // Ekran hemen değişir, sunucu istekleri sırayla gider. Henüz gitmemiş işler Map'lerde birikir.
  const tailRef = useRef(Promise.resolve());
  const pendingRef = useRef(0);
  const dirtyRef = useRef(false);
  const addJobs = useRef(new Map());
  const amountJobs = useRef(new Map());
  const [pendingAdds, setPendingAdds] = useState(() => new Map());
  const [pendingAmounts, setPendingAmounts] = useState(() => new Map());

  useEffect(() => {
    // Ödeme ekranı ilk kez açıldığında izin isteği beklemesin.
    getPaymentPermission().catch(() => {});
  }, []);
  const [isPaymentLoading, setIsPaymentLoading] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [toast, setToast] = useState(null);
  const [managedSession, setManagedSession] = useState(null);
  const [managedTimer, setManagedTimer] = useState(null);
  const [tablesRevision, setTablesRevision] = useState(0);
  const refreshStationSeqRef = useRef(0);

  const { hasPermission, refreshPermissions } = usePermissions();
  const canApplyDiscount = hasPermission(ADDITION_PERMISSIONS.DISCOUNT);
  const canStartTimer = hasPermission(TABLE_TIMER_PERMISSIONS.START);
  const canStopTimer = hasPermission(TABLE_TIMER_PERMISSIONS.STOP);
  const canMoveTables = hasPermission(TABLE_PERMISSIONS.TRANSFER);
  const login = useLoginRequests();
  const networkStatus = useNetworkStatus();
  const isApiLoading = useSaleLoading();

  useEffect(() => {
    refreshPermissions();
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshPermissions();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refreshPermissions]);

  useEffect(() => {
    listTariffs().then((response) => {
      tariffListRef.current = { at: Date.now(), list: response?.data || [] };
    }).catch(() => {});
  }, []);

  const setCurrentView = useCallback((next) => {
    setView((current) => {
      direction.current = VIEWS.indexOf(next) >= VIEWS.indexOf(current) ? 1 : -1;
      return next;
    });
    if (next !== 'masalar') setMoving(null);
  }, []);
  const clearToast = useCallback(() => setToast(null), []);
  const showError = useCallback((text) => setToast({ text: String(text), tone: 'error' }), []);
  const showNotice = useCallback((text) => setToast({ text: String(text), tone: 'success' }), []);
  const openConfirm = useCallback((config) => setConfirm(config), []);
  const closeConfirm = useCallback(() => setConfirm(null), []);
  const managedMachineId = managedSession?.computer?.machineId;
  const refreshManagedSession = useCallback(async () => {
    if (!managedMachineId) return;
    const response = await listActiveSessions();
    const session = (response?.data || []).find(
      (item) => String(item.machineId) === String(managedMachineId)
    );
    if (session) setManagedSession((current) => current ? { ...current, session } : null);
    else setManagedSession(null);
  }, [managedMachineId]);

  useEffect(() => {
    if (!managedMachineId) return undefined;
    window.addEventListener('wpos:tables-refresh', refreshManagedSession);
    return () => window.removeEventListener('wpos:tables-refresh', refreshManagedSession);
  }, [managedMachineId, refreshManagedSession]);

  const selectedMachineId = selectedStation?.machineId;
  const selectedTableId = selectedStation?.cloudId || selectedStation?.id;

  /** Masanın son halini getirir: { table, timer, additionId } */
  const loadStation = useCallback(async (tableId) => {
    const state = await getTablesState();
    if (!state?.status) return null;
    const table = toTables(state.data?.stations || [], state.data?.sessions || [], state.data?.additions || [])
      .find((item) => String(item.id) === String(tableId));
    if (!table) return null;
    const timer = indexTimers(state.data?.timers)[tableId] || null;
    return { table: { ...table, session: table.session || null, timer }, additionId: getTableAdditionId(table, timer) };
  }, []);

  const refreshSelectedStation = useCallback(async () => {
    if (!tableInfo || !selectedTableId) return;
    const seq = ++refreshStationSeqRef.current;
    try {
      const found = await loadStation(selectedTableId);
      if (!found || seq !== refreshStationSeqRef.current) return;
      setSelectedStation((current) => (current ? { ...current, ...found.table } : current));
      // Boş masada başka bir kasa ya da giriş onayı adisyon açtıysa panele gelsin
      if (!cartRef.current && found.additionId && !pendingRef.current) {
        await getAdditionDetailsRef.current(found.additionId, { silent: true });
      }
    } catch { /* oturum göstergesi, sessiz yenileme */ }
  }, [loadStation, tableInfo, selectedTableId]);

  useEffect(() => {
    if (!tableInfo || !selectedTableId) return undefined;
    let refreshTimer = null;
    const onRefresh = () => {
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        refreshSelectedStation();
        const additionId = cartRef.current?.addition?.id;
        if (additionId && !pendingRef.current) getAdditionDetailsRef.current?.(additionId, { silent: true });
      }, 250);
    };
    window.addEventListener('wpos:tables-refresh', onRefresh);
    return () => {
      clearTimeout(refreshTimer);
      window.removeEventListener('wpos:tables-refresh', onRefresh);
    };
  }, [tableInfo, selectedTableId, refreshSelectedStation]);

  useEffect(() => {
    if (tablesRevision > 0) refreshSelectedStation();
  }, [tablesRevision, refreshSelectedStation]);

  const syncTableInfoFromStore = useCallback(async () => {
    const [tableId, tableName, tableCategoryName] = await Promise.all([
      window.env.getKey('table_id'),
      window.env.getKey('table_id_name'),
      window.env.getKey('table_category_name'),
    ]);
    if (tableId && tableName) {
      setTableInfo({ name: tableName, category: tableCategoryName || 'Genel' });
    } else {
      setTableInfo(null);
    }
  }, []);

  const getAdditionDetails = useCallback(async (additionId, { silent = false, force = false } = {}) => {
    if (!additionId) {
      cartRef.current = null;
      setCart(null);
      await window.env.removeKey('addition_id');
      await syncTableInfoFromStore();
      return;
    }

    const requestKey = String(additionId);
    const requestVersion = force
      ? ++additionDetailsVersionRef.current
      : additionDetailsVersionRef.current;
    const lastLoaded = lastAdditionDetailsRef.current;
    if (!force && silent && lastLoaded?.key === requestKey && Date.now() - lastLoaded.at < 1000) return;
    const inFlight = additionDetailsInFlightRef.current;
    if (!force && inFlight?.key === requestKey) return inFlight.promise;

    let finishRequest;
    const request = new Promise((resolve) => { finishRequest = resolve; });
    additionDetailsInFlightRef.current = { key: requestKey, promise: request };

    try {
      const { data: response } = await saleApiJson('/app/addition/detail', {
        method: 'POST',
        body: JSON.stringify({ addition_id: additionId }),
        skipLoading: silent,
      });

      if (requestVersion !== additionDetailsVersionRef.current) return;
      if (!response?.status || !response.data?.addition) {
        if (response?.errors?.title === 'cannot-find-this-addition-id') {
          await getAdditionDetails(null);
        }
        return;
      }

      const timer = response.data.timer || null;

      let products = response.data.products || [];
      if (timer?.tariffId && timer?.timeLineId) {
        if (Date.now() - tariffListRef.current.at > 60000) {
          const tariffRes = await listTariffs();
          tariffListRef.current = { at: Date.now(), list: tariffRes?.data || [] };
        }
        const tariff = tariffListRef.current.list.find((item) => Number(item.id) === Number(timer.tariffId));
        products = applyTimeLineRounding(products, timer, tariff);
      }

      // Kapatma sonrası gelen yeni yanıt, kapatma öncesinde başlatılan eski isteği geçersiz kılar.
      if (requestVersion !== additionDetailsVersionRef.current) return;

      cartRef.current = { ...response.data, products, timer };
      setCart(cartRef.current);
      lastAdditionDetailsRef.current = { key: requestKey, at: Date.now() };
      setSelectedStation((current) => (current ? { ...current, timer } : current));
      await window.env.addKey('addition_id', additionId);

      if (response.data.table?.name) {
        const name = response.data.table.name;
        const category = response.data.table.category_name;
        setTableInfo((prev) => (
          prev?.name === name && prev?.category === category
            ? prev
            : { name, category }
        ));
        await window.env.addKey('table_id', response.data.table.id);
        await window.env.addKey('table_id_name', name);
        await window.env.addKey('table_category_name', category);
      } else {
        const keptName = await window.env.getKey('table_id_name');
        if (keptName) {
          await syncTableInfoFromStore();
        } else {
          await window.env.removeKey('table_id');
          await window.env.removeKey('table_id_name');
          await window.env.removeKey('table_category_name');
          setTableInfo(null);
        }
      }
    } catch (error) {
      if (requestVersion !== additionDetailsVersionRef.current) return;
      showError(`Adisyon detayları alınamadı: ${error.message}`);
      await getAdditionDetails(null);
    } finally {
      finishRequest();
      if (additionDetailsInFlightRef.current?.promise === request) {
        additionDetailsInFlightRef.current = null;
      }
    }
  }, [showError, syncTableInfoFromStore]);
  getAdditionDetailsRef.current = getAdditionDetails;

  const loadPendingKitchenOrders = useCallback(async () => {
    try {
      const response = await saleApi('/app/kitchen/pending-count', { method: 'GET', skipLoading: true });
      setPendingKitchenOrders(response.count || 0);
    } catch {
      // sessiz
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function initialize() {
      try {
        const loaded = readSaleCatalogCache() || await loadSaleCatalog();
        if (!active) return;
        setCatalog(loaded);
        setCatalogReady(true);

        const [editMode, additionId, station] = await Promise.all([
          window.env.getKey('is_edit_mode'),
          window.env.getKey('addition_id'),
          window.env.getKey('station_meta'),
        ]);
        await purgeLegacyDraftKeys();
        if (!active) return;
        setIsEditMode(editMode === true);
        setSelectedStation(station || null);
        await syncTableInfoFromStore();
        if (additionId) await getAdditionDetails(additionId, { silent: true });
        if (active && station) setTablesRevision((value) => value + 1);
      } catch (error) {
        if (active) showError(error.message || 'Veriler yüklenirken hata oluştu.');
      }
    }
    initialize();
    return () => { active = false; };
  }, [getAdditionDetails, showError, syncTableInfoFromStore]);

  useEffect(() => {
    const refreshCatalog = () => refreshSaleCatalog().then(setCatalog).catch(() => {});
    if (readSaleCatalogCache()) refreshCatalog();
    window.addEventListener('wpos:catalog-refresh', refreshCatalog);
    return () => window.removeEventListener('wpos:catalog-refresh', refreshCatalog);
  }, []);

  useEffect(() => {
    loadPendingKitchenOrders();
    window.addEventListener('wpos:kitchen-refresh', loadPendingKitchenOrders);
    return () => window.removeEventListener('wpos:kitchen-refresh', loadPendingKitchenOrders);
  }, [loadPendingKitchenOrders]);

  const closeModal = useCallback(() => {
    setActiveModal(null);
    setModalData({});
  }, []);

  const openModal = useCallback(async (name, data = {}) => {
    await tailRef.current; // sıradaki sepet işlemleri bitsin, pencere güncel tutarla açılsın
    let next = data;
    if (name === 'payment') {
      try {
        const permission = await getPaymentPermission();
        // Ödeme izni kapalı cihaz yine Cari'ye yazabilir; pencere yalnızca Cari'yi gösterir.
        next = { ...data, currentAccountOnly: !permission?.status || !permission.data?.enabled };
      } catch {
        showError('Ödeme izni kontrol edilemedi. Tekrar deneyin.');
        return;
      }
    }
    setModalData(next);
    setActiveModal(name);
    setSheet(true);
  }, [showError]);

  useEffect(() => {
    const handleSpaceToPay = (event) => {
      if (
        event.code !== 'Space'
        || event.repeat
        || event.defaultPrevented
        || event.ctrlKey
        || event.metaKey
        || event.altKey
        || keyBelongsToTarget(event)
        || currentView === 'mutfak'
        || !cart?.addition?.id
        || activeModal
        || moving
        || confirm
        || managedSession
        || managedTimer
        || isPaymentLoading
        || document.querySelector('dialog[open],[role=menu],.npop')
      ) return;
      event.preventDefault();
      openModal('payment');
    };
    window.addEventListener('keydown', handleSpaceToPay);
    return () => window.removeEventListener('keydown', handleSpaceToPay);
  }, [activeModal, cart?.addition?.id, confirm, currentView, isPaymentLoading, managedSession, managedTimer, moving, openModal]);

  /** İşi sıraya koyar; sıra boşalınca adisyon bir kez yenilenir. */
  const enqueue = useCallback((job) => {
    pendingRef.current += 1;
    const refresh = async () => {
      dirtyRef.current = false;
      const additionId = await window.env.getKey('addition_id');
      if (additionId) await getAdditionDetails(additionId, { silent: true, force: true });
      setPendingAdds(new Map(addJobs.current));
      setPendingAmounts(new Map(amountJobs.current));
    };
    const run = tailRef.current.then(() => runSaleTransaction(async () => {
      try {
        additionDetailsVersionRef.current += 1; // yoldaki eski yanıt yeni değişikliği ezmesin
        await job(async () => { if (dirtyRef.current) await refresh(); });
      } finally {
        dirtyRef.current = true;
        pendingRef.current -= 1;
        if (!pendingRef.current) await refresh();
      }
    }));
    tailRef.current = run.catch(() => {});
    return run;
  }, [getAdditionDetails]);

  const postProduct = useCallback(async (productId, amount, selectedVariants = {}, finalPrice, note = '', bundleData = null) => {
    const additionId = await window.env.getKey('addition_id');
    const line = {
      product_id: productId,
      // Çevrimdışı adisyon ürün adını sunucudan çekemez; katalogdan taşıyoruz.
      product_name: catalog.products.find((item) => Number(item.id) === Number(productId))?.name || null,
      amount,
      variants: selectedVariants,
      final_price: finalPrice,
      note: note || null,
      ...(bundleData?.length ? { bundle_data: bundleData } : {}),
    };
    if (additionId) {
      await saleApi('/app/addition/product/add', {
        method: 'POST',
        skipLoading: true,
        body: JSON.stringify({ ...line, addition_id: additionId }),
      });
      return;
    }
    const response = await saleApi('/app/addition/create', {
      method: 'POST',
      skipLoading: true,
      body: JSON.stringify({ ...line, type: 1, table_id: (await window.env.getKey('table_id')) || 0 }),
    });
    await window.env.addKey('addition_id', response.data.addition_id);
  }, [catalog.products]);

  const postAmount = useCallback(async (lineId, amount) => {
    const additionId = await window.env.getKey('addition_id');
    if (!additionId) return;
    await saleApi('/app/addition/product/change', {
      method: 'POST',
      skipLoading: true,
      body: JSON.stringify({ type: 'amount', product_id: lineId, amount, addition_id: additionId }),
    });
  }, []);

  const handleSelectProduct = useCallback(async (...line) => {
    try {
      await enqueue(() => postProduct(...line));
      closeModal();
      if (mob()) setSheet(false);
    } catch (error) {
      showError(error.message);
      throw error;
    }
  }, [closeModal, enqueue, postProduct, showError]);

  /** Aynı ürün sepette yalın haliyle varsa adedi artar, yoksa yeni satır açılır. */
  const addPlainProduct = (product) => {
    const { id } = product;
    const waiting = addJobs.current.has(id);
    addJobs.current.set(id, (addJobs.current.get(id) || 0) + 1);
    setPendingAdds((current) => new Map(current).set(id, (current.get(id) || 0) + 1));
    if (waiting) return;
    enqueue(async (refreshIfStale) => {
      await refreshIfStale();
      const count = addJobs.current.get(id);
      addJobs.current.delete(id);
      const current = cartRef.current;
      // Masada mutfağa giden ürün hep yeni satır: gönderilmiş satırın artan adedi mutfağa düşmez.
      const canMerge = current && (!current.table || Number(product.send_kitchen) === 0);
      const line = canMerge && current.products.find((item) => Number(item.product_id) === Number(id)
        && Number(item.id) !== Number(current.timer?.timeLineId)
        && Number(item.product_price) === Number(product.sell_price)
        && !Number(item.payed_amount) && !item.note
        && !item.bundle_data?.length && !item.bundle_display
        && !item.variant_display && !Object.keys(item.selected_variants || {}).length);
      if (line) await postAmount(line.id, Number(line.amount) + count);
      else await postProduct(id, count, {}, parseFloat(product.sell_price), '');
    }).catch((error) => showError(error.message));
  };

  const handleProductOptions = useCallback(async (product) => {
    const isBundle = isBundleProduct(product);
    if (isBundle) {
      const productId = Number(product.id);
      const hasConfig = [...catalog.bundleGroups, ...catalog.bundleFixedItems].some((item) => Number(item.product_id) === productId);
      if (!hasConfig) {
        try {
          setCatalog(await refreshSaleCatalog());
        } catch {
          showError('Menü içeriği yüklenemedi. Katalog senkronunu deneyin.');
        }
      }
    }
    openModal(isBundle ? 'bundle' : 'quantity', { product });
  }, [catalog.bundleGroups, catalog.bundleFixedItems, openModal, showError]);

  const handleAddProduct = (product) => {
    if (switching || isPaymentLoading) return;
    if (isBundleProduct(product) || catalog.variantGroups.some((group) => Number(group.product_id) === Number(product.id))) {
      handleProductOptions(product);
      return;
    }
    buzz();
    if (activeModal) closeModal();
    addPlainProduct(product);
  };

  const handleAmountChange = (line, amount) => {
    const waiting = amountJobs.current.has(line.id);
    amountJobs.current.set(line.id, amount);
    setPendingAmounts((current) => new Map(current).set(line.id, amount));
    if (waiting) return;
    enqueue(async () => {
      const target = amountJobs.current.get(line.id);
      amountJobs.current.delete(line.id);
      await postAmount(line.id, target);
    }).catch((error) => showError(error.message));
  };

  const handleRemoveItem = useCallback((line) => {
    enqueue(async () => {
      const additionId = await window.env.getKey('addition_id');
      await saleApi('/app/addition/product/remove', {
        method: 'POST',
        skipLoading: true,
        body: JSON.stringify({ product_id: line.id, addition_id: additionId }),
      });
    }).catch((error) => showError(error.message));
  }, [enqueue, showError]);

  const clearAdditionState = useCallback(async () => {
    setIsEditMode(false);
    setSheet(false);
    const additionId = await window.env.getKey('addition_id');
    if (additionId) await removeSplitBillPlan(additionId);
    await window.env.removeKey('is_edit_mode');
    await getAdditionDetails(null);
  }, [getAdditionDetails]);

  const handleLeaveTable = useCallback(async () => {
    await tailRef.current;
    additionDetailsVersionRef.current += 1;
    lastAdditionDetailsRef.current = null;
    cartRef.current = null;
    setCart(null);
    setIsEditMode(false);
    setTableInfo(null);
    setSelectedStation(null);
    setSheet(false);
    await Promise.all(['table_id', 'table_id_name', 'table_category_name', 'addition_id', 'station_meta', 'is_edit_mode']
      .map((key) => window.env.removeKey(key)));
  }, []);

  const handleCancelAddition = useCallback(() => {
    if (!cart?.addition?.id) return;
    if (cart?.timer || selectedStation?.timer || selectedStation?.session) {
      showError('Açık oturumu olan adisyon silinemez. Önce oturumu kapatın.');
      return;
    }

    const finishRemoval = async () => {
      setIsEditMode(false);
      await window.env.removeKey('is_edit_mode');
      setTablesRevision((value) => value + 1);
      if (tableInfo) await handleLeaveTable();
      else await clearAdditionState();
    };

    if (isEditMode) {
      openConfirm({
        title: `Adisyon ${cart.addition.id} iptal edilsin mi?`,
        message: 'Düzenlediğiniz adisyonun ürünleri ve ödemeleri de kaldırılır.',
        confirmLabel: 'Adisyonu iptal et',
        onConfirm: async () => {
          closeConfirm();
          try {
            await saleApi('/app/addition/cancel', {
              method: 'POST',
              body: JSON.stringify({ addition_id: cart.addition.id, reason: 'Düzenleme modunda iptal edildi' }),
            });
            await finishRemoval();
          } catch (error) {
            showError(error.message);
          }
        },
      });
      return;
    }

    openConfirm({
      title: `Adisyon ${cart.addition.id} silinsin mi?`,
      message: 'Ürünler ve alınan ödemeler de silinir. Bu işlem geri alınamaz.',
      confirmLabel: 'Adisyonu sil',
      onConfirm: async () => {
        closeConfirm();
        try {
          await saleApi('/app/addition/remove', {
            method: 'POST',
            body: JSON.stringify({ addition_id: cart.addition.id }),
          });
          await finishRemoval();
        } catch (error) {
          showError(error.message);
        }
      },
    });
  }, [cart, selectedStation, tableInfo, isEditMode, clearAdditionState, handleLeaveTable, showError, openConfirm, closeConfirm]);

  const handleExitEditMode = useCallback(() => {
    openConfirm({
      title: 'Eski haline döndürülsün mü?',
      message: 'Yaptığınız değişiklikler kaybolur, adisyon yeniden kapanır.',
      tone: 'primary',
      confirmLabel: 'Eski haline döndür',
      onConfirm: async () => {
        closeConfirm();
        try {
          const additionId = await window.env.getKey('addition_id');
          await saleApi('/app/addition/restore', {
            method: 'POST',
            body: JSON.stringify({ addition_id: additionId }),
          });
          await clearAdditionState();
        } catch (error) {
          showError(error.message);
        }
      },
    });
  }, [clearAdditionState, showError, openConfirm, closeConfirm]);

  const activateTableFromGrid = useCallback(async (table, timer = null, { loadAddition = true } = {}) => {
    const categoryName = table.categoryName || 'Genel';
    const station = {
      id: table.localId || table.id,
      cloudId: table.cloudId,
      machineId: table.machineId,
      deviceType: table.deviceType,
      name: table.name,
      ipAddress: table.ipAddress,
      macAddress: table.macAddress,
      categoryName,
      session: table.session || null,
      timer: timer || null,
    };
    const additionId = timer?.additionId || table.additions?.[0]?.id || null;
    // Arayüzü ve cloud isteğini localStorage yazımını bekletmeden güncelle.
    void Promise.all([
      additionId ? window.env.addKey('addition_id', additionId) : window.env.removeKey('addition_id'),
      window.env.addKey('table_id', table.id),
      window.env.addKey('table_id_name', table.name),
      window.env.addKey('table_category_name', categoryName),
      window.env.addKey('station_meta', station),
    ]).catch(() => {});
    setSelectedStation({
      ...table,
      session: table.session || null,
      timer: timer || null,
    });
    setTableInfo({ name: table.name, category: categoryName });
    if (String(cartRef.current?.addition?.id) !== String(additionId)) {
      lastAdditionDetailsRef.current = null;
      cartRef.current = null;
      setCart(null);
    }
    if (loadAddition && additionId) {
      await getAdditionDetails(additionId, { silent: true });
    } else if (loadAddition) {
      await getAdditionDetails(null);
    }
    return additionId;
  }, [getAdditionDetails]);

  /** Masalar ekranında seçim. false dönerse seçim geri alınır. */
  const handleSelectTable = async (table, timer) => {
    if (isPaymentLoading) return false;
    closeModal();
    setSheet(true);
    setSwitching(true);
    try {
      await tailRef.current;
      setIsEditMode(false);
      await window.env.removeKey('is_edit_mode');
      await activateTableFromGrid(table, timer);
    } finally {
      setSwitching(false);
    }
    return true;
  };

  const handleTableDoubleClick = useCallback(async (table, timer = null) => {
    if (isPaymentLoading) return;
    try {
      closeModal();
      await tailRef.current;
      setIsEditMode(false);
      await window.env.removeKey('is_edit_mode');
      const machineId = table.machineId || table.session?.machineId;
      const hasOpenSession = Boolean(
        table.session
        && machineId
        && table.session.status !== 'ended',
      );
      const runningTimer = Boolean(timer);

      if (isTimerTable(table) && !hasOpenSession && !runningTimer) {
        if (!canStartTimer) {
          showError('Masa süresini başlatma yetkiniz yok.');
          return;
        }
        const deviceType = String(table.deviceType || table.device_type || '').toLowerCase() || null;
        if (Date.now() - tariffListRef.current.at > 60000) {
          const tariffsRes = await listTariffs();
          tariffListRef.current = { at: Date.now(), list: tariffsRes?.data || [] };
        }
        const list = filterTariffsByServiceType(tariffListRef.current.list, deviceType);
        const defaultTariff = list.find((item) => item.isDefault) || list[0];
        if (!defaultTariff?.id) {
          throw new Error('Bu servis tipi için tarife bulunamadı.');
        }
        const response = await startTableTimer(table.cloudId || table.id, {
          tariffId: Number(defaultTariff.id),
          startedAt: new Date().toISOString(),
          plannedMinutes: null,
        });
        if (!response?.status) {
          throw new Error(response?.message || 'Masa açılamadı');
        }
        setToast({ text: `${table.name} açıldı`, tone: 'success' });
        return;
      }

      const closeTimerForPayment = isTimerTable(table) && (runningTimer || hasOpenSession);
      if (closeTimerForPayment && !canStopTimer) {
        showError('Masa süresini durdurma yetkiniz yok.');
        return;
      }
      let additionId = await activateTableFromGrid(table, timer, { loadAddition: !closeTimerForPayment && !hasOpenSession });
      if (closeTimerForPayment) {
        // Ödeme iznini kapanış isteği ile aynı anda hazırla; modal açılışında ikinci kez beklenmez.
        const paymentPermission = getPaymentPermission();
        lastAdditionDetailsRef.current = null;
        // Süre/adisyon: table-timers/stop — sessions/end degil. PC oturumu end_session ile kapanir.
        const response = await stopTableTimer(table.id, { endCommand: 'end_session' });
        if (!response?.status) {
          throw new Error(response?.message || 'Masa kapatılamadı.');
        }
        additionId = response?.data?.additionId || additionId;
        if (response.data?.closed) {
          // Ödenecek bir şey yok: adisyon sunucuda kapandı
          await handleLeaveTable();
          setTablesRevision((value) => value + 1);
          showNotice(`${table.name} kapandı, ödenecek tutar yok`);
          return;
        }
        if (additionId) {
          await getAdditionDetails(additionId, { silent: true, force: true });
        }
        await paymentPermission.catch(() => {});
        setSelectedStation((current) => (current ? { ...current, timer: null, session: null } : null));
      } else if (hasOpenSession) {
        const paymentPermission = getPaymentPermission();
        lastAdditionDetailsRef.current = null;
        // Kenar sayacı olmayan (yalnızca client) oturum — DB'de kapat, istemciye komut yok.
        const response = await endSession(machineId, { lockAfter: false });
        if (!response?.status) {
          throw new Error(response?.message || 'Hesap kapatılamadı.');
        }
        additionId = response?.data?.receipt?.additionId
          || response?.data?.additionId
          || additionId;
        if (additionId) {
          await getAdditionDetails(additionId, { silent: true, force: true });
        }
        await paymentPermission.catch(() => {});
        setSelectedStation((current) => (current ? { ...current, session: null, timer: null } : null));
      }

      if (!additionId) {
        showError('Bu masada ödeme alınacak açık adisyon yok.');
        return;
      }
      await openModal('payment', { additionId });
    } catch (error) {
      showError(error.message || 'İşlem başarısız.');
    }
  }, [activateTableFromGrid, canStartTimer, canStopTimer, closeModal, getAdditionDetails, handleLeaveTable, isPaymentLoading, openModal, showError, showNotice]);

  const handleTableTransferred = useCallback(async (data, message) => {
    const table = data?.table;
    if (!table) return;
    const categoryName = table.category_name || 'Genel';
    let station = {
      id: table.id,
      cloudId: table.id,
      name: table.name,
      categoryId: table.category_id,
      categoryName,
      deviceType: 'table',
      session: null,
      timer: null,
    };
    try {
      station = (await loadStation(table.id))?.table || station;
    } catch {
      // Taşıma tamamlandı; periyodik masa yenilemesi hedef cihaz bilgisini tamamlar.
    }
    await Promise.all([
      window.env.addKey('table_id', table.id),
      window.env.addKey('table_id_name', table.name),
      window.env.addKey('table_category_name', categoryName),
      window.env.addKey('station_meta', station),
      window.env.removeKey('is_edit_mode'),
    ]);
    closeModal();
    setIsEditMode(false);
    setTableInfo({ name: table.name, category: categoryName });
    setSelectedStation(station);
    const additionId = data?.addition_id || await window.env.getKey('addition_id');
    if (additionId) await getAdditionDetails(additionId, { silent: true, force: true });
    showNotice(message || `${categoryName}, ${table.name} masasına taşındı`);
    setTablesRevision((value) => value + 1);
  }, [closeModal, getAdditionDetails, loadStation, showNotice]);

  const handlePaymentSuccess = useCallback(async (isClosed) => {
    if (isClosed) {
      const additionId = await window.env.getKey('addition_id');
      if (additionId) await removeSplitBillPlan(additionId);
      closeModal();
      setIsEditMode(false);
      await window.env.removeKey('is_edit_mode');
      await handleLeaveTable();
      await getAdditionDetails(null);
      setTablesRevision((value) => value + 1);
      return;
    }
    const additionId = await window.env.getKey('addition_id');
    if (additionId) await getAdditionDetails(additionId, { silent: true, force: true });
  }, [handleLeaveTable, getAdditionDetails, closeModal]);

  const handleKitchenSend = useCallback(async () => {
    const additionId = cart?.addition?.id;
    if (!additionId) return;
    try {
      await tailRef.current;
      await runSaleTransaction(async () => {
        const response = await saleApi('/app/kitchen/send', {
          method: 'POST',
          skipLoading: true,
          body: JSON.stringify({ addition_id: additionId }),
        });
        if (!(response.status && response.sent_count > 0)) {
          showError('Mutfağa gönderilecek yeni ürün yok.');
          return;
        }
        if (response.should_print) {
          await saleApi('/app/kitchen/print', {
            method: 'POST',
            skipLoading: true,
            body: JSON.stringify({ addition_id: additionId }),
          });
        }
        showNotice('Mutfağa gönderildi');
        loadPendingKitchenOrders();
      });
    } catch (error) {
      showError(error.message);
    }
  }, [cart?.addition?.id, loadPendingKitchenOrders, showError, showNotice]);

  const handlePrint = async () => {
    try {
      await tailRef.current;
      await saleApi('/app/addition/print', {
        method: 'POST',
        body: JSON.stringify({ addition_id: cart.addition.id }),
        skipLoading: true,
      });
      showNotice('Fiş yazıcıya gönderildi');
    } catch (error) {
      showError(error.message || 'Yazdırma emri gönderilemedi.');
    }
  };

  const handleSelectAddition = useCallback(async (additionId, editMode = false) => {
    closeModal();
    setSwitching(true);
    try {
      await handleLeaveTable(); // önceki masanın adı yeni adisyona yapışmasın
      if (editMode) {
        setIsEditMode(true);
        await window.env.addKey('is_edit_mode', true);
      }
      await getAdditionDetails(additionId, { silent: true });
      setCurrentView('hizli-satis');
      setSheet(true);
      const tableId = cartRef.current?.table?.id;
      const station = tableId ? (await loadStation(tableId).catch(() => null))?.table : null;
      if (station) {
        setSelectedStation(station);
        await window.env.addKey('station_meta', station);
      }
    } finally {
      setSwitching(false);
    }
  }, [closeModal, getAdditionDetails, handleLeaveTable, loadStation, setCurrentView]);

  const handleCreateAddition = async () => {
    try {
      await tailRef.current;
      const response = await saleApi('/app/addition/createOther', { method: 'GET' });
      await handleSelectAddition(response.data.addition_id);
      showNotice(`Adisyon ${response.data.addition_id} açıldı`);
      if (mob()) setSheet(false);
    } catch (error) {
      showError(error.message);
    }
  };

  const handleExtend = async (options) => {
    try {
      const response = await extendSession(selectedStation.session.machineId || selectedMachineId, options);
      if (!response?.status) throw new Error(response?.message || 'Süre eklenemedi');
      showNotice(options.unlimited ? 'Süre sınırsız oldu' : `${options.additionalMinutes} dakika eklendi`);
      if (cart?.addition?.id) await getAdditionDetails(cart.addition.id, { silent: true, force: true });
      setTablesRevision((value) => value + 1);
    } catch (error) {
      showError(error.message || 'Süre eklenemedi');
    }
  };

  const canTransferTable = Boolean(
    canMoveTables
    && cart?.addition?.id
    && tableInfo,
  );
  const canTransferToTable = Boolean(
    cart?.addition?.id && !tableInfo && cart.products?.length > 0,
  );
  const hasActiveTableSession = Boolean(cart?.timer || selectedStation?.timer || selectedStation?.session);
  let timerActionLabel = null;
  if (tableInfo && isTimerTable(selectedStation)) {
    if (hasActiveTableSession) timerActionLabel = canStopTimer ? 'Oturumu yönet' : null;
    else timerActionLabel = canStartTimer ? 'Masayı aç' : null;
  }

  const handleTimerAction = () => {
    const timer = cart?.timer || selectedStation?.timer;
    if (selectedStation?.session) setManagedSession({ computer: selectedStation, session: selectedStation.session });
    else if (timer) setManagedTimer({ ...selectedStation, id: selectedTableId, timer });
    else openModal('startTable');
  };

  const startMove = (value) => {
    closeModal();
    setSheet(false);
    setCurrentView('masalar');
    setMoving(value);
  };
  const handleMove = () => startMove({
    additionId: cart.addition.id,
    source: tableInfo
      ? {
        id: cart.table?.id || selectedTableId,
        name: tableInfo.name,
        deviceType: selectedStation?.deviceType || null,
        session: selectedStation?.session || null,
        timer: cart.timer || selectedStation?.timer || null,
      }
      : { id: null, name: cart.addition.name || 'Hızlı satış' },
  });

  // Telefonda geri tuşu: önce panelin içinde geri, sonra paneli kapat
  const goBack = useRef(null);
  goBack.current = () => {
    if (isPaymentLoading) return true;
    if (activeModal) { closeModal(); return true; }
    setSheet(false);
    return false;
  };
  useEffect(() => {
    if (!sheet || !mob()) return undefined;
    let popped = false;
    window.history.pushState({ pane: 1 }, '');
    const onPop = () => {
      if (goBack.current()) window.history.pushState({ pane: 1 }, '');
      else popped = true;
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      if (!popped && window.history.state?.pane) window.history.back();
    };
  }, [sheet]);

  const shownCart = useMemo(() => (cart && pendingAmounts.size ? {
    ...cart,
    products: cart.products.map((line) => (pendingAmounts.has(line.id) ? { ...line, amount: pendingAmounts.get(line.id) } : line)),
  } : cart), [cart, pendingAmounts]);
  const cartTotals = useMemo(() => computeCartTotals(shownCart), [shownCart]);
  const counts = useMemo(() => {
    const map = new Map();
    const add = (id, amount) => map.set(Number(id), (map.get(Number(id)) || 0) + Number(amount));
    shownCart?.products.forEach((line) => { if (Number(line.id) !== Number(cart.timer?.timeLineId)) add(line.product_id, line.amount); });
    pendingAdds.forEach((amount, id) => add(id, amount));
    return map;
  }, [cart, shownCart, pendingAdds]);
  const itemCount = [...counts.values()].reduce((sum, amount) => sum + amount, 0);

  const addition = cart?.addition || null;
  const cartTitle = addition?.name || tableInfo?.name || (isEditMode ? 'Düzenleme' : 'Hızlı satış');
  const refreshCart = (id) => getAdditionDetails(id, { silent: true, force: true });
  const isPc = selectedStation?.deviceType === 'pc';
  const openTableCampaigns = hasCampaigns() && !isEditMode && tableInfo && isTimerTable(selectedStation)
    ? () => openModal('campaigns', { table: { id: selectedTableId, name: tableInfo.name, deviceType: selectedStation.deviceType } })
    : undefined;
  const startPanel = (props) => (
    <StartTableModal
      key={selectedTableId}
      tableId={selectedTableId}
      tableName={tableInfo?.name || selectedStation.name}
      deviceType={selectedStation.deviceType || null}
      isPc={isPc}
      onCampaigns={openTableCampaigns}
      onError={showError}
      onStarted={async (additionId) => {
        closeModal();
        if (additionId) await getAdditionDetails(additionId, { force: true });
        setTablesRevision((value) => value + 1);
        showNotice(`${tableInfo?.name || 'Masa'} açıldı`);
      }}
      {...props}
    />
  );

  const renderModal = () => {
    const { product } = modalData;
    if (activeModal === 'openAdditions') {
      return (
        <OpenAdditionsModal
          onClose={closeModal}
          onSelectAddition={(id) => handleSelectAddition(id, false)}
          onCreate={handleCreateAddition}
          onEdit={() => openModal('editAddition')}
        />
      );
    }
    if (activeModal === 'campaigns') {
      return (
        <CampaignModal
          table={modalData.table}
          paymentMethods={catalog.paymentMethods}
          can={{
            sell: hasPermission(CAMPAIGN_PERMISSIONS.SELL),
            cancel: hasPermission(CAMPAIGN_PERMISSIONS.CANCEL),
            start: canStartTimer,
            stop: canStopTimer,
          }}
          onClose={closeModal}
          onChanged={async () => {
            if (cartRef.current?.addition?.id) await refreshCart(cartRef.current.addition.id);
            setTablesRevision((value) => value + 1);
          }}
          onNotice={showNotice}
          onError={showError}
          onConfirm={openConfirm}
        />
      );
    }
    if (activeModal === 'editAddition') {
      return <EditAdditionModal onClose={closeModal} onSelectAddition={handleSelectAddition} onError={showError} onConfirm={openConfirm} />;
    }
    if (activeModal === 'quantity' && product) {
      return <VariantModal key={product.id} product={product} onClose={closeModal} onSubmit={handleSelectProduct} variantGroups={catalog.variantGroups} variants={catalog.variants} />;
    }
    if (activeModal === 'bundle' && product) {
      return (
        <BundleModal
          key={product.id}
          product={product}
          onClose={closeModal}
          onSubmit={handleSelectProduct}
          bundleGroups={catalog.bundleGroups}
          bundleOptions={catalog.bundleOptions}
          bundleFixedItems={catalog.bundleFixedItems}
          allProducts={catalog.products}
        />
      );
    }
    if (activeModal === 'startTable' && selectedStation) return startPanel({ onClose: closeModal, additionId: addition?.id });
    if (!addition) return null;
    const shared = { additionId: addition.id, onClose: closeModal, onUpdated: refreshCart, onError: showError };
    switch (activeModal) {
      case 'payment':
        return (
          <PaymentModal
            {...shared}
            title={[cartTitle, `adisyon ${addition.id}`].join(', ')}
            cartTotals={cartTotals}
            history={cart.operation_history}
            products={cart.products}
            initialMethodId={modalData.methodId}
            paymentMethods={catalog.paymentMethods}
            onCustomer={(methodId) => openModal('customer', { payMethodId: methodId })}
            onPaymentSuccess={handlePaymentSuccess}
            onNotice={showNotice}
            onConfirm={openConfirm}
            onBusyChange={setIsPaymentLoading}
            currentAccountOnly={Boolean(modalData.currentAccountOnly)}
          />
        );
      case 'customer':
        return (
          <CustomerModal
            {...shared}
            onClose={modalData.payMethodId ? () => openModal('payment', { methodId: modalData.payMethodId }) : closeModal}
            onConfirm={openConfirm}
          />
        );
      case 'amountChange': return product && <AmountChangeModal {...shared} product={product} />;
      case 'priceChange': return product && <PriceChangeModal {...shared} product={product} />;
      case 'discount': return <DiscountModal {...shared} addition={addition} products={cart.products} />;
      case 'settings': return <AdditionSettingsModal {...shared} addition={addition} />;
      case 'operationHistory':
        return <OperationHistoryModal history={cart.operation_history || []} variantGroups={catalog.variantGroups} variants={catalog.variants} onClose={closeModal} />;
      default: return null;
    }
  };

  const showProducts = () => { setCurrentView('hizli-satis'); setSheet(false); };
  const productsVisible = currentView === 'hizli-satis';
  // Yerleşim panelin varlığına bakar. CSS'te :has(>.pane) her değişiklikte bütün sayfayı yeniden hesaplatıyordu.
  // Gizliyken odak almaz
  const restGrid = useCallback((rest) => {
    gridRef.current?.toggleAttribute('inert', rest);
    gridRef.current?.toggleAttribute('data-idle', rest);
  }, []);
  useLayoutEffect(() => { if (!productsVisible) restGrid(true); }, []); // başka görünümde açıldıysa
  useLayoutEffect(() => {
    if (productsVisible) restGrid(false);
    else gridRef.current?.nextElementSibling?.removeAttribute('inert'); // çıkarken geri dönüldüyse
  }, [productsVisible, restGrid]);
  // inert değişince içindeki her kutu yeniden hesaplanır; bunu kayma başlamadan bir kare önce yap
  const prepareGrid = () => {
    restGrid(false);
    gridRef.current?.nextElementSibling?.setAttribute('inert', '');
    return new Promise((resolve) => { setTimeout(resolve, 60); requestAnimationFrame(() => setTimeout(resolve)); });
  };
  const paneState = currentView === 'mutfak' ? null : sheet ? 'open' : '';
  useLayoutEffect(() => {
    if (paneState == null) return undefined;
    document.documentElement.dataset.pane = paneState;
    return () => { delete document.documentElement.dataset.pane; };
  }, [paneState]);
  const renderCart = () => {
    if (addition) {
      return (
        <Cart
          cart={shownCart}
          tableInfo={tableInfo}
          station={selectedStation}
          cartTotals={cartTotals}
          variantGroups={catalog.variantGroups}
          variants={catalog.variants}
          isEditMode={isEditMode}
          timerActionLabel={timerActionLabel}
          onTimerAction={handleTimerAction}
          onExtend={handleExtend}
          onCampaigns={openTableCampaigns}
          onItemAmountChange={handleAmountChange}
          onRemoveItem={handleRemoveItem}
          onCancelAddition={handleCancelAddition}
          deletionBlocked={hasActiveTableSession}
          onExitEditMode={handleExitEditMode}
          onPriceChangeClick={(product) => openModal('priceChange', { product })}
          onAmountClick={(product) => openModal('amountChange', { product })}
          onCustomerClick={() => openModal('customer')}
          onSettingsClick={() => openModal('settings')}
          onDiscountClick={canApplyDiscount ? () => openModal('discount') : undefined}
          onPaymentClick={() => (cart.timer?.campaign && cartTotals.remaining <= 0 && selectedStation
            ? handleTableDoubleClick(selectedStation, cart.timer)
            : openModal('payment'))}
          onKitchenSend={handleKitchenSend}
          onMove={canTransferTable || canTransferToTable ? handleMove : undefined}
          onOperationHistoryClick={() => openModal('operationHistory')}
          onShowProducts={showProducts}
          productsVisible={productsVisible}
          onClose={handleLeaveTable}
          onPrint={handlePrint}
        />
      );
    }
    if (switching || pendingAdds.size) return <Loading>Adisyon yükleniyor</Loading>;
    if (tableInfo) {
      const request = login.requests.find((item) => selectedMachineId && String(item.machineId) === String(selectedMachineId));
      if (timerActionLabel === 'Masayı aç') {
        return startPanel({
          onClose: handleLeaveTable,
          onSkip: productsVisible ? undefined : showProducts,
          request,
          requestLabel: request && login.durationLabel(request.durationMinutes),
          requestBusy: request && login.busyId === request.id,
          onApprove: () => login.approve(request),
          onReject: () => login.reject(request),
        });
      }
      const counter = selectedStation?.timer || selectedStation?.session;
      return (
        <>
          <Head title={tableInfo.name} sub={tableInfo.category} close={handleLeaveTable} />
          <div className="pb flush">
            {counter && <SessionSection counter={counter} session={selectedStation.session} isPc={isPc} manageLabel={timerActionLabel} onManage={handleTimerAction} onExtend={handleExtend} onCampaigns={openTableCampaigns} />}
            <p className="soft pad">Bu masada adisyon yok. Ürüne dokunun, adisyon açılsın.</p>
            <button type="button" className="row add" data-m={productsVisible || undefined} onClick={showProducts}><Plus {...sm} /><span>Ürün ekle</span></button>
          </div>
        </>
      );
    }
    return (
      <div className="blank">
        <div>
          <ReceiptText size={28} strokeWidth={1.5} aria-hidden />
          <h2>Adisyon boş</h2>
          <p>Ürüne dokunun, hızlı satış başlasın. Masaya yazmak için önce masayı seçin.</p>
          {productsVisible && <Button variant="secondary" onClick={() => { setCurrentView('masalar'); setSheet(false); }}>Masa seç</Button>}
        </div>
      </div>
    );
  };

  const modalPanel = activeModal ? renderModal() : null;
  const panelKey = modalPanel ? `${activeModal}-${modalData.product?.id ?? ''}` : `cart-${addition?.id ?? tableInfo?.name ?? ''}`;
  // Klavye panelde devam etsin; içinde yazı alanı kendisi odak alan panellere dokunma
  useEffect(() => {
    if (activeModal && !paneRef.current?.contains(document.activeElement)) paneRef.current?.focus({ preventScroll: true });
  }, [activeModal]);

  return (
    <>
      <main className="main" inert={isPaymentLoading ? '' : undefined}>
        <SaleOverlayLoader open={isApiLoading} />
        <header className="top">
          <h1 className="vh">Satış</h1><i />
          <SegmentedControl
            label="Görünüm"
            value={currentView}
            onValueChange={setCurrentView}
            options={[
              { value: 'hizli-satis', label: 'Satış' },
              { value: 'masalar', label: 'Masalar', accessory: login.requests.length ? <Badge size="sm">{login.requests.length}</Badge> : undefined },
              { value: 'mutfak', label: 'Mutfak', accessory: pendingKitchenOrders ? <Badge size="sm">{pendingKitchenOrders}</Badge> : undefined },
            ]}
          />
          <div className="top-r">
            {currentView !== 'mutfak' && (
              <>
                <button type="button" className="pill" aria-label="Açık adisyonlar" onClick={() => openModal('openAdditions')}><Layers {...sm} /><span>Açık adisyonlar</span></button>
                <button type="button" className="pill sq" aria-label="Yeni adisyon" title="Yeni adisyon" onClick={handleCreateAddition}><Plus {...sm} /></button>
              </>
            )}
          </div>
        </header>
        <NetworkAlert networkStatus={networkStatus} />
        <div className="vw">
          {/* Ürünler hep kurulu durur: her geçişte yüzlerce kutuyu baştan kurmak animasyonu donduruyordu. */}
          <motion.div
            ref={gridRef}
            className="vw-in"
            data-off={!productsVisible || undefined}
            custom={1}
            variants={viewMotion}
            initial={false}
            animate={productsVisible ? 'show' : 'leave'}
            transition={mt.spring.smooth}
            onAnimationComplete={(name) => restGrid(name === 'leave')}
          >
            <ProductGrid
              categories={catalog.categories}
              products={catalog.products}
              variantGroups={catalog.variantGroups}
              bundleGroups={catalog.bundleGroups}
              counts={counts}
              active={productsVisible}
                loading={!catalogReady}
              onAdd={handleAddProduct}
              onOptions={handleProductOptions}
            />
          </motion.div>
          <AnimatePresence initial={false} custom={direction.current}>
            {!productsVisible && <motion.div key={currentView} className="vw-in" custom={direction.current} variants={viewMotion} initial="enter" animate="show" exit="leave" transition={mt.spring.smooth}>
              {currentView === 'masalar' && (
                <TablesView
                  setCurrentView={setCurrentView}
                  onSelect={handleSelectTable}
                  onOpening={prepareGrid}
                  beforeTransfer={() => tailRef.current}
                  onError={showError}
                  onNotice={showNotice}
                  onConfirm={openConfirm}
                  onTransferred={handleTableTransferred}
                  canMoveTables={canMoveTables}
                  refreshKey={tablesRevision}
                  cart={cart?.addition ? { id: cart.addition.id, remaining: cartTotals.remaining } : null}
                  onManageSession={(computer, session) => setManagedSession({ computer, session })}
                  onManageTimer={setManagedTimer}
                  onCampaigns={(table) => openModal('campaigns', { table })}
                  onPay={async (table, timer) => { if (await handleSelectTable(table, timer)) openModal('payment'); }}
                  onTableDoubleClick={handleTableDoubleClick}
                  canStartTimer={canStartTimer}
                  canStopTimer={canStopTimer}
                  focusTableId={tableInfo ? (selectedTableId || cart?.table?.id) : null}
                  moving={moving}
                  onMove={startMove}
                  onMoveEnd={() => setMoving(null)}
                />
              )}
              {currentView === 'mutfak' && <KitchenView onStatusChange={loadPendingKitchenOrders} onError={showError} onConfirm={openConfirm} />}
            </motion.div>}
          </AnimatePresence>
        </div>
      </main>

      {currentView !== 'mutfak' && (
        <>
          <div className="scrim" data-open={sheet || undefined} onClick={() => { if (!isPaymentLoading) setSheet(false); }} />
          <aside
            className="pane"
            ref={paneRef}
            tabIndex={-1}
            aria-label="Adisyon"
            data-open={sheet || undefined}
            onPointerDown={(event) => { if (event.target.closest('.ph,.grab')) pull(event, paneRef.current, () => setSheet(false)); }}
          >
            <i className="grab" aria-hidden />
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.div
                key={panelKey}
                className="pane-in"
                initial={{ opacity: 0, x: modalPanel ? 16 : -12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, transition: { duration: mt.duration.exit } }}
                transition={mt.spring.smooth}
              >
                {modalPanel || renderCart()}
              </motion.div>
            </AnimatePresence>
          </aside>
          <div className="dockw">
            <button type="button" className="dk" aria-label="Açık adisyonlar" onClick={() => openModal('openAdditions')}><Layers {...ic} /></button>
            <button
              type="button"
              className="dock"
              aria-label="Adisyonu aç"
              data-has={itemCount || tableInfo ? '' : undefined}
              onClick={() => { if (activeModal === 'openAdditions') closeModal(); setSheet(true); }}
            >
              <span>
                <b>{addition || tableInfo ? cartTitle : 'Adisyon boş'}</b>
                <small>{addition || itemCount ? `${itemCount} ürün` : tableInfo ? 'Boş masa' : 'Ürün ya da masa seçin'}</small>
              </span>
              <i className="grow" />
              {addition && <Money v={cartTotals.remaining} className="num" />}
              <ChevronRight {...ic} />
            </button>
            <button type="button" className="dk" aria-label="Yeni adisyon" onClick={handleCreateAddition}><Plus {...ic} /></button>
          </div>
        </>
      )}

      {managedTimer && (
        <TimerTableModal
          table={managedTimer}
          canStop={canStopTimer}
          onClose={() => setManagedTimer(null)}
          onChanged={async () => {
            const timers = indexTimers((await listTableTimers())?.data);
            const timer = timers[managedTimer.id];
            if (timer) setManagedTimer((current) => (current ? { ...current, timer } : null));
            else setManagedTimer(null);
            if (cart?.addition?.id) await refreshCart(cart.addition.id);
            setTablesRevision((value) => value + 1);
          }}
          onNotice={showNotice}
          onError={showError}
        />
      )}
      {managedSession && (
        <SessionActionsModal
          computer={managedSession.computer}
          session={managedSession.session}
          onClose={() => setManagedSession(null)}
          onChanged={async () => {
            await refreshManagedSession();
            const additionId = cartRef.current?.addition?.id;
            if (additionId) await refreshCart(additionId);
            setTablesRevision((value) => value + 1);
          }}
          onClosedWithReceipt={async (receipt) => {
            setManagedSession(null);
            showNotice(`${receipt.computerName || 'Masa'} hesabı kapatıldı, ${tl(receipt.totalAmount)}`);
            // Süre satırı kapanışta adisyona eklendi; açık adisyon görünüyorsa tazele.
            const refreshId = receipt.additionId || cart?.addition?.id;
            if (refreshId) await refreshCart(refreshId);
            setTablesRevision((value) => value + 1);
          }}
        />
      )}
      <ConfirmDialog
        open={Boolean(confirm)}
        title={confirm?.title}
        message={confirm?.message}
        confirmLabel={confirm?.confirmLabel}
        tone={confirm?.tone}
        onConfirm={() => confirm?.onConfirm?.()}
        onCancel={closeConfirm}
      />
      <SaleToast message={toast?.text} tone={toast?.tone} onDismiss={clearToast} />
    </>
  );
}
