// Orkestrator scan struk: AI Vision (opsional, saat online) dengan fallback OCR offline Tesseract.js.
import { createWorker, OEM, PSM } from 'tesseract.js';
import { getReceiptAiSettings, scanReceiptWithAI } from './receiptAI';
import {
  parseReceiptText, normalizeAiScan, guessReceiptCategory,
} from './receiptParser';
import { getTodayStr } from './period';

function ocrBaseUrl() {
  const base = import.meta.env.BASE_URL || '/';
  return base.endsWith('/') ? base : `${base}/`;
}

let workerPromise = null;
let activeOcrProgress = null;

function emitProgress(onProgress, stage, label, percent) {
  if (typeof onProgress === 'function') {
    onProgress({ stage, label, percent: Math.max(0, Math.min(100, Math.round(percent))) });
  }
}

function handleTesseractLog(message) {
  if (!activeOcrProgress) return;
  const status = String(message?.status || '').toLowerCase();
  const p = Number(message?.progress) || 0;
  if (status.includes('recognizing text')) {
    emitProgress(activeOcrProgress, 'ocr', 'Membaca teks struk...', 20 + p * 80);
  } else if (status.includes('loading language')) {
    emitProgress(activeOcrProgress, 'ocr', 'Memuat model bahasa Indonesia...', p * 20);
  } else if (status.includes('initializing api')) {
    emitProgress(activeOcrProgress, 'ocr', 'Menyiapkan mesin OCR...', 15);
  } else if (status.includes('loading tesseract core') || status.includes('initializing tesseract')) {
    emitProgress(activeOcrProgress, 'ocr', 'Memuat mesin OCR offline...', p * 10);
  }
}

async function getOcrWorker() {
  if (workerPromise) return workerPromise;
  if (typeof Worker === 'undefined' || typeof WebAssembly === 'undefined') {
    throw new Error('Browser ini tidak mendukung OCR offline (Worker/WebAssembly).');
  }
  const base = ocrBaseUrl();
  workerPromise = (async () => {
    const worker = await createWorker('ind', OEM.LSTM_ONLY, {
      workerPath: `${base}ocr/worker.min.js`,
      corePath: `${base}ocr/core/tesseract-core-lstm.wasm.js`,
      langPath: `${base}ocr/lang`,
      workerBlobURL: false,
      gzip: true,
      logger: handleTesseractLog,
    });
    try {
      await worker.setParameters({
        tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
        preserve_interword_spaces: '1',
      });
    } catch {
      // Parameter opsional; abaikan bila versi Tesseract menolak
    }
    return worker;
  })().catch((err) => {
    workerPromise = null;
    throw err;
  });
  return workerPromise;
}

async function resetOcrWorker() {
  const pending = workerPromise;
  workerPromise = null;
  try {
    const worker = await pending;
    if (worker) await worker.terminate();
  } catch {
    // abaikan
  }
}

async function recognizeReceiptOffline(imageBlob, onProgress) {
  activeOcrProgress = onProgress;
  emitProgress(onProgress, 'ocr', 'Menyiapkan OCR offline...', 3);
  try {
    const worker = await getOcrWorker();
    const { data } = await worker.recognize(imageBlob);
    return {
      text: String(data?.text || ''),
      confidence: Number(data?.confidence) || 0,
    };
  } catch (err) {
    await resetOcrWorker();
    const msg = String(err?.message || err || '').slice(0, 140);
    throw new Error(`Gagal membaca teks struk secara offline${msg ? ` (${msg})` : ''}.`, {
      cause: err,
    });
  } finally {
    activeOcrProgress = null;
  }
}

/**
 * Scan struk: coba AI Vision bila diaktifkan & online; jika gagal / offline,
 * otomatis beralih ke OCR offline Tesseract.js.
 * @param {{
 *   ocrBlob: Blob,
 *   categories?: Array<{name: string, type?: string}>,
 *   onProgress?: (info: {stage: string, label: string, percent: number}) => void,
 *   aiSettings?: {enabled: boolean, provider: string, apiKey: string, model: string} | null,
 * }} params
 * @returns {Promise<{ scan: object, notice: string, usedAi: boolean }>}
 */
export async function scanReceipt({ ocrBlob, categories = [], onProgress, aiSettings = null }) {
  if (!ocrBlob) throw new Error('Foto struk tidak ditemukan.');
  const expenseCats = (Array.isArray(categories) ? categories : []).filter(
    (c) => !c.type || c.type === 'expense'
  );
  const categoryNames = expenseCats.map((c) => c.name);
  const settings = aiSettings || (await getReceiptAiSettings());
  const online = typeof navigator === 'undefined' ? true : navigator.onLine !== false;

  let notice = '';
  let parsed = null;
  let source = 'offline';

  if (settings?.enabled && settings?.apiKey) {
    if (!online) {
      notice = 'Perangkat sedang offline — memakai OCR offline.';
    } else {
      try {
        emitProgress(onProgress, 'ai', 'Membaca struk dengan AI Vision...', 30);
        const raw = await scanReceiptWithAI({
          imageBlob: ocrBlob,
          settings,
          categoryNames,
        });
        parsed = normalizeAiScan(raw, categoryNames);
        source = 'ai';
      } catch (err) {
        notice = `AI Vision gagal (${err?.message || 'tidak tersedia'}) — beralih ke OCR offline.`;
      }
    }
  }

  if (!parsed) {
    const { text, confidence } = await recognizeReceiptOffline(ocrBlob, onProgress);
    emitProgress(onProgress, 'parse', 'Menyusun rincian barang...', 96);
    parsed = parseReceiptText(text, { todayStr: getTodayStr() });
    parsed.confidence = Number.isFinite(confidence) ? Math.round(confidence) : null;
    source = 'offline';
  }

  parsed.category = guessReceiptCategory(parsed, categoryNames) || parsed.category || '';
  parsed.source = source;
  parsed.scannedAt = new Date().toISOString();
  return { scan: parsed, notice, usedAi: source === 'ai' };
}

// ==========================================
// Helper format ringkasan hasil scan
// ==========================================
export function scanHasUsableResult(scan) {
  if (!scan) return false;
  const hasTotal = Number(scan.total) > 0;
  const hasItems = Array.isArray(scan.items) && scan.items.some((it) => Number(it.price) > 0);
  return hasTotal || hasItems;
}

export function scanItemsSum(scan) {
  if (!scan || !Array.isArray(scan.items)) return 0;
  return scan.items.reduce((sum, it) => sum + (Number(it.price) || 0), 0);
}
