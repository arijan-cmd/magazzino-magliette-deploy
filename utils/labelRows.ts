import { sortSizes, variantKey } from '../constants';
import { Product } from '../types';

/** Una variante disponibile, da etichettare. */
export interface LabelRow {
  id: string;
  product: Product;
  colore: string | null;
  taglia: string | null;
  stock: number;
}

// Solo le varianti con scorta, in ordine di colore e di taglia.
export function labelRows(products: Product[]): LabelRow[] {
  return products.flatMap<LabelRow>((product) => {
    if (product.sizes.length > 0 && product.colors.length > 0) {
      return [...product.colors]
        .sort((a, b) => a.localeCompare(b, 'it'))
        .flatMap((colore) =>
          sortSizes(product.sizes).map((taglia) => ({
            id: `${product.id}|${variantKey(colore, taglia)}`,
            product,
            colore,
            taglia,
            stock: product.variants[variantKey(colore, taglia)] || 0,
          }))
        )
        .filter((row) => row.stock > 0);
    }
    return product.quantity > 0 ? [{ id: `${product.id}|`, product, colore: null, taglia: null, stock: product.quantity }] : [];
  });
}
