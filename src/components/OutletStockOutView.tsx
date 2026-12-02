import {
  ArrowLeft,
  ArrowUpFromLine,
  Check,
  Plus,
  Search,
  Store,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  deleteOutletDispatchItem,
  recordOutletBatchStockOut,
  upsertOutletDispatchItem,
} from '../services/warehouseService';
import {
  BLUEPRINT_LIMITS,
  type Language,
  type Outlet,
  type OutletDispatchItem,
  type Product,
  type StockTransaction,
} from '../types';
import { getTodayDateKey } from '../utils/export';

interface OutletStockOutViewProps {
  lang: Language;
  outlets: Outlet[];
  products: Product[];
  transactions: StockTransaction[];
  outletDispatchItems: OutletDispatchItem[];
  user: User;
  isSuperAdmin: boolean;
  allowedEmails: string[];
  focusedOutletId?: string | null;
  onBackToOutlets: () => void;
  onOpenAddOutlet: () => void;
  onOpenAddStockItem: () => void;
  onSuccessToast: (msg: string) => void;
}

export function OutletStockOutView({
  lang,
  outlets,
  products,
  transactions,
  outletDispatchItems,
  user,
  isSuperAdmin,
  allowedEmails,
  focusedOutletId,
  onBackToOutlets,
  onOpenAddOutlet,
  onOpenAddStockItem,
  onSuccessToast,
}: OutletStockOutViewProps) {
  const isBn = lang === 'bn';
  const todayKey = getTodayDateKey();

  const [dispatchDateKey, setDispatchDateKey] = useState(todayKey);
  const [outletFilter, setOutletFilter] = useState('');

  // Local quantity overrides per outlet -> productId
  const [qtyEdits, setQtyEdits] = useState<Record<string, Record<string, string>>>({});
  // Notes per outlet
  const [outletNotes, setOutletNotes] = useState<Record<string, string>>({});
  // Add-item form state per outlet
  const [addProductSelection, setAddProductSelection] = useState<Record<string, string>>({});
  const [addQtySelection, setAddQtySelection] = useState<Record<string, string>>({});
  // Busy & error states per outlet
  const [busyOutletId, setBusyOutletId] = useState<string | null>(null);
  const [addingItemOutletId, setAddingItemOutletId] = useState<string | null>(null);
  const [savingDefaultKey, setSavingDefaultKey] = useState<string | null>(null);
  const [outletErrors, setOutletErrors] = useState<Record<string, string | null>>({});

  const outletRefs = useRef<Record<string, HTMLElement | null>>({});

  useEffect(() => {
    if (focusedOutletId && outletRefs.current[focusedOutletId]) {
      outletRefs.current[focusedOutletId]?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }
  }, [focusedOutletId]);

  const activeOutlets = useMemo(() => {
    const q = outletFilter.trim().toLowerCase();
    return outlets.filter((o) => {
      if (!o.active) return false;
      if (!q) return true;
      return (
        o.name.toLowerCase().includes(q) ||
        o.location.toLowerCase().includes(q) ||
        o.code.toLowerCase().includes(q)
      );
    });
  }, [outlets, outletFilter]);

  const productMap = useMemo(() => {
    const map = new Map<string, Product>();
    for (const p of products) {
      map.set(p.id, p);
    }
    return map;
  }, [products]);

  const dispatchItemsByOutlet = useMemo(() => {
    const map = new Map<string, OutletDispatchItem[]>();
    for (const item of outletDispatchItems) {
      if (!productMap.has(item.productId)) continue;
      const list = map.get(item.outletId) || [];
      list.push(item);
      map.set(item.outletId, list);
    }
    return map;
  }, [outletDispatchItems, productMap]);

  // Already sent today summary per outlet (for selected dispatchDateKey)
  const sentOnDateByOutlet = useMemo(() => {
    const map = new Map<string, { totalQty: number; itemCount: number }>();
    for (const tx of transactions) {
      if (tx.type !== 'OUT' || tx.dateKey !== dispatchDateKey) continue;
      const prev = map.get(tx.outletId) || { totalQty: 0, itemCount: 0 };
      prev.totalQty += tx.quantity;
      prev.itemCount += 1;
      map.set(tx.outletId, prev);
    }
    return map;
  }, [transactions, dispatchDateKey]);

  const getQtyValue = (outletId: string, productId: string, defaultQty: number): string => {
    const edited = qtyEdits[outletId]?.[productId];
    if (edited !== undefined) return edited;
    return String(defaultQty);
  };

  const setOutletQtyEdit = (outletId: string, productId: string, val: string) => {
    setQtyEdits((prev) => ({
      ...prev,
      [outletId]: {
        ...(prev[outletId] || {}),
        [productId]: val,
      },
    }));
    setOutletErrors((prev) => ({ ...prev, [outletId]: null }));
  };

  const handleAddItemToOutlet = async (outlet: Outlet) => {
    if (products.length === 0) {
      onOpenAddStockItem();
      return;
    }

    const existingList = dispatchItemsByOutlet.get(outlet.id) || [];
    const existingIds = new Set(existingList.map((i) => i.productId));
    const fallbackProduct = products.find((p) => !existingIds.has(p.id)) || products[0];
    const chosenProductId = addProductSelection[outlet.id] || fallbackProduct.id;
    const chosenProduct = productMap.get(chosenProductId);

    if (!chosenProduct) return;

    const qty = Math.max(0, Number(addQtySelection[outlet.id] ?? '1') || 0);
    setAddingItemOutletId(outlet.id);
    setOutletErrors((prev) => ({ ...prev, [outlet.id]: null }));

    try {
      await upsertOutletDispatchItem({
        outlet,
        product: chosenProduct,
        defaultQty: qty,
        uid: user.uid,
        allowedEmails,
      });

      // Clear temporary override so the newly saved default displays cleanly
      setQtyEdits((prev) => {
        const nextOutlet = { ...(prev[outlet.id] || {}) };
        delete nextOutlet[chosenProduct.id];
        return { ...prev, [outlet.id]: nextOutlet };
      });
      setAddQtySelection((prev) => ({ ...prev, [outlet.id]: '1' }));

      // Advance dropdown to next unassigned item if available
      const nextAvailable = products.find(
        (p) => p.id !== chosenProduct.id && !existingIds.has(p.id),
      );
      if (nextAvailable) {
        setAddProductSelection((prev) => ({ ...prev, [outlet.id]: nextAvailable.id }));
      }
    } catch (err) {
      setOutletErrors((prev) => ({
        ...prev,
        [outlet.id]: err instanceof Error ? err.message : 'Unable to add item to outlet list.',
      }));
    } finally {
      setAddingItemOutletId(null);
    }
  };

  const handleSaveDefaultQty = async (
    outlet: Outlet,
    product: Product,
    rawVal: string,
  ) => {
    const key = `${outlet.id}_${product.id}`;
    const qty = Math.max(0, Number(rawVal) || 0);
    setSavingDefaultKey(key);
    try {
      await upsertOutletDispatchItem({
        outlet,
        product,
        defaultQty: qty,
        uid: user.uid,
        allowedEmails,
      });
      setQtyEdits((prev) => {
        const nextOutlet = { ...(prev[outlet.id] || {}) };
        delete nextOutlet[product.id];
        return { ...prev, [outlet.id]: nextOutlet };
      });
    } catch (err) {
      setOutletErrors((prev) => ({
        ...prev,
        [outlet.id]: err instanceof Error ? err.message : 'Unable to save default quantity.',
      }));
    } finally {
      setSavingDefaultKey(null);
    }
  };

  const handleRemoveDispatchItem = async (outletId: string, itemId: string, productId: string) => {
    setOutletErrors((prev) => ({ ...prev, [outletId]: null }));
    try {
      await deleteOutletDispatchItem(itemId);
      setQtyEdits((prev) => {
        const nextOutlet = { ...(prev[outletId] || {}) };
        delete nextOutlet[productId];
        return { ...prev, [outletId]: nextOutlet };
      });
    } catch (err) {
      setOutletErrors((prev) => ({
        ...prev,
        [outletId]: err instanceof Error ? err.message : 'Unable to remove item.',
      }));
    }
  };

  const handleConfirmOutletStockOut = async (outlet: Outlet) => {
    const list = dispatchItemsByOutlet.get(outlet.id) || [];
    const itemsToDispatch: Array<{ productId: string; quantity: number; name: string }> = [];

    for (const row of list) {
      const product = productMap.get(row.productId);
      if (!product) continue;
      const qty = Number(getQtyValue(outlet.id, row.productId, row.defaultQty));
      if (!Number.isFinite(qty) || qty <= 0) continue;
      if (qty > product.currentStock) {
        setOutletErrors((prev) => ({
          ...prev,
          [outlet.id]: isBn
            ? `${product.name}: বর্তমান স্টকের চেয়ে বেশি দেওয়া যাবে না (স্টকে আছে ${product.currentStock} ${product.unit})।`
            : `${product.name}: quantity (${qty}) exceeds available stock (${product.currentStock} ${product.unit}).`,
        }));
        return;
      }
      itemsToDispatch.push({ productId: product.id, quantity: qty, name: product.name });
    }

    if (itemsToDispatch.length === 0) {
      setOutletErrors((prev) => ({
        ...prev,
        [outlet.id]: isBn
          ? 'স্টক আউট করার জন্য অন্তত একটি পণ্যের পরিমাণ ০-এর বেশি দিন।'
          : 'Enter quantity greater than 0 for at least one item.',
      }));
      return;
    }

    setBusyOutletId(outlet.id);
    setOutletErrors((prev) => ({ ...prev, [outlet.id]: null }));

    try {
      const count = await recordOutletBatchStockOut({
        outlet,
        items: itemsToDispatch.map((i) => ({ productId: i.productId, quantity: i.quantity })),
        note: outletNotes[outlet.id] || '',
        dateKey: dispatchDateKey,
        performedByUid: user.uid,
        performedByName: user.displayName || user.email?.split('@')[0] || 'Staff',
        performedByEmail: user.email || '',
        allowedEmails,
      });

      const totalSent = itemsToDispatch.reduce((sum, i) => sum + i.quantity, 0);

      setOutletNotes((prev) => ({ ...prev, [outlet.id]: '' }));
      setQtyEdits((prev) => {
        const next = { ...prev };
        delete next[outlet.id];
        return next;
      });

      onSuccessToast(
        isBn
          ? `${outlet.name}-এ ${count}টি পণ্যের (মোট ${totalSent}) স্টক আউট সম্পন্ন ও স্টক থেকে মাইনাস হয়েছে।`
          : `Stock Out completed for ${outlet.name}: ${count} items (${totalSent} total) deducted from stock.`,
      );
    } catch (err) {
      setOutletErrors((prev) => ({
        ...prev,
        [outlet.id]: err instanceof Error ? err.message : 'Stock Out failed.',
      }));
    } finally {
      setBusyOutletId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header Bar */}
      <section className="bg-white border border-slate-200 rounded-xl px-4 sm:px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3">
          <button
            type="button"
            onClick={onBackToOutlets}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{isBn ? 'আউটলেট লিস্ট' : 'Outlets'}</span>
          </button>
          <div>
            <h1 className="text-base sm:text-lg font-semibold text-slate-900">
              {isBn ? 'আউটলেট অনুযায়ী স্টক আউট' : 'Stock Out by Outlet'}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {isBn
                ? 'প্রতিটি আউটলেটের লিস্ট অনুযায়ী মাল পাঠান—কনফার্ম করলে স্টক থেকে স্বয়ংক্রিয়ভাবে মাইনাস হবে।'
                : 'Dispatch each outlet’s item list—confirming automatically deducts from warehouse stock.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 sm:w-52">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={outletFilter}
              onChange={(e) => setOutletFilter(e.target.value)}
              placeholder={isBn ? 'আউটলেট খুঁজুন...' : 'Filter outlets...'}
              className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <label htmlFor="stock-out-date" className="text-xs font-medium text-slate-600">
              {isBn ? 'তারিখ:' : 'Date:'}
            </label>
            <input
              id="stock-out-date"
              type="date"
              value={dispatchDateKey}
              onChange={(e) => setDispatchDateKey(e.target.value)}
              className="px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>
      </section>

      {/* Empty States */}
      {activeOutlets.length === 0 ? (
        <section className="bg-white border border-slate-200 rounded-xl py-12 px-4 text-center space-y-3">
          <Store className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm text-slate-600">
            {outlets.length === 0
              ? isSuperAdmin
                ? isBn
                  ? 'এখনো কোনো আউটলেট যোগ করা হয়নি। শুরু করতে আউটলেট যোগ করুন।'
                  : 'No outlets added yet. Add an outlet to start outlet-by-outlet Stock Out.'
                : isBn
                  ? 'এখনো কোনো আউটলেট নেই। সুপার অ্যাডমিন আউটলেট যোগ করলে এখানে দেখা যাবে।'
                  : 'No outlets available yet. Ask Super Admin to add outlets.'
              : isBn
                ? 'সার্চের সাথে কোনো আউটলেট মেলেনি।'
                : 'No outlets match your filter.'}
          </p>
          {isSuperAdmin && outlets.length === 0 && (
            <button
              type="button"
              onClick={onOpenAddOutlet}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
            >
              <Plus className="w-4 h-4" />
              <span>{isBn ? 'আউটলেট যোগ করুন' : 'Add Outlet'}</span>
            </button>
          )}
        </section>
      ) : (
        /* Outlet-by-Outlet Cards */
        <div className="space-y-5">
          {activeOutlets.map((outlet) => {
            const list = dispatchItemsByOutlet.get(outlet.id) || [];
            const existingProductIds = new Set(list.map((i) => i.productId));
            const availableToAdd = products.filter((p) => !existingProductIds.has(p.id));
            const selectableProducts = availableToAdd.length > 0 ? availableToAdd : products;
            const selectedAddId =
              addProductSelection[outlet.id] &&
              productMap.has(addProductSelection[outlet.id])
                ? addProductSelection[outlet.id]
                : selectableProducts[0]?.id || '';

            let queuedItemCount = 0;
            let queuedTotalQty = 0;
            let hasStockShortage = false;

            for (const row of list) {
              const prod = productMap.get(row.productId);
              if (!prod) continue;
              const q = Number(getQtyValue(outlet.id, row.productId, row.defaultQty));
              if (Number.isFinite(q) && q > 0) {
                queuedItemCount += 1;
                queuedTotalQty += q;
                if (q > prod.currentStock) {
                  hasStockShortage = true;
                }
              }
            }

            const sentToday = sentOnDateByOutlet.get(outlet.id);
            const isBusy = busyOutletId === outlet.id;
            const isAdding = addingItemOutletId === outlet.id;
            const errMsg = outletErrors[outlet.id];
            const isFocused = focusedOutletId === outlet.id;

            return (
              <section
                key={outlet.id}
                ref={(el) => {
                  outletRefs.current[outlet.id] = el;
                }}
                className={`bg-white border rounded-xl overflow-hidden transition-colors ${
                  isFocused ? 'border-blue-600' : 'border-slate-200'
                }`}
              >
                {/* Outlet Header */}
                <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">{outlet.name}</h2>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5">
                      <span>{outlet.location || outlet.code}</span>
                      {outlet.contactPerson && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{outlet.contactPerson}</span>
                        </>
                      )}
                      {sentToday && sentToday.totalQty > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-700 font-medium tabular-nums">
                            {isBn
                              ? `${dispatchDateKey}-এ পাঠানো হয়েছে: ${sentToday.totalQty}`
                              : `Dispatched on ${dispatchDateKey}: ${sentToday.totalQty}`}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="text-xs text-slate-600 font-mono tabular-nums">
                    {isBn
                      ? `${queuedItemCount}টি পণ্য · মোট ${queuedTotalQty} স্টক আউট হবে`
                      : `${queuedItemCount} items · ${queuedTotalQty} total to send`}
                  </div>
                </div>

                {/* Outlet Item List */}
                {list.length === 0 ? (
                  <div className="px-4 sm:px-6 py-5 text-xs text-slate-500 border-b border-slate-100">
                    {products.length === 0 ? (
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <span>
                          {isBn
                            ? 'স্টকে এখনো কোনো পণ্য নেই। আগে স্টকে পণ্য যোগ করুন।'
                            : 'No stock items exist yet. Add items to warehouse stock first.'}
                        </span>
                        <button
                          type="button"
                          onClick={onOpenAddStockItem}
                          className="px-3 py-1.5 text-xs font-medium text-white bg-blue-700 rounded-lg"
                        >
                          {isBn ? '+ নতুন পণ্য যোগ' : '+ Add Stock Item'}
                        </button>
                      </div>
                    ) : isBn ? (
                      `${outlet.name}-এর লিস্টে এখনো কোনো পণ্য নেই। নিচ থেকে পণ্য ও পরিমাণ যোগ করুন।`
                    ) : (
                      `No items in ${outlet.name}'s dispatch list yet. Add items below to build its list.`
                    )}
                  </div>
                ) : (
                  <>
                    {/* Mobile Item Rows (< lg) */}
                    <div className="divide-y divide-slate-100 lg:hidden">
                      {list.map((row) => {
                        const prod = productMap.get(row.productId);
                        if (!prod) return null;
                        const rawVal = getQtyValue(outlet.id, row.productId, row.defaultQty);
                        const numVal = Number(rawVal) || 0;
                        const afterStock = prod.currentStock - numVal;
                        const isOver = numVal > prod.currentStock;
                        const isDirty = numVal !== row.defaultQty;
                        const savingThis = savingDefaultKey === `${outlet.id}_${prod.id}`;

                        return (
                          <div key={row.id} className="p-4 space-y-2.5">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-slate-900 truncate">
                                  <span className="font-mono text-xs text-slate-500 mr-1.5">
                                    {prod.sku}
                                  </span>
                                  {prod.name}
                                </p>
                                <p className="text-xs text-slate-500 font-mono tabular-nums mt-0.5">
                                  {isBn ? 'স্টকে আছে:' : 'In Stock:'} {prod.currentStock}{' '}
                                  {prod.unit}
                                  <span aria-hidden="true"> · </span>
                                  <span className={isOver ? 'text-red-600 font-semibold' : ''}>
                                    {isBn ? 'পরে:' : 'After:'} {afterStock} {prod.unit}
                                  </span>
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() =>
                                  handleRemoveDispatchItem(outlet.id, row.id, prod.id)
                                }
                                className="p-2 text-slate-400 hover:text-red-600 shrink-0"
                                aria-label={`Remove ${prod.name}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>

                            <div className="flex items-center gap-2">
                              <label className="text-xs text-slate-600 shrink-0">
                                {isBn ? 'যাবে:' : 'Send Qty:'}
                              </label>
                              <input
                                type="number"
                                min={0}
                                step="any"
                                value={rawVal}
                                onChange={(e) =>
                                  setOutletQtyEdit(outlet.id, prod.id, e.target.value)
                                }
                                className={`w-28 px-3 py-2 min-h-[42px] text-sm font-mono tabular-nums border rounded-lg focus:outline-none focus:ring-2 ${
                                  isOver
                                    ? 'border-red-300 text-red-700 focus:ring-red-500'
                                    : 'border-slate-200 text-slate-900 focus:ring-blue-600'
                                }`}
                              />
                              <span className="text-xs text-slate-500">{prod.unit}</span>

                              {isDirty && (
                                <button
                                  type="button"
                                  disabled={savingThis}
                                  onClick={() => handleSaveDefaultQty(outlet, prod, rawVal)}
                                  className="ml-auto inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  <span>{isBn ? 'লিস্ট সেভ' : 'Save Default'}</span>
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Desktop Item Table (lg+) */}
                    <div className="hidden lg:block overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                            <th className="py-2.5 px-6">{isBn ? 'পণ্যের নাম' : 'Item Name'}</th>
                            <th className="py-2.5 px-4 text-right tabular-nums">
                              {isBn ? 'বর্তমান স্টক' : 'In Stock'}
                            </th>
                            <th className="py-2.5 px-4 text-right">
                              {isBn ? 'স্টক আউট পরিমাণ' : 'Stock Out Qty'}
                            </th>
                            <th className="py-2.5 px-4 text-right tabular-nums">
                              {isBn ? 'স্টক আউটের পর' : 'After Stock'}
                            </th>
                            <th className="py-2.5 px-6 text-right">{isBn ? 'অ্যাকশন' : 'Actions'}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-sm">
                          {list.map((row) => {
                            const prod = productMap.get(row.productId);
                            if (!prod) return null;
                            const rawVal = getQtyValue(outlet.id, row.productId, row.defaultQty);
                            const numVal = Number(rawVal) || 0;
                            const afterStock = prod.currentStock - numVal;
                            const isOver = numVal > prod.currentStock;
                            const isDirty = numVal !== row.defaultQty;
                            const savingThis = savingDefaultKey === `${outlet.id}_${prod.id}`;

                            return (
                              <tr key={row.id} className="hover:bg-slate-50">
                                <td className="py-2.5 px-6 font-medium text-slate-900">
                                  <span className="font-mono text-xs text-slate-500 mr-2">
                                    {prod.sku}
                                  </span>
                                  {prod.name}
                                </td>
                                <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                                  {prod.currentStock.toLocaleString()}{' '}
                                  <span className="text-xs text-slate-500">{prod.unit}</span>
                                </td>
                                <td className="py-2.5 px-4 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-1.5 justify-end">
                                    <input
                                      type="number"
                                      min={0}
                                      step="any"
                                      value={rawVal}
                                      onChange={(e) =>
                                        setOutletQtyEdit(outlet.id, prod.id, e.target.value)
                                      }
                                      className={`w-24 px-2.5 py-1.5 text-right text-sm font-mono tabular-nums border rounded-md focus:outline-none focus:ring-2 ${
                                        isOver
                                          ? 'border-red-300 text-red-700 focus:ring-red-500'
                                          : 'border-slate-200 text-slate-900 focus:ring-blue-600'
                                      }`}
                                    />
                                    <span className="text-xs text-slate-500 w-10 text-left truncate">
                                      {prod.unit}
                                    </span>
                                  </div>
                                </td>
                                <td
                                  className={`py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap ${
                                    isOver
                                      ? 'text-red-600 font-semibold'
                                      : 'text-slate-700 font-medium'
                                  }`}
                                >
                                  {afterStock.toLocaleString()} {prod.unit}
                                </td>
                                <td className="py-2.5 px-6 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center gap-2">
                                    {isDirty && (
                                      <button
                                        type="button"
                                        disabled={savingThis}
                                        onClick={() => handleSaveDefaultQty(outlet, prod, rawVal)}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                                      >
                                        <Check className="w-3 h-3" />
                                        <span>{isBn ? 'সেভ' : 'Save Default'}</span>
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleRemoveDispatchItem(outlet.id, row.id, prod.id)
                                      }
                                      className="p-1.5 text-slate-400 hover:text-red-600"
                                      aria-label={`Remove ${prod.name}`}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}

                {/* Inline Add Product to Outlet's List */}
                {products.length > 0 && (
                  <div className="px-4 sm:px-6 py-3 bg-slate-50/70 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center gap-2.5">
                    <select
                      value={selectedAddId}
                      onChange={(e) =>
                        setAddProductSelection((prev) => ({
                          ...prev,
                          [outlet.id]: e.target.value,
                        }))
                      }
                      aria-label={`Select item for ${outlet.name}`}
                      className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      {selectableProducts.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.sku} · {p.name} ({p.currentStock} {p.unit})
                        </option>
                      ))}
                    </select>

                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={1}
                        step="any"
                        value={addQtySelection[outlet.id] ?? '1'}
                        onChange={(e) =>
                          setAddQtySelection((prev) => ({
                            ...prev,
                            [outlet.id]: e.target.value,
                          }))
                        }
                        aria-label={`Quantity for ${outlet.name}`}
                        className="w-24 px-3 py-2 text-xs font-mono tabular-nums border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />

                      <button
                        type="button"
                        disabled={isAdding || !selectedAddId}
                        onClick={() => handleAddItemToOutlet(outlet)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg whitespace-nowrap shrink-0 disabled:opacity-50"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>
                          {isAdding
                            ? isBn
                              ? 'যোগ হচ্ছে...'
                              : 'Adding...'
                            : isBn
                              ? 'লিস্টে যোগ'
                              : 'Add to List'}
                        </span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Outlet Dispatch Footer: Note + Confirm Stock Out */}
                {list.length > 0 && (
                  <div className="px-4 sm:px-6 py-3.5 border-t border-slate-200 space-y-2.5">
                    {errMsg && (
                      <p className="text-xs text-red-700 bg-red-50 border border-red-200 px-3 py-2 rounded-lg">
                        {errMsg}
                      </p>
                    )}

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <input
                        type="text"
                        maxLength={BLUEPRINT_LIMITS.txNoteMax}
                        value={outletNotes[outlet.id] || ''}
                        onChange={(e) =>
                          setOutletNotes((prev) => ({ ...prev, [outlet.id]: e.target.value }))
                        }
                        placeholder={
                          isBn
                            ? 'নোট (ঐচ্ছিক, যেমন: গাড়ি বা ডেলিভারির নাম)...'
                            : 'Optional note (e.g. Van / Driver)...'
                        }
                        className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />

                      <button
                        type="button"
                        disabled={isBusy || queuedTotalQty <= 0 || hasStockShortage}
                        onClick={() => handleConfirmOutletStockOut(outlet)}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[42px] text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap shrink-0"
                      >
                        <ArrowUpFromLine className="w-4 h-4" />
                        <span>
                          {isBusy
                            ? isBn
                              ? 'স্টক আউট হচ্ছে...'
                              : 'Processing...'
                            : isBn
                              ? `স্টক আউট — ${outlet.name} (${queuedTotalQty})`
                              : `Stock Out — ${outlet.name} (${queuedTotalQty})`}
                        </span>
                      </button>
                    </div>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
