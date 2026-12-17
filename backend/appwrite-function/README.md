# Appwrite Node.js Function (AI Proxy)

Folder ini berisi backend proxy serverless tanpa dependency eksternal untuk dijalankan di **Appwrite Functions (Node.js 18 / 20 / 22)**. Default-nya terhubung ke **NVIDIA NIM**, dan mendukung endpoint OpenAI-compatible lain (seperti OpenRouter, Groq, Together, atau server lokal).

## Cara Deploy ke Appwrite

1. Di Appwrite Console, klik **Create Function**.
2. Pilih salah satu:
   - **Connect Git repository**: set **Root directory** ke `backend/appwrite-function` (atau `/` jika hanya isi folder ini yang di-push), **Entrypoint** ke `src/main.js`, dan **Build command** kosong (zero dependencies).
   - **Manual / CLI**: deploy isi folder `backend/appwrite-function/` dengan entrypoint `src/main.js`.
3. Masuk ke **Settings → Environment Variables**, lalu tambahkan:
   - `NVIDIA_API_KEY` = API key dari `build.nvidia.com` (`nvapi-...`) — wajib kecuali `UPSTREAM_API_KEY` diisi
   - `ALLOWED_ORIGIN` = `https://domainkamu.com` (pisahkan dengan koma jika ada beberapa domain; gunakan `*` hanya saat uji coba lokal)
   - `PROXY_SECRET` *(opsional)* = token rahasia yang wajib dikirim browser lewat header `X-Proxy-Secret`
   - `UPSTREAM_BASE_URL` *(opsional)* = URL HTTPS endpoint OpenAI-compatible berakhiran `/v1` (default: `https://integrate.api.nvidia.com/v1`)
   - `UPSTREAM_API_KEY` *(opsional)* = API key alternatif saat memakai `UPSTREAM_BASE_URL`
   - `UPSTREAM_TIMEOUT_MS` *(opsional)* = batas waktu idle/first-byte ke provider AI dalam milidetik (`5000`–`600000`, default `90000`). Timer otomatis di-reset tiap chunk streaming masuk, namun naikkan juga **Timeout** di Appwrite Function Settings jika memakai model reasoning panjang.
   - `ALLOW_LOCAL_UPSTREAM` *(opsional)* = set `true` hanya jika self-host Appwrite diarahkan ke server lokal/LAN terpercaya (mis. Ollama/vLLM).
4. Di **Settings → Execute access**, pilih `Any` (jika dipanggil langsung dari browser sesuai domain `ALLOWED_ORIGIN`).
5. Salin **Function Domain URL** (`https://....appwrite.global`) dan masukkan ke menu **Appwrite** pada aplikasi web.

## Catatan Streaming & Vision

- **Streaming (SSE)**: otomatis aktif saat memakai **Function URL** langsung di runtime Appwrite yang mendukung `res.sendStream()`. Pada runtime lama atau mode **Execution API**, proxy otomatis kembali ke respons JSON biasa.
- **Vision (Gambar)**: hanya menerima gambar `image_url` berbentuk base64 data URI (`PNG`, `JPEG`, `WEBP`, `GIF`, maks 6 gambar per request); URL eksternal ditolak.
