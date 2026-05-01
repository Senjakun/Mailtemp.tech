const axios = require('axios');
const path = require('path');
const db = require('./databaseService');

let cachedEcosystemEnv = null;

function readEcosystemEnv() {
  if (cachedEcosystemEnv) return cachedEcosystemEnv;
  cachedEcosystemEnv = {};
  try {
    const ecosystemPath = path.join(process.cwd(), 'ecosystem.config.js');
    delete require.cache[require.resolve(ecosystemPath)];
    const ecosystem = require(ecosystemPath);
    const apps = Array.isArray(ecosystem && ecosystem.apps) ? ecosystem.apps : [];
    const appConfig = apps.find((app) => app && app.name === 'portal-and-email') || apps[0] || {};
    cachedEcosystemEnv = Object.assign({}, appConfig.env || {}, appConfig.env_production || {});
  } catch (error) {
    cachedEcosystemEnv = {};
  }
  return cachedEcosystemEnv;
}

function envValue(...names) {
  const ecosystemEnv = readEcosystemEnv();
  for (const name of names) {
    const liveValue = process.env[name];
    if (liveValue != null && String(liveValue).trim()) return String(liveValue).trim();
    const fileValue = ecosystemEnv[name];
    if (fileValue != null && String(fileValue).trim()) return String(fileValue).trim();
  }
  return '';
}

function paypalMode() {
  return String(envValue('PAYPAL_MODE') || 'sandbox').trim().toLowerCase() === 'live' ? 'live' : 'sandbox';
}

function paypalBaseUrl() {
  return paypalMode() === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com';
}

function paypalClientId() {
  return envValue('PAYPAL_CLIENT_ID');
}

function paypalClientSecret() {
  return envValue('PAYPAL_CLIENT_SECRET');
}

function paypalWebhookId() {
  return envValue('PAYPAL_WEBHOOK_ID');
}

function minUsd() {
  const value = Number(envValue('PAYPAL_MIN_USD', 'PAYPAL_DEPOSIT_MIN_USD') || 5);
  return Number.isFinite(value) && value > 0 ? value : 5;
}

function usdToIdrRate() {
  const value = Number(envValue('PAYPAL_USD_TO_IDR_RATE') || 16000);
  return Number.isFinite(value) && value > 0 ? value : 16000;
}

function paypalConfigured() {
  return Boolean(paypalClientId() && paypalClientSecret());
}

function moneyUsd(value) {
  return (Math.round(Number(value || 0) * 100) / 100).toFixed(2);
}

function normalizeAmountUsd(value) {
  return Math.round(Number(value || 0) * 100) / 100;
}

function getSiteOrigin(req) {
  const configured = String(process.env.PUBLIC_SITE_URL || process.env.SITE_URL || process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0].trim() || 'https';
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'mailtemp.tech').split(',')[0].trim() || 'mailtemp.tech';
  return `${proto}://${host}`.replace(/\/+$/, '');
}

