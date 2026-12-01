import '@fontsource/inter/400.css';
import '@fontsource/scheherazade-new/latin-400.css';
import '@fontsource/scheherazade-new/latin-600.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { StoreProvider } from './lib/store';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('App root is missing.');
createRoot(root).render(
  <StrictMode>
    <StoreProvider>
      <App />
    </StoreProvider>
  </StrictMode>,
);
