import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import App from './App';
import { installCafeEnv } from './lib/cafeEnv';
import { applyInteractionMode, getInteractionMode } from './lib/layout';
import { initTheme } from './lib/theme';
import './components/arc/foundation.css';
import './styles/app.css';

installCafeEnv();
initTheme();
applyInteractionMode(getInteractionMode());
createRoot(document.getElementById('root')).render(
  <MotionConfig reducedMotion="user">
    <HashRouter>
      <App />
    </HashRouter>
  </MotionConfig>,
);
