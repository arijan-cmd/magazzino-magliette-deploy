import { AppUser, Shop, UserStatus } from '../types';

// Il negozio di partenza: i suoi dati sono quelli già esistenti (raccolte principali di Firestore),
// così la nascita degli altri negozi non sposta né modifica nulla.
export const MAIN_SHOP: Shop = { id: 'alvares', name: 'Alvares Shop', receipts: true, createdAt: '' };

/** Percorso Firestore/Storage di una raccolta per il negozio indicato. */
export function shopPath(shopId: string, collectionName: string): string {
  return shopId === MAIN_SHOP.id ? collectionName : `shops/${shopId}/${collectionName}`;
}

// Gli account creati prima dei negozi non hanno "status" né "shopId": sono attivi in Alvares Shop.
export function userStatus(user: AppUser): UserStatus {
  return user.status ?? 'active';
}

/** Proprietario: admin senza un negozio assegnato. Vede tutto e concede gli accessi. */
export function isOwner(user: AppUser): boolean {
  return user.role === 'admin' && !user.shopId && userStatus(user) === 'active';
}

export function userShopId(user: AppUser): string {
  return user.shopId ?? MAIN_SHOP.id;
}

// Il nome scritto nella registrazione arriva a Firebase un attimo dopo la creazione dell'account:
// lo tengo qui per salvarlo subito nel profilo, così chi approva vede il nome e non solo l'email.
let registrationName = '';
export function setRegistrationName(name: string): void {
  registrationName = name.trim();
}
export function takeRegistrationName(): string {
  const name = registrationName;
  registrationName = '';
  return name;
}