async function ensurePaypalSchema() {
  try {
    await db.query(`CREATE TABLE IF NOT EXISTS manual_payment_requests (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      user_id BIGINT UNSIGNED NOT NULL,
      amount DECIMAL(12,2) NOT NULL,
      credit_amount DECIMAL(12,2) NULL,
      currency VARCHAR(10) NOT NULL DEFAULT 'IDR',
      method VARCHAR(60) NOT NULL DEFAULT 'manual',
      method_id BIGINT UNSIGNED NULL,
      reference VARCHAR(190) NULL,
      note TEXT NULL,
      status ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
      purpose VARCHAR(40) NOT NULL DEFAULT 'balance',
      package_code VARCHAR(60) NULL,
      duration_months INT NULL,
      admin_note TEXT NULL,
      approved_at TIMESTAMP NULL,
      approved_by VARCHAR(190) NULL,
      paypal_order_id VARCHAR(90) NULL,
      paypal_capture_id VARCHAR(140) NULL,
      paypal_status VARCHAR(60) NULL,
      payer_email VARCHAR(190) NULL,
      paypal_payload MEDIUMTEXT NULL,
      created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_manual_payment_user (user_id),
      INDEX idx_manual_payment_status (status),
      INDEX idx_paypal_order_id (paypal_order_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`);
  } catch (error) {
    console.warn('PayPal payment table setup skipped:', error.message);
  }

  const alters = [
    "ALTER TABLE manual_payment_requests ADD COLUMN credit_amount DECIMAL(12,2) NULL",
    "ALTER TABLE manual_payment_requests ADD COLUMN paypal_order_id VARCHAR(90) NULL",
    "ALTER TABLE manual_payment_requests ADD COLUMN paypal_capture_id VARCHAR(140) NULL",
    "ALTER TABLE manual_payment_requests ADD COLUMN paypal_status VARCHAR(60) NULL",
    "ALTER TABLE manual_payment_requests ADD COLUMN payer_email VARCHAR(190) NULL",
    "ALTER TABLE manual_payment_requests ADD COLUMN paypal_payload MEDIUMTEXT NULL"
  ];
  for (const sql of alters) {
    try { await db.query(sql); } catch (error) { if (error && error.code !== 'ER_DUP_FIELDNAME') console.warn('PayPal alter skipped:', error.message); }
  }
  try { await db.query('CREATE INDEX idx_paypal_order_id ON manual_payment_requests (paypal_order_id)'); } catch (error) {}

  try {
    await db.query(`CREATE TABLE IF NOT EXISTS user_balance_logs (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      user_id BIGINT UNSIGNED NOT NULL,
      amount DECIMAL(12,2) NOT NULL,
      currency VARCHAR(10) NOT NULL DEFAULT 'IDR',
      type VARCHAR(40) NOT NULL,
      source VARCHAR(80) NULL,
      reference_id BIGINT UNSIGNED NULL,
      note TEXT NULL,
      created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_balance_log_user (user_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`);
  } catch (error) {
    console.warn('PayPal balance log setup skipped:', error.message);
  }
}

async function paypalAccessToken() {
  const clientId = paypalClientId();
  const secret = paypalClientSecret();
  if (!clientId || !secret) {
    throw new Error('Credential PayPal belum diisi di server. Isi PAYPAL_CLIENT_ID dan PAYPAL_CLIENT_SECRET.');
  }
  const url = `${paypalBaseUrl()}/v1/oauth2/token`;
  const response = await axios.post(url, 'grant_type=client_credentials', {
    auth: { username: clientId, password: secret },
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    timeout: 20000
  });
  if (!response.data || !response.data.access_token) throw new Error('Gagal mengambil access token PayPal.');
  return response.data.access_token;
}

async function paypalRequest(method, path, body) {
  const token = await paypalAccessToken();
  const response = await axios({
    method,
    url: `${paypalBaseUrl()}${path}`,
    data: body,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json'
    },
    timeout: 30000
  });
  return response.data;
}

async function createOrder({ req, requestId, amountUsd, creditAmount }) {
  const origin = getSiteOrigin(req);
  const invoiceId = `MTD-${requestId}-${Date.now()}`.slice(0, 127);
  const amountString = moneyUsd(amountUsd);
  return paypalRequest('post', '/v2/checkout/orders', {
    intent: 'CAPTURE',
    purchase_units: [
      {
        reference_id: `deposit-${requestId}`,
        custom_id: String(requestId),
        invoice_id: invoiceId,
        description: `Mailtemp deposit $${amountString} = Rp${Number(creditAmount).toLocaleString('id-ID')}`,
        amount: {
          currency_code: 'USD',
          value: amountString
        }
      }
    ],
    application_context: {
      brand_name: 'Mailtemp',
      landing_page: 'LOGIN',
      user_action: 'PAY_NOW',
      shipping_preference: 'NO_SHIPPING',
      return_url: `${origin}/api/paypal/return?deposit=${encodeURIComponent(requestId)}`,
      cancel_url: `${origin}/api/paypal/cancel?deposit=${encodeURIComponent(requestId)}`
    }
  });
}

function approvalUrl(order) {
  const links = Array.isArray(order && order.links) ? order.links : [];
  const link = links.find((item) => String(item.rel || '').toLowerCase() === 'approve') || links.find((item) => String(item.rel || '').toLowerCase() === 'payer-action');
  return link && link.href ? link.href : '';
}

