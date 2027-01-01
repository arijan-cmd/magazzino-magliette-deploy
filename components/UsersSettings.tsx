import React, { useState } from 'react';
import { Users as UsersIcon } from '@phosphor-icons/react';
import { formatDate } from '../constants';
import { AppUser, Shop, UserRole, UserStatus } from '../types';
import { isOwner, userShopId, userStatus } from '../utils/shops';

interface UsersSettingsProps {
  users: AppUser[];
  shops: Shop[];
  currentUserId: string;
  onUpdate: (uid: string, access: { role?: UserRole; shopId?: string | null; status?: UserStatus }) => void;
}

const SHOP_ROLES: { value: UserRole; label: string; note: string }[] = [
  { value: 'venditore', label: 'Venditore', note: 'vende e vede prodotti e report del suo negozio.' },
  { value: 'staff', label: 'Staff', note: 'in più registra carichi e scarichi.' },
  { value: 'admin', label: 'Admin del negozio', note: 'gestisce prodotti, magazzino e statistiche, solo del suo negozio.' },
];

const roleLabel = (role: UserRole) => SHOP_ROLES.find((r) => r.value === role)?.label ?? role;

const cardClass = 'bg-white dark:bg-night-900 border border-slate-200/80 dark:border-night-800 rounded-2xl shadow-softer';
const selectClass =
  'block mt-1 min-h-[44px] w-full px-3 bg-slate-50 dark:bg-night-800 border border-slate-200 dark:border-night-700 text-slate-800 dark:text-night-100 rounded-xl text-sm font-bold outline-none focus:border-brand-400 focus:ring-4 focus:ring-brand-100 dark:focus:ring-brand-900/40';
const coralButton =
  'min-h-[44px] px-4 rounded-xl bg-[#ff6b4a] hover:bg-[#ff8468] text-[#0f1f3d] text-sm font-extrabold transition disabled:opacity-40';
const plainButton =
  'min-h-[44px] px-4 rounded-xl border border-slate-200 dark:border-night-700 text-slate-700 dark:text-night-200 text-sm font-bold hover:bg-slate-50 dark:hover:bg-night-800 transition';

function Person({ user, detail }: { user: AppUser; detail: string }) {
  return (
    <div className="flex items-center gap-3 min-w-0 flex-1 basis-56">
      <div className="w-9 h-9 rounded-full bg-brand-100 dark:bg-brand-500/15 text-brand-700 dark:text-brand-300 flex items-center justify-center text-xs font-extrabold shrink-0">
        {(user.displayName || 'U').trim().charAt(0).toUpperCase()}
      </div>
      <div className="min-w-0">
        <p className="font-bold text-slate-900 dark:text-white truncate">{user.displayName}</p>
        <p className="text-xs font-medium text-slate-500 dark:text-night-400 break-words">{detail}</p>
      </div>
    </div>
  );
}

