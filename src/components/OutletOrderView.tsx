import {
  AlertCircle,
  ArrowDownToLine,
  ArrowLeft,
  ArrowUpFromLine,
  CalendarDays,
  Check,
  Clock,
  FileDown,
  History,
  ImageDown,
  Lock,
  Minus,
  PackageX,
  Plus,
  Search,
  ShoppingCart,
  Store,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { submitOutletOrder } from '../services/warehouseService';
import {
  BLUEPRINT_LIMITS,
  type Category,
  type DeliveryOrder,
  type DeliveryOrderItem,
  type Language,
  type OrderStatus,
  type Outlet,
  type Product,
  type StockTransaction,
  type TeamMember,
} from '../types';
import { getTodayDateKey } from '../utils/export';
import {
  downloadArchiveReportAsImage,
  downloadArchiveReportAsPdf,
  downloadOrderAsImage,
  downloadOrderAsPdf,
  type ArchiveReportRow,
} from '../utils/orderExport';

interface OutletOrderViewProps {
  lang: Language;
  outlets: Outlet[];
  categories: Category[];
  products: Product[];
  deliveryOrders: DeliveryOrder[];
  deliveryOrderItems: DeliveryOrderItem[];
  transactions: StockTransaction[];
  teamMembers: TeamMember[];
  user: User;
  currentDisplayName: string;
  assignedOutletId?: string;
  focusedOutletId?: string | null;
  allowedEmails: string[];
  isSuperAdmin: boolean;
  onBack: () => void;
  onOpenAddOutlet: () => void;
  onActiveOutletChange?: (
    activity: { outletId: string; outletName: string; taskLabel: string } | null,
  ) => void;
  onOrderSubmitted: (msg: string, orderId?: string) => void;
}

function formatTs(ts?: { toDate?: () => Date } | null): string {
  const d = ts?.toDate?.();
  if (!d) return '';
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getStatusBadge(order: DeliveryOrder, isMs: boolean): { label: string; cls: string } {
  const status: OrderStatus = order.status || 'delivered';
  switch (status) {
    case 'pending_review':
      return {
        label: isMs ? 'Menunggu Semakan' : 'Pending Review',
        cls: 'bg-amber-50 text-amber-800 border-amber-200',
      };
    case 'received':
      return {
        label: isMs ? 'Diterima' : 'Received',
        cls: 'bg-blue-50 text-blue-800 border-blue-200',
      };
    case 'picking':
      return {
        label: isMs ? 'Sedang Diambil' : 'Warehouse Picking',
        cls: 'bg-indigo-50 text-indigo-800 border-indigo-200',
      };
    case 'ready_for_move':
      return {
        label: isMs ? 'Sedia Dihantar' : 'Ready for Move',
        cls: 'bg-cyan-50 text-cyan-800 border-cyan-200',
      };
    case 'out_for_delivery':
      return {
        label: isMs ? 'Dalam Penghantaran' : 'Out for Delivery',
        cls: 'bg-orange-50 text-orange-800 border-orange-200',
      };
    case 'delivered':
    default:
      return {
        label: isMs ? 'Dihantar' : 'Delivered',
        cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
      };
  }
}

export function OutletOrderView({
  lang,
  outlets,
  categories,
  products,
  deliveryOrders,
  deliveryOrderItems,
  transactions,
  teamMembers,
  user,
  currentDisplayName,
  assignedOutletId,
  focusedOutletId,
  allowedEmails,
  isSuperAdmin,
  onBack,
  onOpenAddOutlet,
  onActiveOutletChange,
  onOrderSubmitted,
}: OutletOrderViewProps) {
  const isMs = lang === 'ms';
  const todayKey = getTodayDateKey();

  const activeOutlets = useMemo(() => outlets.filter((o) => o.active), [outlets]);

  // Lock outlet selection strictly to assignedOutletId for non-admin users who have one assigned
  const cleanAssignedOutletId = (assignedOutletId || '').trim();
  const isOutletLocked = !isSuperAdmin && Boolean(cleanAssignedOutletId);

  const visibleOutlets = useMemo(() => {
    if (isOutletLocked) {
      return activeOutlets.filter((o) => o.id === cleanAssignedOutletId);
    }
    return activeOutlets;
  }, [activeOutlets, isOutletLocked, cleanAssignedOutletId]);

  const [subView, setSubView] = useState<'order' | 'history'>('order');
  const [selectedOutletId, setSelectedOutletId] = useState<string>(() => {
    if (isOutletLocked) return cleanAssignedOutletId;
    if (focusedOutletId && activeOutlets.some((o) => o.id === focusedOutletId)) {
      return focusedOutletId;
    }
    if (cleanAssignedOutletId && activeOutlets.some((o) => o.id === cleanAssignedOutletId)) {
      return cleanAssignedOutletId;
    }
    return activeOutlets[0]?.id || '';
  });

  const [orderDateKey, setOrderDateKey] = useState(todayKey);
  const [note, setNote] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [showSelectedOnly, setShowSelectedOnly] = useState(false);
  const [qtyMap, setQtyMap] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Check Stock Status modal state (only for No Stock items)
  const [statusProductId, setStatusProductId] = useState<string | null>(null);

  // Date-wise order history filters & export state
  const [historyDateFilter, setHistoryDateFilter] = useState('');
  const [historySearch, setHistorySearch] = useState('');
  const [busyExportKey, setBusyExportKey] = useState<string | null>(null);
  const [proofViewerOrder, setProofViewerOrder] = useState<DeliveryOrder | null>(null);

  useEffect(() => {
    if (isOutletLocked) {
      setSelectedOutletId(cleanAssignedOutletId);
      return;
    }
    if (focusedOutletId && activeOutlets.some((o) => o.id === focusedOutletId)) {
      setSelectedOutletId(focusedOutletId);
      return;
    }
    if (!selectedOutletId && cleanAssignedOutletId && activeOutlets.some((o) => o.id === cleanAssignedOutletId)) {
      setSelectedOutletId(cleanAssignedOutletId);
      return;
    }
    if (!selectedOutletId && activeOutlets.length > 0) {
      setSelectedOutletId(activeOutlets[0].id);
    }
  }, [isOutletLocked, cleanAssignedOutletId, focusedOutletId, activeOutlets, selectedOutletId]);

  const selectedOutlet = useMemo(
    () => visibleOutlets.find((o) => o.id === selectedOutletId) || null,
    [visibleOutlets, selectedOutletId],
  );

  useEffect(() => {
    if (!onActiveOutletChange) return;
    if (selectedOutlet) {
      onActiveOutletChange({
        outletId: selectedOutlet.id,
        outletName: selectedOutlet.name,
        taskLabel:
          subView === 'history'
            ? isMs
              ? 'Sejarah Pesanan Outlet'
              : 'Outlet Date-Wise Orders'
            : isMs
              ? 'Pesanan Outlet'
              : 'Placing Outlet Order',
      });
    } else {
      onActiveOutletChange(null);
    }
  }, [selectedOutlet, subView, isMs, onActiveOutletChange]);

  useEffect(() => {
    return () => {
      onActiveOutletChange?.(null);
    };
  }, [onActiveOutletChange]);

  const categoryList = useMemo(() => {
    const map = new Map<string, { id: string; name: string; count: number }>();
    for (const c of categories) {
      map.set(c.id, { id: c.id, name: c.name, count: 0 });
    }
    for (const p of products) {
      const entry = map.get(p.categoryId);
      if (entry) {
        entry.count += 1;
      } else {
        map.set(p.categoryId, {
          id: p.categoryId,
          name: p.categoryName || 'General',
          count: 1,
        });
      }
    }
    return Array.from(map.values())
      .filter((c) => c.count > 0)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [categories, products]);

  const getQtyNum = (productId: string): number => {
    const n = Number(qtyMap[productId] || 0);
    return Number.isFinite(n) && n > 0 ? n : 0;
  };

  const setProductQty = (productId: string, rawVal: string) => {
    setErrorMsg(null);
    if (rawVal === '') {
      setQtyMap((prev) => {
        const next = { ...prev };
        delete next[productId];
        return next;
      });
      return;
    }
    const parsed = Number(rawVal);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    if (parsed === 0) {
      setQtyMap((prev) => {
        const next = { ...prev };
        delete next[productId];
        return next;
      });
      return;
    }
    setQtyMap((prev) => ({ ...prev, [productId]: rawVal }));
  };

  const stepProductQty = (product: Product, delta: number) => {
    const current = getQtyNum(product.id);
    const next = Math.max(0, current + delta);
    setProductQty(product.id, next === 0 ? '' : String(next));
  };

  const groupedSections = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = products.filter((p) => {
      if (selectedCategoryId !== 'all' && p.categoryId !== selectedCategoryId) return false;
      if (showSelectedOnly && getQtyNum(p.id) <= 0) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q)
      );
    });

    const groups = new Map<string, { categoryId: string; categoryName: string; items: Product[] }>();
    for (const p of filtered) {
      const key = p.categoryId || 'general';
      const existing = groups.get(key);
      if (existing) {
        existing.items.push(p);
      } else {
        groups.set(key, {
          categoryId: key,
          categoryName: p.categoryName || 'General',
          items: [p],
        });
      }
    }

    const result = Array.from(groups.values()).sort((a, b) =>
      a.categoryName.localeCompare(b.categoryName),
    );
    for (const grp of result) {
      grp.items.sort((a, b) => a.sku.localeCompare(b.sku));
    }
    return result;
  }, [products, selectedCategoryId, showSelectedOnly, search, qtyMap]);

  const { selectedEntries, totalSelectedQty } = useMemo(() => {
    const entries: Array<{ product: Product; qty: number }> = [];
    let total = 0;
    for (const p of products) {
      const q = getQtyNum(p.id);
      if (q > 0) {
        entries.push({ product: p, qty: q });
        total += q;
      }
    }
    return { selectedEntries: entries, totalSelectedQty: total };
  }, [products, qtyMap]);

  // Live product & recent update timeline for the Check Stock Status modal
  const statusProduct = useMemo(
    () => (statusProductId ? products.find((p) => p.id === statusProductId) || null : null),
    [products, statusProductId],
  );

  const statusUpdates = useMemo(() => {
    if (!statusProduct) {
      return {
        recentTxs: [] as StockTransaction[],
        lastIn: null as StockTransaction | null,
        lastOut: null as StockTransaction | null,
        lastUpdatedLabel: '',
      };
    }

    const matchingTxs = transactions
      .filter((tx) => tx.productId === statusProduct.id)
      .sort((a, b) => {
        const ta = a.createdAt?.toMillis?.() ?? 0;
        const tb = b.createdAt?.toMillis?.() ?? 0;
        if (tb !== ta) return tb - ta;
        return b.dateKey.localeCompare(a.dateKey);
      });

    const lastIn = matchingTxs.find((t) => t.type === 'IN') || null;
    const lastOut = matchingTxs.find((t) => t.type === 'OUT') || null;

    const prodMs = statusProduct.updatedAt?.toMillis?.() ?? statusProduct.createdAt?.toMillis?.() ?? 0;
    const latestTxMs = matchingTxs[0]?.createdAt?.toMillis?.() ?? 0;

    let lastUpdatedLabel = '';
    if (prodMs >= latestTxMs && prodMs > 0) {
      lastUpdatedLabel = formatTs(statusProduct.updatedAt || statusProduct.createdAt);
    } else if (matchingTxs[0]) {
      lastUpdatedLabel = formatTs(matchingTxs[0].createdAt) || matchingTxs[0].dateKey;
    }

    return {
      recentTxs: matchingTxs.slice(0, 6),
      lastIn,
      lastOut,
      lastUpdatedLabel,
    };
  }, [statusProduct, transactions]);

  // Date-wise orders & old stock records scoped to the Outlet Manager's outlet (or selected outlet)
  const orderItemsByOrderId = useMemo(() => {
    const map = new Map<string, DeliveryOrderItem[]>();
    for (const item of deliveryOrderItems) {
      const arr = map.get(item.orderId) || [];
      arr.push(item);
      map.set(item.orderId, arr);
    }
    return map;
  }, [deliveryOrderItems]);

  const scopedOutletId = isOutletLocked
    ? cleanAssignedOutletId
    : selectedOutlet?.id || '';

  const scopedOutletName = isOutletLocked
    ? visibleOutlets[0]?.name ||
      outlets.find((o) => o.id === cleanAssignedOutletId)?.name ||
      'Assigned Outlet'
    : selectedOutlet?.name || 'All Outlets';

  const { dateBuckets, allHistoryDates, allFilteredRows, totalOrderCount, totalOldStockCount } = useMemo(() => {
    const q = historySearch.trim().toLowerCase();

    type DateBucket = {
      dateKey: string;
      orders: Array<{ order: DeliveryOrder; items: DeliveryOrderItem[] }>;
      oldStockTxs: StockTransaction[];
      reportRows: ArchiveReportRow[];
      totalUnits: number;
    };

    const map = new Map<string, DateBucket>();
    const dateSet = new Set<string>();
    const coveredOrderNos = new Set<string>();
    let orderCnt = 0;
    let oldStockCnt = 0;

    const ensureBucket = (dateKey: string): DateBucket => {
      let b = map.get(dateKey);
      if (!b) {
        b = {
          dateKey,
          orders: [],
          oldStockTxs: [],
          reportRows: [],
          totalUnits: 0,
        };
        map.set(dateKey, b);
      }
      return b;
    };

    for (const order of deliveryOrders) {
      if (scopedOutletId && order.outletId !== scopedOutletId) continue;
      if (order.orderNo) coveredOrderNos.add(order.orderNo);
      if (order.dateKey) dateSet.add(order.dateKey);

      if (historyDateFilter && order.dateKey !== historyDateFilter) continue;

      const items = orderItemsByOrderId.get(order.id) || [];
      if (q) {
        const hay = `${order.orderNo} ${order.outletName} ${order.note} ${order.createdByName} ${items
          .map((i) => `${i.sku} ${i.productName}`)
          .join(' ')}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }

      const bucket = ensureBucket(order.dateKey);
      bucket.orders.push({ order, items });
      bucket.totalUnits += Number(order.totalQty) || 0;
      orderCnt += 1;

      for (const item of items) {
        bucket.reportRows.push({
          dateKey: order.dateKey,
          outletName: order.outletName,
          sku: item.sku,
          productName: item.productName,
          categoryName: item.categoryName,
          unit: item.unit,
          quantity: item.quantity,
          userName: order.createdByName || order.assignedName || 'Manager',
          refNo: order.orderNo,
        });
      }
    }

    for (const tx of transactions) {
      if (tx.type !== 'OUT') continue;
      if (scopedOutletId && tx.outletId !== scopedOutletId) continue;
      if (!tx.outletId && !tx.outletName) continue;
      if (tx.referenceNo && coveredOrderNos.has(tx.referenceNo)) continue;
      if (tx.dateKey) dateSet.add(tx.dateKey);

      if (historyDateFilter && tx.dateKey !== historyDateFilter) continue;
      if (q) {
        const hay = `${tx.referenceNo} ${tx.outletName} ${tx.sku} ${tx.productName} ${tx.note} ${tx.performedByName}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }

      const bucket = ensureBucket(tx.dateKey);
      bucket.oldStockTxs.push(tx);
      bucket.totalUnits += Number(tx.quantity) || 0;
      oldStockCnt += 1;

      bucket.reportRows.push({
        dateKey: tx.dateKey,
        outletName: tx.outletName || scopedOutletName,
        sku: tx.sku,
        productName: `${tx.productName} [Old Stock]`,
        categoryName: tx.categoryName,
        unit: tx.unit,
        quantity: tx.quantity,
        userName: tx.performedByName || 'Warehouse',
        refNo: tx.referenceNo || 'OLD-STOCK',
      });
    }

    const sortedBuckets = Array.from(map.values()).sort((a, b) =>
      b.dateKey.localeCompare(a.dateKey),
    );
    const flatRows = sortedBuckets.flatMap((b) => b.reportRows);

    return {
      dateBuckets: sortedBuckets,
      allHistoryDates: Array.from(dateSet).sort((a, b) => b.localeCompare(a)),
      allFilteredRows: flatRows,
      totalOrderCount: orderCnt,
      totalOldStockCount: oldStockCnt,
    };
  }, [
    deliveryOrders,
    orderItemsByOrderId,
    transactions,
    scopedOutletId,
    scopedOutletName,
    historyDateFilter,
    historySearch,
  ]);

  const totalHistoryEntries = totalOrderCount + totalOldStockCount;

  const handleSubmitOrder = async () => {
    setErrorMsg(null);
    if (!selectedOutlet) {
      setErrorMsg(isMs ? 'Sila pilih outlet.' : 'Please select an outlet.');
      return;
    }
    if (isOutletLocked && selectedOutlet.id !== cleanAssignedOutletId) {
      setErrorMsg(
        isMs
          ? 'Anda hanya dibenarkan membuat pesanan untuk outlet yang ditetapkan.'
          : 'You are only permitted to order for your assigned outlet.',
      );
      return;
    }
    if (selectedEntries.length === 0) {
      setErrorMsg(
        isMs
          ? 'Sila pilih sekurang-kurangnya satu item untuk dipesan.'
          : 'Select at least one item to order.',
      );
      return;
    }

    setSubmitting(true);
    try {
      const performerEmail = (user.email || '').trim().toLowerCase();
      const matched = teamMembers.find((m) => m.email.trim().toLowerCase() === performerEmail);
      const performerName =
        currentDisplayName || matched?.name || user.displayName || performerEmail.split('@')[0] || 'Manager';

      const result = await submitOutletOrder({
        outlet: selectedOutlet,
        items: selectedEntries.map((e) => ({ productId: e.product.id, quantity: e.qty })),
        note,
        dateKey: orderDateKey,
        performedByUid: user.uid,
        performedByName: performerName,
        performedByEmail: performerEmail,
        allowedEmails,
      });

      setQtyMap({});
      setNote('');
      onOrderSubmitted(
        isMs
          ? `Pesanan ${result.orderNo} untuk ${selectedOutlet.name} telah dihantar untuk semakan.`
          : `Order ${result.orderNo} submitted for ${selectedOutlet.name} — awaiting Order Receiver review.`,
        result.orderId,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to submit outlet order.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadDateReport = async (
    dateKey: string,
    rows: ArchiveReportRow[],
    kind: 'pdf' | 'image',
  ) => {
    if (rows.length === 0) return;
    setBusyExportKey(`${dateKey}_${kind}`);
    try {
      const payload = {
        title: isMs ? 'REKOD PESANAN OUTLET HARIAN' : 'OUTLET DAILY ORDER RECORD',
        subtitle: `${scopedOutletName} · ${dateKey}`,
        rows,
        fileNameBase: `Ahmads-${scopedOutletName}-${dateKey}`,
        lang,
      };
      if (kind === 'pdf') {
        await downloadArchiveReportAsPdf(payload);
      } else {
        await downloadArchiveReportAsImage(payload);
      }
    } finally {
      setBusyExportKey(null);
    }
  };

  const handleDownloadAllHistory = async (kind: 'pdf' | 'image') => {
    if (allFilteredRows.length === 0) return;
    setBusyExportKey(`all_${kind}`);
    const dateLabel = historyDateFilter || 'All-Dates';
    try {
      const payload = {
        title: isMs ? 'REKOD PESANAN & STOK LAMA OUTLET' : 'OUTLET ORDERS & OLD STOCK REPORT',
        subtitle: `${scopedOutletName} · ${dateLabel}`,
        rows: allFilteredRows,
        fileNameBase: `Ahmads-${scopedOutletName}-${dateLabel}`,
        lang,
      };
      if (kind === 'pdf') {
        await downloadArchiveReportAsPdf(payload);
      } else {
        await downloadArchiveReportAsImage(payload);
      }
    } finally {
      setBusyExportKey(null);
    }
  };

  return (
    <div className="space-y-4 pb-6">
      {/* Header Card with Order vs Date-Wise Orders Switcher */}
      <section className="bg-white border border-slate-200 rounded-xl px-4 sm:px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{isMs ? 'Kembali' : 'Back'}</span>
          </button>
          <div>
            <h1 className="font-display text-base sm:text-lg font-bold text-slate-900">
              {subView === 'history'
                ? isMs
                  ? 'Pesanan Mengikut Tarikh (Termasuk Stok Lama)'
                  : 'Date-Wise Outlet Orders (Old Stock Included)'
                : isMs
                  ? 'Pesanan Outlet'
                  : 'Outlet Order'}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {subView === 'history'
                ? isMs
                  ? 'Lihat pesanan mengikut tarikh termasuk stok lama dan muat turun PDF / Imej bersaiz A4.'
                  : 'View date-wise outlet orders including old stock and download in A4 PDF or A4 Image.'
                : isMs
                  ? 'Pilih item mengikut kategori. Untuk item tiada stok, tekan Semak Status Stok untuk kemaskini terkini.'
                  : 'Select items by category. Use Check Stock Status on out-of-stock items for the latest update.'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl self-start lg:self-auto shrink-0">
          <button
            type="button"
            onClick={() => setSubView('order')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              subView === 'order'
                ? 'bg-white text-blue-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            <span>{isMs ? 'Buat Pesanan' : 'New Order'}</span>
          </button>
          <button
            type="button"
            onClick={() => setSubView('history')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold rounded-lg transition-colors whitespace-nowrap tabular-nums ${
              subView === 'history'
                ? 'bg-white text-blue-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>
              {isMs ? 'Pesanan Mengikut Tarikh' : 'Date-Wise Orders'} ({totalHistoryEntries})
            </span>
          </button>
        </div>
      </section>

      {/* Outlet Selection Banner (Shared across New Order and Date-Wise Orders) */}
      {visibleOutlets.length === 0 ? (
        <section className="bg-white border border-slate-200 rounded-xl py-12 px-4 text-center space-y-3">
          <Store className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm text-slate-600">
            {isOutletLocked
              ? isMs
                ? 'Outlet yang ditetapkan untuk akaun ini tidak ditemui.'
                : 'Your assigned outlet was not found. Please contact Super Admin.'
              : isMs
                ? 'Tiada outlet aktif ditemui.'
                : 'No active outlets found.'}
          </p>
          {isSuperAdmin && (
            <button
              type="button"
              onClick={onOpenAddOutlet}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-blue-700 rounded-lg"
            >
              <Plus className="w-4 h-4" />
              <span>{isMs ? 'Tambah Outlet' : 'Add Outlet'}</span>
            </button>
          )}
        </section>
      ) : (
        <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
          <div>
            <p className="text-xs font-semibold text-slate-700 mb-2">
              {isOutletLocked
                ? isMs
                  ? '1. Outlet Tugasan Anda'
                  : '1. Assigned Outlet'
                : isMs
                  ? '1. Pilih Outlet'
                  : '1. Select Outlet'}
            </p>

            {isOutletLocked && selectedOutlet ? (
              <div className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] text-xs font-bold text-blue-900 bg-blue-50 border border-blue-200 rounded-lg">
                <Lock className="w-3.5 h-3.5 text-blue-700 shrink-0" />
                <span>{selectedOutlet.name}</span>
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {visibleOutlets.map((o) => {
                  const active = o.id === selectedOutletId;
                  return (
                    <button
                      key={o.id}
                      type="button"
                      onClick={() => setSelectedOutletId(o.id)}
                      className={`px-3.5 py-2 min-h-[42px] text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-blue-700 text-white border-blue-700'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {o.name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {subView === 'order' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
              <div>
                <label
                  htmlFor="outlet-order-date"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  {isMs ? 'Tarikh Pesanan' : 'Order Date'}
                </label>
                <input
                  id="outlet-order-date"
                  type="date"
                  value={orderDateKey}
                  onChange={(e) => setOrderDateKey(e.target.value)}
                  className="w-full px-3 py-2 min-h-[42px] text-sm font-mono border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label
                  htmlFor="outlet-order-note"
                  className="block text-xs font-semibold text-slate-700 mb-1"
                >
                  {isMs ? 'Nota Pesanan (Pilihan)' : 'Order Note (Optional)'}
                </label>
                <input
                  id="outlet-order-note"
                  type="text"
                  maxLength={BLUEPRINT_LIMITS.txNoteMax}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder={isMs ? 'Segera / penghantaran petang / catatan...' : 'Urgent / afternoon drop / notes...'}
                  className="w-full px-3 py-2 min-h-[42px] text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>
          )}
        </section>
      )}

      {/* SUBVIEW 1: NEW ORDER (Category-Wise List — No Available Stock Counts, Check Stock Status on No-Stock Items) */}
      {subView === 'order' && selectedOutlet && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 sm:px-6 py-4 border-b border-slate-200 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-900">
                  {isMs
                    ? `2. ${selectedOutlet.name} — Pilih Item Pesanan`
                    : `2. ${selectedOutlet.name} — Select Order Items`}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isMs
                    ? `${products.length} item disenaraikan mengikut kategori. Tekan "Semak Status Stok" untuk item yang tiada stok.`
                    : `${products.length} items listed by category. Click "Check Stock Status" beside any out-of-stock item.`}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1 sm:w-56">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={isMs ? 'Cari item atau SKU...' : 'Search item or SKU...'}
                    className="w-full pl-9 pr-3 py-2 min-h-[40px] text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setShowSelectedOnly((v) => !v)}
                  className={`px-3 py-2 min-h-[40px] text-xs font-semibold rounded-lg border whitespace-nowrap shrink-0 transition-colors ${
                    showSelectedOnly
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {isMs ? 'Dipilih' : 'Selected'} ({selectedEntries.length})
                </button>
              </div>
            </div>

            {categoryList.length > 0 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-0.5">
                <button
                  type="button"
                  onClick={() => setSelectedCategoryId('all')}
                  className={`px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg border whitespace-nowrap shrink-0 ${
                    selectedCategoryId === 'all'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {isMs ? 'Semua Kategori' : 'All Categories'} ({products.length})
                </button>
                {categoryList.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedCategoryId(c.id)}
                    className={`px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg border whitespace-nowrap shrink-0 ${
                      selectedCategoryId === c.id
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {c.name} ({c.count})
                  </button>
                ))}
              </div>
            )}
          </div>

          {products.length === 0 ? (
            <div className="py-12 px-4 text-center text-sm text-slate-500">
              {isMs
                ? 'Tiada item stok ditemui dalam senarai gudang.'
                : 'No stock items found in catalog.'}
            </div>
          ) : groupedSections.length === 0 ? (
            <div className="py-10 px-4 text-center text-sm text-slate-500">
              {showSelectedOnly
                ? isMs
                  ? 'Tiada item dipilih lagi.'
                  : 'No items selected yet.'
                : isMs
                  ? 'Tiada item sepadan dengan carian ini.'
                  : 'No items match this filter.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {groupedSections.map((group) => (
                <div key={group.categoryId}>
                  <div className="px-4 sm:px-6 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <span className="text-xs font-bold tracking-wide text-slate-800 uppercase">
                      {group.categoryName}
                    </span>
                    <span className="text-xs font-mono text-slate-500 tabular-nums">
                      {group.items.length} item
                    </span>
                  </div>

                  {/* Mobile Rows (< lg) — Available stock hidden; Check Stock Status beside No Stock items */}
                  <div className="divide-y divide-slate-100 lg:hidden">
                    {group.items.map((p) => {
                      const valStr = qtyMap[p.id] ?? '';
                      const numVal = getQtyNum(p.id);
                      const isNoStock = Number(p.currentStock) <= 0;

                      return (
                        <div
                          key={p.id}
                          className={`p-4 space-y-2.5 ${
                            numVal > 0 ? 'bg-blue-50/40' : isNoStock ? 'bg-amber-50/25' : ''
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="text-[11px] font-mono text-slate-500">{p.sku}</p>
                                {isNoStock && (
                                  <span className="text-[11px] font-semibold text-amber-800 bg-amber-100 border border-amber-200 px-1.5 py-0.5 rounded">
                                    {isMs ? 'Tiada Stok' : 'No Stock'}
                                  </span>
                                )}
                              </div>
                              <p className="text-sm font-semibold text-slate-900 leading-snug mt-0.5">
                                {p.name}
                              </p>
                              <p className="text-xs text-slate-500 mt-0.5">
                                {isMs ? 'Unit:' : 'Unit:'} <span className="font-mono">{p.unit}</span>
                              </p>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={numVal <= 0}
                                onClick={() => stepProductQty(p, -1)}
                                aria-label={`Decrease ${p.name}`}
                                className="w-11 h-11 flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 disabled:opacity-35"
                              >
                                <Minus className="w-4 h-4" />
                              </button>
                              <input
                                type="number"
                                min={0}
                                step="any"
                                value={valStr}
                                placeholder="0"
                                onChange={(e) => setProductQty(p.id, e.target.value)}
                                aria-label={`Order qty for ${p.name}`}
                                className={`w-16 h-11 px-1.5 text-center text-sm font-mono tabular-nums border rounded-lg bg-white focus:outline-none focus:ring-2 ${
                                  numVal > 0
                                    ? 'border-blue-600 text-blue-800 font-bold focus:ring-blue-600'
                                    : 'border-slate-200 text-slate-900 focus:ring-blue-600'
                                }`}
                              />
                              <button
                                type="button"
                                onClick={() => stepProductQty(p, 1)}
                                aria-label={`Increase ${p.name}`}
                                className="w-11 h-11 flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700"
                              >
                                <Plus className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          {isNoStock && (
                            <div>
                              <button
                                type="button"
                                onClick={() => setStatusProductId(p.id)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-lg transition-colors"
                              >
                                <Clock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                                <span>{isMs ? 'Semak Status Stok' : 'Check Stock Status'}</span>
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop Table (lg+) — Available stock hidden; Check Stock Status beside No Stock items */}
                  <div className="hidden lg:block overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 bg-white text-xs font-medium text-slate-500">
                          <th className="py-2.5 px-6 w-32">SKU</th>
                          <th className="py-2.5 px-4">{isMs ? 'Nama Item' : 'Item Name'}</th>
                          <th className="py-2.5 px-4 w-28">{isMs ? 'Unit' : 'Unit'}</th>
                          <th className="py-2.5 px-4 w-56">{isMs ? 'Status Stok' : 'Stock Status'}</th>
                          <th className="py-2.5 px-6 text-right w-56">
                            {isMs ? 'Kuantiti Pesanan' : 'Order Qty'}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {group.items.map((p) => {
                          const valStr = qtyMap[p.id] ?? '';
                          const numVal = getQtyNum(p.id);
                          const isNoStock = Number(p.currentStock) <= 0;

                          return (
                            <tr
                              key={p.id}
                              className={
                                numVal > 0
                                  ? 'bg-blue-50/40'
                                  : isNoStock
                                    ? 'bg-amber-50/25 hover:bg-amber-50/45'
                                    : 'hover:bg-slate-50'
                              }
                            >
                              <td className="py-2.5 px-6 font-mono text-xs text-slate-600 whitespace-nowrap">
                                {p.sku}
                              </td>
                              <td className="py-2.5 px-4 font-medium text-slate-900">{p.name}</td>
                              <td className="py-2.5 px-4 text-xs font-mono text-slate-600 whitespace-nowrap">
                                {p.unit}
                              </td>
                              <td className="py-2.5 px-4 whitespace-nowrap">
                                {isNoStock ? (
                                  <div className="inline-flex items-center gap-2">
                                    <span className="text-[11px] font-semibold text-amber-800 bg-amber-100 border border-amber-200 px-2 py-0.5 rounded">
                                      {isMs ? 'Tiada Stok' : 'No Stock'}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => setStatusProductId(p.id)}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-amber-900 bg-white hover:bg-amber-100 border border-amber-300 rounded-lg transition-colors"
                                    >
                                      <Clock className="w-3.5 h-3.5 text-amber-700" />
                                      <span>{isMs ? 'Semak Status Stok' : 'Check Stock Status'}</span>
                                    </button>
                                  </div>
                                ) : (
                                  <span className="text-xs text-slate-400">—</span>
                                )}
                              </td>
                              <td className="py-2.5 px-6 text-right whitespace-nowrap">
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  <button
                                    type="button"
                                    disabled={numVal <= 0}
                                    onClick={() => stepProductQty(p, -1)}
                                    aria-label={`Decrease ${p.name}`}
                                    className="w-8 h-8 flex items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-35"
                                  >
                                    <Minus className="w-3.5 h-3.5" />
                                  </button>
                                  <input
                                    type="number"
                                    min={0}
                                    step="any"
                                    value={valStr}
                                    placeholder="0"
                                    onChange={(e) => setProductQty(p.id, e.target.value)}
                                    aria-label={`Order qty for ${p.name}`}
                                    className={`w-20 h-8 px-2 text-right text-sm font-mono tabular-nums border rounded-md bg-white focus:outline-none focus:ring-2 ${
                                      numVal > 0
                                        ? 'border-blue-600 text-blue-800 font-semibold focus:ring-blue-600'
                                        : 'border-slate-200 text-slate-900 focus:ring-blue-600'
                                    }`}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => stepProductQty(p, 1)}
                                    aria-label={`Increase ${p.name}`}
                                    className="w-8 h-8 flex items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-100"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                  <span className="text-xs text-slate-500 w-10 text-left truncate">
                                    {p.unit}
                                  </span>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Confirmation Footer */}
          <div className="px-4 sm:px-6 py-4 bg-slate-50 border-t border-slate-200 space-y-3">
            {errorMsg && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 px-3 py-2 rounded-lg">
                {errorMsg}
              </p>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-slate-700">
                <p className="font-bold text-slate-900">
                  {selectedOutlet.name} ·{' '}
                  <span className="font-mono tabular-nums">
                    {selectedEntries.length} item · {totalSelectedQty}{' '}
                    {isMs ? 'jumlah unit' : 'units'}
                  </span>
                </p>
                <p className="text-slate-500 mt-0.5">
                  {isMs
                    ? 'Pesanan yang dihantar akan disemak oleh Penerima Pesanan sebelum stok ditolak.'
                    : 'Submitted orders move to Order Receiver before stock deduction.'}
                </p>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={onBack}
                  className="px-4 py-2.5 min-h-[44px] text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg whitespace-nowrap"
                >
                  {isMs ? 'Batal' : 'Cancel'}
                </button>
                <button
                  type="button"
                  disabled={submitting || selectedEntries.length === 0}
                  onClick={handleSubmitOrder}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Check className="w-4 h-4" />
                  <span>
                    {submitting
                      ? isMs
                        ? 'Menghantar...'
                        : 'Submitting...'
                      : isMs
                        ? 'Hantar Pesanan Outlet'
                        : 'Submit Outlet Order'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* SUBVIEW 2: DATE-WISE ORDERS (INCLUDES OLD STOCK + A4 PDF & IMAGE DOWNLOADS) */}
      {subView === 'history' && (
        <div className="space-y-4">
          <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-900">
                  {scopedOutletName} — {isMs ? 'Rekod Mengikut Tarikh' : 'Date-Wise Order & Old Stock History'}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isMs
                    ? `${totalOrderCount} pesanan baharu · ${totalOldStockCount} rekod stok lama`
                    : `${totalOrderCount} orders · ${totalOldStockCount} old stock records`}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={allFilteredRows.length === 0 || busyExportKey !== null}
                  onClick={() => handleDownloadAllHistory('image')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 disabled:opacity-45 rounded-lg whitespace-nowrap"
                >
                  <ImageDown className="w-4 h-4" />
                  <span>{busyExportKey === 'all_image' ? '...' : 'A4 PNG'}</span>
                </button>
                <button
                  type="button"
                  disabled={allFilteredRows.length === 0 || busyExportKey !== null}
                  onClick={() => handleDownloadAllHistory('pdf')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-45 rounded-lg whitespace-nowrap"
                >
                  <FileDown className="w-4 h-4" />
                  <span>{busyExportKey === 'all_pdf' ? '...' : 'A4 PDF'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  {isMs ? 'Tapis Tarikh' : 'Filter Date'}
                </label>
                <input
                  type="date"
                  value={historyDateFilter}
                  onChange={(e) => setHistoryDateFilter(e.target.value)}
                  className="w-full px-3 py-2 min-h-[38px] text-xs font-mono border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                  {isMs ? 'Cari Item / No. Pesanan' : 'Search Item / Order No'}
                </label>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={historySearch}
                    onChange={(e) => setHistorySearch(e.target.value)}
                    placeholder={isMs ? 'Cari SKU, item, DO-...' : 'Search SKU, item, DO-...'}
                    className="w-full pl-8 pr-3 py-2 min-h-[38px] text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>
            </div>

            {allHistoryDates.length > 0 && (
              <div className="flex items-center gap-2 overflow-x-auto pt-1 pb-0.5">
                <button
                  type="button"
                  onClick={() => setHistoryDateFilter('')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-lg border whitespace-nowrap shrink-0 ${
                    !historyDateFilter
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {isMs ? 'Semua Tarikh' : 'All Dates'} ({allHistoryDates.length})
                </button>
                {allHistoryDates.slice(0, 14).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setHistoryDateFilter(d)}
                    className={`px-2.5 py-1 text-xs font-mono rounded-lg border whitespace-nowrap shrink-0 ${
                      historyDateFilter === d
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {d === todayKey ? `${d} (${isMs ? 'Hari Ini' : 'Today'})` : d}
                  </button>
                ))}
              </div>
            )}
          </section>

          {dateBuckets.length === 0 ? (
            <section className="bg-white border border-slate-200 rounded-xl py-12 px-4 text-center text-sm text-slate-500">
              {isMs
                ? 'Tiada rekod pesanan atau stok lama ditemui untuk outlet ini.'
                : 'No orders or old stock records found for this outlet.'}
            </section>
          ) : (
            dateBuckets.map((bucket) => (
              <section
                key={bucket.dateKey}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden"
              >
                <div className="px-4 sm:px-6 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <CalendarDays className="w-4 h-4 text-blue-700 shrink-0" />
                    <h3 className="text-sm font-bold font-mono text-slate-900">{bucket.dateKey}</h3>
                    <span className="text-xs text-slate-500 tabular-nums">
                      · {bucket.orders.length} {isMs ? 'pesanan' : 'orders'}
                      {bucket.oldStockTxs.length > 0
                        ? ` · ${bucket.oldStockTxs.length} ${isMs ? 'stok lama' : 'old stock'}`
                        : ''}
                      {' · '}
                      <strong className="font-mono text-slate-800">
                        {bucket.totalUnits.toLocaleString()} unit
                      </strong>
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={bucket.reportRows.length === 0 || busyExportKey !== null}
                      onClick={() => handleDownloadDateReport(bucket.dateKey, bucket.reportRows, 'image')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg"
                    >
                      <ImageDown className="w-3.5 h-3.5" />
                      <span>
                        {busyExportKey === `${bucket.dateKey}_image` ? '...' : 'A4 PNG'}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={bucket.reportRows.length === 0 || busyExportKey !== null}
                      onClick={() => handleDownloadDateReport(bucket.dateKey, bucket.reportRows, 'pdf')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] text-xs font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg"
                    >
                      <FileDown className="w-3.5 h-3.5" />
                      <span>
                        {busyExportKey === `${bucket.dateKey}_pdf` ? '...' : 'A4 PDF'}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="divide-y divide-slate-200">
                  {bucket.orders.map(({ order, items }) => {
                    const badge = getStatusBadge(order, isMs);
                    return (
                      <div key={order.id} className="p-4 sm:px-6 space-y-3">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono font-bold text-blue-700">{order.orderNo}</span>
                            <span className="font-semibold text-slate-900">{order.outletName}</span>
                            <span
                              className={`px-2 py-0.5 text-[11px] font-semibold rounded border ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                            <span className="font-mono tabular-nums text-slate-600">
                              · {items.length} item · {order.totalQty} unit
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            {order.deliveryProofUrl && (
                              <button
                                type="button"
                                onClick={() => setProofViewerOrder(order)}
                                className="px-2.5 py-1.5 min-h-[32px] text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100"
                              >
                                {isMs ? 'Bukti Foto' : 'View Proof'}
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busyExportKey !== null}
                              onClick={async () => {
                                setBusyExportKey(`ord_${order.id}_img`);
                                try {
                                  await downloadOrderAsImage(order, items, lang);
                                } finally {
                                  setBusyExportKey(null);
                                }
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[32px] text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg"
                            >
                              <ImageDown className="w-3.5 h-3.5" />
                              <span>A4 PNG</span>
                            </button>
                            <button
                              type="button"
                              disabled={busyExportKey !== null}
                              onClick={async () => {
                                setBusyExportKey(`ord_${order.id}_pdf`);
                                try {
                                  await downloadOrderAsPdf(order, items, lang);
                                } finally {
                                  setBusyExportKey(null);
                                }
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[32px] text-[11px] font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg"
                            >
                              <FileDown className="w-3.5 h-3.5" />
                              <span>A4 PDF</span>
                            </button>
                          </div>
                        </div>

                        {(order.note || order.lalamoveDriver) && (
                          <p className="text-xs text-slate-500">
                            {order.note ? `${isMs ? 'Nota:' : 'Note:'} ${order.note}` : ''}
                            {order.note && order.lalamoveDriver ? ' · ' : ''}
                            {order.lalamoveDriver ? `Lalamove: ${order.lalamoveDriver}` : ''}
                          </p>
                        )}

                        {items.length > 0 && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                            {items.map((it) => (
                              <div
                                key={it.id}
                                className="flex items-center justify-between gap-2 text-xs bg-slate-50 px-2.5 py-1.5 rounded border border-slate-100"
                              >
                                <span className="text-slate-700 truncate">
                                  <span className="font-mono text-[11px] text-slate-400 mr-1.5">
                                    {it.sku}
                                  </span>
                                  {it.productName}
                                </span>
                                <span className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                                  {it.quantity} {it.unit}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {bucket.oldStockTxs.length > 0 && (
                    <div className="p-4 sm:px-6 bg-slate-50/70 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-bold uppercase tracking-wide px-2 py-0.5 rounded bg-slate-200 text-slate-800">
                            {isMs ? 'Stok Lama' : 'Old Stock'}
                          </span>
                          <span className="text-xs font-semibold text-slate-700">
                            {isMs
                              ? 'Rekod Pengeluaran Stok Terdahulu'
                              : 'Historical Stock Out Records'}
                          </span>
                        </div>
                        <span className="text-xs font-mono text-slate-500">
                          {bucket.oldStockTxs.length} item
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5">
                        {bucket.oldStockTxs.map((tx) => (
                          <div
                            key={tx.id}
                            className="flex items-center justify-between gap-2 text-xs bg-white px-2.5 py-2 rounded border border-slate-200"
                          >
                            <div className="min-w-0">
                              <p className="text-slate-800 font-medium truncate">
                                <span className="font-mono text-[11px] text-slate-400 mr-1.5">
                                  {tx.sku}
                                </span>
                                {tx.productName}
                              </p>
                              <p className="text-[11px] text-slate-500 truncate">
                                {tx.outletName} · {tx.performedByName}
                              </p>
                            </div>
                            <span className="font-mono tabular-nums font-bold text-slate-900 shrink-0">
                              {tx.quantity} {tx.unit}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </section>
            ))
          )}
        </div>
      )}

      {/* CHECK STOCK STATUS MODAL (Latest Update for No-Stock Item) */}
      {statusProduct && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setStatusProductId(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-xl max-w-md w-full p-5 sm:p-6 space-y-4 max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-mono font-semibold text-slate-500">
                  {statusProduct.sku} · {statusProduct.categoryName}
                </p>
                <h2 className="text-base font-bold text-slate-900 mt-0.5">
                  {statusProduct.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setStatusProductId(null)}
                aria-label="Close"
                className="p-1.5 text-slate-400 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {Number(statusProduct.currentStock) <= 0 ? (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 flex items-start gap-3">
                <PackageX className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <div className="text-xs space-y-1">
                  <p className="font-bold text-amber-900">
                    {isMs ? 'Status Semasa: Tiada Stok di Gudang' : 'Current Status: Out of Stock (No Stock)'}
                  </p>
                  <p className="text-amber-800">
                    {statusUpdates.lastUpdatedLabel
                      ? `${isMs ? 'Kemaskini Terakhir:' : 'Last Updated:'} ${statusUpdates.lastUpdatedLabel}`
                      : isMs
                        ? 'Menunggu penambahan stok masuk di gudang.'
                        : 'Awaiting warehouse Stock In restock.'}
                  </p>
                </div>
              </div>
            ) : (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 flex items-start gap-3">
                <Check className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                <div className="text-xs space-y-1">
                  <p className="font-bold text-emerald-900">
                    {isMs ? 'Status Semasa: Stok Telah Tersedia Semula' : 'Current Status: Back in Stock'}
                  </p>
                  <p className="text-emerald-800">
                    {statusUpdates.lastUpdatedLabel
                      ? `${isMs ? 'Dikemas kini:' : 'Updated:'} ${statusUpdates.lastUpdatedLabel}`
                      : isMs
                        ? 'Item ini baru sahaja dikemas kini di gudang.'
                        : 'This item was just restocked in the warehouse.'}
                  </p>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
                <p className="font-semibold text-slate-500 flex items-center gap-1">
                  <ArrowDownToLine className="w-3.5 h-3.5 text-emerald-700" />
                  <span>{isMs ? 'Stok Masuk Terakhir' : 'Last Stock In'}</span>
                </p>
                {statusUpdates.lastIn ? (
                  <>
                    <p className="font-mono font-bold text-slate-900">
                      {statusUpdates.lastIn.dateKey}
                    </p>
                    <p className="text-[11px] text-slate-600 truncate">
                      {isMs ? 'Oleh:' : 'By:'} {statusUpdates.lastIn.performedByName}
                    </p>
                  </>
                ) : (
                  <p className="text-slate-400">
                    {isMs ? 'Tiada rekod stok masuk' : 'No stock-in record yet'}
                  </p>
                )}
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1">
                <p className="font-semibold text-slate-500 flex items-center gap-1">
                  <ArrowUpFromLine className="w-3.5 h-3.5 text-blue-700" />
                  <span>{isMs ? 'Stok Keluar Terakhir' : 'Last Stock Out'}</span>
                </p>
                {statusUpdates.lastOut ? (
                  <>
                    <p className="font-mono font-bold text-slate-900">
                      {statusUpdates.lastOut.dateKey}
                    </p>
                    <p className="text-[11px] text-slate-600 truncate">
                      {statusUpdates.lastOut.outletName || statusUpdates.lastOut.performedByName}
                    </p>
                  </>
                ) : (
                  <p className="text-slate-400">
                    {isMs ? 'Tiada rekod stok keluar' : 'No stock-out record yet'}
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-700">
                {isMs ? 'Kemaskini Terkini Item Ini' : 'Latest Updates for This Item'}
              </p>
              {statusUpdates.recentTxs.length === 0 ? (
                <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-500 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                  <span>
                    {isMs
                      ? 'Tiada pergerakan stok direkodkan selepas kemaskini katalog gudang.'
                      : 'No stock movements recorded since the last warehouse catalog update.'}
                  </span>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg overflow-hidden">
                  {statusUpdates.recentTxs.map((tx) => (
                    <div key={tx.id} className="px-3 py-2.5 bg-white text-xs space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`font-semibold ${
                            tx.type === 'IN' ? 'text-emerald-700' : 'text-blue-700'
                          }`}
                        >
                          {tx.type === 'IN'
                            ? isMs
                              ? 'Stok Masuk'
                              : 'Stock In'
                            : isMs
                              ? `Stok Keluar · ${tx.outletName || 'Outlet'}`
                              : `Stock Out · ${tx.outletName || 'Outlet'}`}
                        </span>
                        <span className="font-mono text-[11px] text-slate-500">{tx.dateKey}</span>
                      </div>
                      <p className="text-[11px] text-slate-600">
                        {isMs ? 'Oleh:' : 'By:'} {tx.performedByName}
                        {tx.referenceNo ? ` · ${tx.referenceNo}` : ''}
                        {tx.note ? ` · ${tx.note}` : ''}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setStatusProductId(null)}
                className="px-4 py-2 min-h-[40px] text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
              >
                {isMs ? 'Tutup' : 'Close'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delivery Proof Photo Viewer Modal */}
      {proofViewerOrder?.deliveryProofUrl && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/75 flex items-center justify-center p-4"
          onClick={() => setProofViewerOrder(null)}
        >
          <div
            className="bg-white rounded-xl max-w-lg w-full p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                {proofViewerOrder.outletName} · {proofViewerOrder.orderNo}
              </h3>
              <button
                type="button"
                onClick={() => setProofViewerOrder(null)}
                className="p-1 text-slate-400 hover:text-slate-900"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <img
              src={proofViewerOrder.deliveryProofUrl}
              alt="Delivery Proof"
              className="w-full max-h-[68vh] object-contain rounded-lg border border-slate-200 bg-slate-50"
            />
          </div>
        </div>
      )}
    </div>
  );
}
