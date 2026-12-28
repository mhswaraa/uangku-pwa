// Integrasi AI Vision opsional untuk membaca struk belanja.
// Mendukung Google Gemini dan OpenAI (OpenAI-compatible chat completions).
import { db } from '../db/database';
import { blobToDataUrl } from './image';

export const AI_SETTING_KEYS = {
  enabled: 'receiptAiEnabled',
  provider: 'receiptAiProvider',
  apiKey: 'receiptAiKey',
  model: 'receiptAiModel',
};

export const AI_PROVIDERS = [
  {
    id: 'gemini',
    label: 'Google Gemini',
    defaultModel: 'gemini-2.5-flash',
    keyHint: 'API key dari Google AI Studio (AIza...)',
    modelHint: 'Contoh: gemini-2.5-flash / gemini-2.0-flash',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    defaultModel: 'gpt-4o-mini',
    keyHint: 'API key dari platform.openai.com (sk-...)',
    modelHint: 'Contoh: gpt-4o-mini / gpt-4o',
  },
];

export function getProviderInfo(providerId) {
  return AI_PROVIDERS.find((p) => p.id === providerId) || AI_PROVIDERS[0];
}

export async function getReceiptAiSettings() {
  const keys = Object.values(AI_SETTING_KEYS);
  const rows = await Promise.all(keys.map((key) => db.settings.get(key)));
  const map = {};
  for (const row of rows) {
    if (row) map[row.key] = row.value;
  }
  const provider = map[AI_SETTING_KEYS.provider] === 'openai' ? 'openai' : 'gemini';
  const info = getProviderInfo(provider);
  return {
    enabled: map[AI_SETTING_KEYS.enabled] === true,
    provider,
    apiKey: String(map[AI_SETTING_KEYS.apiKey] || '').trim(),
    model: String(map[AI_SETTING_KEYS.model] || '').trim() || info.defaultModel,
  };
}

function buildPrompt(categoryNames = []) {
  const cats = Array.isArray(categoryNames) && categoryNames.length > 0
    ? categoryNames.join(', ')
    : 'Makan & Minum, Transportasi, Belanja, Tagihan & Utilitas, Kesehatan, Hiburan, Lainnya';
  return [
    'Anda adalah pembaca struk belanja Indonesia yang teliti.',
    'Baca gambar struk ini lalu ekstrak seluruh data belanja ke dalam satu objek JSON valid.',
    'Balas HANYA dengan JSON (tanpa markdown/penjelasan) dengan struktur:',
    '{',
    '  "merchant": "nama toko (string)",',
    '  "date": "YYYY-MM-DD atau null",',
    '  "items": [ { "name": "nama barang", "qty": 1, "unitPrice": 10000, "price": 10000 } ],',
    '  "subtotal": 0,',
    '  "discount": 0,',
    '  "tax": 0,',
    '  "total": 0,',
    '  "cash": 0,',
    '  "change": 0,',
    '  "category": "salah satu kategori berikut",',
    '  "confidence": 90',
    '}',
    'Aturan:',
    '- Semua angka dalam rupiah berupa number tanpa titik/koma pemisah ribuan.',
    '- "price" adalah total harga baris barang (qty x unitPrice).',
    '- Jika qty tidak tertulis, gunakan 1. Untuk barang timbang (mis. 0.5 kg), qty boleh desimal.',
    '- "total" adalah grand total / total bayar akhir yang tercantum di struk.',
    '- "discount" berisi total diskon (selalu angka positif, 0 jika tidak ada).',
    '- "tax" berisi total pajak/PPN/service (0 jika tidak ada).',
    '- "cash" = jumlah tunai/dibayar, "change" = kembalian; null jika tidak tercantum.',
    '- Jangan masukkan baris diskon, pajak, subtotal, tunai, kembali, atau info toko ke dalam items.',
    '- "category" pilih yang paling cocok dari: ' + cats + '.',
    '- "confidence" adalah perkiraan akurasi bacaan Anda (0-100).',
    '- Jika ada tulisan yang tidak terbaca, tetap isi data yang bisa dibaca; gunakan null bila tidak yakin.',
  ].join('\n');
}