function AccessFields({
  shops,
  shopId,
  role,
  onShop,
  onRole,
}: {
  shops: Shop[];
  shopId: string;
  role: UserRole;
  onShop: (id: string) => void;
  onRole: (role: UserRole) => void;
}) {
  return (
    <>
      <label className="text-xs font-bold text-slate-500 dark:text-night-400 basis-44 grow sm:grow-0">
        Negozio
        <select value={shopId} onChange={(e) => onShop(e.target.value)} className={selectClass}>
          <option value="" disabled>
            Scegli il negozio
          </option>
          {shops.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs font-bold text-slate-500 dark:text-night-400 basis-44 grow sm:grow-0">
        Ruolo
        <select value={role} onChange={(e) => onRole(e.target.value as UserRole)} className={selectClass}>
          {SHOP_ROLES.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}

function PendingRequest({ user, shops, onUpdate }: { user: AppUser; shops: Shop[]; onUpdate: UsersSettingsProps['onUpdate'] }) {
  const [shopId, setShopId] = useState('');
  const [role, setRole] = useState<UserRole>('venditore');

  return (
    <div className={`${cardClass} !border-[#ff6b4a] p-4 flex flex-wrap items-end gap-3`}>
      <Person user={user} detail={`${user.email} · registrato il ${formatDate(user.createdAt)}`} />
      <AccessFields shops={shops} shopId={shopId} role={role} onShop={setShopId} onRole={setRole} />
      <button type="button" disabled={!shopId} onClick={() => onUpdate(user.uid, { shopId, role, status: 'active' })} className={coralButton}>
        Concedi accesso
      </button>
      <button type="button" onClick={() => onUpdate(user.uid, { status: 'rejected' })} className={plainButton}>
        Rifiuta
      </button>
    </div>
  );
}

function AccessRow({
  user,
  shops,
  isSelf,
  onUpdate,
}: {
  user: AppUser;
  shops: Shop[];
  isSelf: boolean;
  onUpdate: UsersSettingsProps['onUpdate'];
}) {
  const [editing, setEditing] = useState(false);
  const [shopId, setShopId] = useState('');
  const [role, setRole] = useState<UserRole>('venditore');
  const owner = isOwner(user);
  const suspended = userStatus(user) === 'suspended';
  const shopName = shops.find((s) => s.id === userShopId(user))?.name ?? 'Negozio';

  const startEditing = () => {
    setShopId(owner ? '' : userShopId(user));
    setRole(user.role);
    setEditing(true);
  };

  return (
    <div className="px-4 py-3 flex flex-wrap items-end gap-3 border-t first:border-t-0 border-slate-100 dark:border-night-800">
      <Person user={user} detail={user.email} />
      {editing ? (
        <>
          <AccessFields shops={shops} shopId={shopId} role={role} onShop={setShopId} onRole={setRole} />
          <button
            type="button"
            disabled={!shopId}
            onClick={() => {
              onUpdate(user.uid, { shopId, role });
              setEditing(false);
            }}
            className={coralButton}
          >
            Salva
          </button>
          <button type="button" onClick={() => setEditing(false)} className={plainButton}>
            Annulla
          </button>
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-extrabold px-2.5 py-1 rounded-full bg-brand-50 dark:bg-brand-500/15 text-brand-700 dark:text-brand-300">
            {owner ? 'Tutti i negozi' : shopName}
          </span>
          <span className="text-sm font-semibold text-slate-600 dark:text-night-300 mr-2">
            {owner ? 'Proprietario' : roleLabel(user.role)}
          </span>
          {suspended && (
            <span className="text-xs font-extrabold px-2.5 py-1 rounded-full bg-amber-100 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300">
              Sospeso
            </span>
          )}
          {isSelf ? (
            <span className="text-sm font-semibold text-slate-400 dark:text-night-500">Sei tu</span>
          ) : (
            <>
              <button type="button" onClick={startEditing} className={plainButton}>
                Modifica
              </button>
              <button
                type="button"
                onClick={() => onUpdate(user.uid, { status: suspended ? 'active' : 'suspended' })}
                className={plainButton}
              >
                {suspended ? 'Riattiva' : 'Sospendi'}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default function UsersSettings({ users, shops, currentUserId, onUpdate }: UsersSettingsProps) {
  const sorted = [...users].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const pending = sorted.filter((u) => userStatus(u) === 'pending');
  const rejected = sorted.filter((u) => userStatus(u) === 'rejected');
  const withAccess = sorted.filter((u) => userStatus(u) === 'active' || userStatus(u) === 'suspended');

  return (
    <div className="max-w-4xl">
      <div className="flex items-center gap-3 mb-6">
        <div className="w-10 h-10 rounded-xl bg-brand-50 dark:bg-brand-500/10 text-brand-600 dark:text-brand-400 flex items-center justify-center shrink-0">
          <UsersIcon size={19} />
        </div>
        <div>
          <h2 className="text-xl font-extrabold text-slate-900 dark:text-white tracking-tight">Utenti e accessi</h2>
          <p className="text-sm text-slate-500 dark:text-night-400 font-medium">Decidi tu chi entra e in quale negozio.</p>
        </div>
      </div>

      <h3 className="text-sm font-extrabold text-slate-900 dark:text-white mb-2">In attesa ({pending.length})</h3>
      <div className="space-y-3 mb-7">
        {pending.map((u) => (
          <PendingRequest key={u.uid} user={u} shops={shops} onUpdate={onUpdate} />
        ))}
        {pending.length === 0 && (
          <p className={`${cardClass} px-4 py-4 text-sm font-medium text-slate-500 dark:text-night-400`}>Nessuna richiesta in attesa.</p>
        )}
      </div>

      <h3 className="text-sm font-extrabold text-slate-900 dark:text-white mb-2">Chi ha accesso</h3>
      <div className={`${cardClass} mb-5`}>
        {withAccess.map((u) => (
          <AccessRow key={u.uid} user={u} shops={shops} isSelf={u.uid === currentUserId} onUpdate={onUpdate} />
        ))}
      </div>

      {rejected.length > 0 && (
        <>
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white mb-2">Rifiutati</h3>
          <div className={`${cardClass} mb-5`}>
            {rejected.map((u) => (
              <div key={u.uid} className="px-4 py-3 flex flex-wrap items-center gap-3 border-t first:border-t-0 border-slate-100 dark:border-night-800">
                <Person user={u} detail={u.email} />
                <button type="button" onClick={() => onUpdate(u.uid, { status: 'pending' })} className={plainButton}>
                  Rimetti in attesa
                </button>
              </div>
            ))}
          </div>
        </>
      )}

      <div className={`${cardClass} px-4 py-3 text-sm text-slate-600 dark:text-night-300 space-y-1`}>
        {SHOP_ROLES.map((r) => (
          <p key={r.value}>
            <strong className="text-slate-900 dark:text-white">{r.label}</strong>: {r.note}
          </p>
        ))}
      </div>
    </div>
  );
}
