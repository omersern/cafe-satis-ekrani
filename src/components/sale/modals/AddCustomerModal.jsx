import { useEffect, useState } from 'react';
import useEscapeClose from '../../../hooks/useEscapeClose';
import { saleApi } from '../../../lib/saleApi';
import { Button, Head } from '../../ui/ui';

export default function AddCustomerModal({
  onClose,
  additionId,
  onCustomerAdded,
  initialSearchTerm,
  onSuccess,
}) {
  const [formData, setFormData] = useState({ name: '', surname: '', phone_number: '', email_address: '' });
  const [loading, setLoading] = useState(false);
  const [problem, setProblem] = useState('');
  useEscapeClose(loading ? undefined : onClose);
  const change = (field) => (event) => {
    const { value } = event.target;
    setProblem('');
    setFormData((prev) => ({ ...prev, [field]: field === 'phone_number' ? value.replace(/\D/g, '') : value }));
  };

  useEffect(() => {
    if (!initialSearchTerm) return;
    const trimmed = initialSearchTerm.trim();
    if (/^\d{10}$/.test(trimmed.replace(/\D/g, ''))) {
      setFormData((prev) => ({
        ...prev,
        phone_number: prev.phone_number || trimmed.replace(/\D/g, '').slice(0, 10),
      }));
      return;
    }
    const parts = trimmed.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      setFormData((prev) => ({
        ...prev,
        name: prev.name || parts[0],
        surname: prev.surname || parts.slice(1).join(' '),
      }));
    } else if (parts.length === 1) {
      setFormData((prev) => ({ ...prev, name: prev.name || parts[0] }));
    }
  }, [initialSearchTerm]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (loading) return;
    if (!formData.name.trim() || !formData.surname.trim()) {
      setProblem('Ad ve soyad yazın.');
      return;
    }
    setLoading(true);
    try {
      const response = await saleApi('/app/customer/add', {
        method: 'POST',
        body: JSON.stringify({
          name: formData.name.trim(),
          surname: formData.surname.trim(),
          phone_number: formData.phone_number.trim() || undefined,
          email_address: formData.email_address.trim() || undefined,
        }),
      });
      await saleApi('/app/addition/customer/add', {
        method: 'POST',
        body: JSON.stringify({ addition_id: additionId, customer_id: response.id }),
      });
      onSuccess?.('Müşteri eklendi ve adisyona dahil edildi.');
      onCustomerAdded();
      onClose();
    } catch (error) {
      setProblem(error.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <form className="pane-form" onSubmit={handleSubmit} noValidate>
      <Head title="Yeni müşteri" back={onClose} />
      <div className="pb">
        <label className="fld">Ad<input autoFocus value={formData.name} autoComplete="off" onChange={change('name')} /></label>
        <label className="fld">Soyad<input value={formData.surname} autoComplete="off" onChange={change('surname')} /></label>
        <label className="fld">Telefon, isteğe bağlı<input inputMode="numeric" maxLength={10} placeholder="5xxxxxxxxx" value={formData.phone_number} autoComplete="off" onChange={change('phone_number')} /></label>
        <label className="fld">E-posta, isteğe bağlı<input type="text" inputMode="email" placeholder="ad@ornek.com" value={formData.email_address} autoComplete="off" onChange={change('email_address')} /></label>
      </div>
      <footer className="pf">
        {problem && <div className="err" role="alert">{problem}</div>}
        <Button size="lg" type="submit" loading={loading}>Kaydet ve adisyona ekle</Button>
      </footer>
    </form>
  );
}

function customerLabel(customer) {
  if (customer.type == 2) return customer.company_name;
  return [customer.name, customer.surname].filter(Boolean).join(' ');
}

export { customerLabel };
