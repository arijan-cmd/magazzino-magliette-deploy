import express from 'express';
import cors from 'cors';

const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT) : 3001;

const allowedOrigins = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.length === 0 || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error('Origine non consentita'));
      }
    },
  })
);
app.use(express.json());

app.get('/', (_req, res) => {
  res.status(200).json({ status: 'ok', service: 'magazzino-magliette-email-service', features: ['cart'] });
});

// Carrello della cassa: più capi venduti insieme, con un solo pagamento.
interface CartItem {
  name: string;
  sku: string;
  aliquotaIva?: string;
  variantKey: string | null;
  quantity: number;
  unitPrice: number;
}

const isCart = (items: unknown): items is CartItem[] =>
  Array.isArray(items) &&
  items.length > 0 &&
  items.length <= 100 &&
  items.every(
    (i) => i && Number.isInteger(i.quantity) && i.quantity > 0 && typeof i.unitPrice === 'number' && i.unitPrice >= 0
  );

// Importo in centesimi, per non avere errori di arrotondamento nella somma.
const grossCents = (items: { quantity: number; unitPrice: number }[]) =>
  items.reduce((sum, i) => sum + Math.round(i.unitPrice * 100) * i.quantity, 0);

const escapeHtml = (value: unknown) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function cartMail(items: CartItem[], sale: Record<string, unknown>): { subject: string; html: string } {
  const euro = (n: number) => `€${n.toFixed(2)}`;
  const shop = String(sale.shopName || 'Alvares Shop');
  const pieces = items.reduce((sum, i) => sum + i.quantity, 0);
  const total = Number(sale.totalPrice) || 0;
  const commission = Number(sale.commission) || 0;
  const date = new Date(String(sale.createdAt || new Date().toISOString())).toLocaleString('it-IT', { timeZone: 'Europe/Rome' });
  const rows = items
    .map(
      (i) => `<tr>
        <td style="padding:10px 0;border-bottom:1px solid #e2e8f0">
          <strong>${escapeHtml(i.name)}</strong><br>
          <span style="font-size:12px;color:#64748b">${escapeHtml(i.variantKey ? i.variantKey.replace('-', ' / ') : i.sku)}</span>
        </td>
        <td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;text-align:center">×${i.quantity}</td>
        <td style="padding:10px 0;border-bottom:1px solid #e2e8f0;text-align:right;white-space:nowrap">${euro(
          (Math.round(i.unitPrice * 100) * i.quantity) / 100
        )}</td>
      </tr>`
    )
    .join('');
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"></head>
    <body style="font-family:Arial,sans-serif;background:#f8fafc;color:#1e293b;padding:20px">
      <div style="max-width:600px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:28px">
        <h1 style="margin:0 0 4px;font-size:20px">Vendita in cassa · ${pieces} ${pieces === 1 ? 'capo' : 'capi'}</h1>
        <p style="margin:0 0 20px;font-size:13px;color:#64748b">${escapeHtml(shop)} · ${escapeHtml(date)} · ${escapeHtml(sale.userName)}</p>
        <table style="width:100%;border-collapse:collapse;font-size:14px">${rows}</table>
        ${commission > 0 ? `<p style="text-align:right;font-size:13px;color:#ef4444">Commissione - ${euro(commission)}</p>` : ''}
        <p style="text-align:right;font-size:22px;font-weight:bold;color:#059669;margin:16px 0 0">${euro(total)}</p>
        <p style="text-align:right;font-size:13px;color:#64748b;margin:4px 0 0">${sale.paymentMethod === 'contanti' ? 'Contanti' : 'Carta'}</p>
      </div>
    </body></html>`;
  return { subject: `Nuova vendita (${shop}): ${pieces} ${pieces === 1 ? 'capo' : 'capi'} - ${euro(total)}`, html };
}

// Solo chi ha fatto l'accesso all'app ed è stato approvato può inviare email ed emettere scontrini.
// Il token viene controllato da Firestore leggendo il profilo dell'utente: se non è valido la lettura fallisce.
const FIREBASE_PROJECT_ID = process.env.FIREBASE_PROJECT_ID || 'bachatashop-claude';

const requireActiveUser: express.RequestHandler = async (req, res, next) => {
  const deny = (status: number, message: string) => res.status(status).json({ success: false, message });
  const token = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(req.headers.authorization || '')?.[1];
  if (!token) return void deny(401, 'Accesso richiesto: ricarica la pagina e riprova.');

  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')) as { user_id?: unknown };
    const uid = payload.user_id;
    if (typeof uid !== 'string' || !/^[\w-]{1,128}$/.test(uid)) return void deny(401, 'Accesso non valido.');

    const profile = await fetch(
      `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents/users/${uid}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!profile.ok) return void deny(401, 'Accesso non valido o scaduto: ricarica la pagina e riprova.');

    const data = (await profile.json()) as { fields?: { status?: { stringValue?: string } } };
    if ((data.fields?.status?.stringValue ?? 'active') !== 'active') return void deny(403, 'Account non abilitato.');
    next();
  } catch (error) {
    console.error("[Accesso] Impossibile verificare l'utente:", error);
    deny(503, "Non riesco a verificare l'accesso. Riprova tra poco.");
  }
};

