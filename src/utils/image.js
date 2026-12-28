// Kompresi foto struk menjadi WebP kecil (offline, tanpa dependensi tambahan).

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Gagal membaca gambar.'));
    };
    img.src = url;
  });
}

function canvasToBlob(canvas, mime, quality) {
  return new Promise((resolve) => {
    canvas.toBlob(
      (blob) => resolve(blob),
      mime,
      quality
    );
  });
}

/**
 * Kompres file gambar menjadi Blob WebP.
 * @param {File} file
 * @param {{ maxSize?: number, quality?: number }} options
 * @returns {Promise<{ blob: Blob, width: number, height: number }>}
 */
export async function compressImageToWebp(file, { maxSize = 1280, quality = 0.72 } = {}) {
  if (!file) throw new Error('File gambar tidak ditemukan.');
  if (!file.type?.startsWith('image/')) {
    throw new Error('File harus berupa gambar (JPG, PNG, WebP, dll).');
  }

  const img = await loadImageFromFile(file);
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (!srcW || !srcH) throw new Error('Ukuran gambar tidak valid.');

  const scale = Math.min(1, maxSize / Math.max(srcW, srcH));
  const width = Math.max(1, Math.round(srcW * scale));
  const height = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Browser tidak mendukung kompresi gambar.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  let blob = await canvasToBlob(canvas, 'image/webp', quality);
  if (!blob || blob.type !== 'image/webp') {
    // Fallback jika browser tidak mendukung encode WebP
    blob = await canvasToBlob(canvas, 'image/jpeg', quality);
  }
  if (!blob) throw new Error('Gagal mengompres gambar.');

  return { blob, width, height };
}

/**
 * Menyiapkan gambar resolusi lebih tinggi + grayscale untuk OCR struk.
 * Tidak disimpan ke database; hanya dipakai sementara oleh mesin OCR / AI.
 * @param {File|Blob} file
 * @param {{ maxSize?: number, quality?: number }} options
 * @returns {Promise<{ blob: Blob, width: number, height: number }>}
 */
export async function prepareImageForOcr(file, { maxSize = 1600, quality = 0.9 } = {}) {
  if (!file) throw new Error('File gambar tidak ditemukan.');
  if (file.type && !file.type.startsWith('image/')) {
    throw new Error('File harus berupa gambar (JPG, PNG, WebP, dll).');
  }

  const img = await loadImageFromFile(file);
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (!srcW || !srcH) throw new Error('Ukuran gambar tidak valid.');

  const scale = Math.min(1, maxSize / Math.max(srcW, srcH));
  const width = Math.max(1, Math.round(srcW * scale));
  const height = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Browser tidak mendukung pemrosesan gambar.');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  // Grayscale + kontras ringan membantu OCR pada kertas struk thermal
  try {
    const imageData = ctx.getImageData(0, 0, width, height);
    const data = imageData.data;
    for (let i = 0; i < data.length; i += 4) {
      const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      const contrasted = Math.min(255, Math.max(0, (gray - 128) * 1.18 + 128));
      data[i] = contrasted;
      data[i + 1] = contrasted;
      data[i + 2] = contrasted;
    }
    ctx.putImageData(imageData, 0, 0);
  } catch {
    // Abaikan jika getImageData tidak diizinkan; gambar asli tetap dipakai
  }

  let blob = await canvasToBlob(canvas, 'image/jpeg', quality);
  if (!blob) blob = await canvasToBlob(canvas, 'image/png', 1);
  if (!blob) throw new Error('Gagal menyiapkan gambar struk.');

  return { blob, width, height };
}

export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca blob.'));
    reader.readAsDataURL(blob);
  });
}

export function dataUrlToBlob(dataUrl) {
  const parts = String(dataUrl || '').split(',');
  if (parts.length < 2) throw new Error('Data gambar tidak valid.');
  const mimeMatch = parts[0].match(/data:([^;]+);base64/);
  const mime = mimeMatch ? mimeMatch[1] : 'application/octet-stream';
  const binary = atob(parts[1]);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

export function formatBytes(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}
