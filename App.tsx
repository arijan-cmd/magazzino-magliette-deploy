import React, { useEffect, useState, useCallback, useRef, lazy, Suspense } from 'react';
import { onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, isFirebaseConfigured } from './services/firebase';
import { sortSizes } from './constants';
import { useBarcodeScanner } from './hooks/useBarcodeScanner';
import { OperationType, handleFirestoreError } from './services/firestore';
import { uploadProductImages, deleteProductImage } from './services/storage';
import Layout from './components/Layout';
import Dashboard from './components/Dashboard';
import InventoryTable from './components/InventoryTable';
import ProductForm, { ProductFormValues, ProductImagesInput } from './components/ProductForm';
import StockMovementForm from './components/StockMovementForm';
import StockMovementsLog from './components/StockMovementsLog';
import SaleForm from './components/SaleForm';
import SalesLog from './components/SalesLog';
import UsersSettings from './components/UsersSettings';
import ShopsOverview from './components/ShopsOverview';
import PendingScreen from './components/PendingScreen';
import { MAIN_SHOP, isOwner, shopPath, takeRegistrationName, userShopId, userStatus } from './utils/shops';
import BlankStockManager from './components/BlankStockManager';
import { AppUser, BlankGarment, MovementType, PaymentMethod, Product, Sale, Shop, StockMovement, UserRole, UserStatus, ViewType } from './types';

const EMAIL_API_URL = import.meta.env.VITE_EMAIL_API_URL || '/api/send-sale-mail';
const RECEIPT_API_URL = import.meta.env.VITE_RECEIPT_API_URL || '/api/emit-receipt';

// Caricata solo quando si apre la sezione Report: contiene le librerie pesanti (PDF, QR, ZIP).
const ReportsExport = lazy(() => import('./components/ReportsExport'));
const StatsView = lazy(() => import('./components/StatsView'));

interface PendingLink {
  shopId: string;
  sku: string;
  variante: string | null;
}

// Indirizzo dell'etichetta QR aperto dal telefono: …?vendi=SKU&variante=Colore-Taglia (&negozio= per i nuovi negozi)
function readPendingLink(): PendingLink | null {
  const params = new URLSearchParams(window.location.search);
  const sku = params.get('vendi');
  if (!sku) return null;
  return { shopId: params.get('negozio') || MAIN_SHOP.id, sku, variante: params.get('variante') };
}

