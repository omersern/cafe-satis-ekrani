import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import ReservationFormModal from '../components/reservations/ReservationFormModal';
import { DayAgenda, DayCalendar, MonthCalendar, StatusLegend, WeekCalendar } from '../components/reservations/ReservationCalendar';
import SaleToast from '../components/sale/ui/SaleToast';
import { Button, Chips, Loading, Top, ic, sm } from '../components/ui/ui';
import { useAuth } from '../context/AuthContext';
import { PERMS } from '../lib/permissions';
import {
  STATUS_LABELS,
  STATUS_ORDER,
  defaultFormFromDate,
  getViewRange,
  isSameDay,
  parseReservationDate,
  reservationApi,
  reservationToForm,
  sortByStartTime,
} from '../lib/reservations';

const VIEWS = [['month', 'Ay'], ['week', 'Hafta'], ['day', 'Gün']];

export default function Reservations() {
  const { can } = useAuth();
  const canList = can(PERMS.VIEW_RESERVATIONS);
  const canManage = can(PERMS.MANAGE_RESERVATIONS);

  const [view, setView] = useState('month');
  const [cursor, setCursor] = useState(() => new Date());
  const [selectedDay, setSelectedDay] = useState(() => new Date());
  const [statusFilter, setStatusFilter] = useState('all');
  const [reservations, setReservations] = useState([]);
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(() => defaultFormFromDate(new Date()));

  const [toast, setToast] = useState(null);

  const showError = useCallback((message) => {
    setToast({ message, tone: 'error' });
  }, []);

  const showSuccess = useCallback((message) => {
    setToast({ message, tone: 'success' });
  }, []);

  const range = useMemo(() => getViewRange(view, cursor), [view, cursor]);

  const fetchReservations = useCallback(async () => {
    if (!canList) {
      setReservations([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const params = new URLSearchParams({
        start: range.start.toISOString(),
        end: range.end.toISOString(),
      });
      if (statusFilter !== 'all') params.set('status', statusFilter);
      const res = await reservationApi(`/reservations/list?${params.toString()}`);
      setReservations(sortByStartTime(res.data || []));
    } catch (error) {
      showError(error.message || 'Rezervasyonlar yüklenemedi.');
      setReservations([]);
    } finally {
      setLoading(false);
    }
  }, [canList, range.start, range.end, statusFilter, showError]);

  useEffect(() => {
    fetchReservations();
  }, [fetchReservations]);

  const stats = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    let todayCount = 0;
    let pendingCount = 0;
    let guestTotal = 0;

    reservations.forEach((r) => {
      const start = parseReservationDate(r.starts_at);
      if (start && start >= today && start < tomorrow) {
        todayCount += 1;
        guestTotal += Number(r.guest_count) || 0;
      }
      if (r.status === 'pending') pendingCount += 1;
    });

    return { todayCount, pendingCount, guestTotal };
  }, [reservations]);

  const headerLabel = useMemo(() => {
    if (view === 'month') {
      return cursor.toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' });
    }
    if (view === 'week') {
      const { start, end } = range;
      const endDay = new Date(end);
      endDay.setDate(endDay.getDate() - 1);
      return `${start.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })} - ${endDay.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' })}`;
    }
    return cursor.toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }, [view, cursor, range]);

  const shiftCursor = (dir) => {
    setCursor((prev) => {
      const next = new Date(prev);
      if (view === 'month') next.setMonth(next.getMonth() + dir);
      else if (view === 'week') next.setDate(next.getDate() + dir * 7);
      else next.setDate(next.getDate() + dir);
      return next;
    });
  };

  const goToday = () => {
    const now = new Date();
    setCursor(now);
    setSelectedDay(now);
  };

  const openCreate = (date) => {
    if (!canManage) return;
    setEditingId(null);
    setForm(defaultFormFromDate(date || selectedDay || new Date()));
    setModalOpen(true);
  };

  const openEdit = (reservation) => {
    setEditingId(reservation.id);
    setForm(reservationToForm(reservation));
    setModalOpen(true);
  };

  const handleSelectDay = (date) => {
    setSelectedDay(date);
    if (!isSameDay(date, cursor) && view === 'month') {
      setCursor(new Date(date.getFullYear(), date.getMonth(), 1));
    }
  };

  const handleViewChange = (nextView) => {
    setView(nextView);
    if (nextView === 'day' || nextView === 'week') setCursor(selectedDay);
  };

  const dismissToast = useCallback(() => setToast(null), []);
  const calendar = { cursor, reservations, onOpen: openEdit };
  const agendaDay = view === 'month' ? selectedDay : cursor;

  return (
    <main className="main">
      <Top
        title="Rezervasyonlar"
        right={canManage && <Button onClick={() => openCreate(view === 'month' ? selectedDay : cursor)}><Plus {...sm} />Yeni rezervasyon</Button>}
      >
        <Chips label="Görünüm" items={VIEWS} value={view} onChange={handleViewChange} />
      </Top>
      <div className="sub sub2 rs-nav">
        <button type="button" className="ib" aria-label="Önceki" onClick={() => shiftCursor(-1)}><ChevronLeft {...ic} /></button>
        <button type="button" className="pill" onClick={goToday}>Bugün</button>
        <button type="button" className="ib" aria-label="Sonraki" onClick={() => shiftCursor(1)}><ChevronRight {...ic} /></button>
        <h2>{headerLabel}</h2>
        <i className="grow" />
        <Chips label="Durum" items={[['all', 'Tümü'], ...STATUS_ORDER.map((key) => [key, STATUS_LABELS[key]])]} value={statusFilter} onChange={setStatusFilter} />
      </div>
      <div className="scroll rs">
        <div className="stats">
          <div><span>Bugünkü rezervasyon</span><b className="num">{stats.todayCount}</b></div>
          <div><span>Bekleyen onay</span><b className="num">{stats.pendingCount}</b></div>
          <div><span>Bugünkü misafir</span><b className="num">{stats.guestTotal}</b></div>
        </div>
        {loading && !reservations.length ? <Loading>Rezervasyonlar yükleniyor</Loading> : (
          <div className="rs-b" data-v={view}>
            <div>
              {view === 'month' && <MonthCalendar {...calendar} selectedDay={selectedDay} onSelectDay={handleSelectDay} />}
              {view === 'week' && <WeekCalendar {...calendar} onSlot={canManage ? openCreate : undefined} />}
              {view === 'day' && <DayCalendar {...calendar} onSlot={canManage ? openCreate : undefined} />}
              <StatusLegend />
            </div>
            {view !== 'week' && <DayAgenda date={agendaDay} reservations={reservations} onOpen={openEdit} onAdd={canManage ? () => openCreate(agendaDay) : undefined} />}
          </div>
        )}
      </div>
      <ReservationFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        form={form}
        setForm={setForm}
        editingId={editingId}
        canManage={canManage}
        onSaved={fetchReservations}
        onError={showError}
        onSuccess={showSuccess}
      />
      <SaleToast message={toast?.message} tone={toast?.tone} onDismiss={dismissToast} />
    </main>
  );
}
