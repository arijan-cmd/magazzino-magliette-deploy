import React from 'react';
import ReactDOM from 'react-dom/client';
import { IconContext } from '@phosphor-icons/react';
import App from './App';
import './index.css';

// Dopo una pubblicazione i file della versione precedente non esistono più: se l'app aperta
// prova a caricarne uno (es. la pagina Report), la ricarico per prendere la versione nuova.
window.addEventListener('vite:preloadError', (event) => {
  const last = Number(sessionStorage.getItem('ricaricata') || 0);
  if (Date.now() - last < 60_000) return; // evita ricariche a ripetizione
  sessionStorage.setItem('ricaricata', String(Date.now()));
  event.preventDefault();
  window.location.reload();
});

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Elemento #root non trovato.');

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <IconContext.Provider value={{ weight: 'duotone' }}>
      <App />
    </IconContext.Provider>
  </React.StrictMode>
);
