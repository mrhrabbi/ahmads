import {
  ArrowLeft,
  Check,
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
  const isBn = lang === 'bn';
  const todayKey = getTodayDateKey();

  const activeOutlets = useMemo(() => outlets.filter((o) => o.active), [outlets]);

  // Only warehouse items with available stock (> 0) can be ordered from Outlet
  const availableProducts = useMemo(
    () => products.filter((p) => (Number(p.currentStock) || 0) > 0),
    [products],
  );

  const [selectedOutletId, setSelectedOutletId] = useState<string>(() => {
    if (focusedOutletId && activeOutlets.some((o) => o.id === focusedOutletId)) {
      return focusedOutletId;
    }
    if (assignedOutletId && activeOutlets.some((o) => o.id === assignedOutletId)) {
      return assignedOutletId;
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
    if (focusedOutletId && activeOutlets.some((o) => o.id === focusedOutletId)) {
      setSelectedOutletId(focusedOutletId);
      return;
    }
    if (!selectedOutletId && assignedOutletId && activeOutlets.some((o) => o.id === assignedOutletId)) {
      setSelectedOutletId(assignedOutletId);
      return;
    }
    if (!selectedOutletId && activeOutlets.length > 0) {
      setSelectedOutletId(activeOutlets[0].id);
    }
  }, [focusedOutletId, assignedOutletId, activeOutlets, selectedOutletId]);

  const selectedOutlet = useMemo(
    () => outlets.find((o) => o.id === selectedOutletId) || null,
    [outlets, selectedOutletId],
  );

  useEffect(() => {
    if (!onActiveOutletChange) return;
    if (selectedOutlet) {
      onActiveOutletChange({
        outletId: selectedOutlet.id,
        outletName: selectedOutlet.name,
        taskLabel: isBn ? 'আউটলেট অর্ডার' : 'Placing Outlet Order',
      });
    } else {
      onActiveOutletChange(null);
    }
  }, [selectedOutlet, isBn, onActiveOutletChange]);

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
    for (const p of availableProducts) {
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
  }, [categories, availableProducts]);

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
    const maxAllowed = Number(product.currentStock) || 0;
    const next = Math.max(0, Math.min(maxAllowed, current + delta));
    setProductQty(product.id, next === 0 ? '' : String(next));
  };

  const groupedSections = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = availableProducts.filter((p) => {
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
  }, [availableProducts, selectedCategoryId, showSelectedOnly, search, qtyMap]);

  const { selectedEntries, totalSelectedQty, shortageItem } = useMemo(() => {
    const entries: Array<{ product: Product; qty: number }> = [];
    let total = 0;
    let shortage: Product | null = null;
    for (const p of availableProducts) {
      const q = getQtyNum(p.id);
      if (q > 0) {
        entries.push({ product: p, qty: q });
        total += q;
        if (q > (Number(p.currentStock) || 0) && !shortage) {
          shortage = p;
        }
      }
    }
    return { selectedEntries: entries, totalSelectedQty: total, shortageItem: shortage };
  }, [availableProducts, qtyMap]);

  const handleSubmitOrder = async () => {
    setErrorMsg(null);
    if (!selectedOutlet) {
      setErrorMsg(isBn ? 'অনুগ্রহ করে একটি আউটলেট নির্বাচন করুন।' : 'Please select an outlet.');
      return;
    }
    if (selectedEntries.length === 0) {
      setErrorMsg(
        isBn
          ? 'অর্ডারের জন্য অন্তত একটি পণ্যের পরিমাণ দিন।'
          : 'Select at least one in-stock item to order.',
      );
      return;
    }
    if (shortageItem) {
      setErrorMsg(
        isBn
          ? `${shortageItem.name}: ওয়্যারহাউসে সর্বোচ্চ ${shortageItem.currentStock} ${shortageItem.unit} আছে।`
          : `${shortageItem.name}: only ${shortageItem.currentStock} ${shortageItem.unit} in stock.`,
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
        isBn
          ? `${selectedOutlet.name} (${result.orderNo}) অর্ডার জমা হয়েছে — রিসিভ ও ফাইনাল লিস্টের জন্য পাঠানো হয়েছে।`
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
            <span>{isBn ? 'ফিরে যান' : 'Back'}</span>
          </button>
          <div>
            <h1 className="font-display text-base sm:text-lg font-bold text-slate-900">
              {isBn ? 'আউটলেট অর্ডার (স্টক অনুযায়ী)' : 'Outlet Order — Available Stock Only'}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {isBn
                ? 'ওয়্যারহাউসে যে পণ্যগুলো স্টকে আছে তা ক্যাটাগরি অনুযায়ী দেখানো হচ্ছে। সিলেক্ট করে অর্ডার পাঠান।'
                : 'Showing only items currently available in Stock Now, grouped by category.'}
            </p>
          </div>
        </div>
      </section>

      {/* Step 1: Select Outlet + Date + Note */}
      {activeOutlets.length === 0 ? (
        <section className="bg-white border border-slate-200 rounded-xl py-12 px-4 text-center space-y-3">
          <Store className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm text-slate-600">
            {isBn ? 'এখনো কোনো আউটলেট যোগ করা হয়নি।' : 'No active outlets found.'}
          </p>
          {isSuperAdmin && (
            <button
              type="button"
              onClick={onOpenAddOutlet}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-blue-700 rounded-lg"
            >
              <Plus className="w-4 h-4" />
              <span>{isBn ? 'আউটলেট যোগ করুন' : 'Add Outlet'}</span>
            </button>
          )}
        </section>
      ) : (
        <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4">
          <div>
            <p className="text-xs font-semibold text-slate-700 mb-2">
              {isBn ? '১. আউটলেট নির্বাচন করুন' : '1. Select Outlet'}
            </p>
            <div className="flex flex-wrap gap-2">
              {activeOutlets.map((o) => {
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
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
            <div>
              <label
                htmlFor="outlet-order-date"
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                {isBn ? 'অর্ডারের তারিখ' : 'Order Date'}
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
                {isBn ? 'অর্ডার নোট (ঐচ্ছিক)' : 'Order Note (Optional)'}
              </label>
              <input
                id="outlet-order-note"
                type="text"
                maxLength={BLUEPRINT_LIMITS.txNoteMax}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={isBn ? 'জরুরি ডেলিভারি বা বিশেষ নির্দেশনা...' : 'Urgent / afternoon drop / notes...'}
                className="w-full px-3 py-2 min-h-[42px] text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>
        </section>
      )}

      {/* Step 2: Category-Wise In-Stock Items */}
      {selectedOutlet && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 sm:px-6 py-4 border-b border-slate-200 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-900">
                  {isBn
                    ? `২. ${selectedOutlet.name} — স্টক থেকে পণ্য বাছাই করুন`
                    : `2. ${selectedOutlet.name} — Select In-Stock Items`}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isBn
                    ? `এখন ${availableProducts.length}টি পণ্য ওয়্যারহাউসে স্টকে আছে। অর্ডার কনফার্মের পর রিসিভার ফাইনাল করবেন।`
                    : `${availableProducts.length} items currently in stock. Order Receiver will confirm final quantities.`}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <div className="relative flex-1 sm:w-56">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={isBn ? 'পণ্য বা SKU খুঁজুন...' : 'Search item or SKU...'}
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
                  {isBn ? 'নির্বাচিত' : 'Selected'} ({selectedEntries.length})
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
                  {isBn ? 'সব ক্যাটাগরি' : 'All Categories'} ({availableProducts.length})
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

          {availableProducts.length === 0 ? (
            <div className="py-12 px-4 text-center text-sm text-slate-500">
              {isBn
                ? 'এই মুহূর্তে ওয়্যারহাউসে কোনো পণ্যের স্টক নেই।'
                : 'No items currently in stock in the warehouse.'}
            </div>
          ) : groupedSections.length === 0 ? (
            <div className="py-10 px-4 text-center text-sm text-slate-500">
              {showSelectedOnly
                ? isBn
                  ? 'এখনো কোনো পণ্য বাছাই করা হয়নি।'
                  : 'No items selected yet.'
                : isBn
                  ? 'এই সার্চ বা ক্যাটাগরিতে স্টক পণ্য পাওয়া যায়নি।'
                  : 'No in-stock items match this filter.'}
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
                      {group.items.length} {isBn ? 'টি পণ্য' : 'items'}
                    </span>
                  </div>

                  {/* Mobile Rows (< lg) */}
                  <div className="divide-y divide-slate-100 lg:hidden">
                    {group.items.map((p) => {
                      const valStr = qtyMap[p.id] ?? '';
                      const numVal = getQtyNum(p.id);
                      const maxAllowed = Number(p.currentStock) || 0;
                      const isOver = numVal > maxAllowed;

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
                            <p className="text-xs font-mono tabular-nums text-emerald-700 mt-0.5 font-semibold">
                              {isBn ? 'মজুদ:' : 'Available:'} {maxAllowed} {p.unit}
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
                              max={maxAllowed}
                              step="any"
                              value={valStr}
                              placeholder="0"
                              onChange={(e) => setProductQty(p.id, e.target.value)}
                              aria-label={`Order qty for ${p.name}`}
                              className={`w-16 h-11 px-1.5 text-center text-sm font-mono tabular-nums border rounded-lg bg-white focus:outline-none focus:ring-2 ${
                                isOver
                                  ? 'border-red-300 text-red-700 focus:ring-red-500'
                                  : numVal > 0
                                    ? 'border-blue-600 text-blue-800 font-bold focus:ring-blue-600'
                                    : 'border-slate-200 text-slate-900 focus:ring-blue-600'
                              }`}
                            />
                            <button
                              type="button"
                              disabled={numVal >= maxAllowed}
                              onClick={() => stepProductQty(p, 1)}
                              aria-label={`Increase ${p.name}`}
                              className="w-11 h-11 flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 disabled:opacity-35"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Desktop Table (lg+) */}
                  <div className="hidden lg:block overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 bg-white text-xs font-medium text-slate-500">
                          <th className="py-2.5 px-6 w-32">SKU</th>
                          <th className="py-2.5 px-4">{isBn ? 'পণ্যের নাম' : 'Item Name'}</th>
                          <th className="py-2.5 px-4 text-right tabular-nums w-40">
                            {isBn ? 'মজুদ স্টক' : 'Warehouse Stock'}
                          </th>
                          <th className="py-2.5 px-6 text-right w-56">
                            {isBn ? 'অর্ডারের পরিমাণ' : 'Order Qty'}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {group.items.map((p) => {
                          const valStr = qtyMap[p.id] ?? '';
                          const numVal = getQtyNum(p.id);
                          const maxAllowed = Number(p.currentStock) || 0;
                          const isOver = numVal > maxAllowed;

                          return (
                            <tr
                              key={p.id}
                              className={numVal > 0 ? 'bg-blue-50/40' : 'hover:bg-slate-50'}
                            >
                              <td className="py-2.5 px-6 font-mono text-xs text-slate-600 whitespace-nowrap">
                                {p.sku}
                              </td>
                              <td className="py-2.5 px-4 font-medium text-slate-900">{p.name}</td>
                              <td className="py-2.5 px-4 text-right font-mono tabular-nums text-emerald-700 font-semibold whitespace-nowrap">
                                {maxAllowed.toLocaleString()} {p.unit}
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
                                    max={maxAllowed}
                                    step="any"
                                    value={valStr}
                                    placeholder="0"
                                    onChange={(e) => setProductQty(p.id, e.target.value)}
                                    aria-label={`Order qty for ${p.name}`}
                                    className={`w-20 h-8 px-2 text-right text-sm font-mono tabular-nums border rounded-md bg-white focus:outline-none focus:ring-2 ${
                                      isOver
                                        ? 'border-red-300 text-red-700 focus:ring-red-500'
                                        : numVal > 0
                                          ? 'border-blue-600 text-blue-800 font-semibold focus:ring-blue-600'
                                          : 'border-slate-200 text-slate-900 focus:ring-blue-600'
                                    }`}
                                  />
                                  <button
                                    type="button"
                                    disabled={numVal >= maxAllowed}
                                    onClick={() => stepProductQty(p, 1)}
                                    aria-label={`Increase ${p.name}`}
                                    className="w-8 h-8 flex items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-35"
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
                    {selectedEntries.length} {isBn ? 'টি পণ্য' : 'items'} · {totalSelectedQty}{' '}
                    {isBn ? 'মোট ইউনিট' : 'units'}
                  </span>
                </p>
                <p className="text-slate-500 mt-0.5">
                  {isBn
                    ? 'অর্ডার পাঠানোর পর রিসিভার এডিট করে ফাইনাল লিস্ট ওয়্যারহাউসে পাঠাবেন।'
                    : 'Submitted orders move to Order Receiver before stock deduction.'}
                </p>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={onBack}
                  className="px-4 py-2.5 min-h-[44px] text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg whitespace-nowrap"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="button"
                  disabled={submitting || selectedEntries.length === 0 || Boolean(shortageItem)}
                  onClick={handleSubmitOrder}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Check className="w-4 h-4" />
                  <span>
                    {submitting
                      ? isBn
                        ? 'পাঠানো হচ্ছে...'
                        : 'Submitting...'
                      : isBn
                        ? 'অর্ডার জমা দিন'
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
