import { useEffect, useState } from 'react';
import { animateTheme, applyThemePreference, getAutoScheduleInfo, getTheme, getThemePreference, THEMES } from '../../lib/theme';
import {
  applyInteractionMode, applyScreenKeyboard, applySidebarPosition, getInteractionMode, getScreenKeyboard, getSidebarPosition,
  INTERACTION_MODES, SIDEBAR_POSITIONS,
} from '../../lib/layout';
import { Switch } from '../ui/ui';
import { Pick, Row } from './parts';

const EVENTS = ['wpos:theme-change', 'wpos:sidebar-position-change', 'wpos:interaction-mode-change', 'wpos:screen-keyboard-change'];

export default function AppearanceSettings() {
  const [, redraw] = useState(0);
  useEffect(() => {
    const sync = () => redraw((n) => n + 1);
    EVENTS.forEach((name) => window.addEventListener(name, sync));
    return () => EVENTS.forEach((name) => window.removeEventListener(name, sync));
  }, []);

  const theme = getThemePreference();
  const auto = getAutoScheduleInfo();
  const mode = getInteractionMode();
  return (
    <>
      <section className="group">
        <header><h2>Tema</h2></header>
        <Pick
          label="Tema"
          preview="th"
          value={theme}
          onChange={(next) => animateTheme(() => applyThemePreference(next))}
          items={[
            [THEMES.auto, 'Otomatik', `${auto.lightStartLabel} ile ${auto.lightEndLabel} arası açık`],
            [THEMES.light, 'Açık'],
            [THEMES.dark, 'Koyu'],
          ]}
        />
        {theme === THEMES.auto && <p className="soft">Şu an {getTheme() === THEMES.dark ? 'koyu' : 'açık'} tema. Sonraki geçiş {auto.isDaytime ? `${auto.lightEndLabel}, koyu` : `${auto.lightStartLabel}, açık`}.</p>}
      </section>
      <section className="group">
        <header><h2>Çalışma modu</h2></header>
        <Pick
          label="Çalışma modu"
          preview="md"
          value={mode}
          onChange={applyInteractionMode}
          items={[
            [INTERACTION_MODES.desktop, 'Masaüstü', 'Fare ve klavye'],
            [INTERACTION_MODES.touch, 'Dokunmatik', 'Büyük tuşlar, kolay dokunma'],
          ]}
        />
        {mode === INTERACTION_MODES.touch && (
          <div className="sheet">
            <Row label="Ekran klavyesi" hint="Yazı alanına dokununca ekranda klavye açılır. Telefonda cihazın kendi klavyesi kullanılır.">
              <Switch label="Ekran klavyesi" on={getScreenKeyboard()} onChange={applyScreenKeyboard} />
            </Row>
          </div>
        )}
      </section>
      <section className="group">
        <header><h2>Menü konumu</h2></header>
        <Pick
          label="Menü konumu"
          preview="ps"
          value={getSidebarPosition()}
          onChange={applySidebarPosition}
          items={[
            [SIDEBAR_POSITIONS.left, 'Sol'],
            [SIDEBAR_POSITIONS.right, 'Sağ'],
            [SIDEBAR_POSITIONS.top, 'Üst'],
            [SIDEBAR_POSITIONS.bottom, 'Alt'],
          ]}
        />
      </section>
    </>
  );
}