async function createDepositOrder(req, res) {
  try {
    await ensurePaypalSchema();
    const amountUsd = normalizeAmountUsd(req.body.amount || req.body.amount_usd || req.body.amountUsd);
    const minimum = minUsd();
    if (!Number.isFinite(amountUsd) || amountUsd < minimum) {
      return res.status(400).json({ ok: false, message: `Minimal deposit PayPal adalah $${minimum}.` });
    }
    if (!req.authUser || !req.authUser.id) {
      return res.status(401).json({ ok: false, message: 'Login dulu untuk deposit PayPal.' });
    }
    const rate = usdToIdrRate();
    const creditAmount = Math.round(amountUsd * rate);
    const noteRaw = String(req.body.note || '').trim().slice(0, 1000);
    const note = [noteRaw, `PayPal auto checkout`, `Rate: 1 USD = ${rate} IDR`].filter(Boolean).join('\n');
    const result = await db.query(`INSERT INTO manual_payment_requests
      (user_id, amount, credit_amount, currency, method, reference, note, status, purpose, package_code, duration_months, paypal_status)
      VALUES (?, ?, ?, 'USD', 'paypal_auto', ?, ?, 'pending', 'balance', NULL, NULL, 'created')`,
      [req.authUser.id, amountUsd, creditAmount, `paypal-${Date.now()}`, note]);
    const requestId = result.insertId;
    const order = await createOrder({ req, requestId, amountUsd, creditAmount });
    const approve = approvalUrl(order);
    if (!order || !order.id || !approve) throw new Error('PayPal tidak mengirim approval URL.');
    await db.query('UPDATE manual_payment_requests SET reference = ?, paypal_order_id = ?, paypal_status = ?, paypal_payload = ? WHERE id = ?',
      [order.id, order.id, order.status || 'CREATED', JSON.stringify(order).slice(0, 1024 * 1024), requestId]);
    return res.status(201).json({
      ok: true,
      message: `Lanjutkan pembayaran PayPal $${moneyUsd(amountUsd)}. Setelah sukses, saldo Rp${creditAmount.toLocaleString('id-ID')} masuk otomatis.`,
      request_id: requestId,
      paypal_order_id: order.id,
      approve_url: approve,
      redirect_url: approve,
      credit_amount: creditAmount,
      currency: 'USD'
    });
  } catch (error) {
    console.error('Create PayPal order error:', error.response && error.response.data ? error.response.data : error.message);
    return res.status(500).json({ ok: false, message: error.message || 'Gagal membuat order PayPal.' });
  }
}

function extractCaptureInfo(captureResult) {
  const purchaseUnit = captureResult && Array.isArray(captureResult.purchase_units) ? captureResult.purchase_units[0] : null;
  const captures = purchaseUnit && purchaseUnit.payments && Array.isArray(purchaseUnit.payments.captures) ? purchaseUnit.payments.captures : [];
  const capture = captures[0] || null;
  return {
    captureId: capture && capture.id ? capture.id : null,
    captureStatus: capture && capture.status ? capture.status : (captureResult && captureResult.status ? captureResult.status : null),
    payerEmail: captureResult && captureResult.payer && captureResult.payer.email_address ? captureResult.payer.email_address : null
  };
}

async function creditDepositByOrderId(orderId, details = {}) {
  if (!orderId) throw new Error('Order ID PayPal kosong.');
  await ensurePaypalSchema();
  const conn = await db.getPool().getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.execute('SELECT * FROM manual_payment_requests WHERE paypal_order_id = ? LIMIT 1 FOR UPDATE', [orderId]);
    const request = rows[0];
    if (!request) {
      await conn.rollback();
      return { ok: false, message: 'Deposit PayPal tidak ditemukan.', order_id: orderId };
    }
    if (request.status === 'approved') {
      await conn.commit();
      return { ok: true, already_processed: true, request_id: request.id, credit_amount: Number(request.credit_amount || 0) };
    }
    if (request.status === 'rejected') {
      await conn.rollback();
      return { ok: false, message: 'Deposit PayPal sudah dibatalkan/rejected.', request_id: request.id };
    }
    const creditAmount = Math.round(Number(request.credit_amount || (Number(request.amount || 0) * usdToIdrRate())));
    const captureId = details.captureId || request.paypal_capture_id || null;
    const payerEmail = details.payerEmail || request.payer_email || null;
    const paypalStatus = details.status || details.captureStatus || 'COMPLETED';
    const payload = details.payload ? JSON.stringify(details.payload).slice(0, 1024 * 1024) : request.paypal_payload;
    await conn.execute('UPDATE users SET balance_amount = COALESCE(balance_amount, 0) + ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [creditAmount, request.user_id]);
    await conn.execute(`INSERT INTO user_balance_logs (user_id, amount, currency, type, source, reference_id, note)
      VALUES (?, ?, 'IDR', 'deposit', 'paypal_auto', ?, ?)`,
      [request.user_id, creditAmount, request.id, `PayPal order ${orderId}${captureId ? ` / capture ${captureId}` : ''}`]);
    await conn.execute(`UPDATE manual_payment_requests
      SET status = 'approved', paypal_capture_id = ?, paypal_status = ?, payer_email = ?, paypal_payload = ?, approved_at = CURRENT_TIMESTAMP, approved_by = 'paypal', admin_note = ?
      WHERE id = ?`,
      [captureId, paypalStatus, payerEmail, payload, `Auto approved by PayPal. Saldo masuk Rp${creditAmount.toLocaleString('id-ID')}.`, request.id]);
    await conn.commit();
    return { ok: true, request_id: request.id, user_id: request.user_id, credit_amount: creditAmount };
  } catch (error) {
    try { await conn.rollback(); } catch (rollbackError) {}
    throw error;
  } finally {
    conn.release();
  }
}

