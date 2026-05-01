const mysql = require('mysql2/promise');
const config = require('../config');

let pool = null;

function getDbConfig() {
  const db = config.database || {};
  return {
    host: db.host || '127.0.0.1',
    port: db.port || 3306,
    user: db.user || 'mailtemp_user',
    password: db.password || '',
    database: db.name || db.database || 'mailtemp_app',
    waitForConnections: true,
    connectionLimit: db.poolLimit || 5,
    queueLimit: 0,
    charset: 'utf8mb4'
  };
}

async function init() {
  if (!pool) {
    pool = mysql.createPool(getDbConfig());
  }
  const conn = await pool.getConnection();
  try {
    await conn.ping();
  } finally {
    conn.release();
  }
  return pool;
}

function getPool() {
  if (!pool) {
    pool = mysql.createPool(getDbConfig());
  }
  return pool;
}

async function query(sql, params = []) {
  const [rows] = await getPool().execute(sql, params);
  return rows;
}

async function queryOne(sql, params = []) {
  const rows = await query(sql, params);
  return rows[0] || null;
}

module.exports = {
  init,
  getPool,
  query,
  queryOne
};
