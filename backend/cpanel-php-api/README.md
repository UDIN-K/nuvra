# cPanel PHP 8 + MySQL API (Tanpa SSH)

Backend ringan berbasis **PHP 8+ PDO + MySQL** untuk cPanel shared hosting tanpa terminal/SSH. Folder ini menangani:
- Registrasi, login, logout, edit profil, dan ganti password (`users`, `user_sessions`)
- Sinkronisasi riwayat chat, custom prompt, dan custom `SKILL.md` (`workspace_states`)
- Upload & unduh file lampiran user ke disk cPanel (`user_uploads` + folder `uploads/`)

## Langkah Deploy di cPanel (Lewat File Manager & phpMyAdmin)

1. **Buat Database MySQL**:
   - Buka **MySQL® Database Wizard** di cPanel → buat database, user, dan password, lalu beri hak **ALL PRIVILEGES**.
   - Buka **phpMyAdmin**, pilih database baru tersebut, lalu tab **Import** → pilih file `schema.sql`.
2. **Buat Subdomain API (disarankan)**:
   - Di menu **Domains** cPanel, buat subdomain `api.domainkamu.com` dengan Document Root diarahkan ke folder di luar `public_html` (misal `/home/username/nuvra-api`).
   - Pastikan AutoSSL / Free SSL aktif pada `api.domainkamu.com`.
3. **Upload File Backend**:
   - Upload seluruh isi folder `backend/cpanel-php-api/` ke `/home/username/nuvra-api`.
   - Salin `config.example.php` menjadi `config.php` lewat **File Manager**, lalu isi `db_name`, `db_user`, `db_pass`, dan `allowed_origins` (`['https://domainkamu.com']`).
   - Pastikan PHP versi **8.1+** aktif dengan ekstensi `pdo_mysql`, `fileinfo`, dan `mbstring`.
4. **Batas Upload 100 MB**:
   - Folder ini sudah menyertakan `.user.ini` (`upload_max_filesize = 100M`, `post_max_size = 105M`, `max_execution_time = 300`, `memory_limit = 256M`) serta `uploads/.htaccess` untuk memblokir akses langsung.
   - Jika sudah pernah deploy sebelumnya, ubah `upload_max_bytes` di `config.php` menjadi `104857600` (100 MB).
   - Jika hosting mengabaikan `.user.ini` (muncul error 413), buka **MultiPHP INI Editor** di cPanel untuk subdomain API dan atur `upload_max_filesize = 100M` serta `post_max_size = 105M`.
5. **Cek Koneksi**:
   - Buka `https://api.domainkamu.com/health` di browser — jika sukses akan tampil `{"ok":true,"service":"nuvra-cpanel-php-api","uploadMaxBytes":104857600}`.
   - Masukkan `https://api.domainkamu.com` di menu **Account → cPanel Sync** pada aplikasi React (atau isi di `VITE_CPANEL_API_URL` sebelum `npm run build`).
