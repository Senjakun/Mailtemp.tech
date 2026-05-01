
const db = require('./databaseService');

async function ensureTables() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS support_tickets (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      user_id BIGINT UNSIGNED NOT NULL,
      subject VARCHAR(190) NOT NULL,
      status ENUM('open','pending','closed') NOT NULL DEFAULT 'open',
      priority ENUM('low','normal','high') NOT NULL DEFAULT 'normal',
      created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      CONSTRAINT fk_support_tickets_user
        FOREIGN KEY (user_id) REFERENCES users(id)
        ON DELETE CASCADE ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);

  await db.query(`
    CREATE TABLE IF NOT EXISTS support_ticket_messages (
      id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
      ticket_id BIGINT UNSIGNED NOT NULL,
      sender_type ENUM('user','admin') NOT NULL,
      sender_user_id BIGINT UNSIGNED NULL,
      message TEXT NOT NULL,
      created_at TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_support_ticket_messages_ticket
        FOREIGN KEY (ticket_id) REFERENCES support_tickets(id)
        ON DELETE CASCADE ON UPDATE CASCADE,
      CONSTRAINT fk_support_ticket_messages_user
        FOREIGN KEY (sender_user_id) REFERENCES users(id)
        ON DELETE SET NULL ON UPDATE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
  `);
}

async function listUserTickets(userId) {
  return db.query(`
    SELECT t.*,
      (SELECT created_at FROM support_ticket_messages m WHERE m.ticket_id = t.id ORDER BY m.id DESC LIMIT 1) AS last_message_at,
      (SELECT message FROM support_ticket_messages m WHERE m.ticket_id = t.id ORDER BY m.id ASC LIMIT 1) AS first_message,
      (SELECT COUNT(*) FROM support_ticket_messages m WHERE m.ticket_id = t.id) AS message_count
    FROM support_tickets t
    WHERE t.user_id = ?
    ORDER BY t.updated_at DESC, t.id DESC
  `, [userId]);
}

async function getUserTicket(ticketId, userId) {
  const ticket = await db.queryOne(`SELECT * FROM support_tickets WHERE id = ? AND user_id = ? LIMIT 1`, [ticketId, userId]);
  if (!ticket) return null;
  const messages = await db.query(`
    SELECT id, sender_type, sender_user_id, message, created_at
    FROM support_ticket_messages
    WHERE ticket_id = ?
    ORDER BY id ASC
  `, [ticketId]);
  return { ticket, messages };
}

async function listAdminTickets() {
  return db.query(`
    SELECT t.*, u.email AS user_email, u.full_name AS user_name,
      (SELECT created_at FROM support_ticket_messages m WHERE m.ticket_id = t.id ORDER BY m.id DESC LIMIT 1) AS last_message_at,
      (SELECT COUNT(*) FROM support_ticket_messages m WHERE m.ticket_id = t.id) AS message_count
    FROM support_tickets t
    JOIN users u ON u.id = t.user_id
    ORDER BY FIELD(t.status, 'open', 'pending', 'closed'), t.updated_at DESC, t.id DESC
  `);
}

async function getAdminTicket(ticketId) {
  const ticket = await db.queryOne(`
    SELECT t.*, u.email AS user_email, u.full_name AS user_name
    FROM support_tickets t
    JOIN users u ON u.id = t.user_id
    WHERE t.id = ?
    LIMIT 1
  `, [ticketId]);
  if (!ticket) return null;
  const messages = await db.query(`
    SELECT id, sender_type, sender_user_id, message, created_at
    FROM support_ticket_messages
    WHERE ticket_id = ?
    ORDER BY id ASC
  `, [ticketId]);
  return { ticket, messages };
}

