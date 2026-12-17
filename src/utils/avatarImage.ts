const MAX_AVATAR_URL_CHARS = 120_000;
const MAX_SOURCE_IMAGE_BYTES = 12 * 1024 * 1024;
const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);

export function isSafeAvatarUrl(url?: string | null): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > MAX_AVATAR_URL_CHARS) return false;

  if (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return true;
  }

  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && trimmed.length <= 512;
  } catch {
    return false;
  }
}

export function validateAvatarImageFile(file: Pick<File, 'type' | 'size' | 'name'>): {
  ok: boolean;
  error?: string;
} {
  const mime = (file.type || '').toLowerCase();
  const extMatch = /\.(png|jpe?g|webp|gif)$/i.test(file.name || '');
  if (!ALLOWED_IMAGE_MIME_TYPES.has(mime) && !extMatch) {
    return {
      ok: false,
      error: 'Pilih file gambar berformat JPG, PNG, WebP, atau GIF.',
    };
  }
  if (file.size <= 0) {
    return {
      ok: false,
      error: 'File gambar kosong dan tidak dapat diproses.',
    };
  }
  if (file.size > MAX_SOURCE_IMAGE_BYTES) {
    return {
      ok: false,
      error: 'Ukuran gambar maksimal 12 MB.',
    };
  }
  return { ok: true };
}

export function computeSquareCropRect(
  width: number,
  height: number
): { sx: number; sy: number; sSize: number } {
  const safeW = Math.max(1, Math.floor(width));
  const safeH = Math.max(1, Math.floor(height));
  const sSize = Math.min(safeW, safeH);
  const sx = Math.floor((safeW - sSize) / 2);
  const sy = Math.floor((safeH - sSize) / 2);
  return { sx, sy, sSize };
}

export async function processAvatarImageFile(
  file: File,
  options?: { size?: number; quality?: number }
): Promise<string> {
  const check = validateAvatarImageFile(file);
  if (!check.ok) {
    throw new Error(check.error || 'Gambar tidak valid.');
  }

  const targetSize = Math.max(64, Math.min(256, options?.size ?? 192));
  const quality = Math.max(0.5, Math.min(0.95, options?.quality ?? 0.84));

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal membaca gambar. Coba file lain.'));
      el.src = objectUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = targetSize;
    canvas.height = targetSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser tidak mendukung pemrosesan gambar.');
    }

    const { sx, sy, sSize } = computeSquareCropRect(
      img.naturalWidth || img.width,
      img.naturalHeight || img.height
    );
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, sx, sy, sSize, sSize, 0, 0, targetSize, targetSize);

    let dataUrl = canvas.toDataURL('image/webp', quality);
    if (!dataUrl.startsWith('data:image/webp')) {
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }

    if (!isSafeAvatarUrl(dataUrl)) {
      dataUrl = canvas.toDataURL('image/jpeg', 0.7);
    }
    if (!isSafeAvatarUrl(dataUrl)) {
      throw new Error('Ukuran gambar terlalu besar setelah dikompres.');
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
