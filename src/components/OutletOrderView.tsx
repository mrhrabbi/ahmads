import {
  ArrowLeft,
  Check,
  Lock,
  Minus,
  Plus,
  Search,
  Store,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { submitOutletOrder } from '../services/warehouseService';
import {
  BLUEPRINT_LIMITS,
  type Category,
  type Language,
  type Outlet,
  type Product,
  type TeamMember,
} from '../types';
import { getTodayDateKey } from '../utils/export';

interface OutletOrderViewProps {
  lang: Language;
  outlets: Outlet[];
  categories: Category[];
  products: Product[];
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

export function OutletOrderView({
  lang,
  outlets,
  categories,
  products,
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
        taskLabel: isMs ? 'Pesanan Outlet' : 'Placing Outlet Order',
      });
    } else {
      onActiveOutletChange(null);
    }
  }, [selectedOutlet, isMs, onActiveOutletChange]);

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

  return (
    <div className="space-y-4 pb-6">
      {/* Header Card */}
      <section className="bg-white border border-slate-200 rounded-xl px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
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
              {isMs ? 'Pesanan Outlet' : 'Outlet Order'}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {isMs
                ? 'Pilih item mengikut kategori dan masukkan kuantiti pesanan anda.'
                : 'Select items grouped by category and enter your order quantities.'}
            </p>
          </div>
        </div>
      </section>

      {/* Step 1: Outlet + Date + Note */}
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
        </section>
      )}

      {/* Step 2: Category-Wise Stock Item List (Warehouse Stock Counts Hidden) */}
      {selectedOutlet && (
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
                    ? `${products.length} item disenaraikan mengikut kategori. Penerima pesanan akan sahkan senarai akhir.`
                    : `${products.length} items listed by category. Order Receiver will confirm final quantities.`}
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

                  {/* Mobile Rows (< lg) — No warehouse stock count displayed */}
                  <div className="divide-y divide-slate-100 lg:hidden">
                    {group.items.map((p) => {
                      const valStr = qtyMap[p.id] ?? '';
                      const numVal = getQtyNum(p.id);

                      return (
                        <div
                          key={p.id}
                          className={`p-4 flex items-center justify-between gap-3 ${
                            numVal > 0 ? 'bg-blue-50/40' : ''
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-[11px] font-mono text-slate-500">{p.sku}</p>
                            <p className="text-sm font-semibold text-slate-900 leading-snug">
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
                      );
                    })}
                  </div>

                  {/* Desktop Table (lg+) — No warehouse stock count displayed */}
                  <div className="hidden lg:block overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 bg-white text-xs font-medium text-slate-500">
                          <th className="py-2.5 px-6 w-32">SKU</th>
                          <th className="py-2.5 px-4">{isMs ? 'Nama Item' : 'Item Name'}</th>
                          <th className="py-2.5 px-4 w-28">{isMs ? 'Unit' : 'Unit'}</th>
                          <th className="py-2.5 px-6 text-right w-56">
                            {isMs ? 'Kuantiti Pesanan' : 'Order Qty'}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {group.items.map((p) => {
                          const valStr = qtyMap[p.id] ?? '';
                          const numVal = getQtyNum(p.id);

                          return (
                            <tr
                              key={p.id}
                              className={numVal > 0 ? 'bg-blue-50/40' : 'hover:bg-slate-50'}
                            >
                              <td className="py-2.5 px-6 font-mono text-xs text-slate-600 whitespace-nowrap">
                                {p.sku}
                              </td>
                              <td className="py-2.5 px-4 font-medium text-slate-900">{p.name}</td>
                              <td className="py-2.5 px-4 text-xs font-mono text-slate-600 whitespace-nowrap">
                                {p.unit}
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
    </div>
  );
}