function init(app, deps = {}) {
  const requireAuth = deps.requireAuth;
  const requireAdmin = deps.requireAdmin;
  ensureTables().then(() => console.log('✓ Support ticket service enabled')).catch((error) => {
    console.error('✗ Failed to initialize support ticket service:', error.message);
  });

  app.get('/api/tickets', requireAuth, async (req, res) => {
    try {
      const tickets = await listUserTickets(req.authUser.id);
      return res.json({ ok: true, tickets });
    } catch (error) {
      console.error('List tickets error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal mengambil tiket' });
    }
  });

  app.post('/api/tickets', requireAuth, async (req, res) => {
    try {
      const subject = String(req.body.subject || '').trim();
      const message = String(req.body.message || '').trim();
      const priority = String(req.body.priority || 'normal').trim().toLowerCase();
      if (!subject || !message) {
        return res.status(400).json({ ok: false, message: 'Subjek dan pesan wajib diisi' });
      }
      if (!new Set(['low','normal','high']).has(priority)) {
        return res.status(400).json({ ok: false, message: 'Priority tidak valid' });
      }
      const result = await db.query(
        'INSERT INTO support_tickets (user_id, subject, priority, status) VALUES (?, ?, ?, ?)',
        [req.authUser.id, subject, priority, 'open']
      );
      await db.query(
        'INSERT INTO support_ticket_messages (ticket_id, sender_type, sender_user_id, message) VALUES (?, ?, ?, ?)',
        [result.insertId, 'user', req.authUser.id, message]
      );
      const data = await getUserTicket(result.insertId, req.authUser.id);
      return res.status(201).json({ ok: true, message: 'Tiket berhasil dibuat', ...data });
    } catch (error) {
      console.error('Create ticket error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal membuat tiket' });
    }
  });

  app.get('/api/tickets/:id', requireAuth, async (req, res) => {
    try {
      const ticketId = parseInt(req.params.id, 10);
      const data = await getUserTicket(ticketId, req.authUser.id);
      if (!data) return res.status(404).json({ ok: false, message: 'Tiket tidak ditemukan' });
      return res.json({ ok: true, ...data });
    } catch (error) {
      console.error('Get ticket error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal mengambil tiket' });
    }
  });

  app.post('/api/tickets/:id/replies', requireAuth, async (req, res) => {
    try {
      const ticketId = parseInt(req.params.id, 10);
      const message = String(req.body.message || '').trim();
      if (!message) return res.status(400).json({ ok: false, message: 'Pesan wajib diisi' });
      const existing = await db.queryOne('SELECT id FROM support_tickets WHERE id = ? AND user_id = ? LIMIT 1', [ticketId, req.authUser.id]);
      if (!existing) return res.status(404).json({ ok: false, message: 'Tiket tidak ditemukan' });
      await db.query('INSERT INTO support_ticket_messages (ticket_id, sender_type, sender_user_id, message) VALUES (?, ?, ?, ?)', [ticketId, 'user', req.authUser.id, message]);
      await db.query("UPDATE support_tickets SET status = 'open', updated_at = CURRENT_TIMESTAMP WHERE id = ?", [ticketId]);
      const data = await getUserTicket(ticketId, req.authUser.id);
      return res.json({ ok: true, message: 'Balasan terkirim', ...data });
    } catch (error) {
      console.error('Reply ticket error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal mengirim balasan' });
    }
  });

  app.get('/api/admin/tickets', requireAdmin, async (_req, res) => {
    try {
      const tickets = await listAdminTickets();
      return res.json({ ok: true, tickets });
    } catch (error) {
      console.error('Admin list tickets error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal mengambil daftar tiket' });
    }
  });

  app.get('/api/admin/tickets/:id', requireAdmin, async (req, res) => {
    try {
      const ticketId = parseInt(req.params.id, 10);
      const data = await getAdminTicket(ticketId);
      if (!data) return res.status(404).json({ ok: false, message: 'Tiket tidak ditemukan' });
      return res.json({ ok: true, ...data });
    } catch (error) {
      console.error('Admin get ticket error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal mengambil tiket' });
    }
  });

  app.post('/api/admin/tickets/:id/replies', requireAdmin, async (req, res) => {
    try {
      const ticketId = parseInt(req.params.id, 10);
      const message = String(req.body.message || '').trim();
      if (!message) return res.status(400).json({ ok: false, message: 'Pesan wajib diisi' });
      const existing = await db.queryOne('SELECT id FROM support_tickets WHERE id = ? LIMIT 1', [ticketId]);
      if (!existing) return res.status(404).json({ ok: false, message: 'Tiket tidak ditemukan' });
      await db.query('INSERT INTO support_ticket_messages (ticket_id, sender_type, sender_user_id, message) VALUES (?, ?, NULL, ?)', [ticketId, 'admin', message]);
      await db.query("UPDATE support_tickets SET status = 'pending', updated_at = CURRENT_TIMESTAMP WHERE id = ?", [ticketId]);
      const data = await getAdminTicket(ticketId);
      return res.json({ ok: true, message: 'Balasan admin terkirim', ...data });
    } catch (error) {
      console.error('Admin reply ticket error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal mengirim balasan admin' });
    }
  });

  app.post('/api/admin/tickets/:id/status', requireAdmin, async (req, res) => {
    try {
      const ticketId = parseInt(req.params.id, 10);
      const status = String(req.body.status || '').trim().toLowerCase();
      if (!new Set(['open','pending','closed']).has(status)) {
        return res.status(400).json({ ok: false, message: 'Status tiket tidak valid' });
      }
      const result = await db.query('UPDATE support_tickets SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?', [status, ticketId]);
      if (!result.affectedRows) return res.status(404).json({ ok: false, message: 'Tiket tidak ditemukan' });
      return res.json({ ok: true, message: 'Status tiket diperbarui' });
    } catch (error) {
      console.error('Admin update ticket status error:', error);
      return res.status(500).json({ ok: false, message: 'Gagal mengubah status tiket' });
    }
  });
}

module.exports = { init };
