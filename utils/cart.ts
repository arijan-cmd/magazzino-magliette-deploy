import { sortSizes, variantKey } from '../constants';
import { Product } from '../types';

export interface CartLine {
  productId: string;
  variantKey: string | null;
  quantity: number;
}

export const lineId = (line: Pick<CartLine, 'productId' | 'variantKey'>) => `${line.productId}|${line.variantKey ?? ''}`;

// Colori e taglie di un capo (vuoto se il capo non ha varianti): stessa regola della vendita singola.
export function productVariantKeys(product: Product): string[] {
  if (!product.sizes.length || !product.colors.length) return [];
  return product.colors.flatMap((color) => sortSizes(product.sizes).map((size) => variantKey(color, size)));
}

export function stockOf(product: Product, key: string | null): number {
  return key ? product.variants[key] || 0 : product.quantity;
}

export function describeItem(name: string, key: string | null): string {
  return key ? `${name} · ${key.replace('-', ' / ')}` : name;
}

/** Divide la commissione del carrello sulle righe, in proporzione al loro importo. Tutto in centesimi. */
export function splitCommission(grossCents: number[], commissionCents: number): number[] {
  const total = grossCents.reduce((sum, g) => sum + g, 0);
  if (total <= 0 || commissionCents <= 0) return grossCents.map(() => 0);
  const shares = grossCents.map((g) => Math.floor((commissionCents * g) / total));
  let rest = commissionCents - shares.reduce((sum, s) => sum + s, 0);
  for (let i = 0; rest > 0 && i < shares.length; i += 1) {
    if (shares[i] < grossCents[i]) {
      shares[i] += 1;
      rest -= 1;
    }
  }
  return shares;
}

// Oltre questi limiti le regole di sicurezza di Firebase rifiutano l'incasso (provato: fino a 18 prodotti diversi).
export const MAX_CART_PRODUCTS = 15;
export const MAX_CART_LINES = 50;

/** true se il carrello non può accogliere anche questa riga. */
export function cartIsFull(lines: CartLine[], productId: string, key: string | null): boolean {
  if (lines.some((l) => lineId(l) === lineId({ productId, variantKey: key }))) return false;
  if (lines.length >= MAX_CART_LINES) return true;
  const products = new Set(lines.map((l) => l.productId));
  return !products.has(productId) && products.size >= MAX_CART_PRODUCTS;
}

// Il carrello resta sul dispositivo anche se la pagina si ricarica, ma non oltre mezza giornata.
const MAX_AGE_MS = 12 * 60 * 60 * 1000;

export function loadCart(storageKey: string): CartLine[] {
  if (!storageKey) return [];
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || 'null') as { savedAt: number; lines: CartLine[] } | null;
    if (!saved || Date.now() - saved.savedAt > MAX_AGE_MS || !Array.isArray(saved.lines)) return [];
    return saved.lines.filter((l) => typeof l.productId === 'string' && Number.isInteger(l.quantity) && l.quantity > 0);
  } catch {
    return [];
  }
}

export function saveCart(storageKey: string, lines: CartLine[]): void {
  if (!storageKey) return;
  try {
    if (lines.length === 0) localStorage.removeItem(storageKey);
    else localStorage.setItem(storageKey, JSON.stringify({ savedAt: Date.now(), lines }));
  } catch {
    /* memoria del browser non disponibile: il carrello resta solo finché la pagina è aperta */
  }
}
