import { hms, hourMinute } from './sessionTime';
import { stationTypeLabel } from './stationTypes';

let current; // undefined: masa durumu daha alınmadı

/** Masa durumuyla gelir; kampanyası olmayan işletmede null. */
export const setCampaigns = (next) => {
  const changed = Boolean(current) !== Boolean(next);
  current = next || null;
  if (changed) window.dispatchEvent(new Event('wpos:campaigns-change'));
};
export const campaignsKnown = () => current !== undefined;
export const hasCampaigns = () => Boolean(current);
/** Masada kullanımda kart var mı? Kartın süresi dolup kilitlenen bilgisayarda yoktur. */
export const tableHasCard = (tableId) => Boolean(current?.cards.some((card) => card.status === 'active' && Number(card.stationId) === Number(tableId)));

const duration = (minutes) => (minutes % 60 ? `${minutes} dakika` : `${minutes / 60} saat`);

/** "3 saat, 10:00 - 18:00 arası, yalnızca PC" */
export function campaignRules({ minutes, from, to, stationTypes }) {
  return [
    minutes ? duration(minutes) : !from && 'Gün sonuna kadar sınırsız',
    from && `${from} - ${to} arası${minutes ? '' : ' sınırsız'}`,
    stationTypes?.length && `yalnızca ${stationTypes.map((type) => stationTypeLabel(type, type)).join(', ')}`,
  ].filter(Boolean).join(', ');
}

/** Kartın ne kadar hakkı kaldı? at: kart listesinin alındığı an */
export function cardLeft(card, at) {
  if (card.status !== 'active') return card.endReason === 'expired' ? 'süresi doldu' : 'bitirildi';
  if (new Date(card.startsAt) > Date.now()) return `${hourMinute(card.startsAt)} başlar`;
  if (card.minutes) {
    const passed = card.playing ? (Date.now() - at) / 1000 : 0;
    return `${hms(Math.max(0, card.remainingSeconds - passed))} kaldı`;
  }
  return card.endsAt ? `${hourMinute(card.endsAt)} biter` : 'gün sonuna kadar';
}
