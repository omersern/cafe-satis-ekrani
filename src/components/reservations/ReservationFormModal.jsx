import { useEffect, useState } from 'react';
import ConfirmDialog from '../sale/ui/ConfirmDialog';
import { Button, Modal, ModalHead } from '../ui/ui';
import { STATUS_LABELS, STATUS_ORDER, fromLocalInputValue, reservationApi } from '../../lib/reservations';

export default function ReservationFormModal({
  open,
  onClose,
  form,
  setForm,
  editingId,
  canManage,
  onSaved,
  onError,
  onSuccess,
}) {
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [invalid, setInvalid] = useState('');
  const [categories, setCategories] = useState([]);
  const [tables, setTables] = useState([]);
  const [tablesLoading, setTablesLoading] = useState(false);

  useEffect(() => {
    if (!open) {
      setDeleteOpen(false);
      setInvalid('');
      return;
    }
    reservationApi('/tables/categories/list')
      .then((res) => setCategories((res.data || []).filter((c) => c.status !== 0)))
      .catch(() => setCategories([]));
  }, [open]);

  useEffect(() => {
    if (!open || !form.table_category_id) {
      setTables([]);
      return;
    }
    setTablesLoading(true);
    reservationApi(`/tables/list?limit=100&onlyActive=1&categoryId=${form.table_category_id}`)
      .then((res) => setTables(res.data?.tables || []))
      .catch(() => setTables([]))
      .finally(() => setTablesLoading(false));
  }, [open, form.table_category_id]);

  useEffect(() => {
    if (!open || !form.table_id || form.table_category_id || categories.length === 0) return;
    reservationApi('/tables/list?limit=100&onlyActive=1&categoryId=0')
      .then((res) => {
        const table = (res.data?.tables || []).find((t) => String(t.id) === String(form.table_id));
        if (table?.category_id) {
          setForm((prev) => ({ ...prev, table_category_id: String(table.category_id) }));
        }
      })
      .catch(() => {});
  }, [open, form.table_id, form.table_category_id, categories.length, setForm]);

  const handleSave = async (event) => {
    event.preventDefault();
    if (!canManage || saving) return;
    if (!form.customer_name.trim()) {
      setInvalid('customer_name');
      onError?.('Müşteri adını yazın.');
      return;
    }
    const startsAt = fromLocalInputValue(form.starts_at);
    const endsAt = fromLocalInputValue(form.ends_at);
    if (!startsAt || !endsAt || endsAt <= startsAt) {
      setInvalid('ends_at');
      onError?.('Bitiş saati başlangıçtan sonra olmalı.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        customer_name: form.customer_name.trim(),
        customer_phone: form.customer_phone.trim() || null,
        customer_email: form.customer_email.trim() || null,
        guest_count: parseInt(form.guest_count, 10) || 1,
        table_id: form.table_id ? parseInt(form.table_id, 10) : null,
        starts_at: startsAt.toISOString(),
        ends_at: endsAt.toISOString(),
        status: form.status,
        notes: form.notes.trim() || null,
      };

      if (editingId) {
        await reservationApi('/reservations/update', { method: 'POST', body: { id: editingId, ...payload } });
        onSuccess?.('Rezervasyon güncellendi.');
      } else {
        await reservationApi('/reservations/create', { method: 'POST', body: payload });
        onSuccess?.('Rezervasyon oluşturuldu.');
      }
      onClose();
      onSaved?.();
    } catch (error) {
      onError?.(error.message || 'Kaydedilemedi.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!canManage || !editingId) return;
    setDeleting(true);
    try {
      await reservationApi('/reservations/delete', { method: 'POST', body: { id: editingId } });
      onSuccess?.('Rezervasyon silindi.');
      setDeleteOpen(false);
      onClose();
      onSaved?.();
    } catch (error) {
      onError?.(error.message || 'Silinemedi.');
    } finally {
      setDeleting(false);
    }
  };

  if (!open) return null;

  const busy = saving || deleting;
  const field = (key, label, props) => (
    <label className="fld">
      {label}
      <input
        value={form[key]}
        readOnly={!canManage}
        aria-invalid={invalid === key || undefined}
        autoComplete="off"
        onChange={(event) => { setInvalid(''); setForm((p) => ({ ...p, [key]: event.target.value })); }}
        {...props}
      />
    </label>
  );
  const select = (key, label, options, { disabled, after } = {}) => (
    <label className="fld">
      {label}
      <select value={form[key]} disabled={!canManage || disabled} onChange={(event) => setForm((p) => ({ ...p, [key]: event.target.value, ...after }))}>
        {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
      </select>
    </label>
  );
  const title = editingId ? (canManage ? 'Rezervasyonu düzenle' : 'Rezervasyon') : 'Yeni rezervasyon';
  return (
    <>
      <Modal title={title} className="form-m" onClose={busy ? undefined : onClose}>
        <ModalHead title={title} onClose={onClose} />
        <form noValidate onSubmit={handleSave}>
          <div className="mb">
            {field('customer_name', 'Müşteri adı', { autoFocus: canManage && !editingId, maxLength: 120 })}
            <div className="duo">
              {field('customer_phone', 'Telefon', { type: 'tel', inputMode: 'tel' })}
              {field('customer_email', 'E-posta', { type: 'email', inputMode: 'email' })}
              {field('starts_at', 'Başlangıç', { type: 'datetime-local' })}
              {field('ends_at', 'Bitiş', { type: 'datetime-local' })}
              {field('guest_count', 'Kişi sayısı', { type: 'number', min: 1, inputMode: 'numeric' })}
              {select('status', 'Durum', STATUS_ORDER.map((key) => [key, STATUS_LABELS[key]]))}
              {select('table_category_id', 'Masa kategorisi', [['', 'Kategori seçin'], ...categories.map((c) => [String(c.id), c.name])], { after: { table_id: '' } })}
              {select('table_id', 'Masa', [['', tablesLoading ? 'Yükleniyor' : 'Masa seçilmedi'], ...tables.map((t) => [String(t.id), t.name])], { disabled: !form.table_category_id || tablesLoading })}
            </div>
            <label className="fld">
              Not
              <textarea rows={2} readOnly={!canManage} value={form.notes} onChange={(event) => setForm((p) => ({ ...p, notes: event.target.value }))} />
            </label>
          </div>
          <footer className="mf">
            {editingId && canManage
              ? <Button variant="danger" size="lg" disabled={busy} onClick={() => setDeleteOpen(true)}>Sil</Button>
              : <Button variant="secondary" size="lg" disabled={busy} onClick={onClose}>{canManage ? 'Vazgeç' : 'Kapat'}</Button>}
            {canManage && <Button size="lg" type="submit" loading={saving}>{editingId ? 'Kaydet' : 'Rezervasyonu oluştur'}</Button>}
          </footer>
        </form>
      </Modal>
      <ConfirmDialog
        open={deleteOpen}
        title="Rezervasyon silinsin mi?"
        message={`${form.customer_name || 'Bu'} rezervasyonu kalıcı olarak silinir.`}
        confirmLabel="Rezervasyonu sil"
        onConfirm={handleDelete}
        onCancel={() => setDeleteOpen(false)}
      />
    </>
  );
}
