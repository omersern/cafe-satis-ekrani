import { useEffect } from 'react';
import { Button, Modal, keyBelongsToTarget } from '../../ui/ui';

/** Enter onaylar, Escape vazgeçer. */
function Confirm({ title, message, confirmLabel = 'Evet', cancelLabel = 'Vazgeç', tone = 'danger', onConfirm, onCancel }) {
  const confirm = () => { onConfirm?.(); onCancel?.(); };
  useEffect(() => {
    const onKey = (event) => {
      if (event.key !== 'Enter' || keyBelongsToTarget(event)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (!event.repeat) confirm();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });
  return (
    <Modal title={title} className="ask" onClose={onCancel}>
      <h2>{title}</h2>
      <p>{message}</p>
      <div className="two">
        <Button variant="secondary" size="lg" onClick={onCancel}>{cancelLabel}</Button>
        <Button variant={tone === 'primary' ? 'primary' : 'danger'} size="lg" autoFocus onClick={confirm}>{confirmLabel}</Button>
      </div>
    </Modal>
  );
}

export default function ConfirmDialog({ open, ...props }) {
  return open ? <Confirm {...props} /> : null;
}
