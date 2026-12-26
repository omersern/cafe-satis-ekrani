import { useState } from 'react';
import useEscapeClose from '../../../hooks/useEscapeClose';
import { saleApi } from '../../../lib/saleApi';
import { Button, Head } from '../../ui/ui';

export default function AdditionSettingsModal({ addition, onClose, onUpdated, onError }) {
  const [additionName, setAdditionName] = useState(addition?.name || '');
  const [loading, setLoading] = useState(false);
  useEscapeClose(loading ? undefined : onClose);

  const handleSave = async (event) => {
    event.preventDefault();
    if (!addition?.id || loading) return;
    setLoading(true);
    try {
      await saleApi('/app/addition/change/name', {
        method: 'POST',
        body: JSON.stringify({ addition_id: addition.id, name: additionName }),
      });
      onUpdated(addition.id);
      onClose();
    } catch (error) {
      onError?.(error.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <form className="pane-form" onSubmit={handleSave}>
      <Head title="Adisyona ad ver" sub={`Adisyon ${addition.id}`} back={onClose} />
      <div className="pb">
        <label className="fld">
          Adisyon adı
          <input autoFocus maxLength={25} value={additionName} placeholder="Ör. köşedeki masa" autoComplete="off" onChange={(event) => setAdditionName(event.target.value)} />
          <small>En fazla 25 karakter</small>
        </label>
      </div>
      <footer className="pf"><Button size="lg" type="submit" loading={loading}>Kaydet</Button></footer>
    </form>
  );
}
