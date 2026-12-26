import {
  HOUR_END,
  HOUR_HEIGHT_PX,
  HOUR_START,
  STATUS_LABELS,
  STATUS_ORDER,
  WEEKDAYS,
  formatTime,
  getEventPosition,
  getMonthGridDays,
  getTimelineHeight,
  getWeekStart,
  groupReservationsByDay,
  isSameDay,
  parseReservationDate,
  sortByStartTime,
} from '../../lib/reservations';
import { Button } from '../ui/ui';

const HOURS = Array.from({ length: HOUR_END - HOUR_START }, (_, i) => HOUR_START + i);
const at = (hour) => ({ top: (hour - HOUR_START) * HOUR_HEIGHT_PX, height: HOUR_HEIGHT_PX });
const clock = (hour) => `${String(hour).padStart(2, '0')}:00`;
const status = (reservation) => (STATUS_LABELS[reservation.status] ? reservation.status : 'pending');
const timeRange = (reservation) => [reservation.starts_at, reservation.ends_at]
  .map(parseReservationDate).filter(Boolean).map(formatTime).join(' - ');
const onDay = (reservations, date) => sortByStartTime(
  reservations.filter((r) => isSameDay(parseReservationDate(r.starts_at), date)),
);

function DayColumn({ date, reservations, onOpen, onSlot }) {
  return (
    <div className="rc-col" style={{ height: getTimelineHeight() }}>
      {HOURS.map((hour) => (
        <button
          key={hour}
          type="button"
          className="rc-slot"
          style={at(hour)}
          disabled={!onSlot}
          aria-label={`${date.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })} ${clock(hour)}, rezervasyon ekle`}
          onClick={() => {
            const slot = new Date(date);
            slot.setHours(hour, 0, 0, 0);
            onSlot(slot);
          }}
        />
      ))}
      {onDay(reservations, date).map((r) => {
        const pos = getEventPosition(parseReservationDate(r.starts_at), parseReservationDate(r.ends_at));
        return pos && (
          <button key={r.id} type="button" className="rc-ev" data-rs={status(r)} style={{ top: pos.top, height: pos.height }} title={STATUS_LABELS[status(r)]} onClick={() => onOpen(r)}>
            <b>{r.customer_name}</b>
            <small className="num">{timeRange(r)}</small>
            {r.table_name && <small>{r.table_name}</small>}
          </button>
        );
      })}
    </div>
  );
}

const Hours = () => (
  <div className="rc-h" style={{ height: getTimelineHeight() }} aria-hidden>
    {HOURS.map((hour) => <small key={hour} className="num" style={at(hour)}>{clock(hour)}</small>)}
  </div>
);

export function MonthCalendar({ cursor, reservations, selectedDay, onSelectDay, onOpen }) {
  const byDay = groupReservationsByDay(reservations);
  const today = new Date();
  return (
    <div className="rm">
      {WEEKDAYS.map((name) => <small key={name}>{name}</small>)}
      {getMonthGridDays(cursor).map((date) => {
        const items = byDay.get(`${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`) || [];
        return (
          <div
            key={date.toISOString()}
            className="rm-d"
            data-out={date.getMonth() === cursor.getMonth() ? undefined : ''}
            data-on={isSameDay(date, selectedDay) || undefined}
            data-now={isSameDay(date, today) || undefined}
          >
            <button type="button" className="rm-n" aria-pressed={isSameDay(date, selectedDay)} aria-label={`${date.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })}, ${items.length} rezervasyon`} onClick={() => onSelectDay(date)}>
              <b className="num">{date.getDate()}</b>
              {items.length > 0 && <em className="num">{items.length}</em>}
            </button>
            {items.slice(0, 3).map((r) => (
              <button key={r.id} type="button" className="rm-e" data-rs={status(r)} onClick={() => onOpen(r)}>
                <i aria-hidden />
                <span>{formatTime(parseReservationDate(r.starts_at))} {r.customer_name}</span>
              </button>
            ))}
            {items.length > 3 && <small className="rm-x">+{items.length - 3} rezervasyon</small>}
          </div>
        );
      })}
    </div>
  );
}

export function WeekCalendar({ cursor, reservations, onOpen, onSlot }) {
  const weekStart = getWeekStart(cursor);
  const today = new Date();
  const days = WEEKDAYS.map((_, i) => new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + i));
  return (
    <div className="rc" data-week="">
      <div className="rc-hd">
        <i />
        {days.map((day, i) => (
          <span key={WEEKDAYS[i]} data-now={isSameDay(day, today) || undefined}>
            <small>{WEEKDAYS[i]}</small>
            <b className="num">{day.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' })}</b>
          </span>
        ))}
      </div>
      <div className="rc-b">
        <Hours />
        {days.map((day) => <DayColumn key={day.toISOString()} date={day} reservations={reservations} onOpen={onOpen} onSlot={onSlot} />)}
      </div>
    </div>
  );
}

export const DayCalendar = ({ cursor, reservations, onOpen, onSlot }) => (
  <div className="rc">
    <div className="rc-b"><Hours /><DayColumn date={cursor} reservations={reservations} onOpen={onOpen} onSlot={onSlot} /></div>
  </div>
);

/** Seçili günün rezervasyonları */
export function DayAgenda({ date, reservations, onOpen, onAdd }) {
  const items = onDay(reservations, date);
  return (
    <section className="ra">
      <header><h2>{date.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', weekday: 'long' })}</h2><span className="soft">{items.length} rezervasyon</span></header>
      {items.map((r) => (
        <button key={r.id} type="button" className="ra-i" onClick={() => onOpen(r)}>
          <span><b>{r.customer_name}</b><span className="st" data-rs={status(r)}>{STATUS_LABELS[status(r)]}</span></span>
          <small className="num">{[timeRange(r), r.table_name, `${r.guest_count || 1} kişi`].filter(Boolean).join(', ')}</small>
          {r.notes && <small>{r.notes}</small>}
        </button>
      ))}
      {!items.length && (
        <div className="ra-0">
          <p className="soft">Bu gün için rezervasyon yok.</p>
          {onAdd && <Button variant="secondary" onClick={onAdd}>Rezervasyon ekle</Button>}
        </div>
      )}
    </section>
  );
}

export const StatusLegend = () => (
  <div className="rl">{STATUS_ORDER.map((key) => <span key={key} data-rs={key}><i aria-hidden />{STATUS_LABELS[key]}</span>)}</div>
);