function extractJson(text) {
  let t = String(text || '').trim();
  if (!t) throw new Error('Respons AI kosong.');
  t = t.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  try {
    return JSON.parse(t);
  } catch (err) {
    // Coba ambil blok JSON pertama
    const start = t.indexOf('{');
    const end = t.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(t.slice(start, end + 1));
      } catch (innerErr) {
        throw new Error('Respons AI bukan JSON yang valid.', { cause: innerErr });
      }
    }
    throw new Error('Respons AI bukan JSON yang valid.', { cause: err });
  }
}

function friendlyHttpError(status, serverMessage) {
  const msg = String(serverMessage || '').replace(/\s+/g, ' ').slice(0, 140);
  if (status === 400) return msg || 'Permintaan ditolak (400).';
  if (status === 401 || status === 403) return 'API key tidak valid atau tidak punya akses.';
  if (status === 404) return msg || 'Model tidak ditemukan. Periksa nama model di Setelan.';
  if (status === 429) return 'Kuota atau limit permintaan AI tercapai. Coba lagi nanti.';
  if (status >= 500) return 'Layanan AI sedang bermasalah. Coba lagi nanti.';
  return msg || `Permintaan gagal (HTTP ${status}).`;
}

async function fetchWithTimeout(url, options, timeoutMs = 45000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('Waktu permintaan ke AI habis. Periksa koneksi internet.', { cause: err });
    }
    throw new Error('Tidak dapat terhubung ke layanan AI. Periksa koneksi internet.', {
      cause: err,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function callGemini({ apiKey, model, dataUrl, prompt }) {
  const match = dataUrl.match(/^data:([^;]+);base64,(.*)$/);
  if (!match) throw new Error('Format gambar tidak didukung.');
  const mimeType = match[1];
  const base64Data = match[2];
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetchWithTimeout(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [{ text: prompt }, { inlineData: { mimeType, data: base64Data } }],
        },
      ],
      generationConfig: { temperature: 0.1, responseMimeType: 'application/json' },
    }),
  });

  let json;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  if (!res.ok) {
    throw new Error(friendlyHttpError(res.status, json?.error?.message));
  }
  const parts = json?.candidates?.[0]?.content?.parts || [];
  const text = parts.map((p) => p?.text || '').join('');
  if (!text.trim()) {
    const blockReason = json?.promptFeedback?.blockReason || json?.candidates?.[0]?.finishReason;
    throw new Error(
      blockReason
        ? `AI tidak mengembalikan hasil (${blockReason}). Coba foto struk lain.`
        : 'AI tidak mengembalikan hasil. Coba lagi.'
    );
  }
  return extractJson(text);
}

async function callOpenAI({ apiKey, model, dataUrl, prompt }) {
  const res = await fetchWithTimeout('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: dataUrl } },
          ],
        },
      ],
    }),
  });

  let json;
  try {
    json = await res.json();
  } catch {
    json = null;
  }
  if (!res.ok) {
    throw new Error(friendlyHttpError(res.status, json?.error?.message));
  }
  const text = json?.choices?.[0]?.message?.content || '';
  if (!String(text).trim()) {
    throw new Error('AI tidak mengembalikan hasil. Coba lagi.');
  }
  return extractJson(text);
}

/**
 * Mengirim gambar struk ke layanan AI Vision dan mengembalikan objek JSON mentah.
 * @param {{ imageBlob: Blob, settings: { provider: string, apiKey: string, model: string }, categoryNames?: string[] }} params
 */
export async function scanReceiptWithAI({ imageBlob, settings, categoryNames = [] }) {
  const provider = settings?.provider === 'openai' ? 'openai' : 'gemini';
  const apiKey = String(settings?.apiKey || '').trim();
  const info = getProviderInfo(provider);
  const model = String(settings?.model || '').trim() || info.defaultModel;
  if (!apiKey) throw new Error('API key AI belum diisi di Setelan.');

  const dataUrl = await blobToDataUrl(imageBlob);
  const prompt = buildPrompt(categoryNames);

  if (provider === 'openai') {
    return callOpenAI({ apiKey, model, dataUrl, prompt });
  }
  return callGemini({ apiKey, model, dataUrl, prompt });
}
