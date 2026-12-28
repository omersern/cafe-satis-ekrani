import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ChevronRight, Plus, Trash2 } from 'lucide-react';
import { Checkbox } from '@/components/arc/checkbox/checkbox';
import useEscapeClose from '../../../hooks/useEscapeClose';
import { campaignAction, getPaymentPermission, getTablesState, listMembers } from '../../../lib/api';
import { campaignRules, cardLeft } from '../../../lib/campaigns';
import { isTimerTable } from '../../../lib/stationTypes';
import { indexTimers, toTables } from '../../../lib/tableState';
import { Button, Head, Loading, Modal, Opt, Top, ic, low, mob, pull, sm, tl } from '../../ui/ui';
import { methodIcon } from '../PaidList';
import TableField from '../TableField';

const nameOf = (method) => method.friendly_name || method.name || '';
// Kampanya peşin satılır: Cari ve ikram olmaz.
const isCash = (method) => ![method.name, method.friendly_name].some((name) => low(name).trim() === 'cari' || low(name).includes('ikram'));
const memberName = (member) => member.displayName || member.username;
// "ayse" yazınca "Ayşe" de bulunsun
const fold = (value) => low(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replaceAll('ı', 'i').trim();
const SHOWN = 6;

/** Kart bu masaya takılabilir mi? Bir bilgisayara tek kart takılır. */
const accepts = (station, types, cards) => isTimerTable(station)
  && (!types.length || types.includes(station.deviceType))
  && !(station.deviceType === 'pc' && cards.some((item) => Number(item.stationId) === Number(station.id)));

/** Kampanya kartları: satış, masaya takma, beklemeye alma, bitirme. table verilirse o masanın paneli, verilmezse tam ekran. */
export default function CampaignModal({ table = null, paymentMethods, can, onClose, onChanged, onNotice, onError, onConfirm }) {
  const [state, setState] = useState(null);
  const [failed, setFailed] = useState(false);
  const [view, setView] = useState(null); // null: liste | 'sell' | kart id
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(null); // { card, action }: masada başka oynayan var mı?
  const [, setTick] = useState(0);
  const [sold, setSold] = useState(0); // satıştan sonra boş form açılsın
  useEscapeClose(busy || asking ? undefined : () => (view ? setView(null) : onClose?.()));

  const refresh = useCallback(async () => {
    try {
      const response = await getTablesState();
      if (!response?.status) throw new Error();
      const { campaigns, stations = [], sessions = [], additions = [], categories = [], timers } = response.data;
      setState({ at: Date.now(), campaigns: campaigns?.campaigns || [], cards: campaigns?.cards || [], stations: toTables(stations, sessions, additions), categories, timers: indexTimers(timers) });
      setFailed(false);
    } catch { setFailed(true); }
  }, []);
  useEffect(() => {
    refresh();
    const tick = setInterval(() => setTick((n) => n + 1), 1000);
    window.addEventListener('wpos:tables-refresh', refresh);
    return () => { clearInterval(tick); window.removeEventListener('wpos:tables-refresh', refresh); };
  }, [refresh]);

  if (!state) {
    const body = failed ? <p className="err" role="alert">Kampanyalar yüklenemedi.<Button variant="secondary" onClick={refresh}>Tekrar dene</Button></p> : <Loading />;
    return table
      ? <><Head title="Kampanyalar" back={onClose} /><div className="pb">{body}</div></>
      : <main className="main"><Top title="Kampanyalar" /><div className="scroll">{body}</div></main>;
  }

  const { campaigns, cards, stations, categories, timers } = state;
  const stationName = (id) => stations.find((station) => Number(station.id) === Number(id))?.name;
  const run = async (action, body, notice) => {
    setBusy(true);
    try {
      const response = await campaignAction(action, body);
      if (!response?.status) throw new Error(response?.message || 'İşlem yapılamadı.');
      await refresh();
      await onChanged();
      if (notice) onNotice(typeof notice === 'function' ? notice(response.data) : notice);
      return true;
    } catch (error) {
      onError(error.message || 'İşlem yapılamadı.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  /** Masadan alma ve bitirme: son kartsa masa da kapanır, başkası oynuyorsa normal tarifeyle sürer. */
  const release = (card, action) => {
    const station = stations.find((item) => Number(item.id) === Number(card.stationId));
    const last = station && station.deviceType !== 'pc' && !cards.some((item) => item.id !== card.id && item.stationId === card.stationId);
    if (last) setAsking({ card, action });
    else finishRelease(card, action, false);
  };
  const finishRelease = async (card, action, keepOpen) => {
    setAsking(null);
    const done = action === 'end' ? `${card.customerName}, kart bitirildi` : `${card.customerName}, kart beklemede`;
    if (await run(action, { cardId: card.id, keepOpen }, done) && action === 'end') setView(null);
  };

  // Tam ekranda satış formu hep yanda durur; telefonda düğmeyle açılır
  const base = !table && !mob() && can.sell && campaigns.length ? 'sell' : null;
  const card = cards.find((item) => item.id === view);
  let panel = null;
  if (!card && (view || base) === 'sell') {
    panel = (
      <SellForm
        key={sold}
        fixedTable={table}
        stations={stations}
        categories={categories}
        timers={timers}
        cards={cards}
        campaigns={campaigns}
        paymentMethods={paymentMethods}
        busy={busy}
        onBack={view ? () => setView(null) : undefined}
        onError={onError}
        onSell={async (body) => {
          if (await run('sell', body, `${body.people.length} kart satıldı`)) { setView(null); setSold((n) => n + 1); }
        }}
      />
    );
  }

  if (card) {
    panel = (
      <>
        <CardDetail
          key={card.id}
          card={card}
          at={state.at}
          table={table}
          stations={stations}
          categories={categories}
          timers={timers}
          cards={cards}
          can={can}
          busy={busy}
          stationName={stationName}
          onBack={() => setView(null)}
          onAttach={(stationId, fromStart) => run('attach', { cardId: card.id, stationId, fromStart }, `${card.customerName}, kart ${stationName(stationId)} masasına takıldı`)}
          onRelease={(action) => release(card, action)}
          onUndo={() => run('undo', { cardId: card.id }, `${card.customerName}, kart yeniden açıldı`)}
          onCancel={() => onConfirm({
            title: `${card.customerName} kartı iptal edilsin mi?`,
            message: `${tl(card.price)} satıştan düşer, müşteriye geri verin. Kart bir masadaysa masa normal tarifeyle sürer.`,
            confirmLabel: 'Kartı iptal et',
            onConfirm: async () => { if (await run('cancel', { cardId: card.id }, ({ refund }) => `Kart iptal edildi, ${tl(refund)} geri verin`)) setView(null); },
          })}
        />
        {asking && (
          <Modal title="Masada başka oynayan var mı?" className="ask" onClose={() => setAsking(null)}>
            <h2>{stationName(asking.card.stationId)} masasında başka oynayan var mı?</h2>
            <p>Varsa masa açık kalır ve bundan sonrası normal tarifeyle yazılır.</p>
            {/* Pencere açılınca odak ilk düğmeye gider: Enter masayı kapatsın */}
            <Button size="lg" onClick={() => finishRelease(asking.card, asking.action, false)}>Yok, masayı kapat</Button>
            <Button variant="secondary" size="lg" onClick={() => finishRelease(asking.card, asking.action, true)}>Var, masa açık kalsın</Button>
          </Modal>
        )}
      </>
    );
  }

  const active = cards.filter((item) => item.status === 'active');
  const waiting = active.filter((item) => !item.stationId);
  if (!table) {
    const rows = [...waiting, ...active.filter((item) => item.stationId), ...cards.filter((item) => item.status === 'ended')];
    return (
      <main className="main">
        <Top title="Kampanyalar" right={can.sell && !base && campaigns.length > 0 && <Button onClick={() => setView('sell')}><Plus {...sm} />Kampanya sat</Button>} />
        <div className="split" data-d={panel ? '' : undefined}>
          <div className="scroll">
            <div className="sheet tbl bl cards">
              {rows.length > 0 ? (
                <table>
                  <thead><tr><th>Kişi</th><th>Paket</th><th>Masa</th><th className="r">Kalan</th></tr></thead>
                  <tbody>
                    {rows.map((item) => (
                      <tr key={item.id} data-on={view === item.id || undefined} onClick={() => setView(item.id)}>
                        <td><button type="button" className="lnk">{item.customerName}</button></td>
                        <td>{item.name}</td>
                        <td>{item.stationId ? <span className="st" data-o="">{stationName(item.stationId)}</span> : <span className="st">{item.status === 'active' ? 'Beklemede' : 'Bitti'}</span>}</td>
                        <td className="num r">{cardLeft(item, state.at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : <p className="soft none2">Bugün satılmış kart yok.</p>}
            </div>
          </div>
          {panel && (
            <section className="det" aria-label="Kampanya kartı" onPointerDown={(event) => { if (view && event.target.closest('.ph')) pull(event, event.currentTarget, () => setView(null)); }}>
              {panel}
            </section>
          )}
        </div>
      </main>
    );
  }
  if (panel) return panel;

  const groups = [['Bu masada', active.filter((item) => Number(item.stationId) === Number(table.id))], ['Beklemede', waiting]];

  return (
    <>
      <Head title={`${table.name}, kampanya`} sub={`${active.length} açık kart`} back={onClose} />
      <div className="pb">
        {groups.map(([title, list]) => list.length > 0 && (
          <section key={title}>
            <h3>{title}</h3>
            <div className="list">
              {list.map((item) => (
                <button key={item.id} type="button" className="row" onClick={() => setView(item.id)}>
                  <span>
                    <b>{item.customerName}</b>
                    <small className="num">{[item.name, item.stationId && stationName(item.stationId), cardLeft(item, state.at)].filter(Boolean).join(', ')}</small>
                  </span>
                  <i className="grow" />
                  <ChevronRight {...sm} />
                </button>
              ))}
            </div>
          </section>
        ))}
        {!groups.some(([, list]) => list.length) && <p className="soft pad">Bu masada ya da beklemede kart yok.</p>}
      </div>
      <footer className="pf">
        {can.sell
          ? <Button size="lg" disabled={!campaigns.length} onClick={() => setView('sell')}>{campaigns.length ? 'Kampanya sat' : 'Satışta kampanya yok'}</Button>
          : <p className="soft">Kampanya satma yetkiniz yok.</p>}
      </footer>
    </>
  );
}

/** Kartsız işleyen masada, geçen süre de karttan sayılsın mı? */
const FromStart = ({ on, onChange }) => (
  <Checkbox checked={on} onCheckedChange={(value) => onChange(value === true)} label="Masada geçen süreyi de karttan say" description="Kapalıysa şu ana kadarki ücret adisyonda kalır." />
);

function CardDetail({ card, at, table, stations, categories, timers, cards, can, busy, stationName, onBack, onAttach, onRelease, onUndo, onCancel }) {
  const options = stations.filter((station) => accepts(station, card.stationTypes, cards));
  const [stationId, setStationId] = useState(() => (table && options.some((item) => Number(item.id) === Number(table.id)) ? String(table.id) : ''));
  const [fromStart, setFromStart] = useState(false);
  const timer = timers[stationId];
  const active = card.status === 'active';

  return (
    <>
      <Head title={card.customerName} sub={`${card.name}, ${tl(card.price)}, adisyon ${card.additionId}`} back={busy ? undefined : onBack} />
      <div className="pb">
        <div className="kv"><span>Durum</span><span>{card.stationId ? stationName(card.stationId) : active ? 'Beklemede' : 'Bitti'}</span></div>
        <div className="kv"><span>Süre</span><span className="num">{cardLeft(card, at)}</span></div>
        {active && !card.stationId && can.start && (
          <>
            <TableField title="Hangi masaya takılsın?" placeholder="Masa seçin" tables={options} categories={categories} timers={timers} value={stationId} disabled={busy} onChange={(id) => { setStationId(id); setFromStart(false); }} />
            {timer && !timer.campaign && <FromStart on={fromStart} onChange={setFromStart} />}
          </>
        )}
        {active && card.stationId && <p className="soft">Başka oyuna geçerse masayı sürükleyip bırakın, kart da taşınır.</p>}
        {!active && card.endReason === 'expired' && <p className="soft">Süresi dolan kart yeniden açılmaz.</p>}
      </div>
      <footer className="pf">
        {active && !card.stationId && can.start && <Button size="lg" loading={busy} disabled={!stationId} onClick={() => onAttach(Number(stationId), fromStart)}>Masaya tak</Button>}
        {active && card.stationId && can.stop && <Button size="lg" loading={busy} onClick={() => onRelease('hold')}>Masadan al, beklet</Button>}
        {active ? (
          <div className="two">
            {can.cancel && <Button variant="danger" size="lg" disabled={busy} onClick={onCancel}>İptal et</Button>}
            {can.sell && <Button variant="secondary" size="lg" disabled={busy} onClick={() => onRelease('end')}>Kartı bitir</Button>}
          </div>
        ) : card.endReason !== 'expired' && can.cancel && <Button variant="secondary" size="lg" loading={busy} onClick={onUndo}>Kartı yeniden aç</Button>}
      </footer>
    </>
  );
}

/** Serbest ad; yazdıkça eşleşen üyeleri önerir. Listeden seçilirse kart üyeye bağlanır. */
function PersonInput({ label, person, members, autoFocus, onChange }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listRef = useRef(null);
  const id = useId();
  const words = fold(person.name).split(/\s+/);
  const found = open ? members.filter((item) => {
    const text = fold(`${memberName(item)} ${item.username} ${item.phone || ''}`);
    return words.every((word) => text.includes(word));
  }) : [];
  // Adı yazılanla başlayanlar önce
  const starts = (item) => fold(memberName(item)).startsWith(words.join(' '));
  const shown = [...found.filter(starts), ...found.filter((item) => !starts(item))].slice(0, SHOWN);
  const listed = shown.length > 0;
  const member = members.find((item) => item.id === person.memberId);

  useEffect(() => { if (listed) listRef.current?.scrollIntoView({ block: 'nearest' }); }, [listed]);

  const show = (next) => { setOpen(next); setActive(-1); };
  const pick = (item) => { onChange({ name: memberName(item), memberId: item.id }); show(false); };
  const onKeyDown = (event) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!open) show(true);
      else if (listed) setActive((active + (event.key === 'ArrowDown' ? 1 : active < 0 ? 0 : -1) + shown.length) % shown.length);
    } else if (event.key === 'Enter' && listed && shown[active]) {
      event.preventDefault();
      pick(shown[active]);
    } else if (event.key === 'Escape' && listed) {
      event.preventDefault();
      event.stopPropagation(); // yalnızca liste kapansın, form değil
      show(false);
    }
  };

  return (
    <div className="combo">
      <label className="fld">
        <span>{label}{member && `, üye: ${member.username}`}</span>
        <input
          value={person.name}
          role="combobox"
          aria-expanded={listed}
          aria-controls={listed ? id : undefined}
          aria-activedescendant={listed && shown[active] ? `${id}-${active}` : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          autoFocus={autoFocus}
          maxLength={128}
          onChange={(event) => { onChange({ name: event.target.value, memberId: null }); show(true); }}
          onClick={() => show(true)}
          onBlur={() => show(false)}
          onKeyDown={onKeyDown}
        />
      </label>
      {listed && (
        // Dokununca odak alanda kalsın, yoksa seçimden önce liste kapanır
        <div ref={listRef} className="combo-list" onPointerDown={(event) => event.preventDefault()} onMouseDown={(event) => event.preventDefault()}>
          <ul id={id} role="listbox" aria-label="Üyeler">
            {shown.map((item, index) => (
              <li key={item.id} id={`${id}-${index}`} role="option" aria-selected={index === active} onClick={() => pick(item)}>
                <span>{memberName(item)}</span>
                <small>{[item.username, item.phone].filter(Boolean).join(', ')}</small>
              </li>
            ))}
          </ul>
          {found.length > shown.length && <p>{found.length - shown.length} üye daha var, aramak için yazın.</p>}
        </div>
      )}
    </div>
  );
}

function SellForm({ fixedTable, stations, categories, timers, cards, campaigns, paymentMethods, busy, onBack, onSell, onError }) {
  const methods = paymentMethods.filter(isCash);
  const [campaignId, setCampaignId] = useState(campaigns.length === 1 ? campaigns[0].id : null);
  const [people, setPeople] = useState([{ name: '', memberId: null }]);
  const [pickedMethod, setMethodId] = useState(null);
  const methodId = pickedMethod ?? methods[0]?.id ?? null;
  const [fromStart, setFromStart] = useState(true);
  const [members, setMembers] = useState([]);
  const [allowed, setAllowed] = useState(true);
  // Bağlantı kopup yeniden denenirse sunucu aynı satışı ikinci kez yazmaz
  const clientRef = useRef(`${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const campaign = campaigns.find((item) => item.id === campaignId);
  const [stationId, setStationId] = useState('');
  const options = fixedTable ? [] : stations.filter((station) => accepts(station, campaign?.stationTypes || [], cards) && !(station.deviceType === 'pc' && people.length > 1));
  const table = fixedTable || options.find((item) => String(item.id) === stationId);
  const timer = table && timers[table.id];
  const fitsTable = !table || !campaign?.stationTypes.length || campaign.stationTypes.includes(table.deviceType);
  const single = table?.deviceType === 'pc';

  useEffect(() => {
    listMembers().then((response) => setMembers((response?.data || []).filter((item) => item.isActive))).catch(() => {});
    getPaymentPermission().then((response) => setAllowed(Boolean(response?.status && response.data?.enabled))).catch(() => {});
  }, []);

  const submit = (event) => {
    event.preventDefault();
    if (busy) return;
    if (!campaign) { onError('Paket seçin.'); return; }
    if (people.some((person) => !person.name.trim())) { onError('Her kart için isim yazın.'); return; }
    onSell({
      campaignId, people: people.map((person) => ({ ...person, name: person.name.trim() })), paymentType: methodId, clientRef: clientRef.current,
      ...(table && fitsTable ? { stationId: Number(table.id), fromStart: Boolean(timer) && !timer.campaign && fromStart } : {}),
    });
  };

  return (
    <form className="pane-form" onSubmit={submit}>
      <Head title="Kampanya sat" sub={table && fitsTable ? `${table.name} masasına takılacak` : 'Kart beklemede açılır'} back={busy ? undefined : onBack} />
      <div className="pb">
        <fieldset disabled={busy}>
          <legend>Paket</legend>
          <div className="opts">
            {campaigns.map((item) => (
              <Opt key={item.id} on={item.id === campaignId} onClick={() => setCampaignId(item.id)}>
                <span>{item.name}<small>{campaignRules(item)}</small></span>
                <span className="num soft">{tl(item.price)}</span>
              </Opt>
            ))}
          </div>
          {!fitsTable && <p className="soft">{table.name} bu pakete dahil değil, kart beklemede açılır.</p>}
        </fieldset>
        <fieldset disabled={busy}>
          <legend>Kimin için?</legend>
          <div className="people">
            {people.map((person, index) => (
              <div className="person" key={index}>
                <PersonInput
                  label={people.length > 1 ? `${index + 1}. kişinin adı` : 'Müşterinin adı'}
                  person={person}
                  members={members}
                  autoFocus={index === people.length - 1}
                  onChange={(next) => setPeople(people.map((old, i) => (i === index ? next : old)))}
                />
                {people.length > 1 && <Button variant="ghost" iconOnly aria-label={`${index + 1}. kişiyi çıkar`} onClick={() => setPeople(people.filter((_, i) => i !== index))}><Trash2 {...sm} /></Button>}
              </div>
            ))}
            <p className="soft">Kayıtlı olması gerekmez, istediğiniz adı yazabilirsiniz. Üyeyse çıkan listeden seçin.</p>
          </div>
          {!single && people.length < 20 && <button type="button" className="row add" onClick={() => setPeople([...people, { name: '', memberId: null }])}><Plus {...sm} /><span>Kişi ekle</span></button>}
        </fieldset>
        {!fixedTable && (
          <TableField title="Hangi masaya takılsın?" placeholder="Masasız, kart beklesin" tables={options} categories={categories} timers={timers} value={stationId} disabled={busy} onChange={setStationId} />
        )}
        {timer && !timer.campaign && fitsTable && <FromStart on={fromStart} onChange={setFromStart} />}
        <fieldset disabled={busy}>
          <legend>Ödeme</legend>
          <div className="opts meth">
            {methods.map((item) => {
              const Icon = methodIcon(nameOf(item));
              return <Opt key={item.id} on={item.id === methodId} onClick={() => setMethodId(item.id)}><Icon {...ic} /><span>{nameOf(item)}</span></Opt>;
            })}
          </div>
        </fieldset>
      </div>
      <footer className="pf">
        {!allowed && <p className="soft">Bu cihazda ödeme alma kapalı.</p>}
        <Button size="lg" type="submit" loading={busy} disabled={!allowed || !methodId || !campaign}>
          {campaign ? `${tl(campaign.price * people.length)} al, ${people.length} kart ver` : 'Paket seçin'}
        </Button>
      </footer>
    </form>
  );
}
