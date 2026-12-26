import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Delete } from 'lucide-react';
import { OtpInput } from '@/components/arc/otp-input/otp-input';
import { useAuth } from '../../context/AuthContext';
import { Button, Loading, buzz, ic, mt } from '../ui/ui';
import { Door } from '../ui/door';

const HUES = [255, 155, 60, 320, 200, 25];
const PIN_LENGTH = 6;
const CROWD = 4; // daha kalabalık ekip tek sıraya sığmaz, ızgaraya geçer
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '<'];
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const firstName = (user) => String(user?.name || '').trim().split(/\s+/)[0];
const initials = (user) => String(user?.name || '').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toLocaleUpperCase('tr-TR');
const shortName = (user) => String(user?.name || '').trim().replace(/ (\S)\S*$/, ' $1.');

// Karşılama yalnızca uygulama açılınca oynar, kullanıcı değiştirirken oynamaz.
let welcomed = false;

/** PIN 6 haneye ulaşınca kendiliğinden dener. Rakam, Backspace, Escape/Delete, Enter ve ok tuşları çalışır. */
export default function PinLogin({ onDone }) {
  const { staffList: staff, loadingStaff, login, refreshStaffList } = useAuth();
  const crowded = staff.length > CROWD;
  const staffList = useMemo(() => (crowded ? [...staff].sort((a, b) => String(a.name).localeCompare(String(b.name), 'tr')) : staff), [crowded, staff]);
  const [picked, setPicked] = useState(null);
  const [pin, setPin] = useState('');
  const [state, setState] = useState(''); // '' | busy | bad | ok
  const [error, setError] = useState('');
  const [lit, setLit] = useState('');
  const [words, setWords] = useState(() => (welcomed || calm() ? '' : "WPOS'a hoş geldin"));
  const rootRef = useRef(null);
  const wordsRef = useRef(null);
  const formRef = useRef(null);
  const doorRef = useRef(null);
  const litTimer = useRef(null);
  const live = useRef({});

  const user = staffList.find((item) => item.id === picked) || staffList[0] || null;
  const locked = state === 'busy' || state === 'ok';

  const reset = () => { setPin(''); setState(''); setError(''); };
  const pick = (next) => { if (!locked && next) { setPicked(next.id); reset(); } };

  const tryLogin = async (value) => {
    if (!user || value.length !== PIN_LENGTH || locked) return;
    setState('busy');
    try {
      const person = await login(user.id, value);
      setState('ok');
      if (calm()) leave();
      else setTimeout(() => setWords(`Hoş geldin, ${firstName(person) || firstName(user)}`), 330);
    } catch (err) {
      setState('bad');
      setError(err?.message || 'Hatalı PIN girdiniz.');
      setPin('');
    }
  };

  const press = (key) => {
    if (locked || !user) return;
    buzz();
    setLit(key);
    clearTimeout(litTimer.current);
    litTimer.current = setTimeout(() => setLit(''), 130);
    if (key === 'C') { reset(); return; }
    setState('');
    setError('');
    if (key === '<') { setPin(pin.slice(0, -1)); return; }
    const next = (pin + key).slice(0, PIN_LENGTH);
    setPin(next);
    if (next.length === PIN_LENGTH) void tryLogin(next);
  };

  const leave = () => {
    const door = doorRef.current;
    if (door.leaving) return;
    rootRef.current.style.pointerEvents = 'none';
    door.leave(document.querySelector('.brand img'));
    onDone();
  };
  const endWords = () => (state === 'ok' ? leave() : setWords(''));

  live.current = {
    words, endWords, press, locked,
    enter: () => tryLogin(pin),
    move: (step) => pick(staffList[(staffList.indexOf(user) + step + staffList.length) % staffList.length]),
  };

  useLayoutEffect(() => {
    const door = new Door();
    doorRef.current = door;
    if (welcomed) door.layer.animate({ opacity: [0, 1] }, { duration: 200 });
    return () => { if (!door.leaving) door.end(); };
  }, []);

  useLayoutEffect(() => {
    doorRef.current.keepAwayFrom(words ? wordsRef.current : formRef.current, !words);
    if (!words) { welcomed = true; return undefined; }
    const animation = wordsRef.current.animate([
      { opacity: 0, transform: 'translateY(8px)', offset: 0, easing: 'cubic-bezier(.22,1,.36,1)' },
      { opacity: 0, transform: 'translateY(8px)', offset: 0.12, easing: 'cubic-bezier(.22,1,.36,1)' },
      { opacity: 1, transform: 'none', offset: 0.42 },
      { opacity: 1, transform: 'none', offset: 0.91, easing: 'cubic-bezier(.4,0,1,1)' },
      { opacity: 0, transform: 'none', offset: 1 },
    ], { duration: state === 'ok' ? 1500 : 2600, fill: 'both' });
    animation.onfinish = () => live.current.endWords();
    return () => { animation.onfinish = null; };
  }, [words]);

  useEffect(() => {
    const onKey = (event) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const now = live.current;
      const digit = /^\d$/.test(event.key);
      const key = digit ? event.key : { Backspace: '<', Escape: 'C', Delete: 'C' }[event.key];
      const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
      // Giriş ekranı açıkken hiçbir tuş arkadaki uygulamaya gitmesin.
      event.stopPropagation();
      if (now.words) {
        now.endWords();
        if (!digit) { event.preventDefault(); return; }
      }
      if (!key && !step && event.key !== 'Enter') return;
      if (event.key === 'Enter' && document.activeElement?.closest?.('.login button')) return;
      event.preventDefault();
      if (now.locked || (event.repeat && key !== '<')) return;
      if (key) now.press(key);
      else if (step) now.move(step);
      else now.enter();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      clearTimeout(litTimer.current);
    };
  }, []);

  const hint = state === 'busy' ? 'Kontrol ediliyor' : state === 'ok' ? 'Giriş yapıldı' : '6 haneli PIN kodunuzu girin';

  return (
    <motion.main
      ref={rootRef}
      className="login"
      aria-label="Giriş"
      data-st={state || undefined}
      exit={{ opacity: 0, transition: { duration: 0.14 } }}
      onClick={words ? endWords : undefined}
    >
      {words ? <h1 ref={wordsRef} className="lg-w">{words}</h1> : (
        <>
          <header className="lg-b">
            <img className="on-light" src="./logo-acik.svg" alt="Webbek" />
            <img className="on-dark" src="./logo-koyu.svg" alt="Webbek" />
          </header>
          <div className="lg" data-many={crowded || undefined} ref={formRef}>
            {!user ? (
              <div className="lg-u">
                {loadingStaff ? <Loading>Kullanıcılar yükleniyor</Loading> : (
                  <>
                    <div className="lg-h"><h1>Kullanıcı bulunamadı</h1><p>Bağlantınızı kontrol edip yeniden deneyin.</p></div>
                    <Button variant="secondary" onClick={refreshStaffList}>Yeniden dene</Button>
                  </>
                )}
              </div>
            ) : (
              <>
                <section className="lg-u">
                  <div className="lg-s" role="group" aria-label="Kim giriş yapıyor?">
                    {staffList.map((item, i) => (
                      <button
                        key={item.id}
                        type="button"
                        className="lu"
                        aria-pressed={item === user}
                        aria-label={[item.name, item.roleName].filter(Boolean).join(', ')}
                        style={{ '--hue': HUES[i % HUES.length] }}
                        ref={(el) => { if (el && item === user) el.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }}
                        onClick={() => pick(item)}
                      >
                        <em>{initials(item)}{item === user && <motion.i layoutId="lu" className="lu-on" transition={mt.spring.morph} />}</em>
                        <span>{staffList.some((other) => other !== item && shortName(other) === shortName(item)) ? item.name : shortName(item)}</span>
                      </button>
                    ))}
                  </div>
                  <AnimatePresence mode="popLayout" initial={false}>
                    <motion.div
                      key={user.id}
                      className="lg-h"
                      initial={{ opacity: 0, y: 8, filter: 'blur(4px)' }}
                      animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                      exit={{ opacity: 0, y: -6, filter: 'blur(4px)', transition: { duration: 0.12 } }}
                      transition={mt.spring.smooth}
                    >
                      <h1>Merhaba, {firstName(user)}</h1>
                      <p>{user.roleName}</p>
                    </motion.div>
                  </AnimatePresence>
                  <OtpInput
                    className="otp"
                    mask
                    label="PIN kodu"
                    value={pin}
                    active={locked ? -1 : pin.length}
                    error={state === 'bad' ? error : undefined}
                    description={state === 'bad' ? undefined : hint}
                  />
                  <span className="vh" role="status">{pin.length} / {PIN_LENGTH} rakam girildi</span>
                </section>
                <section className="keys">
                  {KEYS.map((key) => (
                    <button
                      key={key}
                      type="button"
                      tabIndex={-1}
                      data-lit={lit === key || undefined}
                      data-x={key === 'C' || key === '<' || undefined}
                      aria-label={{ C: 'PIN kodunu temizle', '<': 'Son rakamı sil' }[key] || key}
                      disabled={key === 'C' && !pin}
                      onPointerDown={(event) => event.preventDefault()}
                      onClick={() => press(key)}
                    >
                      {key === '<' ? <Delete {...ic} /> : key === 'C' ? 'Temizle' : key}
                    </button>
                  ))}
                </section>
              </>
            )}
          </div>
          <span />
        </>
      )}
    </motion.main>
  );
}
