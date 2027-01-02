import { useState, useEffect, useRef, useMemo } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  X, ArrowRight, Camera, Trash2, Loader2, ReceiptText, Link2, AlertTriangle,
  ScanLine, Sparkles, Plus,
} from 'lucide-react';
import {
  db, addTransaction, updateTransaction, createItem, addItemAlias, normalizeItemName,
} from '../db/database';
import { getIcon, formatRupiah } from '../utils/format';
import {
  compressImageToWebp, prepareImageForOcr, formatBytes,
} from '../utils/image';
import { getReceiptAiSettings } from '../utils/receiptAI';
import { scanReceipt, scanHasUsableResult, scanItemsSum } from '../utils/receiptScanner';
import {
  extractPackInfo, suggestItemMatches, canonicalUnit, normalizeName,
} from '../utils/priceAnalytics';
import { ManualPriceLinesSection, ScanItemsLinkPanel } from './TxPriceLinesSection';

function getTodayString() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const QUICK_AMOUNTS = [
  { label: '+10rb', value: 10000 },
  { label: '+50rb', value: 50000 },
  { label: '+100rb', value: 100000 },
  { label: '+500rb', value: 500000 },
];

const IDLE_PROGRESS = { phase: 'idle', label: '', percent: 0 };

function formatQty(qty) {
  const n = Number(qty) || 0;
  if (Number.isInteger(n)) return String(n);
  return String(Math.round(n * 1000) / 1000).replace('.', ',');
}

