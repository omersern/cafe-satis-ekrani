import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Cloud, Info, Palette, SlidersHorizontal } from 'lucide-react';
import AboutSettings from '../components/settings/AboutSettings';
import AppearanceSettings from '../components/settings/AppearanceSettings';
import CloudSettings from '../components/settings/CloudSettings';
import GeneralSettings from '../components/settings/GeneralSettings';
import { Top, ic } from '../components/ui/ui';
import { useAuth } from '../context/AuthContext';
import { PERMS } from '../lib/permissions';
import { ROUTES } from '../lib/routes';

const SECTIONS = [
  ['genel', 'Genel', SlidersHorizontal, GeneralSettings],
  ['gorunum', 'Görünüm', Palette, AppearanceSettings],
  ['bulut', <span key="b">Bulut<span className="nm-m"> bağlantısı</span></span>, Cloud, CloudSettings],
  ['hakkinda', 'Hakkında', Info, AboutSettings],
];

export default function Settings() {
  const { isLoggedIn, can, isAdmin } = useAuth();
  const [active, setActive] = useState('genel');
  if (!isLoggedIn || !(isAdmin || can(PERMS.MANAGE_SETTINGS))) return <Navigate to={ROUTES.metro} replace />;
  const Section = SECTIONS.find(([id]) => id === active)[3];
  return (
    <main className="main">
      <Top title="Ayarlar" />
      <div className="setg">
        <nav className="snav" aria-label="Ayar bölümleri">
          {SECTIONS.map(([id, label, Icon]) => (
            <button key={id} type="button" aria-current={active === id || undefined} onClick={() => setActive(id)}><Icon {...ic} />{label}</button>
          ))}
        </nav>
        <div className="scroll narrow"><Section /></div>
      </div>
    </main>
  );
}
