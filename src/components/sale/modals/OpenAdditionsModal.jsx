import { useEffect, useState } from 'react';
import { ChevronRight, Pencil, Plus } from 'lucide-react';
import { SearchField } from '@/components/arc/search-field/search-field';
import useEscapeClose from '../../../hooks/useEscapeClose';
import { saleApi } from '../../../lib/saleApi';
import { Button, Head, Loading, low, sm } from '../../ui/ui';

export default function OpenAdditionsModal({ onClose, onSelectAddition, onCreate, onEdit }) {
  const [additions, setAdditions] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [query, setQuery] = useState('');
  useEscapeClose(onClose);

  useEffect(() => {
    let active = true;
    (async () => {
      let serverAdditions = [];

      try {
        const response = await saleApi('/app/addition/list', { method: 'GET' });
        serverAdditions = response.data || [];
      } catch {
        serverAdditions = [];
      }

      if (active) {
        setAdditions(serverAdditions);
        setIsLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);

  const handleSelect = async (addition) => {
    onClose();
    await onSelectAddition(addition.id);
  };

  const nameOf = (addition) => addition.name || (addition.table_id > 0 ? 'Masa' : 'Hızlı satış');
  const shown = additions.filter((addition) => low(`${nameOf(addition)} ${addition.id}`).includes(low(query.trim())));


  return (
    <>
      <Head title="Açık adisyonlar" sub={isLoading ? undefined : `${additions.length} adisyon`} back={onClose} />
      <div className="pb">
        {isLoading ? <Loading /> : (
          <>
            <SearchField label="Ad ya da numara" placeholder="Ad ya da numara ara" value={query} onValueChange={setQuery} autoComplete="off" />
            <div className="list">
              {shown.map((addition) => (
                <button key={addition.id} type="button" className="row" onClick={() => handleSelect(addition)}>
                  <span><b>{nameOf(addition)}</b><small>Adisyon {addition.id}, {[addition.date, addition.time].filter(Boolean).join(' ')}</small></span>
                  <i className="grow" />
                  <ChevronRight {...sm} />
                </button>
              ))}
              {!shown.length && <p className="soft pad">{query ? `“${query}” bulunamadı.` : 'Açık adisyon bulunmuyor.'}</p>}
            </div>
          </>
        )}
      </div>
      <footer className="pf">
        <div className="two">
          <Button variant="secondary" size="lg" onClick={onEdit}><Pencil {...sm} />Kapalıyı düzenle</Button>
          <Button variant="secondary" size="lg" onClick={onCreate}><Plus {...sm} />Yeni adisyon</Button>
        </div>
      </footer>
    </>
  );
}
