import { useCallback, useEffect, useState } from 'react';
import { Pencil, Plus, UserPlus, X } from 'lucide-react';
import { SearchField } from '@/components/arc/search-field/search-field';
import useDebounce from '../../../hooks/useDebounce';
import useEscapeClose from '../../../hooks/useEscapeClose';
import { saleApi } from '../../../lib/saleApi';
import { Button, Head, sm } from '../../ui/ui';
import AddCustomerModal, { customerLabel } from './AddCustomerModal';

export default function CustomerModal({
  additionId,
  onClose,
  onError,
  onSuccess,
  onConfirm,
}) {
  const [searchInput, setSearchInput] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searchError, setSearchError] = useState('');
  const [additionCustomers, setAdditionCustomers] = useState([]);
  const [adding, setAdding] = useState(null);
  const [showAddCustomer, setShowAddCustomer] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState(null);
  const [newPhoneNumber, setNewPhoneNumber] = useState('');

  const debouncedSearch = useDebounce(searchInput.trim(), 400);
  useEscapeClose(showAddCustomer ? undefined : () => (editingCustomer ? setEditingCustomer(null) : onClose()));

  const loadAdditionCustomers = useCallback(async () => {
    if (!additionId) return;
    try {
      const response = await saleApi('/app/addition/customer/list', {
        method: 'POST',
        body: JSON.stringify({ addition_id: additionId }),
      });
      setAdditionCustomers(response.data || []);
    } catch {
      setAdditionCustomers([]);
    }
  }, [additionId]);

  useEffect(() => { loadAdditionCustomers(); }, [loadAdditionCustomers]);

  useEffect(() => {
    setSearchError('');
    if (debouncedSearch.length < 2) {
      setSearchResults([]);
      return;
    }
    let active = true;
    (async () => {
      try {
        const response = await saleApi('/app/addition/customer/search', {
          method: 'POST',
          body: JSON.stringify({ searchTerm: debouncedSearch }),
        });
        if (active) setSearchResults(response.data || []);
      } catch (error) {
        // Sunucu boş sonucu da yetki hatasını da mesajla döner; ikisi de gösterilir.
        if (active) {
          setSearchResults([]);
          setSearchError(error.message);
        }
      }
    })();
    return () => { active = false; };
  }, [debouncedSearch]);

  const handleAddCustomerToAddition = async (customer) => {
    if (adding || !additionId) return;
    setAdding(customer.id);
    try {
      await saleApi('/app/addition/customer/add', {
        method: 'POST',
        body: JSON.stringify({ addition_id: additionId, customer_id: customer.id }),
      });
      setSearchResults([]);
      setSearchInput('');
      await loadAdditionCustomers();
      onSuccess?.('Müşteri adisyona eklendi.');
    } catch (error) {
      onError?.(error.message);
    } finally {
      setAdding(null);
    }
  };

  const handleRemoveCustomer = (customer) => {
    onConfirm?.({
      title: `${customerLabel(customer)} kaldırılsın mı?`,
      message: 'Müşteri kaydı silinmez, yalnızca bu adisyondan çıkar.',
      confirmLabel: 'Adisyondan çıkar',
      onConfirm: async () => {
        try {
          await saleApi('/app/addition/customer/remove', {
            method: 'POST',
            body: JSON.stringify({ addition_id: additionId, customer_id: customer.id }),
          });
          await loadAdditionCustomers();
        } catch (error) {
          onError?.(error.message);
        }
      },
    });
  };

  const handleUpdateCustomerPhone = async (event) => {
    event.preventDefault();
    if (!editingCustomer || !newPhoneNumber) return;
    try {
      await saleApi('/app/customer/edit', {
        method: 'POST',
        body: JSON.stringify({ id: editingCustomer.id, phone_number: newPhoneNumber }),
      });
      setEditingCustomer(null);
      setNewPhoneNumber('');
      await loadAdditionCustomers();
      onSuccess?.('Telefon numarası güncellendi.');
    } catch (error) {
      onError?.(error.message);
    }
  };

  if (showAddCustomer) {
    return (
      <AddCustomerModal
        onClose={() => setShowAddCustomer(false)}
        additionId={additionId}
        onCustomerAdded={() => { setSearchInput(''); loadAdditionCustomers(); }}
        initialSearchTerm={searchInput}
        onSuccess={onSuccess}
      />
    );
  }

  const isAdded = (customer) => additionCustomers.some((item) => Number(item.id) === Number(customer.id));
  const results = searchResults.filter((customer) => !isAdded(customer));
  const term = searchInput.trim();

  return (
    <>
      <Head title="Müşteriler" sub={additionCustomers.length ? `Adisyonda ${additionCustomers.length} müşteri` : 'Birden fazla müşteri ekleyebilirsiniz'} back={onClose} />
      <div className="pb">
        {additionCustomers.length > 0 && (
          <ul className="cl">
            {additionCustomers.map((customer) => (
              <li key={customer.id}>
                {editingCustomer?.id === customer.id ? (
                  <form onSubmit={handleUpdateCustomerPhone}>
                    <label className="fld">
                      {customerLabel(customer)}, telefon
                      <input autoFocus inputMode="tel" maxLength={10} placeholder="5xxxxxxxxx" value={newPhoneNumber} autoComplete="off" onChange={(event) => setNewPhoneNumber(event.target.value)} />
                    </label>
                    <Button type="submit">Kaydet</Button>
                  </form>
                ) : (
                  <>
                    <span><b>{customerLabel(customer)}</b><small>{customer.phone_number || 'Telefon yok'}</small></span>
                    <i className="grow" />
                    <button type="button" className="ib" aria-label={`${customerLabel(customer)} telefonunu düzenle`} title="Telefonu düzenle" onClick={() => { setEditingCustomer(customer); setNewPhoneNumber(customer.phone_number || ''); }}><Pencil {...sm} /></button>
                    <button type="button" className="ib" aria-label={`${customerLabel(customer)} adisyondan çıkar`} title="Adisyondan çıkar" onClick={() => handleRemoveCustomer(customer)}><X {...sm} /></button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        <SearchField label="Ad ya da telefon" placeholder="Ad ya da telefon ara" value={searchInput} onValueChange={setSearchInput} autoFocus autoComplete="off" />
        <div className="list">
          {results.map((customer) => (
            <button key={customer.id} type="button" className="row" disabled={adding != null} onClick={() => handleAddCustomerToAddition(customer)}>
              <span><b>{customerLabel(customer)}</b><small>{customer.phone_number || 'Telefon yok'}</small></span>
              <i className="grow" />
              <Plus {...sm} />
            </button>
          ))}
          {searchError && <p className="soft pad" role="alert">{searchError}</p>}
          {!results.length && !searchError && <p className="soft pad">{term.length < 2 ? 'Aramak için en az 2 karakter yazın.' : searchResults.length ? 'Bulunan müşteriler zaten ekli.' : 'Aranıyor…'}</p>}
          <button type="button" className="row add" onClick={() => setShowAddCustomer(true)}><UserPlus {...sm} /><span>Yeni müşteri oluştur</span></button>
        </div>
      </div>
      <footer className="pf"><Button size="lg" onClick={onClose}>Tamam</Button></footer>
    </>
  );
}
