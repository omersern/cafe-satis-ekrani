import { useEffect, useState } from 'react';
import { AnimatePresence } from 'motion/react';
import { useAuth } from '../context/AuthContext';
import PinLogin from './metro/PinLogin';

export default function RequireAuth({ children }) {
  const { isLoggedIn } = useAuth();
  const [login, setLogin] = useState(!isLoggedIn);
  useEffect(() => { if (!isLoggedIn) setLogin(true); }, [isLoggedIn]);

  // Giriş başarılı olunca uygulama karşılamanın arkasında yüklenir, sonra karşılama çekilir.
  return (
    <>
      {isLoggedIn && children}
      <AnimatePresence>{(login || !isLoggedIn) && <PinLogin key="login" onDone={() => setLogin(false)} />}</AnimatePresence>
    </>
  );
}
