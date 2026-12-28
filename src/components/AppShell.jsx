import { forwardRef, useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  CalendarDays, ChartNoAxesColumn, CloudOff, CloudUpload, LayoutGrid, Menu as MenuIcon, Monitor, Moon, ReceiptText,
  Settings as Cog, Sun, SunMedium, Tag, Ticket, UserRound,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import useAfkTimer from '../hooks/useAfkTimer';
import { usePermissions } from '../hooks/usePermissions';
import { getTablesState } from '../lib/api';
import { campaignsKnown, hasCampaigns } from '../lib/campaigns';
import { getInteractionMode, getScreenKeyboard, getSidebarPosition, INTERACTION_MODES } from '../lib/layout';
import { PERMS } from '../lib/permissions';
import { ROUTES } from '../lib/routes';
import { animateTheme, getTheme, toggleTheme } from '../lib/theme';
import NotificationsBell from './NotificationsBell';
import { LoginRequestsProvider } from './sale/LoginRequestsNotifier';
import { Osk } from './ui/Osk';
import { Drop, ic, mob } from './ui/ui';

/** localStorage'da tutulan bir ayarı, olayı gelince yeniden okur. */
function useStored(read, eventName) {
  const [value, setValue] = useState(read);
  useEffect(() => {
    const sync = () => setValue(read());
    window.addEventListener(eventName, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(eventName, sync);
      window.removeEventListener('storage', sync);
    };
  }, [read, eventName]);
  return value;
}

const NavButton = forwardRef(({ icon: Icon, label, ...props }, ref) => (
  <button ref={ref} type="button" className="nav" {...props}><Icon {...ic} /><span>{label}</span></button>
));

/** Yalnızca sorun varken görünür: bağlantı yok ya da buluta gitmeyi bekleyen kayıt var. */
function CloudWarning({ side }) {
  const { cloudStatus, refreshCloudStatus } = useAuth();
  useEffect(() => {
    refreshCloudStatus?.();
    window.addEventListener('online', refreshCloudStatus);
    return () => window.removeEventListener('online', refreshCloudStatus);
  }, [refreshCloudStatus]);

  if (!cloudStatus) return null;
  const pending = cloudStatus.outbox?.pending ?? 0;
  const unsynced = cloudStatus.syncHealth?.unsyncedClosed ?? 0;
  const lines = [
    !cloudStatus.online && ['Bulut bağlantısı yok', CloudOff],
    pending > 0 && [cloudStatus.hasCloudAuth ? `${pending} kayıt gönderilmeyi bekliyor` : `${pending} kayıt PIN girişinden sonra gönderilecek`, CloudUpload],
    unsynced > 0 && [`${unsynced} kapalı adisyon buluta gitmedi`, CloudUpload],
  ].filter(Boolean);
  if (!lines.length) return null;
  const label = cloudStatus.online ? `${pending + unsynced} bekliyor` : 'Çevrimdışı';
  return (
    <Drop
      side={side}
      trigger={<NavButton icon={cloudStatus.online ? CloudUpload : CloudOff} label={label} data-warn="" aria-label={lines.map(([text]) => text).join('. ')} />}
      items={lines.map(([text, Icon]) => [text, Icon, refreshCloudStatus])}
    />
  );
}

/** AFK sayacı saniyede bir yenilenir; yalnızca bu parça yeniden çizilsin diye ayrı. */
function MainMenu({ side, open, onOpenChange, pages, current, go }) {
  const { staff, logout, can } = useAuth();
  const { afkLabel } = useAfkTimer();
  const [theme, setTheme] = useState(getTheme);
  useEffect(() => {
    const sync = () => setTheme(getTheme());
    window.addEventListener('wpos:theme-change', sync);
    return () => window.removeEventListener('wpos:theme-change', sync);
  }, []);
  const dark = theme === 'dark';
  return (
    <Drop
      side={side}
      open={open}
      onOpenChange={onOpenChange}
      trigger={<NavButton icon={MenuIcon} label="Menü" aria-current={current ? 'true' : undefined} />}
      items={[
        ...pages.map(([route, label, Icon]) => [label, Icon, () => go(route)]),
        null,
        [dark ? 'Açık tema' : 'Koyu tema', dark ? Sun : Moon, () => animateTheme(toggleTheme)],
        ...(can(PERMS.MANAGE_SETTINGS) ? [['Ayarlar', Cog, () => go(ROUTES.settings)]] : []),
        null,
        [`${staff?.name || 'Kullanıcı'}, çıkış yap`, UserRound, logout, { sub: `İşlem yapılmazsa ${afkLabel} sonra çıkılır` }],
      ]}
    />
  );
}

const EDGE_PX = 36;
const SWIPE_PX = 64;

/** Dokunmatik modda menünün olduğu kenardan içeri kaydırınca menü açılır. */
function useEdgeSwipe(enabled, position, onOpen) {
  const openRef = useRef(onOpen);
  openRef.current = onOpen;
  useEffect(() => {
    if (!enabled) return undefined;
    let start = null;
    const down = (event) => { start = event.pointerType === 'touch' ? { x: event.clientX, y: event.clientY } : null; };
    const cancel = () => { start = null; };
    const up = (event) => {
      if (!start) return;
      const { x, y } = start;
      const dx = event.clientX - x;
      const dy = event.clientY - y;
      start = null;
      if (
        (position === 'left' && x <= EDGE_PX && dx >= SWIPE_PX)
        || (position === 'right' && x >= innerWidth - EDGE_PX && dx <= -SWIPE_PX)
        || (position === 'top' && y <= EDGE_PX && dy >= SWIPE_PX)
        || (position === 'bottom' && y >= innerHeight - EDGE_PX && dy <= -SWIPE_PX)
      ) openRef.current();
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', cancel, true);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', cancel, true);
    };
  }, [enabled, position]);
}

