import { useCallback, useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { Check } from 'lucide-react';
import { Button, Loading, Top, mt, num, sm } from '../components/ui/ui';
import { useAuth } from '../context/AuthContext';
import useEscapeClose from '../hooks/useEscapeClose';
import { endDay, getDayEndSummary, getDaySummary, startDay } from '../lib/api';
import { PERMS } from '../lib/permissions';
import { ROUTES } from '../lib/routes';

const CHECKLIST = ['Kasadaki parayı sayın', 'POS cihazının çalıştığına bakın', 'Yazıcı kâğıdını kontrol edin'];
const stepName = (step) => step.friendly_name || step.name;
/** "9.340,30" ve "9340.30" aynı tutar; sunucuya noktalı gider. */
const toAmount = (text) => {
  const value = String(text ?? '').trim();
  return value.includes(',') ? value.replace(/\./g, '').replace(',', '.') : value;
};
const isAmount = (text) => /^\d+(\.\d*)?$/.test(toAmount(text));

function Cash({ label, value, onChange, invalid, autoFocus }) {
  return (
    <label className="fld cash">
      {label}
      <span>
        <input
          inputMode="decimal"
          autoComplete="off"
          autoFocus={autoFocus}
          placeholder="0,00"
          value={value || ''}
          aria-invalid={invalid && !isAmount(value) ? true : undefined}
          onChange={(event) => onChange(event.target.value.replace(/[^\d.,]/g, ''))}
        />
        <i>₺</i>
      </span>
    </label>
  );
}

/** Gün başlatma, kasa sayımı ve gün sonu. */
export default function Day() {
  const { can, isLoggedIn } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const canStart = can(PERMS.DAY_OPEN);
  const canEnd = can(PERMS.DAY_CLOSE);
  const canAccessPage = canStart || canEnd || can(PERMS.VIEW_REPORTS);
  const redirectHint = location.state?.reason === 'day_closed'
    ? location.state?.message || 'Satış için önce günü başlatın.'
    : '';

  const [dayStarted, setDayStarted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isLoading, setIsLoading] = useState(false);
  const [pageError, setPageError] = useState('');
  const [startSteps, setStartSteps] = useState([]);
  const [endSteps, setEndSteps] = useState([]);
  const [form, setForm] = useState(null); // null | start | end
  const [values, setValues] = useState({}); // hesap no -> tutar; has, out: kasada olan, alınan; note
  const [invalid, setInvalid] = useState(false);
  const [actionError, setActionError] = useState('');

  const loadSummary = useCallback(async () => {
    setLoading(true);
    setPageError('');
    try {
      const res = await getDaySummary();
      if (!res?.status) {
        setPageError(res?.message || 'Gün özeti alınamadı. Yetkinizi ve internet bağlantınızı kontrol edin.');
        return;
      }
      const summary = res.data || {};
      setStartSteps(summary.start_steps || []);
      setEndSteps(summary.end_steps || []);
      setDayStarted(summary.current_day === 1 || summary.current_day === true);
    } catch (error) {
      setPageError(error?.message || 'İnternet bağlantınızı kontrol edin.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isLoggedIn && canAccessPage) loadSummary();
  }, [isLoggedIn, canAccessPage, loadSummary]);

  const close = () => { setForm(null); setValues({}); setInvalid(false); setActionError(''); };
  useEscapeClose(form && !isLoading ? close : undefined);

  const open = async (kind) => {
    close();
    if (kind === 'end') {
      setIsLoading(true);
      try {
        const res = await getDayEndSummary();
        if (res?.status && res.data?.end_steps?.length) setEndSteps(res.data.end_steps);
      } catch (error) {
        console.error('[days/end-summary]', error);
      } finally {
        setIsLoading(false);
      }
    }
    setForm(kind);
  };

  const steps = form === 'start' ? startSteps : endSteps;
  const cashStep = form === 'end' ? steps.find((step) => step.is_cash) : null;
  const put = (key) => (value) => {
    setInvalid(false);
    setActionError('');
    setValues((current) => {
      const next = { ...current, [key]: value };
      // Kasada kalan kendiliğinden hesaplanır, elle yazılınca dokunulmaz.
      if (cashStep && key === cashStep.id) next.leftTouched = true;
      if (cashStep && (key === 'has' || key === 'out') && !next.leftTouched && isAmount(next.has) && isAmount(next.out)) {
        const left = Math.round((num(toAmount(next.has)) - num(toAmount(next.out))) * 100) / 100;
        next[cashStep.id] = left >= 0 ? left.toFixed(2).replace('.', ',') : '';
      }
      return next;
    });
  };

  const submit = async (event) => {
    event.preventDefault();
    if (isLoading) return;
    const required = [...steps.map((step) => step.id), ...(cashStep ? ['has', 'out'] : [])];
    if (required.some((key) => !isAmount(values[key]))) {
      setInvalid(true);
      return;
    }
    setIsLoading(true);
    setActionError('');
    try {
      const payload = {
        step_values: Object.fromEntries(steps.map((step) => [step.id, toAmount(values[step.id])])),
        note: values.note || '',
      };
      const res = form === 'start'
        ? await startDay(payload)
        : await endDay({ ...payload, cash_on_hand: toAmount(values.has), cash_withdrawn: toAmount(values.out) });
      if (!res?.status) {
        setActionError(res?.message || (form === 'start' ? 'Gün başlatılamadı.' : 'Gün bitirilemedi.'));
        return;
      }
      if (form === 'start' && can(PERMS.SELL_PRODUCTS)) {
        navigate(ROUTES.sale);
        return;
      }
      close();
      await loadSummary();
    } catch (error) {
      setActionError(error?.message || 'İnternet bağlantınızı kontrol edin.');
    } finally {
      setIsLoading(false);
    }
  };

  if (!isLoggedIn || !canAccessPage) return <Navigate to={ROUTES.metro} replace />;

  const allowed = dayStarted ? canEnd : canStart;
  return (
    <main className="main">
      <Top title="Gün işlemleri" />
      <div className="scroll narrow">
        {pageError && <p className="err" role="alert"><span>{pageError}</span><Button variant="secondary" size="sm" onClick={loadSummary}>Tekrar dene</Button></p>}
        {!pageError && redirectHint && !dayStarted && <p className="hint warn" role="status">{redirectHint}</p>}
        {loading ? <Loading /> : !pageError && (
          <section className="dayc">
            <span className="st" data-o={dayStarted ? '' : undefined}>{dayStarted ? 'Gün açık' : 'Gün kapalı'}</span>
            <h2>{dayStarted ? 'Gün devam ediyor' : 'Gün başlatılmadı'}</h2>
            {!form && <p className="soft">{dayStarted ? 'Satış yapılabilir. Kasayı sayıp günü bitirebilirsiniz.' : 'Satış yapabilmek için önce günü başlatın.'}</p>}
            {!form && (allowed ? (
              <div className="act">
                {dayStarted
                  ? <Button size="lg" variant="danger" loading={isLoading} onClick={() => open('end')}>Günü bitir</Button>
                  : <Button size="lg" onClick={() => open('start')}>Günü başlat</Button>}
              </div>
            ) : <p className="soft">{dayStarted ? 'Günü bitirme' : 'Günü başlatma'} yetkiniz yok.</p>)}
          </section>
        )}
        <AnimatePresence initial={false}>
          {form && !loading && (
            <motion.form
              key={form}
              className="dform"
              noValidate
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, transition: { duration: mt.duration.exit } }}
              transition={mt.spring.smooth}
              onSubmit={submit}
            >
              <h2>{form === 'start' ? 'Kasa başlangıcı' : 'Gün sonu sayımı'}</h2>
              {form === 'start' && (
                <>
                  <div className="three">
                    {steps.map((step, index) => <Cash key={step.id} autoFocus={!index} label={`${stepName(step)}${step.is_cash ? ', kasada kalan' : ''}`} value={values[step.id]} onChange={put(step.id)} invalid={invalid} />)}
                  </div>
                  {!steps.length && <p className="soft">Sayılacak hesap yok. Yönetim panelinde ödeme yöntemlerinden gün başı sayımını açabilirsiniz.</p>}
                  <ul className="chk">{CHECKLIST.map((text) => <li key={text}><Check {...sm} />{text}</li>)}</ul>
                </>
              )}
              {form === 'end' && !steps.length && <p className="soft">Sayım yapılacak ödeme yöntemi bulunmuyor.</p>}
              {cashStep && (
                <fieldset>
                  <legend>{stepName(cashStep)}</legend>
                  <div className="three">
                    <Cash autoFocus label="Kasada olan" value={values.has} onChange={put('has')} invalid={invalid} />
                    <Cash label="Kasadan alınan" value={values.out} onChange={put('out')} invalid={invalid} />
                    <Cash label="Kasada kalan" value={values[cashStep.id]} onChange={put(cashStep.id)} invalid={invalid} />
                  </div>
                </fieldset>
              )}
              {form === 'end' && steps.some((step) => step !== cashStep) && (
                <fieldset>
                  <legend>{cashStep ? 'Diğer ödemeler' : 'Ödemeler'}</legend>
                  <div className="three">
                    {steps.filter((step) => step !== cashStep).map((step) => <Cash key={step.id} label={stepName(step)} value={values[step.id]} onChange={put(step.id)} invalid={invalid} />)}
                  </div>
                </fieldset>
              )}
              <label className="fld">Not, isteğe bağlı<textarea rows={2} value={values.note || ''} onChange={(event) => put('note')(event.target.value)} /></label>
              {(invalid || actionError) && <p className="err" role="alert">{invalid ? 'Boş kalan tutarları yazın. Yoksa 0 girin.' : actionError}</p>}
              <div className="act">
                <Button variant="secondary" size="lg" disabled={isLoading} onClick={close}>Vazgeç</Button>
                <Button size="lg" type="submit" loading={isLoading} variant={form === 'end' ? 'danger' : 'primary'}>{form === 'start' ? 'Günü başlat' : 'Günü bitir'}</Button>
              </div>
            </motion.form>
          )}
        </AnimatePresence>
      </div>
    </main>
  );
}
