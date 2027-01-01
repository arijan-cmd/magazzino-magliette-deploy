import React, { useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  SquaresFour,
  Package,
  Archive,
  ArrowsLeftRight,
  ShoppingCart,
  FileText,
  ChartLineUp,
  Users,
  SignOut,
  Warning,
  CaretDown,
  Check,
  Storefront,
  Plus,
  Sun,
  Moon,
  Icon,
} from '@phosphor-icons/react';
import { auth } from '../services/firebase';
import { APP_NAME, NAV_ITEMS, ROLE_LABELS } from '../constants';
import { AppUser, Shop, ViewType } from '../types';
import { setRegistrationName } from '../utils/shops';
import ShopLogo from './ShopLogo';
import { applyTheme, getCurrentTheme, Theme } from '../utils/theme';

interface LayoutProps {
  user: AppUser | null;
  authLoading: boolean;
  lowStockCount: number;
  activeView: ViewType;
  onViewChange: (view: ViewType) => void;
  shops: Shop[];
  shopId: string;
  owner: boolean;
  pendingCount: number;
  onSelectShop: (shopId: string) => void;
  onNewShop: () => void;
  children: React.ReactNode;
}

// Nome del negozio; per il proprietario è il pulsante per passare da un negozio all'altro.
function ShopSwitcher({
  shops,
  shopId,
  owner,
  overview,
  onSelectShop,
  onNewShop,
  onOverview,
  pendingCount,
}: {
  pendingCount: number;
  shops: Shop[];
  shopId: string;
  owner: boolean;
  overview: boolean;
  onSelectShop: (shopId: string) => void;
  onNewShop: () => void;
  onOverview: () => void;
}) {
  const [open, setOpen] = useState(false);
  const name = overview ? 'Tutti i negozi' : shops.find((s) => s.id === shopId)?.name ?? APP_NAME;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!owner) {
    return <p className="text-sm font-extrabold tracking-tight leading-tight line-clamp-2 text-slate-900 dark:text-white">{name}</p>;
  }

  const choose = (action: () => void) => () => {
    setOpen(false);
    action();
  };
  // Dentro un negozio le richieste in attesa si segnalano qui: la pagina degli accessi sta in "Tutti i negozi".
  const pendingBadge = !overview && pendingCount > 0 && (
    <span
      aria-label={`${pendingCount} in attesa di accesso`}
      className="shrink-0 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-extrabold flex items-center justify-center"
    >
      {pendingCount}
    </span>
  );
  const itemClass =
    'w-full flex items-center gap-2 px-3 min-h-[44px] rounded-lg text-sm font-bold text-left text-slate-700 dark:text-night-200 hover:bg-slate-100 dark:hover:bg-night-800';

  return (
    <div className="relative min-w-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex items-center gap-1.5 max-w-full text-sm font-extrabold tracking-tight text-slate-900 dark:text-white"
      >
        <span className="leading-tight line-clamp-2 text-left">{name}</span>
        <CaretDown size={13} weight="bold" className="shrink-0" />
        {pendingBadge}
      </button>
      {open && (
        <>
          <button type="button" aria-label="Chiudi il menu" onClick={() => setOpen(false)} className="fixed inset-0 z-40 cursor-default" />
          <div className="absolute left-0 top-full mt-2 z-50 w-60 max-h-[60vh] overflow-y-auto p-1.5 rounded-xl bg-white dark:bg-night-900 border border-slate-200 dark:border-night-700 shadow-soft">
            {shops.map((s) => (
              <button key={s.id} type="button" onClick={choose(() => onSelectShop(s.id))} className={itemClass}>
                <ShopLogo shop={s} size={28} />
                <span className="leading-tight line-clamp-2 flex-1">{s.name}</span>
                {!overview && s.id === shopId && <Check size={15} weight="bold" className="shrink-0" />}
              </button>
            ))}
            <div className="h-px bg-slate-200 dark:bg-night-700 my-1.5" />
            <button type="button" onClick={choose(onOverview)} className={itemClass}>
              <Storefront size={16} /> <span className="flex-1">I miei negozi</span>
              {pendingBadge}
            </button>
            <button type="button" onClick={choose(onNewShop)} className={`${itemClass} !text-[#c8452a] dark:!text-[#ff6b4a]`}>
              <Plus size={16} weight="bold" /> Nuovo negozio
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>('light');

  useEffect(() => {
    setTheme(getCurrentTheme());
  }, []);

  const toggle = () => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark';
    applyTheme(next);
    setTheme(next);
  };

  return [theme, toggle];
}

function ThemeToggle({ theme, onToggle, className = '' }: { theme: Theme; onToggle: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      title={theme === 'dark' ? 'Passa al tema chiaro' : 'Passa al tema scuro'}
      className={className}
    >
      {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
    </button>
  );
}

function LoginForm() {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);
  const [theme, toggleTheme] = useTheme();

  const handleGoogleSignIn = async () => {
    setError(null);
    setGoogleSubmitting(true);
    try {
      setRegistrationName('');
      await signInWithPopup(auth, new GoogleAuthProvider());
    } catch (err) {
      const code = (err as { code?: string }).code || '';
      if (code.includes('popup-closed-by-user') || code.includes('cancelled-popup-request')) {
        // L'utente ha chiuso la finestra di Google: nessun errore da mostrare.
      } else if (code.includes('popup-blocked')) {
        setError('Il browser ha bloccato la finestra di Google. Consenti i popup per questo sito e riprova.');
      } else if (code.includes('account-exists-with-different-credential')) {
        setError('Esiste già un account con questa email registrato con email e password.');
      } else {
        setError('Impossibile accedere con Google. Riprova.');
      }
    } finally {
      setGoogleSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await signInWithEmailAndPassword(auth, email, password);
      } else {
        setRegistrationName(displayName);
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        if (displayName) {
          await updateProfile(cred.user, { displayName });
        }
      }
    } catch (err) {
      const code = (err as { code?: string }).code || '';
      if (code.includes('user-not-found') || code.includes('wrong-password') || code.includes('invalid-credential')) {
        setError('Email o password non corretti.');
      } else if (code.includes('email-already-in-use')) {
        setError('Esiste già un account con questa email.');
      } else if (code.includes('weak-password')) {
        setError('La password deve avere almeno 6 caratteri.');
      } else {
        setError('Si è verificato un errore. Riprova.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen flex items-center justify-center bg-slate-50 dark:bg-night-950 px-4 overflow-hidden transition-colors duration-200">
      <div className="pointer-events-none absolute -top-40 -left-40 w-96 h-96 rounded-full bg-brand-200/50 dark:bg-brand-900/30 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-48 -right-32 w-[28rem] h-[28rem] rounded-full bg-brand-100 dark:bg-brand-950/40 blur-3xl" />

      <ThemeToggle
        theme={theme}
        onToggle={toggleTheme}
        className="absolute top-5 right-5 p-2.5 rounded-xl bg-white/80 dark:bg-night-900/80 border border-slate-200/80 dark:border-night-800 text-slate-500 dark:text-night-400 hover:text-slate-900 dark:hover:text-white shadow-softer transition"
      />

      <div className="relative w-full max-w-sm bg-white/90 dark:bg-night-900/90 backdrop-blur rounded-3xl shadow-soft border border-slate-200/80 dark:border-night-800 p-8">
        <div className="flex flex-col items-center mb-7">
          <div className="w-12 h-12 rounded-2xl overflow-hidden shadow-card mb-4">
            <img src="/icon-192-v4.png" alt={APP_NAME} className="w-full h-full object-cover" />
          </div>
          <h1 className="text-xl font-extrabold text-slate-900 dark:text-white text-center tracking-tight">{APP_NAME}</h1>
          <p className="text-[11px] font-bold text-slate-400 dark:text-night-500 text-center uppercase tracking-widest mt-1">
            Gestione prodotti
          </p>
        </div>

        <div className="flex mb-7 bg-slate-100 dark:bg-night-800 rounded-xl p-1">
          <button
            type="button"
            onClick={() => setMode('login')}
            className={`flex-1 py-2 text-sm font-bold rounded-lg transition-all duration-200 ${
              mode === 'login'
                ? 'bg-white dark:bg-night-700 shadow-softer text-slate-900 dark:text-white'
                : 'text-slate-400 dark:text-night-500 hover:text-slate-600 dark:hover:text-night-300'
            }`}
          >
            Accedi
          </button>
          <button
            type="button"
            onClick={() => setMode('register')}
            className={`flex-1 py-2 text-sm font-bold rounded-lg transition-all duration-200 ${
              mode === 'register'
                ? 'bg-white dark:bg-night-700 shadow-softer text-slate-900 dark:text-white'
                : 'text-slate-400 dark:text-night-500 hover:text-slate-600 dark:hover:text-night-300'
            }`}
          >
            Registrati
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <div>
              <label className="block text-xs font-bold text-slate-500 dark:text-night-400 mb-1.5">Nome</label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-night-800 border border-slate-200 dark:border-night-700 rounded-xl text-sm text-slate-900 dark:text-night-100 placeholder:text-slate-400 dark:placeholder:text-night-500 outline-none transition focus:bg-white dark:focus:bg-night-800 focus:border-brand-400 focus:ring-4 focus:ring-brand-100 dark:focus:ring-brand-900/40"
                placeholder="Mario Rossi"
              />
            </div>
          )}
          <div>
            <label className="block text-xs font-bold text-slate-500 dark:text-night-400 mb-1.5">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-night-800 border border-slate-200 dark:border-night-700 rounded-xl text-sm text-slate-900 dark:text-night-100 placeholder:text-slate-400 dark:placeholder:text-night-500 outline-none transition focus:bg-white dark:focus:bg-night-800 focus:border-brand-400 focus:ring-4 focus:ring-brand-100 dark:focus:ring-brand-900/40"
              placeholder="tuaemail@esempio.it"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-500 dark:text-night-400 mb-1.5">Password</label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-night-800 border border-slate-200 dark:border-night-700 rounded-xl text-sm text-slate-900 dark:text-night-100 placeholder:text-slate-400 dark:placeholder:text-night-500 outline-none transition focus:bg-white dark:focus:bg-night-800 focus:border-brand-400 focus:ring-4 focus:ring-brand-100 dark:focus:ring-brand-900/40"
              placeholder="••••••••"
            />
          </div>

          {error && (
            <p className="text-xs font-semibold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-500/10 border border-red-100 dark:border-red-900/40 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full bg-[#ff6b4a] hover:bg-[#ff8468] active:scale-[0.99] text-[#0f1f3d] font-bold py-2.5 rounded-xl text-sm shadow-card transition-all duration-150 disabled:opacity-50 disabled:active:scale-100"
          >
            {submitting ? 'Attendere...' : mode === 'login' ? 'Accedi' : 'Crea account'}
          </button>
        </form>

        <div className="flex items-center gap-3 my-5">
          <div className="h-px flex-1 bg-slate-200 dark:bg-night-800" />
          <span className="text-[11px] font-bold text-slate-400 dark:text-night-500 uppercase tracking-wide">oppure</span>
          <div className="h-px flex-1 bg-slate-200 dark:bg-night-800" />
        </div>

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={googleSubmitting}
          className="w-full flex items-center justify-center gap-2.5 bg-white dark:bg-night-800 hover:bg-slate-50 dark:hover:bg-night-700 active:scale-[0.99] text-slate-700 dark:text-night-200 font-bold py-2.5 rounded-xl text-sm border border-slate-200 dark:border-night-700 shadow-softer transition-all duration-150 disabled:opacity-50 disabled:active:scale-100"
        >
          <svg width="17" height="17" viewBox="0 0 48 48" aria-hidden="true">
            <path
              fill="#EA4335"
              d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
            />
            <path
              fill="#4285F4"
              d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.9-2.26 5.36-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
            />
            <path
              fill="#FBBC05"
              d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24s.92 7.54 2.56 10.78l7.97-6.19z"
            />
            <path
              fill="#34A853"
              d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
            />
          </svg>
          {googleSubmitting ? 'Attendere...' : 'Continua con Google'}
        </button>
      </div>
    </div>
  );
}

const NAV_ICONS: Record<ViewType, Icon> = {
  [ViewType.DASHBOARD]: SquaresFour,
  [ViewType.INVENTORY]: Package,
  [ViewType.ADD_PRODUCT]: Package,
  [ViewType.EDIT_PRODUCT]: Package,
  [ViewType.BLANK_STOCK]: Archive,
  [ViewType.MOVEMENTS]: ArrowsLeftRight,
  [ViewType.POS]: ShoppingCart,
  [ViewType.REPORTS]: FileText,
  [ViewType.STATS]: ChartLineUp,
  [ViewType.USERS]: Users,
  [ViewType.SHOPS]: Storefront,
};

function getInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('');
}

export default function Layout({
  user,
  authLoading,
  lowStockCount,
  activeView,
  onViewChange,
  shops,
  shopId,
  owner,
  pendingCount,
  onSelectShop,
  onNewShop,
  children,
}: LayoutProps) {
  const [theme, toggleTheme] = useTheme();

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-night-950 transition-colors duration-200">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-[3px] border-slate-200 dark:border-night-700 border-t-slate-900 dark:border-t-white rounded-full animate-spin" />
          <p className="text-slate-400 dark:text-night-500 text-xs font-bold uppercase tracking-widest">Caricamento</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginForm />;
  }

  // "Tutti i negozi" comprende l'elenco dei negozi e la gestione degli accessi (solo proprietario).
  const overview = owner && (activeView === ViewType.SHOPS || activeView === ViewType.USERS);
  const visibleItems = overview
    ? [
        { view: ViewType.SHOPS, label: 'I miei negozi', short: 'Negozi' },
        ...NAV_ITEMS.filter((item) => item.ownerOnly),
      ]
    : NAV_ITEMS.filter((item) => !item.ownerOnly && (!item.roles || item.roles.includes(user.role)));
  const roleName = owner ? 'Proprietario' : ROLE_LABELS[user.role];
  const headerShop = overview ? null : shops.find((s) => s.id === shopId);
  const switcher = (
    <ShopSwitcher
      shops={shops}
      shopId={shopId}
      owner={owner}
      overview={overview}
      onSelectShop={onSelectShop}
      onNewShop={onNewShop}
      onOverview={() => onViewChange(ViewType.SHOPS)}
      pendingCount={pendingCount}
    />
  );
  const isNavActive = (view: ViewType) =>
    view === ViewType.INVENTORY
      ? activeView === ViewType.INVENTORY || activeView === ViewType.ADD_PRODUCT || activeView === ViewType.EDIT_PRODUCT
      : activeView === view;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-night-950 flex flex-col md:flex-row transition-colors duration-200">
      {/* Sidebar desktop/tablet landscape */}
      <aside className="hidden md:flex md:w-64 bg-[#bfddeb] dark:bg-[#0a1630] text-slate-900 dark:text-white md:flex-col shrink-0 md:h-screen md:sticky md:top-0 dark:border-r dark:border-night-950/60">
        <div className="p-5 flex items-center gap-3 border-b border-slate-900/10 dark:border-white/10">
          <div className="rounded-xl shrink-0 shadow-[0_0_16px_rgba(191,221,235,0.35)]">
            <ShopLogo shop={headerShop} size={36} />
          </div>
          <div className="min-w-0 flex-1">
            {switcher}
            <p className="text-[10px] font-bold text-slate-600 dark:text-night-300 uppercase tracking-wide">{APP_NAME}</p>
          </div>
        </div>

        <nav className="flex flex-col flex-1 p-3 gap-1">
          {visibleItems.map((item) => {
            const Icon = NAV_ICONS[item.view];
            const active = isNavActive(item.view);
            return (
              <button
                key={item.view}
                onClick={() => onViewChange(item.view)}
                className={`flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-bold whitespace-nowrap transition-all duration-150 relative rounded-xl ${
                  active
                    ? 'bg-slate-900 text-white dark:bg-[#ff6b4a] dark:text-[#0f1f3d]'
                    : 'text-slate-700 hover:bg-white/50 hover:text-slate-900 dark:text-night-300 dark:hover:bg-white/10 dark:hover:text-white'
                }`}
              >
                <Icon size={16} />
                {item.label}
                {item.view === ViewType.INVENTORY && lowStockCount > 0 && (
                  <span className="flex items-center gap-0.5 bg-red-600 text-white text-[10px] font-extrabold px-1.5 py-0.5 rounded-full ml-auto">
                    <Warning size={10} /> {lowStockCount}
                  </span>
                )}
                {item.view === ViewType.USERS && pendingCount > 0 && (
                  <span className="bg-red-600 text-white text-[10px] font-extrabold px-1.5 py-0.5 rounded-full ml-auto">
                    {pendingCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 p-3 mx-3 mb-3 rounded-xl bg-white/50 dark:bg-white/5 border border-slate-900/10 dark:border-white/10">
          <div className="w-8 h-8 rounded-full bg-brand-500 flex items-center justify-center text-[11px] font-extrabold shrink-0">
            {getInitials(user.displayName) || 'U'}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold truncate">{user.displayName}</p>
            <p className="text-[10px] font-semibold text-slate-600 dark:text-night-300 uppercase tracking-wide">
              {roleName}
            </p>
          </div>
          <ThemeToggle
            theme={theme}
            onToggle={toggleTheme}
            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white/60 dark:text-night-300 dark:hover:text-white dark:hover:bg-white/10 rounded-lg transition shrink-0"
          />
          <button
            onClick={() => signOut(auth)}
            className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-white/60 dark:text-night-300 dark:hover:text-white dark:hover:bg-white/10 rounded-lg transition shrink-0"
            title="Esci"
          >
            <SignOut size={15} />
          </button>
        </div>
      </aside>

      {/* Header fisso mobile/tablet portrait */}
      <header className="md:hidden fixed top-0 inset-x-0 z-30 flex items-center justify-between gap-3 px-4 pt-[calc(env(safe-area-inset-top)+0.625rem)] pb-2.5 bg-white/85 dark:bg-night-900/85 backdrop-blur-lg border-b border-slate-200/80 dark:border-night-800">
        <div className="flex items-center gap-2.5 min-w-0">
          <ShopLogo shop={headerShop} size={32} />
          <div className="min-w-0">
            {switcher}
            <p className="text-[10px] font-bold text-slate-400 dark:text-night-500 uppercase tracking-wide leading-tight">
              {roleName}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <ThemeToggle
            theme={theme}
            onToggle={toggleTheme}
            className="p-2.5 rounded-xl text-slate-500 dark:text-night-400 active:bg-slate-100 dark:active:bg-night-800 transition"
          />
          <button
            onClick={() => signOut(auth)}
            className="p-2.5 rounded-xl text-slate-500 dark:text-night-400 active:bg-slate-100 dark:active:bg-night-800 transition"
            title="Esci"
          >
            <SignOut size={17} />
          </button>
        </div>
      </header>

      {/* Barra a schede fissa in basso, stile app nativa */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 flex items-stretch bg-white/90 dark:bg-night-900/90 backdrop-blur-lg border-t border-slate-200/80 dark:border-night-800 pb-[env(safe-area-inset-bottom)]">
        {visibleItems.map((item) => {
          const Icon = NAV_ICONS[item.view];
          const active = isNavActive(item.view);
          return (
            <button
              key={item.view}
              onClick={() => onViewChange(item.view)}
              className={`relative flex-1 flex flex-col items-center justify-center gap-0.5 py-2 min-h-[52px] transition-colors active:bg-slate-100/70 dark:active:bg-night-800/70 ${
                active ? 'text-brand-600 dark:text-brand-400' : 'text-slate-400 dark:text-night-500'
              }`}
            >
              {active && <span className="absolute top-0 inset-x-3 h-0.5 rounded-full bg-brand-600 dark:bg-brand-400" />}
              <span className="relative">
                <Icon size={21} weight={active ? 'fill' : 'duotone'} />
                {item.view === ViewType.INVENTORY && lowStockCount > 0 && (
                  <span className="absolute -top-1 -right-1.5 min-w-[15px] h-[15px] px-[3px] flex items-center justify-center rounded-full bg-red-500 text-white text-[9px] font-extrabold leading-none">
                    {lowStockCount}
                  </span>
                )}
                {item.view === ViewType.USERS && pendingCount > 0 && (
                  <span className="absolute -top-1 -right-1.5 min-w-[15px] h-[15px] px-[3px] flex items-center justify-center rounded-full bg-red-500 text-white text-[9px] font-extrabold leading-none">
                    {pendingCount}
                  </span>
                )}
              </span>
              <span className="text-[10px] font-bold tracking-tight">{item.short ?? item.label}</span>
            </button>
          );
        })}
      </nav>

      <main className="flex-1 overflow-y-auto min-w-0 px-4 pt-[calc(env(safe-area-inset-top)+4rem)] pb-[calc(env(safe-area-inset-bottom)+4.75rem)] md:p-8">
        <div className="max-w-6xl mx-auto">{children}</div>
      </main>
    </div>
  );
}
