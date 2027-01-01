import React, { useEffect, useState } from 'react';
import { collection, getCountFromServer, getDocs, query, where } from 'firebase/firestore';
import { Plus, Storefront } from '@phosphor-icons/react';
import { db } from '../services/firebase';
import { formatCurrency } from '../constants';
import { AppUser, Sale, Shop } from '../types';
import { MAIN_SHOP, isOwner, shopPath, userShopId, userStatus } from '../utils/shops';
import { localDay } from '../utils/reportData';

interface ShopsOverviewProps {
  shops: Shop[];
  users: AppUser[];
  newShopOpen: boolean;
  onNewShopOpenChange: (open: boolean) => void;
  onOpen: (shopId: string) => void;
  onCreate: (name: string, receipts: boolean) => Promise<void>;
}

interface ShopStats {
  today: number;
  month: number;
  products: number;
}

async function loadStats(shopId: string): Promise<ShopStats> {
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
  const [salesSnap, productsCount] = await Promise.all([
    getDocs(query(collection(db, shopPath(shopId, 'sales')), where('createdAt', '>=', monthStart))),
    getCountFromServer(collection(db, shopPath(shopId, 'products'))),
  ]);
  const today = localDay(now);
  let dayTotal = 0;
  let monthTotal = 0;
  salesSnap.docs.forEach((d) => {
    const sale = d.data() as Sale;
    monthTotal += sale.totalPrice;
    if (localDay(new Date(sale.createdAt)) === today) dayTotal += sale.totalPrice;
  });
  return { today: dayTotal, month: monthTotal, products: productsCount.data().count };
}

const inputClass =
  'w-full mt-1.5 px-3.5 py-2.5 bg-slate-50 dark:bg-night-800 border border-slate-200 dark:border-night-700 rounded-xl text-sm text-slate-900 dark:text-night-100 outline-none focus:border-brand-400 focus:ring-4 focus:ring-brand-100 dark:focus:ring-brand-900/40';
const coralButton =
  'min-h-[44px] px-5 rounded-xl bg-[#ff6b4a] hover:bg-[#ff8468] text-[#0f1f3d] text-sm font-extrabold transition disabled:opacity-50';

function NewShopDialog({ onClose, onCreate }: { onClose: () => void; onCreate: ShopsOverviewProps['onCreate'] }) {
  const [name, setName] = useState('');
  const [receipts, setReceipts] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onCreate(name, receipts);
      onClose();
    } catch (err) {
      setError((err as Error).message || 'Non sono riuscito a creare il negozio.');
      setBusy(false);
    }
  };

  const option = (checked: boolean, value: boolean, title: string, note: string) => (
    <label className="flex gap-3 items-start py-2 cursor-pointer">
      <input type="radio" name="receipts" checked={checked} onChange={() => setReceipts(value)} className="mt-1" />
      <span className="text-sm">
        <span className="block font-bold text-slate-900 dark:text-white">{title}</span>
        <span className="block text-slate-500 dark:text-night-400">{note}</span>
      </span>
    </label>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4" role="dialog" aria-modal="true" aria-label="Nuovo negozio">
      <form onSubmit={submit} className="w-full max-w-md bg-white dark:bg-night-900 border border-slate-200 dark:border-night-800 rounded-2xl p-6 shadow-soft">
        <h2 className="text-lg font-extrabold text-slate-900 dark:text-white mb-1">Nuovo negozio</h2>
        <p className="text-sm text-slate-500 dark:text-night-400 mb-5">
          Parte vuoto: prodotti, vendite, magazzino e report sono separati dagli altri negozi.
        </p>
        <label className="block text-xs font-bold text-slate-500 dark:text-night-400">
          Nome del negozio
          <input autoFocus required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
        </label>
        <fieldset className="border border-slate-200 dark:border-night-700 rounded-xl px-4 py-2 my-5">
          <legend className="text-xs font-bold text-slate-500 dark:text-night-400 px-1.5">Scontrino elettronico</legend>
          {option(receipts, true, `Stessa cassa di ${MAIN_SHOP.name}`, 'Le vendite con carta emettono lo scontrino.')}
          {option(!receipts, false, 'Spento', 'Le vendite si registrano senza scontrino.')}
        </fieldset>
        {error && <p className="text-sm font-semibold text-red-600 dark:text-red-400 mb-3">{error}</p>}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-night-700 text-sm font-bold text-slate-700 dark:text-night-200"
          >
            Annulla
          </button>
          <button type="submit" disabled={busy} className={coralButton}>
            {busy ? 'Creo...' : 'Crea negozio'}
          </button>
        </div>
      </form>
    </div>
  );
}