app.post('/api/send-sale-mail', requireActiveUser, async (req, res) => {
  const { product, sale, items } = req.body;
  const cart = isCart(items) ? items : null;

  if ((!product && !cart) || !sale) {
    return res.status(400).json({
      success: false,
      message: 'Parametri "product" e "sale" richiesti.',
    });
  }

  const resendApiKey = process.env.RESEND_API_KEY;
  const emailFrom = process.env.EMAIL_FROM || 'T-Shirt Shop <onboarding@resend.dev>';
  const emailTo = process.env.EMAIL_TO;

  console.log('[Email] Richiesta invio mail ricevuta per vendita di:', cart ? `carrello (${cart.length} righe)` : product.name);

  if (!resendApiKey || !emailTo) {
    console.warn('[Email] Credenziali non configurate. Salto invio email.');
    return res.status(200).json({
      success: false,
      code: 'EMAIL_NOT_CONFIGURED',
      message: 'Imposta RESEND_API_KEY e EMAIL_TO sul servizio Render.',
    });
  }

  // Invia con Resend il messaggio già composto.
  const send = async (subject: string, html: string) => {
    const resendResponse = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ from: emailFrom, to: [emailTo], subject, html }),
    });

    if (!resendResponse.ok) {
      const errText = await resendResponse.text();
      throw new Error(`Resend ha risposto ${resendResponse.status}: ${errText}`);
    }

    console.log('[Email] Email inviata correttamente a:', emailTo);
    return res.status(200).json({ success: true, message: 'Email inviata con successo.' });
  };

  try {
    if (cart) {
      const mail = cartMail(cart, sale);
      return await send(mail.subject, mail.html);
    }

    const paymentMethodText = sale.paymentMethod === 'contanti' ? '💵 Contanti' : '💳 Carta';
    const variantText = sale.variantKey ? String(sale.variantKey).replace('-', ' / ').toUpperCase() : 'Nessuna variante';
    const saleDate = sale.createdAt ? new Date(sale.createdAt) : new Date();
    const formattedDate = saleDate.toLocaleString('it-IT', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    const htmlContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Nuova Vendita Registrata</title>
        <style>
          body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; background-color: #f8fafc; color: #334155; margin: 0; padding: 20px; }
          .container { max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 20px; overflow: hidden; box-shadow: 0 10px 25px -5px rgba(0,0,0,0.1); border: 1px solid #e2e8f0; }
          .header { background-color: #0f172a; color: #ffffff; padding: 30px; text-align: center; }
          .header h1 { margin: 0; font-size: 24px; font-weight: 800; text-transform: uppercase; color: #38bdf8; }
          .header p { margin: 8px 0 0 0; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.1em; color: #94a3b8; }
          .content { padding: 30px; }
          .product-card { background-color: #f1f5f9; padding: 20px; border-radius: 16px; margin-bottom: 25px; border: 1px solid #e2e8f0; }
          .product-title { font-size: 18px; font-weight: 800; color: #1e293b; text-transform: uppercase; margin: 0 0 4px 0; }
          .product-sku { font-size: 11px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.05em; }
          .badges { margin-top: 12px; }
          .badge { display: inline-block; font-size: 10px; font-weight: 800; padding: 4px 10px; border-radius: 8px; text-transform: uppercase; margin-right: 6px; }
          .badge-variant { background-color: #e0f2fe; color: #0369a1; }
          .badge-qty { background-color: #f1f5f9; color: #475569; }
          .details-table { width: 100%; border-collapse: collapse; margin-bottom: 10px; }
          .details-table td { padding: 12px 0; font-size: 13px; }
          .label { font-weight: 700; color: #64748b; text-transform: uppercase; font-size: 11px; letter-spacing: 0.05em; }
          .value { font-weight: 800; color: #1e293b; text-align: right; }
          .total-row { border-top: 2px dashed #cbd5e1; border-bottom: 2px dashed #cbd5e1; }
          .total-value { font-size: 20px; font-weight: 900; color: #059669; }
          .footer { background-color: #f8fafc; padding: 20px; text-align: center; font-size: 11px; color: #94a3b8; border-top: 1px solid #e2e8f0; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <p>Nuova registrazione</p>
            <h1>Vendita effettuata</h1>
          </div>
          <div class="content">
            <div class="product-card">
              <h2 class="product-title">${product.name}</h2>
              <div class="product-sku">SKU: ${product.sku || 'N.D.'}</div>
              <div class="badges">
                <span class="badge badge-variant">${variantText}</span>
                <span class="badge badge-qty">Q.tà: ${sale.quantity}</span>
              </div>
            </div>
            <table class="details-table">
              <tr><td class="label">Prezzo unitario</td><td class="value">€${Number(sale.unitPrice).toFixed(2)}</td></tr>
              <tr><td class="label">Commissione</td><td class="value" style="color:#ef4444;">- €${Number(sale.commission || 0).toFixed(2)}</td></tr>
              <tr><td class="label">Metodo di pagamento</td><td class="value">${paymentMethodText}</td></tr>
              <tr class="total-row">
                <td class="label" style="padding:16px 0;font-size:13px;color:#059669;">Totale transazione</td>
                <td class="value total-value" style="padding:16px 0;">€${Number(sale.totalPrice).toFixed(2)}</td>
              </tr>
              <tr><td class="label" style="padding-top:20px;">Data e ora</td><td class="value" style="padding-top:20px;">${formattedDate}</td></tr>
              <tr><td class="label">Venditore</td><td class="value">${sale.userName || 'N.D.'}</td></tr>
              <tr><td class="label">Negozio</td><td class="value">${sale.shopName || 'Alvares Shop'}</td></tr>
            </table>
          </div>
          <div class="footer">Generato automaticamente da T-Shirt Shop</div>
        </div>
      </body>
      </html>
    `;

    return await send(
      `Nuova vendita (${sale.shopName || 'Alvares Shop'}): ${product.name} - €${Number(sale.totalPrice).toFixed(2)}`,
      htmlContent
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[Email] Errore nell'invio dell'email:", error);
    return res.status(500).json({ success: false, message: "Errore durante l'invio dell'email: " + message });
  }
});

// Protezione anti-doppione: per ogni vendita (saleId) si emette UNO solo scontrino.
// Se la stessa richiesta arriva di nuovo (doppio click, nuovo tentativo dopo un timeout del browser)
// si restituisce l'esito già ottenuto invece di emetterne un altro.
type ReceiptResult = { success: true; test: boolean; numeroDocumento?: string; scontrinoPdfUrl?: string };
const emittedBySale = new Map<string, ReceiptResult>();
const inFlightBySale = new Map<string, Promise<ReceiptResult>>();

app.post('/api/emit-receipt', requireActiveUser, async (req, res) => {
  const { product, sale, saleId, items } = req.body;
  // Il carrello della cassa manda "items"; la vendita singola manda "product".
  const cart = isCart(items) ? items : null;

  if ((!product && !cart) || !sale) {
    return res.status(400).json({
      success: false,
      message: 'Parametri "product" e "sale" richiesti.',
    });
  }

  if (typeof saleId === 'string' && saleId) {
    const done = emittedBySale.get(saleId);
    if (done) {
      console.log(`[Scontrino] Vendita ${saleId} già emessa (${done.numeroDocumento}): restituisco l'esito senza riemettere.`);
      return res.status(200).json({ ...done, duplicate: true });
    }
    const running = inFlightBySale.get(saleId);
    if (running) {
      console.log(`[Scontrino] Vendita ${saleId} già in emissione: attendo lo stesso esito.`);
      try {
        return res.status(200).json({ ...(await running), duplicate: true });
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : String(error);
        return res.status(500).json({ success: false, message: "Errore durante l'emissione dello scontrino: " + message });
      }
    }
  }

  const codiceLicenza = process.env.BILLY_CODICE_LICENZA;
  const aeUser = process.env.BILLY_AE_USER;
  const aePassword = process.env.BILLY_AE_PASSWORD;
  const aePin = process.env.BILLY_AE_PIN;
  // Di default si parte in modalità TEST (scontrino fac-simile, non trasmesso all'Agenzia delle Entrate).
  // Va impostato esplicitamente BILLY_TEST_MODE=false su Render per passare all'invio reale.
  const testMode = process.env.BILLY_TEST_MODE !== 'false';

  console.log(
    `[Scontrino] Richiesta emissione per vendita di: ${cart ? `carrello (${cart.length} righe)` : product.name} ${testMode ? '(TEST)' : '(REALE)'}`
  );

  if (!codiceLicenza || !aeUser || !aePassword || !aePin) {
    console.warn('[Scontrino] Credenziali Billy Connect non configurate. Salto emissione scontrino.');
    return res.status(200).json({
      success: false,
      code: 'BILLY_NOT_CONFIGURED',
      message: 'Imposta BILLY_CODICE_LICENZA, BILLY_AE_USER, BILLY_AE_PASSWORD, BILLY_AE_PIN sul servizio Render.',
    });
  }

  const emit = async (): Promise<ReceiptResult> => {
    // Una riga per capo venduto; la vendita singola è un carrello di una riga sola.
    const lines = cart ?? [
      { quantity: Number(sale.quantity) || 0, unitPrice: Number(sale.unitPrice) || 0, aliquotaIva: product.aliquotaIva },
    ];
    const totalGross = grossCents(lines) / 100;
    const descrizione = 'Merchandising';

    const payload = {
      auth: {
        command: 'invio',
        codiceLicenza,
        test: testMode,
      },
      utente: {
        ae_user: aeUser,
        ae_password: aePassword,
        ae_pin: aePin,
      },
      dati: {
        righe: lines.map((line) => ({
          quantita: String(line.quantity),
          descrizione,
          importoUnitario: line.unitPrice.toFixed(2),
          sconto: '0.00',
          aliquota: String(line.aliquotaIva || '22'),
          omaggio: false,
          idReparto: 0,
        })),
        pagamenti: [
          {
            // 1 = contanti, 2 = pagamento elettronico (vedi documentazione Billy Connect)
            pagamentoTipo: sale.paymentMethod === 'contanti' ? 1 : 2,
            pagamentoImporto: totalGross.toFixed(2),
          },
        ],
      },
    };

    const billyResponse = await fetch('https://www.scontrinosenzacassa.it/connect/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'param=' + encodeURIComponent(JSON.stringify(payload)),
    });

    const billyText = await billyResponse.text();
    let billyJson: { head?: { errore?: string }; scontrino?: { numeroDocumento?: string; scontrino_pdf_url?: string } };
    try {
      billyJson = JSON.parse(billyText);
    } catch {
      throw new Error(`Risposta non valida da Billy Connect: ${billyText.slice(0, 200)}`);
    }

    if (billyJson.head?.errore) {
      throw new Error(billyJson.head.errore);
    }

    console.log(
      `[Scontrino] Emesso correttamente: ${billyJson.scontrino?.numeroDocumento} ${testMode ? '(TEST)' : '(REALE)'}` +
        (saleId ? ` · vendita ${saleId}` : '')
    );
    return {
      success: true,
      test: testMode,
      numeroDocumento: billyJson.scontrino?.numeroDocumento,
      scontrinoPdfUrl: billyJson.scontrino?.scontrino_pdf_url,
    };
  };

  const key = typeof saleId === 'string' && saleId ? saleId : null;
  const promise = emit();
  if (key) inFlightBySale.set(key, promise);

  try {
    const result = await promise;
    if (key) emittedBySale.set(key, result);
    return res.status(200).json(result);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[Scontrino] Errore nell'emissione dello scontrino:", error);
    return res.status(500).json({ success: false, message: "Errore durante l'emissione dello scontrino: " + message });
  } finally {
    if (key) inFlightBySale.delete(key);
  }
});

app.listen(PORT, () => {
  console.log(`Email service in esecuzione sulla porta ${PORT}`);
});
