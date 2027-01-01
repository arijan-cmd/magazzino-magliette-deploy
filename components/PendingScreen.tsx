import React from 'react';
import { signOut } from 'firebase/auth';
import { auth } from '../services/firebase';
import { APP_NAME } from '../constants';
import { AppUser, UserStatus } from '../types';
import { userStatus } from '../utils/shops';

const TEXTS: Record<Exclude<UserStatus, 'active'>, { badge: string; main: string; note: string }> = {
  pending: {
    badge: 'In attesa di approvazione',
    main: 'La tua registrazione è arrivata. Il responsabile deve assegnarti a un negozio prima che tu possa entrare.',
    note: 'Non devi fare altro: appena vieni approvato, il negozio si apre da solo.',
  },
  suspended: {
    badge: 'Accesso sospeso',
    main: 'Il tuo accesso è stato sospeso.',
    note: 'Per riattivarlo contatta il responsabile.',
  },
  rejected: {
    badge: 'Richiesta non accettata',
    main: 'La tua richiesta di accesso non è stata accettata.',
    note: 'Se pensi sia un errore, contatta il responsabile.',
  },
};

export default function PendingScreen({ user }: { user: AppUser }) {
  const status = userStatus(user);
  const texts = TEXTS[status === 'active' ? 'pending' : status];

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-night-950 px-4 transition-colors duration-200">
      <div className="w-full max-w-sm bg-white dark:bg-night-900 border border-slate-200/80 dark:border-night-800 rounded-3xl shadow-soft p-8 text-center">
        <img src="/icon-192-v4.png" alt={APP_NAME} className="w-14 h-14 rounded-2xl mx-auto mb-5" />
        <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight mb-3 break-words">
          Ciao {user.displayName}!
        </h1>
        <span className="inline-block bg-[#ff6b4a] text-[#0f1f3d] text-xs font-extrabold px-3 py-1 rounded-full mb-4">
          {texts.badge}
        </span>
        <p className="text-sm font-semibold text-slate-700 dark:text-night-200 leading-relaxed mb-3">{texts.main}</p>
        <p className="text-sm text-slate-500 dark:text-night-400 leading-relaxed mb-7">{texts.note}</p>
        <button
          type="button"
          onClick={() => signOut(auth)}
          className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-night-700 text-sm font-bold text-slate-700 dark:text-night-200 hover:bg-slate-50 dark:hover:bg-night-800 transition"
        >
          Esci
        </button>
      </div>
    </div>
  );
}
