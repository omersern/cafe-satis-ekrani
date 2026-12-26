import { WifiOff, WifiLow } from 'lucide-react';
import { ic } from '../ui/ui';

export default function NetworkAlert({ networkStatus }) {
  const offline = !networkStatus.isOnline;
  if (!offline && !networkStatus.isSlow) return null;
  const Icon = offline ? WifiOff : WifiLow;
  return (
    <div className="hint warn" role="alert">
      <Icon {...ic} />
      <span>
        <b>{offline ? 'İnternet bağlantısı yok.' : 'Sunucuya erişim yavaş.'}</b>
        {offline ? ' Bağlantınızı kontrol edin, bu durumda işlem yapamazsınız.' : ' İşlemler normalden uzun sürebilir.'}
      </span>
    </div>
  );
}