// Il servizio email/scontrini accetta richieste solo da chi ha fatto l'accesso.
async function serviceHeaders(): Promise<Record<string, string>> {
  const token = await auth.currentUser?.getIdToken();
  return { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}

function ReportsLoadingFallback({ label = 'Caricamento report...' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center py-16 text-sm font-semibold text-slate-400 dark:text-night-500">
      {label}
    </div>
  );
}

async function ensureUserProfile(fbUser: FirebaseUser): Promise<AppUser> {
  const userRef = doc(db, 'users', fbUser.uid);
  const bootstrapRef = doc(db, 'meta', 'bootstrap');
  return runTransaction(db, async (tx) => {
    const userSnap = await tx.get(userRef);
    if (userSnap.exists()) {
      return userSnap.data() as AppUser;
    }
    const bootstrapSnap = await tx.get(bootstrapRef);
    const adminAlreadyCreated = bootstrapSnap.exists() ? !!bootstrapSnap.data().adminCreated : true;
    const role: UserRole = adminAlreadyCreated ? 'venditore' : 'admin';
    const profile: AppUser = {
      uid: fbUser.uid,
      email: fbUser.email || '',
      displayName: takeRegistrationName() || fbUser.displayName || fbUser.email || 'Utente',
      role,
      createdAt: new Date().toISOString(),
      // Chi si registra resta in attesa finché il proprietario non lo assegna a un negozio.
      status: adminAlreadyCreated ? 'pending' : 'active',
    };
    tx.set(userRef, profile);
    if (!adminAlreadyCreated) {
      tx.update(bootstrapRef, { adminCreated: true });
    }
    return profile;
  });
}

export default function App() {
  const [user, setUser] = useState<AppUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [activeView, setActiveView] = useState<ViewType>(ViewType.DASHBOARD);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [pendingSale, setPendingSale] = useState<{ productId: string; variantKey: string | null; scanNonce?: number } | null>(null);

  const [products, setProducts] = useState<Product[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);
  const [movements, setMovements] = useState<StockMovement[]>([]);
  const [users, setUsers] = useState<AppUser[]>([]);
  const [blankGarments, setBlankGarments] = useState<BlankGarment[]>([]);
  const [actionError, setActionError] = useState<string | null>(null);

  const [selectedShopId, setSelectedShopId] = useState(MAIN_SHOP.id); // usato solo dal proprietario
  const [shopDocs, setShopDocs] = useState<Shop[]>([]); // documenti "shops" visibili all'utente
  const [loadedShopId, setLoadedShopId] = useState<string | null>(null); // negozio di cui sono arrivati i prodotti
  const [pendingLink, setPendingLink] = useState<PendingLink | null>(readPendingLink);
  const [newShopOpen, setNewShopOpen] = useState(false);

  const active = !!user && userStatus(user) === 'active';
  const owner = !!user && isOwner(user);
  const shopId = !user || owner ? selectedShopId : userShopId(user);
  // Alvares Shop esiste anche senza documento: da quello prendo solo il logo.
  const shops = [
    { ...MAIN_SHOP, logo: shopDocs.find((s) => s.id === MAIN_SHOP.id)?.logo },
    ...shopDocs.filter((s) => s.id !== MAIN_SHOP.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
  ];
  const currentShop = shops.find((s) => s.id === shopId);
  const shopName = currentShop?.name ?? '';
  const receiptsEnabled = currentShop?.receipts !== false;
  const isAdmin = active && user?.role === 'admin';
  const canManageStock = active && (user?.role === 'admin' || user?.role === 'staff');
  const path = useCallback((name: string) => shopPath(shopId, name), [shopId]);

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setAuthLoading(false);
      return;
    }
    let unsubProfile = () => {};
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      unsubProfile();
      unsubProfile = () => {};
      if (!fbUser) {
        setUser(null);
        setAuthLoading(false);
        return;
      }
      try {
        const profile = await ensureUserProfile(fbUser);
        setSelectedShopId(MAIN_SHOP.id);
        setEditingProduct(null);
        setPendingSale(null);
        // Il proprietario parte dalla pagina con tutti i negozi; gli altri entrano diretti nel loro.
        setActiveView(isOwner(profile) && !readPendingLink() ? ViewType.SHOPS : ViewType.DASHBOARD);
        setUser(profile);
        // Seguo il profilo: appena l'accesso viene concesso, spostato o tolto, l'app si aggiorna da sola.
        unsubProfile = onSnapshot(
          doc(db, 'users', fbUser.uid),
          (snap) => {
            if (snap.exists()) setUser({ ...(snap.data() as AppUser), uid: snap.id });
          },
          (err) => console.warn('[Auth] Profilo non aggiornabile:', err)
        );
      } catch (err) {
        console.error('[Auth] Errore creazione profilo utente:', err);
        setUser(null);
      } finally {
        setAuthLoading(false);
      }
    });
    return () => {
      unsubProfile();
      unsub();
    };
  }, []);

  // Il servizio scontrini su Render (piano gratuito) va in "sleep" dopo un po' di inattività e al primo uso
  // impiega oltre un minuto a risvegliarsi: lo sveglio subito all'accesso, così al momento della vendita è pronto.
  useEffect(() => {
    if (!user) return;
    const wakeUrl = RECEIPT_API_URL.replace(/\/api\/emit-receipt$/, '/');
    fetch(wakeUrl, { method: 'GET', mode: 'no-cors' }).catch(() => undefined);
  }, [user?.uid]);

  const logListError = (name: string) => (err: unknown) => {
    try {
      handleFirestoreError(err, OperationType.LIST, name);
    } catch {
      /* logged */
    }
  };

  // Elenco dei negozi: il proprietario li vede tutti, gli altri solo il proprio.
  useEffect(() => {
    setShopDocs([]);
    if (!active) return;
    if (owner) {
      return onSnapshot(
        collection(db, 'shops'),
        (snap) => setShopDocs(snap.docs.map((d) => ({ ...(d.data() as Shop), id: d.id }))),
        logListError('shops')
      );
    }
    return onSnapshot(
      doc(db, 'shops', shopId),
      (snap) => setShopDocs(snap.exists() ? [{ ...(snap.data() as Shop), id: snap.id }] : []),
      logListError('shops')
    );
  }, [user?.uid, active, owner, shopId]);

  useEffect(() => {
    if (!owner) {
      setUsers([]);
      return;
    }
    return onSnapshot(
      collection(db, 'users'),
      (snap) => setUsers(snap.docs.map((d) => ({ ...(d.data() as AppUser), uid: d.id }))),
      logListError('users')
    );
  }, [user?.uid, owner]);

  // Dati del negozio corrente: quando cambia, quelli precedenti spariscono subito.
  useEffect(() => {
    setProducts([]);
    setSales([]);
    setMovements([]);
    setBlankGarments([]);
    setLoadedShopId(null);
    if (!active) return;

    const newestFirst = (name: string) => query(collection(db, path(name)), orderBy('createdAt', 'desc'));

    const unsubProducts = onSnapshot(
      newestFirst('products'),
      (snap) => {
        setProducts(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Product));
        setLoadedShopId(shopId);
      },
      (err) => {
        setLoadedShopId(shopId);
        logListError(path('products'))(err);
      }
    );
    const unsubSales = onSnapshot(
      newestFirst('sales'),
      (snap) => setSales(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Sale)),
      logListError(path('sales'))
    );
    const unsubMovements = onSnapshot(
      newestFirst('stockMovements'),
      (snap) => setMovements(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as StockMovement)),
      logListError(path('stockMovements'))
    );
    const unsubBlankGarments = isAdmin
      ? onSnapshot(
          newestFirst('blankGarments'),
          (snap) => setBlankGarments(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as BlankGarment)),
          logListError(path('blankGarments'))
        )
      : () => {};

    return () => {
      unsubProducts();
      unsubSales();
      unsubMovements();
      unsubBlankGarments();
    };
  }, [user?.uid, active, isAdmin, shopId, path]);

  const openShop = useCallback((id: string, view: ViewType = ViewType.DASHBOARD) => {
    setSelectedShopId(id);
    setEditingProduct(null);
    setPendingSale(null);
    setActionError(null);
    setActiveView(view);
  }, []);

  // Etichetta aperta dal telefono (o di un altro negozio, letta con la pistola): vendita già compilata.
  const scanCounterRef = useRef(0);
  useEffect(() => {
    if (window.location.search.includes('vendi=')) {
      const url = new URL(window.location.href);
      url.search = '';
      window.history.replaceState(null, '', url.toString());
    }
  }, []);

  useEffect(() => {
    if (!pendingLink || !active || loadedShopId !== shopId) return;
    if (pendingLink.shopId !== shopId) {
      if (owner && shops.some((s) => s.id === pendingLink.shopId)) {
        openShop(pendingLink.shopId);
      } else if (!owner) {
        setActionError('Questa etichetta è di un altro negozio.');
        setPendingLink(null);
      }
      return;
    }
    setPendingLink(null);
    const wanted = pendingLink.sku.trim().toLowerCase();
    const product = products.find((p) => p.sku.trim().toLowerCase() === wanted);
    if (!product) {
      setActionError(`Prodotto non trovato per il codice letto (${pendingLink.sku}).`);
      return;
    }
    const target = pendingLink.variante?.trim().toLowerCase();
    const variantKeyValue = target ? Object.keys(product.variants).find((k) => k.toLowerCase() === target) ?? null : null;
    const available = variantKeyValue ? product.variants[variantKeyValue] || 0 : product.quantity;
    if (available <= 0) {
      setActionError(
        `Esaurito: ${product.name}${variantKeyValue ? ` (${variantKeyValue.replace('-', ' / ')})` : ''} non è disponibile in magazzino.`
      );
      return;
    }
    setActionError(null);
    scanCounterRef.current += 1;
    setPendingSale({ productId: product.id, variantKey: variantKeyValue, scanNonce: scanCounterRef.current });
    setActiveView(ViewType.POS);
  }, [pendingLink, active, owner, loadedShopId, shopId, products, shopDocs, openShop]);

  // Pistola lettore QR: il codice è l'indirizzo dell'etichetta (…?vendi=SKU&variante=Colore-Taglia) oppure il solo SKU
  const handleScan = useCallback(
    (candidates: string[]): boolean => {
      let missing: string | null = null;
      for (const raw of candidates) {
        const text = raw.trim();
        let skuText: string | null = null;
        let varianteText: string | null = null;
        let negozioText: string | null = null;
        try {
          const params = new URL(text).searchParams;
          skuText = params.get('vendi');
          varianteText = params.get('variante');
          negozioText = params.get('negozio');
        } catch {
          const m = text.match(/vendi=([^&]+)(?:&variante=(.+))?/i);
          if (m) {
            try {
              skuText = decodeURIComponent(m[1]);
              varianteText = m[2] ? decodeURIComponent(m[2]) : null;
            } catch {
              skuText = m[1];
              varianteText = m[2] ?? null;
            }
            negozioText = text.match(/negozio=([^&]+)/i)?.[1] ?? null;
          }
        }
        const labelShopId = skuText === null ? shopId : negozioText || MAIN_SHOP.id;
        if (labelShopId !== shopId) {
          if (!owner) {
            setActionError('Questa etichetta è di un altro negozio.');
            return true;
          }
          if (!shops.some((s) => s.id === labelShopId)) continue;
          openShop(labelShopId);
          setPendingLink({ shopId: labelShopId, sku: skuText as string, variante: varianteText });
          return true;
        }
        if (skuText !== null) missing = skuText;
        const wanted = (skuText ?? text).trim().toLowerCase();
        const product = products.find((p) => p.sku.trim().toLowerCase() === wanted);
        if (!product) continue;

        setPendingLink({ shopId, sku: product.sku, variante: varianteText });
        return true;
      }
      if (missing !== null) {
        setActionError(`Prodotto non trovato per il codice letto (${missing}).`);
        return true;
      }
      return false; // testo qualunque: lo lascio al campo in cui si stava scrivendo
    },
    [products, shopId, owner, shopDocs, openShop]
  );
  useBarcodeScanner(handleScan, active && (products.length > 0 || owner));

  const runAction = useCallback(async (fn: () => Promise<void>) => {
    setActionError(null);
    try {
      await fn();
    } catch (err) {
      const message = (err as { message?: string }).message || 'Si è verificato un errore.';
      setActionError(message);
    }
  }, []);

  const saveProduct = useCallback(
    (data: ProductFormValues, images: ProductImagesInput, id?: string) =>
      runAction(async () => {
        const targetId = id || doc(collection(db, path('products'))).id;
        const normalizedSku = data.sku.trim().toLowerCase();
        const nowIso = new Date().toISOString();

        let uploadedUrls: string[] = [];
        if (images.newFiles.length > 0) {
          uploadedUrls = await uploadProductImages(shopId, targetId, images.newFiles);
        }
        const finalImages = [...images.keepUrls, ...uploadedUrls];

        try {
          await runTransaction(db, async (tx) => {
            const skuRef = doc(db, path('productSkus'), normalizedSku);
            const productRef = doc(db, path('products'), targetId);
            const skuSnap = await tx.get(skuRef);

            if (id) {
              const productSnap = await tx.get(productRef);
              const previousSku = productSnap.exists()
                ? String(productSnap.data().sku || '').trim().toLowerCase()
                : null;
              if (previousSku !== normalizedSku) {
                if (skuSnap.exists()) throw new Error('Questo SKU è già usato da un altro prodotto.');
                if (previousSku) tx.delete(doc(db, path('productSkus'), previousSku));
                tx.set(skuRef, { productId: targetId });
              }
              tx.update(productRef, { ...data, images: finalImages, updatedAt: nowIso });
            } else {
              if (skuSnap.exists()) throw new Error('Questo SKU è già usato da un altro prodotto.');
              tx.set(skuRef, { productId: targetId });
              tx.set(productRef, { ...data, images: finalImages, createdAt: nowIso, updatedAt: nowIso });
            }
          });
        } catch (err) {
          await Promise.all(uploadedUrls.map((url) => deleteProductImage(url).catch(() => {})));
          throw err;
        }

        const removedImages = (id ? products.find((p) => p.id === id)?.images || [] : []).filter(
          (url) => !images.keepUrls.includes(url)
        );
        await Promise.all(removedImages.map((url) => deleteProductImage(url).catch(() => {})));

        setEditingProduct(null);
        setActiveView(ViewType.INVENTORY);
      }),
    [runAction, products, shopId, path]
  );

  const deleteProduct = useCallback(
    (id: string) =>
      runAction(async () => {
        const product = products.find((p) => p.id === id);
        const batch = writeBatch(db);
        batch.delete(doc(db, path('products'), id));
        if (product?.sku) {
          batch.delete(doc(db, path('productSkus'), product.sku.trim().toLowerCase()));
        }
        await batch.commit();
        if (product?.images?.length) {
          await Promise.all(product.images.map((url) => deleteProductImage(url).catch(() => {})));
        }
      }),
    [runAction, products, path]
  );

  const createMovement = useCallback(
    (input: { productId: string; variantKey: string | null; type: Extract<MovementType, 'in' | 'out'>; quantity: number; reason: string }) =>
      runAction(async () => {
        if (!user) throw new Error('Devi accedere per registrare un movimento.');
        const delta = input.type === 'in' ? input.quantity : -input.quantity;
        const productRef = doc(db, path('products'), input.productId);
        const movementRef = doc(collection(db, path('stockMovements')));
        const nowIso = new Date().toISOString();
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(productRef);
          if (!snap.exists()) throw new Error('Prodotto non trovato.');
          const p = snap.data() as Product;
          const variants = { ...p.variants };
          if (input.variantKey) {
            const current = variants[input.variantKey] || 0;
            const next = current + delta;
            if (next < 0) throw new Error('Quantità non disponibile per questa variante.');
            variants[input.variantKey] = next;
          }
          const newQuantity = p.quantity + delta;
          if (newQuantity < 0) throw new Error('Quantità non disponibile per questo prodotto.');
          tx.update(productRef, { quantity: newQuantity, variants, updatedAt: nowIso });
          tx.set(movementRef, {
            productId: input.productId,
            productName: p.name,
            variantKey: input.variantKey,
            type: input.type,
            quantity: input.quantity,
            reason: input.reason,
            relatedSaleId: null,
            relatedGarmentId: null,
            reversesMovementId: null,
            userId: user.uid,
            userName: user.displayName,
            createdAt: nowIso,
          });
        });
      }),
    [runAction, user, path]
  );

  const emitReceipt = useCallback(
    async (
      saleId: string,
      product: Product,
      sale: {
        variantKey: string | null;
        quantity: number;
        unitPrice: number;
        commission: number;
        paymentMethod: PaymentMethod;
        totalPrice: number;
        userName: string;
        createdAt: string;
        shopName: string;
      }
    ) => {
      const saleRef = doc(db, path('sales'), saleId);
      // Restituisce true se lo stato è stato salvato su Firestore.
      const setStatus = (patch: Record<string, unknown>): Promise<boolean> =>
        updateDoc(saleRef, { ...patch, receiptUpdatedAt: new Date().toISOString() }).then(
          () => true,
          (err) => {
            console.warn('[Scontrino] Impossibile salvare lo stato dello scontrino:', err);
            return false;
          }
        );

      await setStatus({ receiptStatus: 'pending', receiptError: null });
      const controller = new AbortController();
      // Il servizio gratuito su Render, dopo un periodo di inattività, può impiegare oltre un minuto a risvegliarsi.
      const timeout = setTimeout(() => controller.abort(), 180000);
      try {
        const res = await fetch(RECEIPT_API_URL, {
          method: 'POST',
          headers: await serviceHeaders(),
          body: JSON.stringify({ product, sale, saleId }),
          signal: controller.signal,
        });
        const json = (await res.json().catch(() => null)) as {
          success?: boolean;
          test?: boolean;
          numeroDocumento?: string;
          message?: string;
        } | null;
        if (res.ok && json?.success) {
          const saved = await setStatus({
            receiptStatus: 'emitted',
            receiptNumber: json.numeroDocumento ?? null,
            receiptTest: !!json.test,
            receiptError: null,
          });
          if (!saved) {
            setActionError(
              `Scontrino EMESSO${json.numeroDocumento ? ` (${json.numeroDocumento})` : ''} per "${product.name}", ma non sono riuscito a salvarne lo stato. NON riprovare: in Vendite usa "Già emesso".`
            );
          }
        } else {
          throw new Error(json?.message || `Errore del servizio scontrini (${res.status})`);
        }
      } catch (err) {
        const raw = (err as { name?: string; message?: string }) || {};
        const aborted = raw.name === 'AbortError';
        const message = aborted
          ? 'Esito non confermato: il servizio non ha risposto in tempo. Controlla su Billy se lo scontrino esiste prima di riprovare.'
          : raw.message || 'Errore sconosciuto';
        await setStatus({ receiptStatus: 'failed', receiptError: message.slice(0, 300) });
        setActionError(
          aborted
            ? `Scontrino per "${product.name}": ${message}`
            : `Scontrino NON emesso per "${product.name}": ${message} Riprova dalla sezione Vendite.`
        );
      } finally {
        clearTimeout(timeout);
      }
    },
    [path]
  );

  const retryReceipt = useCallback(
    (sale: Sale) => {
      const product = products.find((p) => p.id === sale.productId);
      if (!product) {
        setActionError('Impossibile emettere lo scontrino: il prodotto non esiste più.');
        return;
      }
      void emitReceipt(sale.id, product, {
        variantKey: sale.variantKey,
        quantity: sale.quantity,
        unitPrice: sale.unitPrice,
        commission: sale.commission,
        paymentMethod: sale.paymentMethod,
        totalPrice: sale.totalPrice,
        userName: sale.userName,
        createdAt: sale.createdAt,
        shopName,
      });
    },
    [products, emitReceipt, shopName]
  );

  // Segna come emesso uno scontrino che esiste già su Billy ma il cui esito non è stato salvato (nessuna nuova emissione).
  const markReceiptEmitted = useCallback(async (sale: Sale, numeroDocumento: string) => {
    try {
      await updateDoc(doc(db, path('sales'), sale.id), {
        receiptStatus: 'emitted',
        receiptNumber: numeroDocumento.trim() || null,
        receiptTest: false,
        receiptError: null,
        receiptUpdatedAt: new Date().toISOString(),
      });
    } catch (err) {
      console.warn('[Scontrino] Impossibile segnare lo scontrino come emesso:', err);
      setActionError('Non sono riuscito a salvare lo stato dello scontrino. Riprova tra poco.');
    }
  }, [path]);

  const sellProduct = useCallback(
    (input: {
      productId: string;
      variantKey: string | null;
      quantity: number;
      unitPrice: number;
      commission: number;
      paymentMethod: PaymentMethod;
    }) =>
      runAction(async () => {
        if (!user) throw new Error('Devi accedere per registrare una vendita.');
        const productRef = doc(db, path('products'), input.productId);
        const saleRef = doc(collection(db, path('sales')));
        const movementRef = doc(collection(db, path('stockMovements')));
        const nowIso = new Date().toISOString();
        const totalPrice = input.quantity * input.unitPrice - input.commission;
        let productSnapshot: Product | null = null;

        await runTransaction(db, async (tx) => {
          const snap = await tx.get(productRef);
          if (!snap.exists()) throw new Error('Prodotto non trovato.');
          const p = snap.data() as Product;
          productSnapshot = { ...p, id: snap.id };
          const variants = { ...p.variants };
          if (input.variantKey) {
            const current = variants[input.variantKey] || 0;
            if (current < input.quantity) throw new Error('Scorta insufficiente per questa variante.');
            variants[input.variantKey] = current - input.quantity;
          }
          if (p.quantity < input.quantity) throw new Error('Scorta insufficiente.');
          tx.update(productRef, { quantity: p.quantity - input.quantity, variants, updatedAt: nowIso });

          const sale: Omit<Sale, 'id'> = {
            productId: input.productId,
            productName: p.name,
            variantKey: input.variantKey,
            quantity: input.quantity,
            unitPrice: input.unitPrice,
            commission: input.commission,
            paymentMethod: input.paymentMethod,
            totalPrice,
            userId: user.uid,
            userName: user.displayName,
            createdAt: nowIso,
            ...(input.paymentMethod === 'carta' && receiptsEnabled ? { receiptStatus: 'pending' as const } : {}),
          };
          tx.set(saleRef, sale);

          const movement: Omit<StockMovement, 'id'> = {
            productId: input.productId,
            productName: p.name,
            variantKey: input.variantKey,
            type: 'sale',
            quantity: input.quantity,
            reason: 'Vendita',
            relatedSaleId: saleRef.id,
            relatedGarmentId: null,
            reversesMovementId: null,
            userId: user.uid,
            userName: user.displayName,
            createdAt: nowIso,
          };
          tx.set(movementRef, movement);
        });

        if (productSnapshot) {
          const salePayload = {
            variantKey: input.variantKey,
            quantity: input.quantity,
            unitPrice: input.unitPrice,
            commission: input.commission,
            paymentMethod: input.paymentMethod,
            totalPrice,
            userName: user.displayName,
            createdAt: nowIso,
            shopName,
          };
          const emailBody = JSON.stringify({ product: productSnapshot, sale: salePayload });

          serviceHeaders()
            .then((headers) => fetch(EMAIL_API_URL, { method: 'POST', headers, body: emailBody }))
            .catch((err) => console.warn('[Email] Invio notifica vendita non riuscito:', err));

          if (input.paymentMethod === 'carta' && receiptsEnabled) {
            void emitReceipt(saleRef.id, productSnapshot, salePayload);
          }
        }
      }),
    [runAction, user, emitReceipt, path, shopName, receiptsEnabled]
  );

  const cancelSale = useCallback(
    (sale: Sale) =>
      runAction(async () => {
        if (!user) throw new Error('Devi accedere per annullare una vendita.');
        const productRef = doc(db, path('products'), sale.productId);
        const movementRef = doc(collection(db, path('stockMovements')));
        const saleRef = doc(db, path('sales'), sale.id);
        const nowIso = new Date().toISOString();
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(productRef);
          if (snap.exists()) {
            const p = snap.data() as Product;
            const variants = { ...p.variants };
            if (sale.variantKey) {
              variants[sale.variantKey] = (variants[sale.variantKey] || 0) + sale.quantity;
            }
            tx.update(productRef, { quantity: p.quantity + sale.quantity, variants, updatedAt: nowIso });
          }
          tx.set(movementRef, {
            productId: sale.productId,
            productName: sale.productName,
            variantKey: sale.variantKey,
            type: 'sale-cancel',
            quantity: sale.quantity,
            reason: 'Annullamento vendita',
            relatedSaleId: sale.id,
            relatedGarmentId: null,
            reversesMovementId: null,
            userId: user.uid,
            userName: user.displayName,
            createdAt: nowIso,
          });
          tx.delete(saleRef);
        });
      }),
    [runAction, user, path]
  );

  const updateUserAccess = useCallback(
    (uid: string, access: { role?: UserRole; shopId?: string | null; status?: UserStatus }) =>
      runAction(() => updateDoc(doc(db, 'users', uid), access)),
    [runAction]
  );

  const createShop = useCallback(
    async (name: string, receipts: boolean) => {
      const clean = name.trim();
      if (!clean) throw new Error('Scrivi il nome del negozio.');
      if (shops.some((s) => s.name.toLowerCase() === clean.toLowerCase())) {
        throw new Error('Esiste già un negozio con questo nome.');
      }
      await addDoc(collection(db, 'shops'), { name: clean, receipts, createdAt: new Date().toISOString() });
    },
    [shopDocs]
  );

  // Logo del negozio (solo il proprietario). Per Alvares Shop il documento viene creato la prima volta.
  const saveShopLogo = useCallback(
    async (id: string, logo: string) => {
      const shop = shops.find((s) => s.id === id);
      if (!shop) throw new Error('Negozio non trovato.');
      await setDoc(doc(db, 'shops', id), { name: shop.name, receipts: shop.receipts, createdAt: shop.createdAt, logo }, { merge: true });
    },
    [shopDocs]
  );

  const resetMovementsHistory = useCallback(
    () =>
      runAction(async () => {
        if (!isAdmin) throw new Error('Solo un admin può resettare lo storico movimenti.');
        const ids = movements.map((m) => m.id);
        const chunkSize = 450;
        for (let i = 0; i < ids.length; i += chunkSize) {
          const batch = writeBatch(db);
          ids.slice(i, i + chunkSize).forEach((id) => batch.delete(doc(db, path('stockMovements'), id)));
          await batch.commit();
        }
      }),
    [runAction, isAdmin, movements, path]
  );

  const saveBlankGarment = useCallback(
    (data: Omit<BlankGarment, 'id' | 'createdAt' | 'updatedAt'>, id?: string) =>
      runAction(async () => {
        if (!isAdmin) throw new Error('Solo un admin può gestire il magazzino.');
        const nowIso = new Date().toISOString();
        if (id) {
          await updateDoc(doc(db, path('blankGarments'), id), { ...data, updatedAt: nowIso });
        } else {
          await addDoc(collection(db, path('blankGarments')), { ...data, createdAt: nowIso, updatedAt: nowIso });
        }
      }),
    [runAction, isAdmin, path]
  );

  const deleteBlankGarment = useCallback(
    (id: string) =>
      runAction(async () => {
        if (!isAdmin) throw new Error('Solo un admin può gestire il magazzino.');
        await deleteDoc(doc(db, path('blankGarments'), id));
      }),
    [runAction, isAdmin, path]
  );

  const adjustBlankGarmentVariant = useCallback(
    (garmentId: string, variantKey: string, quantity: number) =>
      runAction(async () => {
        if (!isAdmin) throw new Error('Solo un admin può gestire il magazzino.');
        const garmentRef = doc(db, path('blankGarments'), garmentId);
        const nowIso = new Date().toISOString();
        await runTransaction(db, async (tx) => {
          const snap = await tx.get(garmentRef);
          if (!snap.exists()) throw new Error('Modello non trovato.');
          const g = snap.data() as BlankGarment;
          const variants = { ...g.variants };
          const delta = quantity - (variants[variantKey] || 0);
          variants[variantKey] = quantity;
          tx.update(garmentRef, { variants, quantity: g.quantity + delta, updatedAt: nowIso });
        });
      }),
    [runAction, isAdmin, path]
  );

  const transferBlankGarmentToProduct = useCallback(
    (input: { garmentId: string; variantKey: string; colore: string; taglia: string; productId: string; quantity: number }) =>
      runAction(async () => {
        if (!isAdmin) throw new Error('Solo un admin può trasferire dal magazzino.');
        if (!user) throw new Error('Devi accedere per trasferire dal magazzino.');
        if (input.quantity <= 0) throw new Error('La quantità deve essere maggiore di zero.');
        const garmentRef = doc(db, path('blankGarments'), input.garmentId);
        const productRef = doc(db, path('products'), input.productId);
        const movementRef = doc(collection(db, path('stockMovements')));
        const nowIso = new Date().toISOString();
        await runTransaction(db, async (tx) => {
          const garmentSnap = await tx.get(garmentRef);
          const productSnap = await tx.get(productRef);
          if (!garmentSnap.exists()) throw new Error('Modello non trovato.');
          if (!productSnap.exists()) throw new Error('Prodotto non trovato.');
          const g = garmentSnap.data() as BlankGarment;
          const p = productSnap.data() as Product;

          const available = g.variants[input.variantKey] || 0;
          if (available < input.quantity) throw new Error('Quantità non disponibile nel magazzino per questa variante.');

          const garmentVariants = { ...g.variants, [input.variantKey]: available - input.quantity };
          tx.update(garmentRef, { variants: garmentVariants, quantity: g.quantity - input.quantity, updatedAt: nowIso });

          const productColors = p.colors.includes(input.colore) ? p.colors : [...p.colors, input.colore];
          const productSizes = p.sizes.includes(input.taglia) ? p.sizes : sortSizes([...p.sizes, input.taglia]);
          const productVariants = { ...p.variants, [input.variantKey]: (p.variants[input.variantKey] || 0) + input.quantity };
          tx.update(productRef, {
            colors: productColors,
            sizes: productSizes,
            variants: productVariants,
            quantity: p.quantity + input.quantity,
            updatedAt: nowIso,
          });

          tx.set(movementRef, {
            productId: input.productId,
            productName: p.name,
            variantKey: input.variantKey,
            type: 'in',
            quantity: input.quantity,
            reason: `Da magazzino: ${g.modello}`,
            relatedSaleId: null,
            relatedGarmentId: input.garmentId,
            reversesMovementId: null,
            userId: user.uid,
            userName: user.displayName,
            createdAt: nowIso,
          });
        });
      }),
    [runAction, isAdmin, user, path]
  );

  const cancelBlankGarmentTransfer = useCallback(
    (movement: StockMovement) =>
      runAction(async () => {
        if (!isAdmin) throw new Error('Solo un admin può annullare un carico dal magazzino.');
        if (!user) throw new Error('Devi accedere per annullare un carico.');
        if (!movement.relatedGarmentId || !movement.variantKey) throw new Error('Questo movimento non è annullabile.');
        const productRef = doc(db, path('products'), movement.productId);
        const garmentRef = doc(db, path('blankGarments'), movement.relatedGarmentId);
        const newMovementRef = doc(collection(db, path('stockMovements')));
        const nowIso = new Date().toISOString();
        await runTransaction(db, async (tx) => {
          const productSnap = await tx.get(productRef);
          const garmentSnap = await tx.get(garmentRef);
          if (!productSnap.exists()) throw new Error('Prodotto non trovato.');
          const p = productSnap.data() as Product;
          const currentQty = p.variants[movement.variantKey as string] || 0;
          if (currentQty < movement.quantity) {
            throw new Error('Impossibile annullare: parte di questa quantità è già stata usata (vendita o altro movimento).');
          }
          const productVariants = { ...p.variants, [movement.variantKey as string]: currentQty - movement.quantity };
          tx.update(productRef, { variants: productVariants, quantity: p.quantity - movement.quantity, updatedAt: nowIso });

          if (garmentSnap.exists()) {
            const g = garmentSnap.data() as BlankGarment;
            const garmentVariants = {
              ...g.variants,
              [movement.variantKey as string]: (g.variants[movement.variantKey as string] || 0) + movement.quantity,
            };
            tx.update(garmentRef, { variants: garmentVariants, quantity: g.quantity + movement.quantity, updatedAt: nowIso });
          }

          tx.set(newMovementRef, {
            productId: movement.productId,
            productName: movement.productName,
            variantKey: movement.variantKey,
            type: 'out',
            quantity: movement.quantity,
            reason: garmentSnap.exists() ? 'Annullamento carico da magazzino' : 'Annullamento carico da magazzino (modello eliminato)',
            relatedSaleId: null,
            relatedGarmentId: movement.relatedGarmentId,
            reversesMovementId: movement.id,
            userId: user.uid,
            userName: user.displayName,
            createdAt: nowIso,
          });
        });
      }),
    [runAction, isAdmin, user, path]
  );

  const lowStockProducts = products.filter((p) => p.quantity <= p.minStockLevel);

  const goToEdit = (product: Product) => {
    setEditingProduct(product);
    setActiveView(ViewType.EDIT_PRODUCT);
  };

  const goToAdd = () => {
    setEditingProduct(null);
    setActiveView(ViewType.ADD_PRODUCT);
  };

  const goToQuickSell = (productId: string) => {
    setPendingSale({ productId, variantKey: null });
    setActiveView(ViewType.POS);
  };

  const renderView = () => {
    if (activeView === ViewType.SHOPS && owner) {
      return (
        <ShopsOverview
          shops={shops}
          users={users}
          newShopOpen={newShopOpen}
          onNewShopOpenChange={setNewShopOpen}
          onOpen={(id) => openShop(id)}
          onCreate={createShop}
          onSaveLogo={saveShopLogo}
        />
      );
    }
    if (activeView === ViewType.USERS) {
      return owner ? (
        <UsersSettings users={users} shops={shops} currentUserId={user?.uid || ''} onUpdate={updateUserAccess} />
      ) : null;
    }
    // Finché non arrivano i prodotti del negozio scelto non mostro pagine con dati vuoti o di un altro negozio.
    if (loadedShopId !== shopId || !currentShop) return <ReportsLoadingFallback label="Caricamento negozio..." />;
    switch (activeView) {
      case ViewType.SHOPS: // chi non è proprietario non ha la pagina dei negozi
      case ViewType.DASHBOARD:
        return (
          <Dashboard
            products={products}
            sales={sales}
            movements={movements}
            isAdmin={isAdmin}
            onResetMovements={resetMovementsHistory}
          />
        );
      case ViewType.INVENTORY:
        return (
          <InventoryTable
            products={products}
            sales={sales}
            isAdmin={isAdmin}
            canManageStock={canManageStock}
            shopId={shopId}
            onEdit={goToEdit}
            onDelete={deleteProduct}
            onAdd={goToAdd}
            onAdjustVariant={createMovement}
            onQuickSell={goToQuickSell}
          />
        );
      case ViewType.ADD_PRODUCT:
        return (
          <ProductForm
            products={products}
            blankGarments={blankGarments}
            onSave={saveProduct}
            onCancel={() => setActiveView(ViewType.INVENTORY)}
          />
        );
      case ViewType.EDIT_PRODUCT:
        return (
          <ProductForm
            product={editingProduct}
            products={products}
            blankGarments={blankGarments}
            onSave={saveProduct}
            onCancel={() => {
              setEditingProduct(null);
              setActiveView(ViewType.INVENTORY);
            }}
          />
        );
      case ViewType.BLANK_STOCK:
        return isAdmin ? (
          <BlankStockManager
            garments={blankGarments}
            products={products}
            onSave={saveBlankGarment}
            onDelete={deleteBlankGarment}
            onAdjustVariant={adjustBlankGarmentVariant}
            onTransfer={transferBlankGarmentToProduct}
          />
        ) : null;
      case ViewType.MOVEMENTS:
        return canManageStock ? (
          <div className="space-y-8">
            <StockMovementForm products={products} onSubmit={createMovement} />
            <StockMovementsLog movements={movements} isAdmin={isAdmin} onCancelTransfer={cancelBlankGarmentTransfer} />
          </div>
        ) : null;
      case ViewType.POS:
        return (
          <div className="space-y-8">
            <SaleForm
              products={products}
              onSell={sellProduct}
              initialProductId={pendingSale?.productId ?? null}
              initialVariantKey={pendingSale?.variantKey ?? null}
              scanNonce={pendingSale?.scanNonce}
            />
            <SalesLog
              sales={sales}
              isAdmin={isAdmin}
              onCancelSale={cancelSale}
              onEmitReceipt={retryReceipt}
              onMarkEmitted={markReceiptEmitted}
              receiptsEnabled={receiptsEnabled}
            />
          </div>
        );
      case ViewType.REPORTS:
        return (
          <Suspense fallback={<ReportsLoadingFallback />}>
            <ReportsExport
              products={products}
              sales={sales}
              blankGarments={blankGarments}
              isAdmin={isAdmin}
              shopId={shopId}
              shopName={shopName}
              shopLogo={currentShop?.logo}
            />
          </Suspense>
        );
      case ViewType.STATS:
        return isAdmin ? (
          <Suspense fallback={<ReportsLoadingFallback />}>
            <StatsView sales={sales} products={products} movements={movements} />
          </Suspense>
        ) : null;
      default:
        return null;
    }
  };

  if (!isFirebaseConfigured) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-night-950 px-4 transition-colors duration-200">
        <div className="max-w-md w-full bg-white dark:bg-night-900 border border-amber-200 dark:border-amber-900/50 rounded-3xl shadow-soft p-8 text-center">
          <div className="w-11 h-11 rounded-2xl bg-amber-50 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto mb-4 text-xl font-extrabold">
            !
          </div>
          <h1 className="text-lg font-extrabold text-slate-900 dark:text-white mb-2 tracking-tight">Configurazione Firebase mancante</h1>
          <p className="text-sm text-slate-500 dark:text-night-400 mb-4 leading-relaxed">
            Per usare l'app devi collegare un progetto Firebase: crea il file{' '}
            <code className="bg-slate-100 dark:bg-night-800 text-slate-700 dark:text-night-200 px-1.5 py-0.5 rounded-md text-xs font-semibold">
              .env
            </code>{' '}
            partendo da{' '}
            <code className="bg-slate-100 dark:bg-night-800 text-slate-700 dark:text-night-200 px-1.5 py-0.5 rounded-md text-xs font-semibold">
              .env.example
            </code>{' '}
            e compila le variabili{' '}
            <code className="bg-slate-100 dark:bg-night-800 text-slate-700 dark:text-night-200 px-1.5 py-0.5 rounded-md text-xs font-semibold">
              VITE_FIREBASE_*
            </code>{' '}
            con i dati del tuo progetto Firebase, poi riavvia il server.
          </p>
          <p className="text-xs text-slate-400 dark:text-night-500 font-medium">
            Consulta il README per la guida completa ai passi di configurazione.
          </p>
        </div>
      </div>
    );
  }

  if (user && !authLoading && !active) return <PendingScreen user={user} />;

  return (
    <Layout
      user={user}
      authLoading={authLoading}
      lowStockCount={lowStockProducts.length}
      activeView={activeView}
      shops={shops}
      shopId={shopId}
      owner={owner}
      pendingCount={users.filter((u) => userStatus(u) === 'pending').length}
      onSelectShop={(id) => openShop(id)}
      onNewShop={() => {
        setActiveView(ViewType.SHOPS);
        setNewShopOpen(true);
      }}
      onViewChange={(view) => {
        setEditingProduct(null);
        setActiveView(view);
      }}
    >
      {actionError && (
        <div className="mb-5 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-900/40 text-red-700 dark:text-red-400 text-sm font-semibold px-4 py-3 rounded-xl flex justify-between items-center shadow-softer">
          <span>{actionError}</span>
          <button
            onClick={() => setActionError(null)}
            className="font-bold ml-4 text-red-400 dark:text-red-500 hover:text-red-700 dark:hover:text-red-300 transition"
          >
            ×
          </button>
        </div>
      )}
      {/* La chiave azzera i campi compilati quando si cambia negozio */}
      <React.Fragment key={shopId}>{renderView()}</React.Fragment>
    </Layout>
  );
}