async function captureOrder(orderId) {
  const result = await paypalRequest('post', `/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`, {});
  const info = extractCaptureInfo(result);
  if (String(result.status || '').toUpperCase() !== 'COMPLETED' && String(info.captureStatus || '').toUpperCase() !== 'COMPLETED') {
    await db.query('UPDATE manual_payment_requests SET paypal_status = ?, paypal_payload = ? WHERE paypal_order_id = ?',
      [result.status || info.captureStatus || 'CAPTURED_NOT_COMPLETED', JSON.stringify(result).slice(0, 1024 * 1024), orderId]);
    throw new Error(`Pembayaran PayPal belum completed. Status: ${result.status || info.captureStatus || '-'}`);
  }
  return creditDepositByOrderId(orderId, { captureId: info.captureId, captureStatus: info.captureStatus, payerEmail: info.payerEmail, payload: result });
}

async function handleReturn(req, res) {
  try {
    const orderId = String(req.query.token || req.query.order_id || '').trim();
    if (!orderId) return res.redirect('/app/deposit?paypal=missing');
    await captureOrder(orderId);
    return res.redirect('/app/deposit?paypal=success');
  } catch (error) {
    console.error('PayPal return capture error:', error.response && error.response.data ? error.response.data : error.message);
    return res.redirect('/app/deposit?paypal=failed');
  }
}

async function handleCancel(req, res) {
  try {
    const requestId = parseInt(req.query.deposit || 0, 10) || null;
    const orderId = String(req.query.token || req.query.order_id || '').trim();
    if (requestId) {
      await db.query("UPDATE manual_payment_requests SET status = 'rejected', paypal_status = 'cancelled', admin_note = 'User cancelled PayPal checkout.' WHERE id = ? AND status = 'pending'", [requestId]);
    } else if (orderId) {
      await db.query("UPDATE manual_payment_requests SET status = 'rejected', paypal_status = 'cancelled', admin_note = 'User cancelled PayPal checkout.' WHERE paypal_order_id = ? AND status = 'pending'", [orderId]);
    }
  } catch (error) {
    console.warn('PayPal cancel update failed:', error.message);
  }
  return res.redirect('/app/deposit?paypal=cancelled');
}

function orderIdFromWebhook(event) {
  const type = String(event && event.event_type || '').toUpperCase();
  const resource = event && event.resource ? event.resource : {};
  if (type === 'CHECKOUT.ORDER.APPROVED') return resource.id || '';
  if (resource.supplementary_data && resource.supplementary_data.related_ids && resource.supplementary_data.related_ids.order_id) return resource.supplementary_data.related_ids.order_id;
  if (resource.order_id) return resource.order_id;
  if (resource.links && Array.isArray(resource.links)) {
    const up = resource.links.find((link) => String(link.rel || '').toLowerCase() === 'up');
    if (up && up.href) return String(up.href).split('/').pop();
  }
  return '';
}