/** Sayfalar .main (ve gerekiyorsa .pane) parçalarını doğrudan bu ızgaranın içine koyar. */
export default function AppShell({ children }) {
  const { can } = useAuth();
  const { hasPermission, ready: permissionsReady } = usePermissions();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const position = useStored(getSidebarPosition, 'wpos:sidebar-position-change');
  const touch = useStored(getInteractionMode, 'wpos:interaction-mode-change') === INTERACTION_MODES.touch;
  const keyboard = useStored(getScreenKeyboard, 'wpos:screen-keyboard-change');
  const campaigns = useStored(hasCampaigns, 'wpos:campaigns-change');
  useEffect(() => { if (!campaignsKnown()) getTablesState().catch(() => {}); }, []);
  const [menuOpen, setMenuOpen] = useState(false);
  useEdgeSwipe(touch, position, () => setMenuOpen(true));

  const go = (route) => { if (route !== pathname) navigate(route); };
  const side = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' }[position];
  const main = [
    can(PERMS.SELL_PRODUCTS) && [ROUTES.sale, 'Satış', LayoutGrid],
    campaigns && can(PERMS.SELL_PRODUCTS) && [ROUTES.campaigns, 'Kampanyalar', Ticket],
    can(PERMS.VIEW_REPORTS) && [ROUTES.additionReports, 'Adisyonlar', ReceiptText],
    can(PERMS.VIEW_RESERVATIONS) && [ROUTES.reservations, 'Rezervasyon', CalendarDays],
  ].filter(Boolean);
  const pages = [
    permissionsReady && hasPermission('reports.sales') && [ROUTES.metro, 'Genel bakış', ChartNoAxesColumn],
    can(PERMS.VIEW_REPORTS) && [ROUTES.additionReports, 'Adisyon raporu', ReceiptText],
    [ROUTES.computers, 'Bilgisayarlar', Monitor],
    [ROUTES.tariffs, 'Tarifeler', Tag],
    (can(PERMS.DAY_OPEN) || can(PERMS.DAY_CLOSE)) && [ROUTES.day, 'Gün işlemleri', SunMedium],
  ].filter(Boolean);

  return (
    <LoginRequestsProvider enabled={can(PERMS.SELL_PRODUCTS)}>
      <div className="app" data-pos={position}>
        <nav className="side" aria-label="Ana menü">
          <div className="brand"><img src="./simge.svg" alt="" /><span>WPOS Cafe</span></div>
          {main.map(([route, label, Icon]) => (
            <NavButton key={route} icon={Icon} label={label} aria-current={pathname === route ? 'page' : undefined} onClick={() => go(route)} />
          ))}
          <i className="grow" />
          <CloudWarning side={side} />
          <MainMenu
            side={side}
            open={menuOpen}
            onOpenChange={setMenuOpen}
            pages={pages}
            current={!main.some(([route]) => route === pathname)}
            go={go}
          />
        </nav>
        {children}
        <NotificationsBell />
        {touch && keyboard && !mob() && <Osk />}
      </div>
    </LoginRequestsProvider>
  );
}
