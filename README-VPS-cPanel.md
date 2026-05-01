# Deploy cepat: VPS atau cPanel

## Pilihan tercepat
Paling cepat dan paling cocok untuk project ini adalah **VPS Linux**.

Kenapa:
- App ini adalah **Node.js + Express**.
- UI web jalan di port **3005**.
- Fitur temporary email membuka **SMTP listener** sendiri di port **25**.
- Pola seperti ini normal di VPS, tapi sering dibatasi di shared hosting/cPanel.

## Opsi 1 — VPS Linux (disarankan)
Cocok jika semua fitur ingin tetap hidup, termasuk temporary email.

### Langkah ringkas
1. Upload semua file project ke VPS.
2. Arahkan domain/subdomain ke VPS.
3. Jalankan:
   ```bash
   cd /var/www/portal-and-email
   sudo bash deploy/install-vps.sh portal.domainkamu.com
   ```
4. App akan berjalan via Nginx + PM2.

### Yang dipakai
- Node.js 20
- Nginx reverse proxy
- PM2 process manager
- Port publik: 80/443
- SMTP listener: 25

## Opsi 2 — cPanel
Bisa **hanya kalau** hosting cPanel mendukung **Node.js app**.

Namun ada catatan penting:
- Banyak cPanel/shared hosting **tidak mengizinkan** app listen di port 25.
- Jadi fitur **Temporary Mail** kemungkinan tidak akan bekerja penuh.
- Fitur lain seperti portal, address generator, TOTP, password generator biasanya masih bisa jalan.

### Kalau tetap mau via cPanel
- Buat Node.js app di menu **Setup Node.js App**.
- Set startup file ke `portal.js`.
- Set environment variable:
  - `PORT` = port dari cPanel/passenger
  - `SMTP_PORT` = jangan 25 jika provider melarang, atau nonaktifkan fitur email
- Untuk mode tanpa email, ubah di `config.js`:
  - `features.email = false`

## Kesimpulan
- **Butuh instan + semua fitur hidup** -> pakai **VPS**.
- **Butuh cepat di cPanel** -> bisa, tapi paling aman **tanpa fitur email listener**.