async function verifyWebhook(req) {
  const webhookId = paypalWebhookId();
  if (!webhookId) return false;
  const headers = req.headers || {};
  const body = {
    auth_algo: headers['paypal-auth-algo'],
    cert_url: headers['paypal-cert-url'],
    transmission_id: headers['paypal-transmission-id'],
    transmission_sig: headers['paypal-transmission-sig'],
    transmission_time: headers['paypal-transmission-time'],
    webhook_id: webhookId,
    webhook_event: req.body
  };
  const result = await paypalRequest('post', '/v1/notifications/verify-webhook-signature', body);
  return String(result && result.verification_status || '').toUpperCase() === 'SUCCESS';
}

async function handleWebhook(req, res) {
  try {
    const verified = await verifyWebhook(req);
    if (!verified) return res.status(400).json({ ok: false, message: 'Webhook PayPal gagal diverifikasi.' });
    const event = req.body || {};
    const type = String(event.event_type || '').toUpperCase();
    const orderId = orderIdFromWebhook(event);
    if (type === 'CHECKOUT.ORDER.APPROVED' && orderId) {
      try { await captureOrder(orderId); } catch (error) { console.warn('PayPal approved webhook capture skipped:', error.message); }
    }
    if (type === 'PAYMENT.CAPTURE.COMPLETED' && orderId) {
      const resource = event.resource || {};
      await creditDepositByOrderId(orderId, { captureId: resource.id || null, captureStatus: resource.status || 'COMPLETED', payerEmail: resource.payer && resource.payer.email_address ? resource.payer.email_address : null, payload: event });
    }
    if ((type === 'PAYMENT.CAPTURE.DENIED' || type === 'PAYMENT.CAPTURE.DECLINED') && orderId) {
      await db.query("UPDATE manual_payment_requests SET status = 'rejected', paypal_status = ?, paypal_payload = ?, admin_note = 'PayPal denied/declined the capture.' WHERE paypal_order_id = ? AND status = 'pending'", [type, JSON.stringify(event).slice(0, 1024 * 1024), orderId]);
    }
    if (type === 'PAYMENT.CAPTURE.REFUNDED' && orderId) {
      await db.query("UPDATE manual_payment_requests SET paypal_status = ?, paypal_payload = ?, admin_note = CONCAT(COALESCE(admin_note, ''), '\nPayPal refund webhook received. Review user balance manually.') WHERE paypal_order_id = ?", [type, JSON.stringify(event).slice(0, 1024 * 1024), orderId]);
    }
    return res.json({ ok: true });
  } catch (error) {
    console.error('PayPal webhook error:', error.response && error.response.data ? error.response.data : error.message);
    return res.status(500).json({ ok: false, message: 'Gagal memproses webhook PayPal.' });
  }
}

function init(app, options = {}) {
  ensurePaypalSchema().catch((error) => console.error('PayPal schema setup failed:', error.message));
  const requireAuth = options.requireAuth;
  app.get('/api/paypal/status', (req, res) => {
    return res.json({
      ok: true,
      configured: paypalConfigured(),
      mode: paypalMode(),
      min_usd: minUsd(),
      usd_to_idr_rate: usdToIdrRate()
    });
  });
  if (requireAuth) {
    app.post('/api/paypal/deposit/create', requireAuth, createDepositOrder);
    app.post('/api/paypal/create-order', requireAuth, createDepositOrder);
    app.post('/api/paypal/capture-order', requireAuth, async (req, res) => {
      try {
        const orderId = String(req.body.order_id || req.body.orderID || req.body.paypal_order_id || req.query.token || '').trim();
        if (!orderId) return res.status(400).json({ ok: false, message: 'Order ID PayPal wajib diisi.' });
        const result = await captureOrder(orderId);
        return res.json({ ok: true, message: `Deposit PayPal berhasil. Saldo Rp${Number(result.credit_amount || 0).toLocaleString('id-ID')} masuk otomatis.`, result });
      } catch (error) {
        console.error('PayPal capture-order error:', error.response && error.response.data ? error.response.data : error.message);
        return res.status(500).json({ ok: false, message: error.message || 'Gagal capture order PayPal.' });
      }
    });
  }
  app.get('/api/paypal/return', handleReturn);
  app.get('/api/paypal/cancel', handleCancel);
  app.post('/api/paypal/webhook', handleWebhook);
}

module.exports = {
  init,
  createDepositOrder,
  captureOrder,
  creditDepositByOrderId,
  ensurePaypalSchema,
  paypalConfigured
};