export default function ShopsOverview({ shops, users, newShopOpen, onNewShopOpenChange, onOpen, onCreate }: ShopsOverviewProps) {
  const [stats, setStats] = useState<Record<string, ShopStats>>({});
  const shopIds = shops.map((s) => s.id).join(',');

  useEffect(() => {
    let cancelled = false;
    shopIds.split(',').forEach((id) => {
      loadStats(id)
        .then((result) => {
          if (!cancelled) setStats((prev) => ({ ...prev, [id]: result }));
        })
        .catch((err) => console.warn(`[Negozi] Riepilogo non disponibile per ${id}:`, err));
    });
    return () => {
      cancelled = true;
    };
  }, [shopIds]);

  const people = (shopId: string) =>
    users.filter((u) => !isOwner(u) && userStatus(u) === 'active' && userShopId(u) === shopId).length;
  const loadedAll = shops.every((s) => stats[s.id]);
  const totalToday = shops.reduce((sum, s) => sum + (stats[s.id]?.today ?? 0), 0);

  return (
    <div>
      <h2 className="text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">I miei negozi</h2>
      <p className="text-sm text-slate-500 dark:text-night-400 font-medium mb-6">
        Totale di oggi: {loadedAll ? formatCurrency(totalToday) : '…'}
      </p>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {shops.map((shop) => {
          const s = stats[shop.id];
          const count = people(shop.id);
          return (
            <div key={shop.id} className="bg-white dark:bg-night-900 border border-slate-200/80 dark:border-night-800 rounded-2xl p-5 shadow-softer">
              <div className="flex items-center gap-2.5 mb-4">
                <Storefront size={22} className="text-brand-600 dark:text-brand-400 shrink-0" />
                <h3 className="text-lg font-extrabold text-slate-900 dark:text-white truncate">{shop.name}</h3>
              </div>
              <div className="flex flex-wrap gap-x-7 gap-y-3 mb-4">
                <div>
                  <p className="text-xs font-bold text-slate-500 dark:text-night-400">Incasso oggi</p>
                  <p className="text-2xl font-extrabold text-slate-900 dark:text-white">{s ? formatCurrency(s.today) : '…'}</p>
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-500 dark:text-night-400">Questo mese</p>
                  <p className="text-2xl font-extrabold text-slate-900 dark:text-white">{s ? formatCurrency(s.month) : '…'}</p>
                </div>
              </div>
              <p className="text-sm text-slate-500 dark:text-night-400 mb-4">
                {s ? `${s.products} ${s.products === 1 ? 'prodotto' : 'prodotti'}` : '… prodotti'} · {count}{' '}
                {count === 1 ? 'persona' : 'persone'}
                {!shop.receipts && ' · senza scontrino'}
              </p>
              <button type="button" onClick={() => onOpen(shop.id)} className={`${coralButton} w-full`}>
                Entra nel negozio
              </button>
            </div>
          );
        })}
        <button
          type="button"
          onClick={() => onNewShopOpenChange(true)}
          className="min-h-[200px] flex items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 dark:border-night-700 text-base font-extrabold text-slate-600 dark:text-[#ff6b4a] hover:bg-white/60 dark:hover:bg-night-900 transition"
        >
          <Plus size={20} weight="bold" /> Nuovo negozio
        </button>
      </div>
      {newShopOpen && <NewShopDialog onClose={() => onNewShopOpenChange(false)} onCreate={onCreate} />}
    </div>
  );
}
