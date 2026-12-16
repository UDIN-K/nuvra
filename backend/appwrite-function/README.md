# Appwrite Node.js Function (NVIDIA NIM Proxy)

Folder ini berisi backend proxy serverless untuk dijalankan di **Appwrite Functions (Node.js 18 / 20 / 22)**.

## Cara Deploy ke Appwrite

1. Di Appwrite Console, klik **Create Function**.
2. Pilih salah satu:
   - **Connect Git repository**: upload isi folder `backend/appwrite-function/` ini ke repo GitHub, set **Root directory** ke `/` (atau `backend/appwrite-function` jika pakai monorepo), **Entrypoint** ke `src/main.js`, dan **Build command** kosong (tidak butuh dependency eksternal).
   - **Manual / CLI**: deploy isi folder `backend/appwrite-function/` dengan entrypoint `src/main.js`.
3. Masuk ke **Settings → Environment Variables**, lalu tambahkan:
   - `NVIDIA_API_KEY` = API key dari `build.nvidia.com` (`nvapi-...`)
   - `ALLOWED_ORIGIN` = `https://domainkamu.com` (bisa pisahkan dengan koma jika ada beberapa domain; gunakan `*` hanya saat uji coba lokal)
   - `PROXY_SECRET` *(opsional)* = jika diisi, request wajib menyertakan header `X-Proxy-Secret`
4. Di **Settings → Execute access**, pilih `Any` (jika dipanggil langsung dari browser sesuai domain `ALLOWED_ORIGIN`).
5. Salin **Function Domain URL** (`https://....appwrite.global`) dan masukkan ke menu **Appwrite** pada aplikasi web.
