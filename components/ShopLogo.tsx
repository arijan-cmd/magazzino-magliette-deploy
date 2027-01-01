import React from 'react';
import { Shop } from '../types';
import { MAIN_SHOP } from '../utils/shops';

const APP_ICON = '/icon-192-v4.png';

// Logo del negozio. Senza un logo caricato: Alvares Shop (e le pagine senza negozio) usano
// l'icona dell'app, gli altri negozi mostrano l'iniziale del nome.
export default function ShopLogo({ shop, size }: { shop?: Shop | null; size: number }) {
  const style = { width: size, height: size, borderRadius: Math.round(size / 4) };
  const alt = shop ? `Logo ${shop.name}` : 'Logo';

  // Il logo caricato mantiene la sua forma: alto quanto richiesto, più largo se è rettangolare.
  if (shop?.logo) {
    return <img src={shop.logo} alt={alt} style={{ height: size, maxWidth: size * 2.6, borderRadius: style.borderRadius }} className="shrink-0 self-center object-contain" />;
  }
  if (!shop || shop.id === MAIN_SHOP.id) return <img src={APP_ICON} alt={alt} style={style} className="shrink-0 object-cover" />;
  return (
    <span
      role="img"
      aria-label={alt}
      style={{ ...style, fontSize: Math.round(size * 0.44) }}
      className="shrink-0 flex items-center justify-center font-extrabold bg-slate-200 text-slate-700 dark:bg-night-700 dark:text-white"
    >
      {shop.name.trim().charAt(0).toUpperCase()}
    </span>
  );
}
