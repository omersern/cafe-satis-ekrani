import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { getSettings, saveSettings } from '../../lib/api';
import { PERMS } from '../../lib/permissions';
import {
  loadSoundSettings,
  saveSoundSettings,
  MIN_AFK_TIMEOUT_SECONDS,
  MAX_AFK_TIMEOUT_SECONDS,
} from '../../lib/soundSettings';
import { Switch } from '../ui/ui';
import { Box, Row } from './parts';

const AFK_MINUTES = Array.from(
  { length: (MAX_AFK_TIMEOUT_SECONDS - MIN_AFK_TIMEOUT_SECONDS) / 60 + 1 },
  (_, index) => MIN_AFK_TIMEOUT_SECONDS / 60 + index,
);

export default function GeneralSettings() {
  const { can } = useAuth();
  const canEdit = can(PERMS.MANAGE_SETTINGS);

  const [form, setForm] = useState({
    auto_open_sale_on_table_select: 'true',
    login_request_sound: 'true',
  });
  const [afkSeconds, setAfkSeconds] = useState(null);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    try {
      setError('');
      const settingsRes = await getSettings();
      if (settingsRes?.data) {
        const serverSettings = { ...settingsRes.data };
        delete serverSettings.allow_guest;
        delete serverSettings.auto_lock_on_end;
        delete serverSettings.login_auto_approve;
        delete serverSettings.client_login_background_url;
        delete serverSettings.client_authority_password;
        setForm((prev) => ({ ...prev, ...serverSettings }));
      }
    } catch (err) {
      console.error(err);
      setError('Ayarlar yüklenemedi.');
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    loadSoundSettings().then((settings) => setAfkSeconds(settings.afkTimeoutSeconds));
  }, []);

  /** Anahtar değişince hemen kaydedilir; kaydedilemezse geri döner. */
  const change = async (key, on) => {
    const before = form;
    const next = { ...form, [key]: on ? 'true' : 'false' };
    setForm(next);
    setError('');
    try {
      const res = await saveSettings(next);
      if (!res?.status) throw new Error(res?.message || 'Ayar kaydedilemedi.');
    } catch (err) {
      setForm(before);
      setError(err.message || 'Ayar kaydedilemedi.');
    }
  };
  const toggle = (key, label) => (
    <Switch label={label} on={String(form[key]) !== 'false'} disabled={!canEdit} onChange={(on) => change(key, on)} />
  );

  return (
    <>
      {error && <p className="err" role="alert">{error}</p>}
      <Box title="Satış">
        <Row label="Masa seçince satış ekranını aç" hint="Kapalıyken masa seçilir ama Masalar ekranında kalınır.">
          {toggle('auto_open_sale_on_table_select', 'Masa seçince satış ekranını aç')}
        </Row>
        <Row label="Giriş isteği sesi" hint="Bilgisayardan giriş isteği gelince ses çalar.">
          {toggle('login_request_sound', 'Giriş isteği sesi')}
        </Row>
      </Box>
      <Box title="Yalnızca bu cihaz">
        <Row label="Otomatik çıkış süresi" hint="Bu süre boyunca işlem yapılmazsa giriş ekranına dönülür.">
          <select
            aria-label="Otomatik çıkış süresi"
            disabled={!canEdit || afkSeconds == null}
            value={afkSeconds == null ? '' : Math.ceil(afkSeconds / 60)}
            onChange={async (event) => {
              const seconds = Number(event.target.value) * 60;
              setAfkSeconds(seconds);
              await saveSoundSettings({ afkTimeoutSeconds: seconds });
            }}
          >
            {afkSeconds == null && <option value="">Yükleniyor</option>}
            {AFK_MINUTES.map((minutes) => <option key={minutes} value={minutes}>{minutes} dakika</option>)}
          </select>
        </Row>
      </Box>
    </>
  );
}
