import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { getDayOpenStatus } from '../lib/api';
import { ROUTES } from '../lib/routes';
import { Loading } from './ui/ui';

/**
 * Gün cloud'da açık değilse satış (ve benzeri) ekranına girilmez → Gün işlemleri.
 */
export default function RequireDayOpen({ children }) {
  const [state, setState] = useState({ loading: true, open: false });

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await getDayOpenStatus({ force: true });
        if (!active) return;
        setState({ loading: false, open: Boolean(res?.data?.open) });
      } catch {
        if (active) setState({ loading: false, open: false });
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  if (state.loading) {
    return <main className="main"><Loading /></main>;
  }

  if (!state.open) {
    return (
      <Navigate
        to={ROUTES.day}
        replace
        state={{ reason: 'day_closed', message: 'Satış için önce günü başlatın.' }}
      />
    );
  }

  return children;
}