export default function TransactionModal({
  isOpen,
  onClose,
  editingTx = null,
  defaultType = 'expense',
  startWithScan = false,
}) {
  const wallets = useLiveQuery(() => db.wallets.toArray()) || [];
  const categories = useLiveQuery(() => db.categories.toArray()) || [];
  const itemsQuery = useLiveQuery(() => db.items.toArray(), []);
  const priceRecordsQuery = useLiveQuery(() => db.priceRecords.toArray(), []);
  const thresholdSetting = useLiveQuery(() => db.settings.get('priceAlertThresholdPct'), []);

  const masterItems = useMemo(() => itemsQuery || [], [itemsQuery]);
  const allPriceRecords = useMemo(() => priceRecordsQuery || [], [priceRecordsQuery]);
  const priceAlertThreshold = Math.max(1, Number(thresholdSetting?.value ?? 10) || 10);

  const isEdit = Boolean(editingTx);

  const [type, setType] = useState('expense');
  const [rawAmount, setRawAmount] = useState('');
  const [walletId, setWalletId] = useState('');
  const [toWalletId, setToWalletId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [date, setDate] = useState(getTodayString());
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // State lampiran & hasil scan struk
  const [receiptBlob, setReceiptBlob] = useState(null);
  const [receiptName, setReceiptName] = useState('');
  const [existingReceipt, setExistingReceipt] = useState(null);
  const [receiptRemoved, setReceiptRemoved] = useState(false);
  const [previewUrl, setPreviewUrl] = useState('');
  const [isProcessingReceipt, setIsProcessingReceipt] = useState(false);
  const [receiptError, setReceiptError] = useState('');
  const receiptInputRef = useRef(null);
  const scanInputRef = useRef(null);

  const [scan, setScan] = useState(null);
  const [scanProgress, setScanProgress] = useState(IDLE_PROGRESS);
  const [scanNotice, setScanNotice] = useState('');
  const [scanError, setScanError] = useState('');
  const scanRunRef = useRef(0);

  // State rincian harga barang/jasa (manual & pemetaan hasil scan struk)
  const [manualLines, setManualLines] = useState([]);
  const [merchantInput, setMerchantInput] = useState('');
  const [scanMappings, setScanMappings] = useState([]);

  const filteredCategories = categories.filter((c) => c.type === type);
  const isScanning = scanProgress.phase === 'scanning';
  // Kategori efektif diturunkan langsung dari pilihan + tipe transaksi agar tidak
  // tertimpa kategori default saat modal edit baru dibuka.
  const hasSelectedCategory =
    type !== 'transfer' &&
    filteredCategories.some((c) => String(c.id) === String(categoryId));
  const effectiveCategoryId =
    type === 'transfer'
      ? ''
      : hasSelectedCategory
      ? String(categoryId)
      : filteredCategories[0]
      ? String(filteredCategories[0].id)
      : '';

  // Inisialisasi data saat modal dibuka (Mode Tambah vs Mode Edit)
  useEffect(() => {
    if (!isOpen) return;
    setError('');

    if (editingTx) {
      setType(editingTx.type || 'expense');
      setRawAmount(String(editingTx.amount || ''));
      setWalletId(String(editingTx.walletId || wallets[0]?.id || ''));
      setToWalletId(String(editingTx.toWalletId || wallets[1]?.id || wallets[0]?.id || ''));
      setCategoryId(editingTx.categoryId ? String(editingTx.categoryId) : '');
      setDate(editingTx.date || getTodayString());
      setNote(editingTx.note || '');
    } else {
      setType(defaultType || 'expense');
      setRawAmount('');
      setWalletId(wallets[0]?.id ? String(wallets[0].id) : '');
      setToWalletId(wallets[1]?.id ? String(wallets[1].id) : wallets[0]?.id ? String(wallets[0].id) : '');
      setCategoryId('');
      setDate(getTodayString());
      setNote('');
    }
  }, [isOpen, editingTx, defaultType, wallets]);

  // Muat struk & riwayat harga yang sudah tersimpan saat edit
  useEffect(() => {
    if (!isOpen) {
      scanRunRef.current += 1;
      setPreviewUrl('');
      setScan(null);
      setScanProgress(IDLE_PROGRESS);
      setScanNotice('');
      setScanError('');
      setManualLines([]);
      setMerchantInput('');
      setScanMappings([]);
      return;
    }
    let cancelled = false;
    setReceiptBlob(null);
    setReceiptName('');
    setExistingReceipt(null);
    setReceiptRemoved(false);
    setReceiptError('');
    setPreviewUrl('');
    setScan(null);
    setScanProgress(IDLE_PROGRESS);
    setScanNotice('');
    setScanError('');
    setManualLines([]);
    setMerchantInput('');
    setScanMappings([]);

    if (editingTx?.id) {
      Promise.all([
        db.receipts.get(editingTx.id).catch(() => null),
        db.priceRecords.where('txId').equals(editingTx.id).toArray().catch(() => []),
      ]).then(([receiptRow, txRecords]) => {
        if (cancelled) return;
        const recs = Array.isArray(txRecords) ? txRecords : [];
        if (recs.length > 0) {
          setMerchantInput(recs[0]?.merchant || receiptRow?.scan?.merchant || '');
          setManualLines(
            recs.map((r, idx) => ({
              uid: `rec-${r.id || idx}`,
              itemId: String(r.itemId || ''),
              newName: '',
              itemType: 'goods',
              qty: r.packCount ? String(r.packCount) : String(r.qty || 1),
              packSize: r.packSize ? String(r.packSize) : '',
              unit: r.unit || 'pcs',
              unitPrice: r.unitPrice ? String(Math.round(r.unitPrice)) : '',
              total: r.total ? String(Math.round(r.total)) : '',
              saveAlias: false,
            }))
          );
        }
        if (receiptRow?.blob) {
          setExistingReceipt(receiptRow);
          setPreviewUrl(URL.createObjectURL(receiptRow.blob));
          if (receiptRow.scan) {
            setScan(receiptRow.scan);
            if (!recs.length && receiptRow.scan.merchant) {
              setMerchantInput(receiptRow.scan.merchant);
            }
            const scanList = Array.isArray(receiptRow.scan.items) ? receiptRow.scan.items : [];
            setScanMappings(
              scanList.map((si, idx) => {
                const matchedRec = recs[idx] || null;
                const pack = extractPackInfo(si.name || '');
                if (matchedRec) {
                  return {
                    mode: 'existing',
                    itemId: String(matchedRec.itemId),
                    packSize: matchedRec.packSize ? String(matchedRec.packSize) : pack ? String(pack.packSize) : '',
                    unit: matchedRec.unit || (pack ? pack.unit : 'pcs'),
                    saveAlias: false,
                  };
                }
                return {
                  mode: recs.length > 0 ? 'skip' : 'new',
                  itemId: '',
                  packSize: pack ? String(pack.packSize) : '',
                  unit: pack ? pack.unit : 'pcs',
                  saveAlias: false,
                };
              })
            );
          }
        }
      });
    }
    return () => {
      cancelled = true;
    };
  }, [isOpen, editingTx]);

  // Revoke object URL saat preview berubah / modal ditutup
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  if (!isOpen) return null;

  const handleAmountChange = (e) => {
    setRawAmount(e.target.value.replace(/\D/g, ''));
    setError('');
  };

  const handleAddQuickAmount = (val) => {
    const current = Number(rawAmount) || 0;
    setRawAmount(String(current + val));
    setError('');
  };

  // Lampirkan foto saja (tanpa scan)
  const handleReceiptChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    scanRunRef.current += 1;
    try {
      setReceiptError('');
      setScanError('');
      setScanNotice('');
      setScan(null);
      setScanProgress(IDLE_PROGRESS);
      setIsProcessingReceipt(true);
      const { blob } = await compressImageToWebp(file, { maxSize: 1280, quality: 0.72 });
      setReceiptBlob(blob);
      setReceiptName(file.name || 'struk.webp');
      setReceiptRemoved(false);
      setPreviewUrl(URL.createObjectURL(blob));
    } catch (err) {
      setReceiptError(err.message || 'Gagal memproses foto struk.');
    } finally {
      setIsProcessingReceipt(false);
    }
  };

  // Scan struk: foto -> simpan WebP + OCR offline / AI Vision -> isi form otomatis
  const handleScanReceiptChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const runId = ++scanRunRef.current;
    const alive = () => scanRunRef.current === runId;

    setReceiptError('');
    setScanError('');
    setScanNotice('');
    setScanProgress({ phase: 'scanning', label: 'Menyiapkan foto struk...', percent: 4 });

    try {
      const [compressed, prepared] = await Promise.all([
        compressImageToWebp(file, { maxSize: 1280, quality: 0.72 }),
        prepareImageForOcr(file, { maxSize: 1600, quality: 0.9 }),
      ]);
      if (!alive()) return;

      const webpBlob = compressed.blob;
      setReceiptBlob(webpBlob);
      setReceiptName(`${(file.name || 'struk').replace(/\.[^.]+$/, '') || 'struk'}.webp`);
      setReceiptRemoved(false);
      setPreviewUrl(URL.createObjectURL(webpBlob));
      setScan(null);
      setScanNotice('');

      const aiSettings = await getReceiptAiSettings();
      if (!alive()) return;

      const result = await scanReceipt({
        ocrBlob: prepared.blob,
        categories,
        aiSettings,
        onProgress: (p) => {
          if (!alive()) return;
          setScanProgress({
            phase: 'scanning',
            label: p.label || 'Memindai struk...',
            percent: Number.isFinite(p.percent) ? p.percent : 10,
          });
        },
      });
      if (!alive()) return;

      const nextScan = { ...result.scan };
      const items = Array.isArray(nextScan.items) ? nextScan.items : [];
      const itemsSum = items.reduce((sum, it) => sum + (Number(it.price) || 0), 0);
      let detectedTotal = Number(nextScan.total) || 0;
      if (!detectedTotal && itemsSum > 0) {
        detectedTotal = Math.max(
          0,
          itemsSum - (Number(nextScan.discount) || 0) + (Number(nextScan.tax) || 0)
        );
      }
      nextScan.items = items;
      nextScan.total = Math.round(detectedTotal);
      setScan(nextScan);

      // Siapkan pemetaan awal hasil scan ke master barang (hanya auto-pilih jika cocok kuat)
      const currentItems = await db.items.toArray();
      if (!alive()) return;
      setScanMappings(
        items.map((it) => {
          const rawName = String(it.name || '').trim();
          const pack = extractPackInfo(rawName);
          const suggestions = suggestItemMatches(rawName, currentItems);
          const strong =
            suggestions[0] &&
            (suggestions[0].confidence === 'exact' || suggestions[0].confidence === 'high') &&
            !suggestions[0].packMismatch
              ? suggestions[0].item
              : null;
          return {
            mode: strong ? 'existing' : 'new',
            itemId: strong ? String(strong.id) : '',
            packSize: pack ? String(pack.packSize) : '',
            unit: pack ? pack.unit : strong?.unit || 'pcs',
            saveAlias: Boolean(
              strong && rawName && normalizeName(rawName) !== normalizeName(strong.name)
            ),
          };
        })
      );
      if (nextScan.merchant) setMerchantInput(nextScan.merchant);

      // Prefill form transaksi
      setType('expense');
      if (detectedTotal > 0) setRawAmount(String(Math.round(detectedTotal)));
      if (nextScan.merchant) setNote(nextScan.merchant);
      if (nextScan.date) setDate(nextScan.date);
      if (nextScan.category) {
        const match = categories.find(
          (c) =>
            c.type === 'expense' &&
            String(c.name).trim().toLowerCase() === String(nextScan.category).trim().toLowerCase()
        );
        if (match) setCategoryId(String(match.id));
      }

      setScanNotice(result.notice || '');
      setScanProgress({
        phase: 'done',
        label: result.usedAi ? 'Selesai dibaca AI Vision' : 'Selesai dibaca OCR offline',
        percent: 100,
      });

      if (!scanHasUsableResult(nextScan)) {
        setScanError(
          'Teks struk kurang terbaca. Coba foto ulang dengan pencahayaan lebih baik, atau isi rincian & nominal manual.'
        );
      } else if (items.length === 0) {
        setScanError(
          'Rincian barang tidak terbaca, tetapi total sudah terisi. Anda bisa menambah barang manual di bawah.'
        );
      }
    } catch (err) {
      if (!alive()) return;
      setScanError(err?.message || 'Gagal memindai struk.');
      setScanProgress({ phase: 'error', label: '', percent: 0 });
    }
  };

  const handleRemoveReceipt = () => {
    scanRunRef.current += 1;
    setReceiptBlob(null);
    setReceiptName('');
    setPreviewUrl('');
    // Jika foto struk dihapus namun sebelumnya ada hasil scan yang sudah terpetakan,
    // pindahkan ke manualLines agar riwayat harga tetap terjaga saat transaksi disimpan.
    if (scan?.items?.length > 0 && manualLines.length === 0) {
      const preserved = scan.items
        .map((it, idx) => {
          const m = scanMappings[idx] || {};
          if (m.mode === 'skip') return null;
          const total = Math.round(Number(it.price) || 0);
          if (total <= 0) return null;
          const ps = Number(String(m.packSize || '').replace(',', '.')) || 0;
          const q = Number(it.qty) > 0 ? Number(it.qty) : 1;
          const effQty = ps > 0 ? q * ps : q;
          return {
            uid: `preserved-${idx}-${Date.now()}`,
            itemId: m.mode === 'existing' ? String(m.itemId || '') : '',
            newName: m.mode === 'existing' ? '' : String(it.name || '').trim(),
            itemType: 'goods',
            qty: String(q),
            packSize: ps > 0 ? String(ps) : '',
            unit: canonicalUnit(m.unit || 'pcs'),
            unitPrice: String(Math.round(total / effQty)),
            total: String(total),
            saveAlias: Boolean(m.saveAlias),
          };
        })
        .filter(Boolean);
      if (preserved.length > 0) setManualLines(preserved);
    }
    setScan(null);
    setScanMappings([]);
    setScanProgress(IDLE_PROGRESS);
    setScanNotice('');
    setScanError('');
    setReceiptError('');
    if (existingReceipt) setReceiptRemoved(true);
  };

  // ==========================================
  // EDIT RINCIAN BARANG HASIL SCAN
  // ==========================================
  const updateScanItem = (index, field, value) => {
    setScan((prev) => {
      if (!prev) return prev;
      const items = (prev.items || []).map((it, i) => (i === index ? { ...it } : it));
      const item = items[index];
      if (!item) return prev;

      if (field === 'name') {
        item.name = value;
      } else if (field === 'qty') {
        const q = Number(String(value).replace(',', '.')) || 0;
        item.qty = q > 0 ? Math.round(q * 100) / 100 : 0;
        item.price = Math.round(item.qty * (Number(item.unitPrice) || 0));
      } else if (field === 'unitPrice') {
        const u = Math.max(0, Number(String(value).replace(',', '.')) || 0);
        item.unitPrice = Math.round(u * 100) / 100;
        item.price = Math.round((Number(item.qty) || 0) * item.unitPrice);
      } else if (field === 'price') {
        const p = Math.max(0, Math.round(Number(String(value).replace(',', '.')) || 0));
        item.price = p;
        if ((Number(item.qty) || 0) > 0) {
          const u = p / item.qty;
          item.unitPrice = Math.abs(u - Math.round(u)) < 0.01 ? Math.round(u) : Math.round(u * 100) / 100;
        } else {
          item.unitPrice = p;
        }
      }
      return { ...prev, items };
    });
  };

  const addScanItem = () => {
    setScan((prev) =>
      prev
        ? { ...prev, items: [...(prev.items || []), { name: '', qty: 1, unitPrice: 0, price: 0 }] }
        : prev
    );
    setScanMappings((prev) => [
      ...prev,
      { mode: 'new', itemId: '', packSize: '', unit: 'pcs', saveAlias: false },
    ]);
  };

  const removeScanItem = (index) => {
    setScan((prev) =>
      prev ? { ...prev, items: (prev.items || []).filter((_, i) => i !== index) } : prev
    );
    setScanMappings((prev) => prev.filter((_, i) => i !== index));
  };

  const applyItemsTotal = () => {
    if (!scan) return;
    const itemsSum = Math.round(scanItemsSum(scan));
    const estimate = Math.max(
      0,
      Math.round(itemsSum - (Number(scan.discount) || 0) + (Number(scan.tax) || 0))
    );
    setScan({ ...scan, subtotal: itemsSum, total: estimate });
    setRawAmount(String(estimate));
    setError('');
  };

  const formattedAmount = rawAmount ? Number(rawAmount).toLocaleString('id-ID') : '';

  const scanItemsTotal = scan ? Math.round(scanItemsSum(scan)) : 0;
  const scanExpectedTotal = scan
    ? Math.max(0, Math.round(scanItemsTotal - (Number(scan.discount) || 0) + (Number(scan.tax) || 0)))
    : 0;
  const scanTotalMismatch =
    Boolean(scan) &&
    scanItemsTotal > 0 &&
    Number(scan.total) > 0 &&
    Math.abs(scanExpectedTotal - Number(scan.total)) > 50;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const numericAmount = Number(rawAmount);

    if (!numericAmount || numericAmount <= 0) {
      setError('Masukkan nominal lebih dari 0.');
      return;
    }
    if (!walletId) {
      setError('Pilih dompet terlebih dahulu.');
      return;
    }
    if (type === 'transfer') {
      if (!toWalletId || walletId === toWalletId) {
        setError('Dompet tujuan harus berbeda dari dompet asal.');
        return;
      }
    } else if (!effectiveCategoryId) {
      setError('Pilih kategori terlebih dahulu.');
      return;
    }

    const payload = {
      type,
      amount: numericAmount,
      categoryId: type === 'transfer' ? null : Number(effectiveCategoryId),
      walletId: Number(walletId),
      toWalletId: type === 'transfer' ? Number(toWalletId) : null,
      date,
      note,
    };

    // Data scan yang disimpan menempel pada baris struk (receipts.scan)
    const finalScan = scan
      ? {
          ...scan,
          items: (scan.items || []).map((it) => ({
            name: String(it.name || '').trim() || 'Barang',
            qty: Number(it.qty) > 0 ? Number(it.qty) : 1,
            unitPrice: Number(it.unitPrice) || 0,
            price: Math.max(0, Math.round(Number(it.price) || 0)),
          })),
          subtotal:
            scan.subtotal !== null && scan.subtotal !== undefined
              ? Math.round(Number(scan.subtotal) || 0)
              : scanItemsTotal,
          discount: Math.round(Number(scan.discount) || 0),
          tax: Math.round(Number(scan.tax) || 0),
          total: Math.round(numericAmount),
          cash: scan.cash !== null && scan.cash !== undefined ? Math.round(Number(scan.cash) || 0) : null,
          change:
            scan.change !== null && scan.change !== undefined ? Math.round(Number(scan.change) || 0) : null,
          merchant: String(scan.merchant || '').trim(),
          date: String(scan.date || ''),
          category: String(scan.category || ''),
          source: scan.source === 'ai' ? 'ai' : 'offline',
          confidence: Number.isFinite(Number(scan.confidence)) && scan.confidence !== null ? Number(scan.confidence) : null,
          rawText: String(scan.rawText || ''),
          scannedAt: scan.scannedAt || new Date().toISOString(),
        }
      : null;

    try {
      setIsSaving(true);

      // Siapkan rincian harga barang/jasa (untuk transaksi pengeluaran)
      const resolvedPriceLines = [];
      if (type === 'expense') {
        const currentItemsSnapshot = await db.items.toArray();
        const byNorm = new Map(
          currentItemsSnapshot.map((it) => [it.normalizedName || normalizeItemName(it.name), it])
        );
        const byId = new Map(currentItemsSnapshot.map((it) => [Number(it.id), it]));

        const ensureItemId = async ({
          itemId,
          newName,
          itemType = 'goods',
          unit = 'pcs',
          rawLineName = '',
          saveAlias = false,
        }) => {
          if (itemId) {
            const numId = Number(itemId);
            if (saveAlias && rawLineName) {
              await addItemAlias(numId, rawLineName);
            }
            return numId;
          }
          const cleanName = String(newName || rawLineName || '').trim();
          if (!cleanName) return null;
          const norm = normalizeItemName(cleanName);
          const existing = byNorm.get(norm);
          if (existing) {
            if (saveAlias && rawLineName) {
              await addItemAlias(existing.id, rawLineName);
            }
            return existing.id;
          }
          const createdId = await createItem({
            name: cleanName,
            type: itemType === 'service' ? 'service' : 'goods',
            unit: canonicalUnit(unit || 'pcs'),
            categoryId: payload.categoryId,
            aliases: saveAlias && rawLineName && rawLineName !== cleanName ? [rawLineName] : [],
          });
          const createdObj = {
            id: createdId,
            name: cleanName,
            normalizedName: norm,
            priceTrackingMode: 'unit_price',
          };
          byNorm.set(norm, createdObj);
          byId.set(createdId, createdObj);
          return createdId;
        };

        const useScanItems = Boolean(finalScan && Array.isArray(finalScan.items) && finalScan.items.length > 0);
        const effectiveMerchant = String(merchantInput || finalScan?.merchant || '').trim();

        if (useScanItems) {
          for (let idx = 0; idx < finalScan.items.length; idx++) {
            const si = finalScan.items[idx];
            const m = scanMappings[idx] || {};
            if (m.mode === 'skip') continue;
            const total = Math.round(Number(si.price) || 0);
            if (total <= 0) continue;

            const rawLineName = String(si.name || '').trim();
            const packSize = Number(String(m.packSize || '').replace(',', '.')) || 0;
            const lineQty = Number(si.qty) > 0 ? Number(si.qty) : 1;
            const effQty = packSize > 0 ? lineQty * packSize : lineQty;
            const unit = canonicalUnit(m.unit || 'pcs');

            const resolvedId = await ensureItemId({
              itemId: m.mode === 'existing' ? m.itemId : null,
              newName: rawLineName || 'Barang',
              itemType: 'goods',
              unit,
              rawLineName,
              saveAlias: Boolean(m.saveAlias),
            });
            if (!resolvedId) continue;
            const master = byId.get(Number(resolvedId));

            resolvedPriceLines.push({
              itemId: resolvedId,
              date,
              qty: effQty,
              packSize: packSize > 0 ? packSize : null,
              packCount: packSize > 0 ? lineQty : null,
              unit,
              unitPrice: effQty > 0 ? total / effQty : total,
              total,
              merchant: effectiveMerchant,
              source: 'scan',
              trackingKind: master?.priceTrackingMode === 'variable_bill' ? 'variable_bill' : 'unit_price',
              rawLineName,
            });
          }
        } else if (manualLines.length > 0) {
          for (const line of manualLines) {
            const total = Math.round(Number(line.total) || 0);
            const q = Number(String(line.qty || '0').replace(',', '.')) || 0;
            const ps = Number(String(line.packSize || '0').replace(',', '.')) || 0;
            const effQty = ps > 0 && q > 0 ? q * ps : q;
            if (total <= 0 || effQty <= 0) continue;
            if (!line.itemId && !String(line.newName || '').trim()) continue;

            const unit = canonicalUnit(line.unit || 'pcs');
            const resolvedId = await ensureItemId({
              itemId: line.itemId || null,
              newName: line.newName,
              itemType: line.itemType,
              unit,
              rawLineName: line.newName,
              saveAlias: Boolean(line.saveAlias),
            });
            if (!resolvedId) continue;
            const master = byId.get(Number(resolvedId));

            resolvedPriceLines.push({
              itemId: resolvedId,
              date,
              qty: effQty,
              packSize: ps > 0 ? ps : null,
              packCount: ps > 0 ? q : null,
              unit,
              unitPrice: total / effQty,
              total,
              merchant: effectiveMerchant,
              source: 'manual',
              trackingKind: master?.priceTrackingMode === 'variable_bill' ? 'variable_bill' : 'unit_price',
            });
          }
        }
      }

      let txId;
      if (isEdit) {
        await updateTransaction(editingTx.id, payload, { priceLines: resolvedPriceLines });
        txId = editingTx.id;
      } else {
        txId = await addTransaction(payload, { priceLines: resolvedPriceLines });
      }

      // Simpan / perbarui / hapus lampiran struk
      if (receiptBlob) {
        const receiptRow = {
          txId,
          blob: receiptBlob,
          mime: receiptBlob.type || 'image/webp',
          name: receiptName || 'struk.webp',
          size: receiptBlob.size,
          createdAt: existingReceipt?.createdAt || new Date().toISOString(),
        };
        if (finalScan) receiptRow.scan = finalScan;
        await db.receipts.put(receiptRow);
      } else if (receiptRemoved && txId) {
        await db.receipts.delete(txId);
      } else if (finalScan && existingReceipt && txId) {
        await db.receipts.update(txId, { scan: finalScan });
      }

      onClose();
    } catch (err) {
      setError(err.message || 'Gagal menyimpan transaksi.');
    } finally {
      setIsSaving(false);
    }
  };

  const tabs = [
    { id: 'expense', label: 'Keluar', activeClass: 'bg-rose-600 text-white shadow-lg shadow-rose-500/25' },
    { id: 'income', label: 'Masuk', activeClass: 'bg-emerald-700 text-white shadow-lg shadow-violet-500/25' },
    { id: 'transfer', label: 'Transfer', activeClass: 'bg-violet-600 text-white shadow-lg shadow-indigo-500/25' },
  ];

  const hasReceipt = Boolean(previewUrl);
  const formBusy = isSaving || isProcessingReceipt || isScanning;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-end md:items-center justify-center">
      <div className="w-full max-w-md bg-white backdrop-blur-xl rounded-t-3xl md:rounded-3xl border-t md:border border-indigo-100 max-h-[92vh] flex flex-col animate-sheet">
        <div className="flex items-center justify-between px-5 pt-5 pb-3">
          <h2 className="text-base font-bold text-slate-900">
            {isEdit ? 'Edit Transaksi' : 'Catat Transaksi'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl bg-indigo-50 text-slate-600 hover:text-slate-900"
            aria-label="Tutup"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-5 pb-6 space-y-4">
          {editingTx?.systemTag === 'dailyMeal' && (
            <div className="flex items-start gap-2 rounded-xl bg-violet-50 border border-violet-200 px-3 py-2 text-[11px] text-violet-700">
              <Link2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Transaksi ini tersinkron dari catatan makan harian. Untuk mengubah rincian makan, edit dari halaman Makan atau kartu Input Makan di Beranda.
              </span>
            </div>
          )}

          {/* Switcher Tipe */}
          <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-50 border border-indigo-100">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setType(tab.id);
                  setError('');
                }}
                className={`py-2 rounded-xl text-xs font-bold transition ${
                  type === tab.id ? tab.activeClass : 'text-slate-600 hover:text-slate-800'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Scan Struk Belanja + Lampiran Foto */}
          <div
            className={`rounded-2xl bg-slate-50 border border-indigo-100 p-3.5 space-y-2.5 ${
              startWithScan ? 'ring-2 ring-violet-300' : ''
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <ReceiptText className="w-4 h-4 text-violet-600" /> Scan Struk Belanja
                </p>
                <p className="text-[10px] text-slate-600 mt-0.5 leading-relaxed">
                  Foto struk → nama toko, barang, & total terisi otomatis. OCR offline selalu tersedia; AI Vision opsional di Setelan.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => scanInputRef.current?.click()}
                disabled={formBusy}
                className="py-2.5 rounded-xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white text-xs font-bold shadow-sm flex items-center justify-center gap-1.5 disabled:opacity-50 active:scale-[0.99] transition"
              >
                {isScanning ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Memindai...
                  </>
                ) : (
                  <>
                    <ScanLine className="w-4 h-4" /> Scan Struk
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => receiptInputRef.current?.click()}
                disabled={formBusy}
                className="py-2.5 rounded-xl bg-white border border-indigo-200 text-xs font-semibold text-violet-600 hover:border-violet-400 flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                {isProcessingReceipt ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Mengompres...
                  </>
                ) : (
                  <>
                    <Camera className="w-4 h-4" /> Foto Saja
                  </>
                )}
              </button>
            </div>

            <input
              ref={scanInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleScanReceiptChange}
              className="hidden"
            />
            <input
              ref={receiptInputRef}
              type="file"
              accept="image/*"
              onChange={handleReceiptChange}
              className="hidden"
            />

            {isScanning && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[10px] font-semibold text-violet-700">
                  <span className="flex items-center gap-1.5">
                    <Loader2 className="w-3 h-3 animate-spin" /> {scanProgress.label}
                  </span>
                  <span className="num-tabular">{scanProgress.percent}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-indigo-100 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-violet-500 to-indigo-500 transition-all duration-200"
                    style={{ width: `${Math.max(4, scanProgress.percent)}%` }}
                  />
                </div>
              </div>
            )}

            {hasReceipt && (
              <div className="space-y-2">
                <div className="relative rounded-xl overflow-hidden border border-indigo-100 bg-white">
                  <img
                    src={previewUrl}
                    alt="Pratinjau struk"
                    className="w-full max-h-36 object-contain"
                  />
                  <button
                    type="button"
                    onClick={handleRemoveReceipt}
                    disabled={formBusy}
                    className="absolute top-1.5 right-1.5 p-1.5 rounded-lg bg-white/90 text-rose-600 hover:bg-rose-50 shadow-sm disabled:opacity-50"
                    aria-label="Hapus Foto Struk"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <p className="text-[10px] text-slate-600 truncate">
                  {receiptBlob
                    ? `${receiptName || 'struk.webp'} • ${formatBytes(receiptBlob.size)} (WebP terkompresi)`
                    : existingReceipt?.name
                    ? `${existingReceipt.name} • ${formatBytes(existingReceipt.size || existingReceipt.blob?.size || 0)}`
                    : 'Struk tersimpan'}
                </p>
              </div>
            )}

            {scanNotice && (
              <p className="text-[10px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 leading-relaxed">
                {scanNotice}
              </p>
            )}

            {receiptError && (
              <p className="flex items-start gap-1.5 text-[11px] text-rose-600">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" /> {receiptError}
              </p>
            )}

            {scanError && (
              <p className="flex items-start gap-1.5 text-[11px] text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" /> {scanError}
              </p>
            )}

            {/* Hasil Scan: ringkasan + rincian barang yang bisa diedit */}
            {scan && (
              <div className="rounded-xl bg-white border border-violet-200 p-3 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">
                      {scan.merchant || 'Struk Belanja'}
                    </p>
                    <p className="text-[10px] text-slate-600 truncate">
                      {scan.date
                        ? new Date(`${scan.date}T00:00:00`).toLocaleDateString('id-ID', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })
                        : 'Tanggal tidak terbaca'}
                      {` • ${(scan.items || []).length} barang`}
                      {scan.confidence !== null && scan.confidence !== undefined
                        ? ` • akurasi ${Math.round(scan.confidence)}%`
                        : ''}
                    </p>
                  </div>
                  <span
                    className={`text-[9px] font-bold px-2 py-0.5 rounded-full border shrink-0 flex items-center gap-1 ${
                      scan.source === 'ai'
                        ? 'bg-violet-50 border-violet-200 text-violet-700'
                        : 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    }`}
                  >
                    {scan.source === 'ai' ? (
                      <>
                        <Sparkles className="w-2.5 h-2.5" /> AI Vision
                      </>
                    ) : (
                      <>
                        <ScanLine className="w-2.5 h-2.5" /> OCR Offline
                      </>
                    )}
                  </span>
                </div>

                {scanTotalMismatch && (
                  <div className="rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-2 space-y-1.5">
                    <p className="text-[10px] text-amber-700 leading-relaxed">
                      Total rincian barang ({formatRupiah(scanExpectedTotal)}) berbeda dengan total di struk ({formatRupiah(Number(scan.total) || 0)}).
                    </p>
                    <button
                      type="button"
                      onClick={applyItemsTotal}
                      className="text-[10px] font-bold px-2.5 py-1 rounded-lg bg-amber-500 text-white active:scale-95 transition"
                    >
                      Pakai total rincian ({formatRupiah(scanExpectedTotal)})
                    </button>
                  </div>
                )}

                {/* Daftar barang */}
                {(scan.items || []).length > 0 && (
                  <div className="space-y-2">
                    {scan.items.map((item, idx) => (
                      <div
                        key={idx}
                        className="rounded-xl bg-slate-50 border border-indigo-100 p-2 space-y-1.5"
                      >
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={item.name || ''}
                            onChange={(e) => updateScanItem(idx, 'name', e.target.value)}
                            placeholder="Nama barang"
                            className="flex-1 min-w-0 rounded-lg bg-white border border-indigo-100 px-2 py-1.5 text-[11px] font-semibold text-slate-900 focus:outline-none focus:border-violet-500"
                          />
                          <button
                            type="button"
                            onClick={() => removeScanItem(idx)}
                            className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 shrink-0"
                            aria-label={`Hapus ${item.name || 'barang'}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            inputMode="decimal"
                            step="any"
                            min="0"
                            value={item.qty}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) => updateScanItem(idx, 'qty', e.target.value)}
                            aria-label="Jumlah"
                            title="Jumlah"
                            className="w-12 rounded-lg bg-white border border-indigo-100 px-1.5 py-1 text-[11px] text-center text-slate-900 num-tabular focus:outline-none focus:border-violet-500"
                          />
                          <span className="text-[10px] text-slate-500">×</span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min="0"
                            value={item.unitPrice}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) => updateScanItem(idx, 'unitPrice', e.target.value)}
                            aria-label="Harga satuan"
                            title="Harga satuan"
                            className="flex-1 min-w-0 rounded-lg bg-white border border-indigo-100 px-2 py-1 text-[11px] text-slate-900 num-tabular focus:outline-none focus:border-violet-500"
                          />
                          <span className="text-[10px] text-slate-500">=</span>
                          <input
                            type="number"
                            inputMode="numeric"
                            min="0"
                            value={item.price}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) => updateScanItem(idx, 'price', e.target.value)}
                            aria-label="Total baris"
                            title="Total baris"
                            className="flex-1 min-w-0 rounded-lg bg-white border border-indigo-100 px-2 py-1 text-[11px] font-bold text-slate-900 num-tabular focus:outline-none focus:border-violet-500"
                          />
                        </div>
                        <p className="text-[9px] text-slate-500 text-right num-tabular">
                          {formatQty(item.qty)} × {formatRupiah(Number(item.unitPrice) || 0)} ={' '}
                          <span className="font-semibold text-slate-700">{formatRupiah(Number(item.price) || 0)}</span>
                        </p>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={addScanItem}
                      className="w-full py-1.5 rounded-lg border border-dashed border-indigo-200 text-[10px] font-semibold text-violet-600 hover:border-violet-400 flex items-center justify-center gap-1"
                    >
                      <Plus className="w-3 h-3" /> Tambah Barang
                    </button>
                  </div>
                )}

                {/* Ringkasan struk */}
                <div className="space-y-1 pt-1 border-t border-indigo-100 text-[10px]">
                  {Number(scan.subtotal) > 0 && (
                    <div className="flex justify-between text-slate-600">
                      <span>Subtotal</span>
                      <span className="num-tabular">{formatRupiah(Number(scan.subtotal) || 0)}</span>
                    </div>
                  )}
                  {Number(scan.discount) > 0 && (
                    <div className="flex justify-between text-emerald-700">
                      <span>Diskon</span>
                      <span className="num-tabular">-{formatRupiah(Number(scan.discount) || 0)}</span>
                    </div>
                  )}
                  {Number(scan.tax) > 0 && (
                    <div className="flex justify-between text-slate-600">
                      <span>Pajak / PPN</span>
                      <span className="num-tabular">{formatRupiah(Number(scan.tax) || 0)}</span>
                    </div>
                  )}
                  <div className="flex justify-between text-xs font-bold text-slate-900 pt-0.5">
                    <span>Total Struk</span>
                    <span className="num-tabular">{formatRupiah(Number(scan.total) || 0)}</span>
                  </div>
                  {(Number(scan.cash) > 0 || Number(scan.change) > 0) && (
                    <div className="flex justify-between text-slate-600">
                      <span>Tunai{Number(scan.cash) > 0 ? ` ${formatRupiah(Number(scan.cash))}` : ''}</span>
                      <span className="num-tabular">
                        {Number(scan.change) > 0 ? `Kembali ${formatRupiah(Number(scan.change))}` : ''}
                      </span>
                    </div>
                  )}
                  {scanItemsTotal > 0 && (
                    <div className="flex justify-between text-slate-500 pt-0.5">
                      <span>Jumlah rincian barang</span>
                      <span className="num-tabular">{formatRupiah(scanItemsTotal)}</span>
                    </div>
                  )}
                </div>

                {type === 'expense' && (scan.items || []).length > 0 && (
                  <ScanItemsLinkPanel
                    scanItems={scan.items}
                    mappings={scanMappings}
                    onChangeMappings={setScanMappings}
                    items={masterItems}
                    priceRecords={allPriceRecords}
                    excludeTxId={editingTx?.id ?? null}
                    thresholdPct={priceAlertThreshold}
                  />
                )}
              </div>
            )}
          </div>

          {/* Input Nominal + Tombol Cepat */}
          <div className="rounded-2xl bg-slate-50 border border-indigo-100 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-medium text-slate-600">Nominal</label>
              {rawAmount && (
                <button
                  type="button"
                  onClick={() => setRawAmount('')}
                  className="text-[10px] text-slate-600 hover:text-rose-700"
                >
                  Hapus angka
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xl font-bold text-slate-600">Rp</span>
              <input
                type="text"
                inputMode="numeric"
                placeholder="0"
                value={formattedAmount}
                onChange={handleAmountChange}
                className="w-full bg-transparent text-3xl font-bold text-slate-900 num-tabular focus:outline-none placeholder:text-slate-500"
                autoFocus={!isEdit && !startWithScan}
              />
            </div>
            <div className="flex gap-1.5 pt-1">
              {QUICK_AMOUNTS.map((q) => (
                <button
                  key={q.value}
                  type="button"
                  onClick={() => handleAddQuickAmount(q.value)}
                  className="flex-1 py-1.5 rounded-lg bg-white border border-indigo-100 hover:border-violet-300 text-[11px] font-semibold text-violet-600 active:scale-95 transition"
                >
                  {q.label}
                </button>
              ))}
            </div>
          </div>

          {/* Pilihan Dompet */}
          {type === 'transfer' ? (
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
              <div>
                <label className="text-[11px] font-medium text-slate-600 block mb-1.5">
                  Dari Kartu
                </label>
                <select
                  value={walletId}
                  onChange={(e) => setWalletId(e.target.value)}
                  className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-violet-500"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
                </select>
              </div>
              <ArrowRight className="w-4 h-4 text-violet-600 mt-5" />
              <div>
                <label className="text-[11px] font-medium text-slate-600 block mb-1.5">
                  Ke Kartu
                </label>
                <select
                  value={toWalletId}
                  onChange={(e) => setToWalletId(e.target.value)}
                  className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-violet-500"
                >
                  {wallets.map((w) => (
                    <option key={w.id} value={w.id}>{w.name}</option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            <div>
              <label className="text-[11px] font-medium text-slate-600 block mb-1.5">
                Kartu / Dompet
              </label>
              <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {wallets.map((w) => {
                  const selected = String(w.id) === String(walletId);
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => setWalletId(String(w.id))}
                      className={`px-3.5 py-2.5 rounded-xl border text-left shrink-0 transition ${
                        selected
                          ? 'bg-violet-100 border-violet-500 text-slate-900'
                          : 'bg-slate-50 border-indigo-100 text-slate-600'
                      }`}
                    >
                      <p className="text-xs font-semibold">{w.name}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Pilihan Kategori */}
          {type !== 'transfer' && (
            <div>
              <label className="text-[11px] font-medium text-slate-600 block mb-1.5">
                Kategori
              </label>
              <div className="grid grid-cols-4 gap-2">
                {filteredCategories.map((cat) => {
                  const Icon = getIcon(cat.icon);
                  const selected = String(cat.id) === String(effectiveCategoryId);
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategoryId(String(cat.id))}
                      className={`flex flex-col items-center gap-1.5 p-2.5 rounded-xl border transition ${
                        selected
                          ? 'bg-indigo-50 border-violet-500 text-slate-900'
                          : 'bg-slate-50 border-indigo-100 text-slate-600'
                      }`}
                    >
                      <div
                        className="w-8 h-8 rounded-lg flex items-center justify-center"
                        style={{ backgroundColor: `${cat.color}20`, color: cat.color }}
                      >
                        <Icon className="w-4 h-4" />
                      </div>
                      <span className="text-[10px] font-medium truncate w-full text-center">
                        {cat.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Tanggal & Catatan */}
          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="text-[11px] font-medium text-slate-600 block mb-1.5">
                Tanggal
              </label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3 py-2.5 text-xs text-slate-900 focus:outline-none focus:border-violet-500"
              />
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-600 block mb-1.5">
                Catatan
              </label>
              <input
                type="text"
                placeholder="Contoh: Kopi"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full rounded-xl bg-slate-50 border border-indigo-100 px-3 py-2.5 text-xs text-slate-900 focus:outline-none focus:border-violet-500 placeholder:text-slate-500"
              />
            </div>
          </div>

          {/* Rincian Barang/Jasa Manual (Opsional, khusus pengeluaran tanpa scan items) */}
          {type === 'expense' && !(scan && (scan.items || []).length > 0) && (
            <ManualPriceLinesSection
              lines={manualLines}
              onChangeLines={setManualLines}
              merchant={merchantInput}
              onChangeMerchant={setMerchantInput}
              items={masterItems}
              priceRecords={allPriceRecords}
              excludeTxId={editingTx?.id ?? null}
              thresholdPct={priceAlertThreshold}
              currentTxAmount={Number(rawAmount) || 0}
              onApplyTotal={(sum) => {
                setRawAmount(String(sum));
                setError('');
              }}
              defaultOpen={manualLines.length > 0}
            />
          )}

          {error && (
            <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={formBusy}
            className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 text-white font-bold text-sm shadow-lg shadow-violet-500/25 active:scale-[0.99] transition disabled:opacity-50"
          >
            {isSaving ? 'Menyimpan...' : isEdit ? 'Simpan Perubahan' : 'Simpan Transaksi'}
          </button>
        </form>
      </div>
    </div>
  );
}
