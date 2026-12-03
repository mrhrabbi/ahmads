import {
  ArrowLeft,
  Check,
  Minus,
  Plus,
  Search,
  Store,
  UserCheck,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  addOnToDeliveryOrder,
  createDeliveryOrder,
  updateDeliveryOrder,
} from '../services/warehouseService';
import {
  BLUEPRINT_LIMITS,
  formatDisplayLoginId,
  type Category,
  type DeliveryOrder,
  type DeliveryOrderItem,
  type Language,
  type Outlet,
  type Product,
  type TeamMember,
} from '../types';
import { getTodayDateKey } from '../utils/export';

interface AssignableUserOption {
  uid: string;
  name: string;
  email: string;
  roleLabel: string;
}

interface OutletStockOutViewProps {
  lang: Language;
  outlets: Outlet[];
  categories: Category[];
  products: Product[];
  teamMembers: TeamMember[];
  user: User;
  isSuperAdmin: boolean;
  allowedEmails: string[];
  focusedOutletId?: string | null;
  editingOrder?: DeliveryOrder | null;
  addOnOrder?: DeliveryOrder | null;
  orderItems: DeliveryOrderItem[];
  onBackToHome: () => void;
  onOpenAddOutlet: () => void;
  onOpenAddStockItem: () => void;
  onOrderSaved: (msg: string, orderId?: string) => void;
  onActiveOutletChange?: (
    activity: { outletId: string; outletName: string; taskLabel: string } | null,
  ) => void;
}

export function OutletStockOutView({
  lang,
  outlets,
  categories,
  products,
  teamMembers,
  user,
  isSuperAdmin,
  allowedEmails,
  focusedOutletId,
  editingOrder,
  addOnOrder,
  orderItems,
  onBackToHome,
  onOpenAddOutlet,
  onOpenAddStockItem,
  onOrderSaved,
  onActiveOutletChange,
}: OutletStockOutViewProps) {
  const isMs = lang === 'ms';
  const todayKey = getTodayDateKey();

  const mode: 'create' | 'edit' | 'addon' = editingOrder
    ? 'edit'
    : addOnOrder
      ? 'addon'
      : 'create';
  const targetOrder = editingOrder || addOnOrder || null;

  const activeOutlets = useMemo(() => outlets.filter((o) => o.active), [outlets]);

  const assignableUsers = useMemo<AssignableUserOption[]>(() => {
    const map = new Map<string, AssignableUserOption>();
    for (const m of teamMembers) {
      if (!m.active) continue;
      const email = m.email.trim().toLowerCase();
      map.set(email, {
        uid: m.uid || m.slotId,
        name: m.name,
        email,
        roleLabel: m.role,
      });
    }
    const currentEmail = (user.email || '').trim().toLowerCase();
    if (currentEmail && !map.has(currentEmail)) {
      map.set(currentEmail, {
        uid: user.uid,
        name: user.displayName || currentEmail.split('@')[0] || 'Staff',
        email: currentEmail,
        roleLabel: isSuperAdmin ? 'admin' : 'operator',
      });
    } else if (currentEmail && map.has(currentEmail)) {
      const existing = map.get(currentEmail)!;
      map.set(currentEmail, {
        ...existing,
        uid: user.uid,
      });
    }
    return Array.from(map.values());
  }, [teamMembers, user, isSuperAdmin]);

  const [selectedOutletId, setSelectedOutletId] = useState<string>(() => {
    if (targetOrder) return targetOrder.outletId;
    if (focusedOutletId) return focusedOutletId;
    return activeOutlets[0]?.id || '';
  });

  const [assignedEmail, setAssignedEmail] = useState<string>(() => {
    if (targetOrder) return targetOrder.assignedEmail.toLowerCase();
    return (user.email || assignableUsers[0]?.email || '').toLowerCase();
  });

  const [dispatchDateKey, setDispatchDateKey] = useState<string>(
    () => targetOrder?.dateKey || todayKey,
  );
  const [note, setNote] = useState<string>(() => targetOrder?.note || '');

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [showSelectedOnly, setShowSelectedOnly] = useState(false);

  const [qtyMap, setQtyMap] = useState<Record<string, string>>(() => {
    if (editingOrder) {
      const init: Record<string, string> = {};
      for (const line of orderItems) {
        if (line.orderId === editingOrder.id && line.quantity > 0) {
          init[line.productId] = String(line.quantity);
        }
      }
      return init;
    }
    return {};
  });

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (targetOrder) {
      setSelectedOutletId(targetOrder.outletId);
      return;
    }
    if (focusedOutletId && activeOutlets.some((o) => o.id === focusedOutletId)) {
      setSelectedOutletId(focusedOutletId);
      return;
    }
    if (!selectedOutletId && activeOutlets.length > 0) {
      setSelectedOutletId(activeOutlets[0].id);
    }
  }, [targetOrder, focusedOutletId, activeOutlets, selectedOutletId]);

  useEffect(() => {
    if (!assignedEmail && assignableUsers.length > 0) {
      setAssignedEmail(assignableUsers[0].email);
    }
  }, [assignedEmail, assignableUsers]);

  const selectedOutlet = useMemo(
    () => outlets.find((o) => o.id === selectedOutletId) || null,
    [outlets, selectedOutletId],
  );

  useEffect(() => {
    if (!onActiveOutletChange) return;
    if (selectedOutlet) {
      const taskLabel =
        mode === 'edit'
          ? isMs
            ? 'Kemaskini Pesanan'
            : 'Editing Order'
          : mode === 'addon'
            ? isMs
              ? 'Penghantaran Add-on'
              : 'Add-on Delivery'
            : isMs
              ? 'Penghantaran Stok Keluar'
              : 'Stock Out Delivery';
      onActiveOutletChange({
        outletId: selectedOutlet.id,
        outletName: selectedOutlet.name,
        taskLabel,
      });
    } else {
      onActiveOutletChange(null);
    }
  }, [selectedOutlet, mode, isMs, onActiveOutletChange]);

  useEffect(() => {
    return () => {
      onActiveOutletChange?.(null);
    };
  }, [onActiveOutletChange]);

  const selectedAssignee = useMemo(() => {
    const clean = assignedEmail.trim().toLowerCase();
    return (
      assignableUsers.find((u) => u.email === clean) ||
      assignableUsers[0] || {
        uid: user.uid,
        name: user.displayName || user.email?.split('@')[0] || 'Staff',
        email: (user.email || '').toLowerCase(),
        roleLabel: 'operator',
      }
    );
  }, [assignableUsers, assignedEmail, user]);

  const existingOrderQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    if (!targetOrder) return map;
    for (const line of orderItems) {
      if (line.orderId === targetOrder.id) {
        map.set(line.productId, Number(line.quantity) || 0);
      }
    }
    return map;
  }, [targetOrder, orderItems]);

  const existingOrderItemsList = useMemo(() => {
    if (!targetOrder) return [];
    return orderItems.filter((line) => line.orderId === targetOrder.id);
  }, [targetOrder, orderItems]);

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

  const getMaxAllowedQty = (product: Product): number => {
    if (mode === 'edit') {
      return (Number(product.currentStock) || 0) + (existingOrderQtyMap.get(product.id) || 0);
    }
    return Number(product.currentStock) || 0;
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
    const maxAllowed = getMaxAllowedQty(product);
    const next = Math.max(0, Math.min(maxAllowed, current + delta));
    setProductQty(product.id, next === 0 ? '' : String(next));
  };

  const groupedSections = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = products.filter((p) => {
      if (selectedCategoryId !== 'all' && p.categoryId !== selectedCategoryId) {
        return false;
      }
      if (showSelectedOnly && getQtyNum(p.id) <= 0) {
        return false;
      }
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
  }, [products, selectedCategoryId, search, showSelectedOnly, qtyMap]);

  const { selectedEntries, totalSelectedQty, shortageItem } = useMemo(() => {
    const entries: Array<{ product: Product; qty: number }> = [];
    let total = 0;
    let shortage: Product | null = null;

    for (const p of products) {
      const q = getQtyNum(p.id);
      if (q > 0) {
        entries.push({ product: p, qty: q });
        total += q;
        if (q > getMaxAllowedQty(p) && !shortage) {
          shortage = p;
        }
      }
    }
    return { selectedEntries: entries, totalSelectedQty: total, shortageItem: shortage };
  }, [products, qtyMap, mode, existingOrderQtyMap]);

  const handleConfirm = async () => {
    setErrorMsg(null);
    if (!selectedOutlet) {
      setErrorMsg(isMs ? 'Sila pilih outlet.' : 'Please select an outlet.');
      return;
    }
    if (selectedEntries.length === 0) {
      setErrorMsg(
        isMs
          ? 'Pilih sekurang-kurangnya satu item dengan kuantiti lebih daripada 0.'
          : 'Select at least one stock item with quantity greater than 0.',
      );
      return;
    }
    if (shortageItem) {
      const maxAllowed = getMaxAllowedQty(shortageItem);
      setErrorMsg(
        isMs
          ? `${shortageItem.name}: kuantiti melebihi had tersedia (${maxAllowed} ${shortageItem.unit}).`
          : `${shortageItem.name}: quantity exceeds available limit (${maxAllowed} ${shortageItem.unit}).`,
      );
      return;
    }

    setSubmitting(true);
    try {
      const performerEmail = (user.email || '').trim().toLowerCase();
      const matchedMember = teamMembers.find(
        (m) => m.email.trim().toLowerCase() === performerEmail,
      );
      const performerName =
        matchedMember?.name || user.displayName || user.email?.split('@')[0] || 'Staff';

      if (mode === 'edit' && editingOrder) {
        await updateDeliveryOrder({
          order: editingOrder,
          existingItems: existingOrderItemsList,
          updatedItems: selectedEntries.map((e) => ({ productId: e.product.id, quantity: e.qty })),
          assignedUser: {
            uid: selectedAssignee.uid,
            name: selectedAssignee.name,
            email: selectedAssignee.email,
          },
          note,
          dateKey: dispatchDateKey,
          performedByUid: user.uid,
          performedByName: performerName,
          performedByEmail: performerEmail,
          allowedEmails,
        });

        onOrderSaved(
          isMs
            ? `Pesanan ${editingOrder.orderNo} untuk ${editingOrder.outletName} dikemas kini dan stok dilaraskan.`
            : `Updated order ${editingOrder.orderNo} for ${editingOrder.outletName} and adjusted stock.`,
          editingOrder.id,
        );
      } else if (mode === 'addon' && addOnOrder) {
        await addOnToDeliveryOrder({
          order: addOnOrder,
          existingItems: existingOrderItemsList,
          addOnItems: selectedEntries.map((e) => ({ productId: e.product.id, quantity: e.qty })),
          performedByUid: user.uid,
          performedByName: performerName,
          performedByEmail: performerEmail,
          allowedEmails,
        });

        onOrderSaved(
          isMs
            ? `Ditambah +${totalSelectedQty} unit ke ${addOnOrder.outletName} (${addOnOrder.orderNo}) dan ditolak daripada stok.`
            : `Added +${totalSelectedQty} units onto ${addOnOrder.outletName} (${addOnOrder.orderNo}) and deducted stock.`,
          addOnOrder.id,
        );
      } else {
        const result = await createDeliveryOrder({
          outlet: selectedOutlet,
          items: selectedEntries.map((e) => ({ productId: e.product.id, quantity: e.qty })),
          assignedUser: {
            uid: selectedAssignee.uid,
            name: selectedAssignee.name,
            email: selectedAssignee.email,
          },
          note,
          dateKey: dispatchDateKey,
          performedByUid: user.uid,
          performedByName: performerName,
          performedByEmail: performerEmail,
          allowedEmails,
        });

        onOrderSaved(
          isMs
            ? `Penghantaran ${selectedOutlet.name} (${result.orderNo}) disahkan: ${selectedEntries.length} item (${totalSelectedQty} jumlah) ditolak daripada stok.`
            : `Confirmed ${selectedOutlet.name} delivery (${result.orderNo}): ${selectedEntries.length} items (${totalSelectedQty} total) deducted from stock.`,
          result.orderId,
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save delivery order.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-5 pb-20 lg:pb-6">
      <section className="bg-white border border-slate-200 rounded-xl px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3">
          <button
            type="button"
            onClick={onBackToHome}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{isMs ? 'Kembali' : 'Back'}</span>
          </button>
          <div>
            <h1 className="text-base sm:text-lg font-semibold text-slate-900">
              {mode === 'edit' && editingOrder
                ? isMs
                  ? `Ubah Pesanan — ${editingOrder.outletName} (${editingOrder.orderNo})`
                  : `Edit Order — ${editingOrder.outletName} (${editingOrder.orderNo})`
                : mode === 'addon' && addOnOrder
                  ? isMs
                    ? `Tambah Item — ${addOnOrder.outletName} (${addOnOrder.orderNo})`
                    : `Add-On Items — ${addOnOrder.outletName} (${addOnOrder.orderNo})`
                  : isMs
                    ? 'Stok Keluar Outlet — Pilih Item Mengikut Kategori'
                    : 'Outlet Stock Out — Select Items by Category'}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {mode === 'edit'
                ? isMs
                  ? 'Ubah kuantiti atau petugas—stok gudang akan dilaraskan secara automatik apabila disimpan.'
                  : 'Edit item quantities or assignee—warehouse stock adjusts automatically on save.'
                : mode === 'addon'
                  ? isMs
                    ? 'Pilih item dan kuantiti tambahan untuk ditambah ke pesanan ini.'
                    : 'Select additional items and quantities to add onto this delivery order.'
                  : isMs
                    ? 'Pilih outlet, tugaskan pengguna, pilih kuantiti mengikut kategori, dan tekan OK.'
                    : 'Select an outlet, assign a user, pick quantities category-wise, then press OK.'}
            </p>
          </div>
        </div>
      </section>

      {activeOutlets.length === 0 ? (
        <section className="bg-white border border-slate-200 rounded-xl py-12 px-4 text-center space-y-3">
          <Store className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm text-slate-600">
            {isMs ? 'Tiada outlet ditambah lagi.' : 'No outlets added yet.'}
          </p>
          {isSuperAdmin && (
            <button
              type="button"
              onClick={onOpenAddOutlet}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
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
              {isMs ? '1. Pilih Outlet' : '1. Select Outlet'}
            </p>
            <div className="flex flex-wrap gap-2">
              {activeOutlets.map((o) => {
                const isSelected = o.id === selectedOutletId;
                const locked = mode !== 'create';
                return (
                  <button
                    key={o.id}
                    type="button"
                    disabled={locked && !isSelected}
                    onClick={() => setSelectedOutletId(o.id)}
                    className={`px-3.5 py-2 min-h-[40px] text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                      isSelected
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 disabled:opacity-40'
                    }`}
                  >
                    {o.name}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-100">
            <div>
              <label
                htmlFor="assign-user-select"
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1.5"
              >
                <UserCheck className="w-3.5 h-3.5 text-blue-700" />
                <span>{isMs ? 'Tugaskan Pengguna' : 'Assign User'}</span>
              </label>
              <select
                id="assign-user-select"
                disabled={mode === 'addon'}
                value={selectedAssignee.email}
                onChange={(e) => setAssignedEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
              >
                {assignableUsers.map((u) => (
                  <option key={u.email} value={u.email}>
                    {u.name} ({formatDisplayLoginId(u.email)})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="order-date-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {isMs ? 'Tarikh Penghantaran' : 'Delivery Date'}
              </label>
              <input
                id="order-date-input"
                type="date"
                disabled={mode === 'addon'}
                value={dispatchDateKey}
                onChange={(e) => setDispatchDateKey(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
              />
            </div>

            <div>
              <label
                htmlFor="order-note-input"
                className="block text-xs font-semibold text-slate-700 mb-1.5"
              >
                {isMs ? 'Nota Penghantaran (Pilihan)' : 'Delivery Note (Optional)'}
              </label>
              <input
                id="order-note-input"
                type="text"
                disabled={mode === 'addon'}
                maxLength={BLUEPRINT_LIMITS.txNoteMax}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={isMs ? 'Van / pemandu / catatan...' : 'Van / driver / remarks...'}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:bg-slate-50"
              />
            </div>
          </div>
        </section>
      )}

      {selectedOutlet && (
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 sm:px-6 py-4 border-b border-slate-200 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm sm:text-base font-semibold text-slate-900">
                  {isMs
                    ? `2. ${selectedOutlet.name} — Pilih Stok Mengikut Kategori`
                    : `2. ${selectedOutlet.name} — Select Stock by Category`}
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {isMs
                    ? 'Tetapkan kuantiti untuk item dihantar; stok ditolak secara automatik apabila anda menekan OK.'
                    : 'Set quantities for items to deliver; stock deducts automatically when you click OK.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 sm:w-56">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder={isMs ? 'Cari SKU atau item...' : 'Search SKU or item...'}
                    className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setShowSelectedOnly((v) => !v)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap shrink-0 transition-colors ${
                    showSelectedOnly
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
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
                  className={`px-3 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap shrink-0 transition-colors ${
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
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border whitespace-nowrap shrink-0 transition-colors ${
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
            <div className="py-10 px-4 text-center space-y-3">
              <p className="text-sm text-slate-500">
                {isMs ? 'Tiada item stok dalam gudang lagi.' : 'No stock items in warehouse yet.'}
              </p>
              <button
                type="button"
                onClick={onOpenAddStockItem}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg"
              >
                {isMs ? '+ Tambah Item Stok' : '+ Add Stock Item'}
              </button>
            </div>
          ) : groupedSections.length === 0 ? (
            <div className="py-10 px-4 text-center text-sm text-slate-500">
              {showSelectedOnly
                ? isMs
                  ? 'Tiada item dipilih lagi.'
                  : 'No items selected yet.'
                : isMs
                  ? 'Tiada item stok sepadan dengan kategori atau carian ini.'
                  : 'No stock items match this category or search.'}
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

                  <div className="divide-y divide-slate-100 lg:hidden">
                    {group.items.map((p) => {
                      const valStr = qtyMap[p.id] ?? '';
                      const numVal = getQtyNum(p.id);
                      const maxAllowed = getMaxAllowedQty(p);
                      const existingInOrder = existingOrderQtyMap.get(p.id) || 0;
                      const isOver = numVal > maxAllowed;
                      const isDisabled = maxAllowed <= 0 && numVal === 0;

                      return (
                        <div
                          key={p.id}
                          className={`p-4 flex items-center justify-between gap-3 ${
                            numVal > 0 ? 'bg-blue-50/40' : ''
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-[11px] font-mono text-slate-500">{p.sku}</p>
                            <p className="text-sm font-semibold text-slate-900 truncate">
                              {p.name}
                            </p>
                            <p
                              className={`text-xs font-mono tabular-nums mt-0.5 ${
                                maxAllowed <= 0 ? 'text-red-600 font-semibold' : 'text-slate-600'
                              }`}
                            >
                              {isMs ? 'Stok:' : 'Stock:'}{' '}
                              {p.currentStock <= 0 && mode !== 'edit'
                                ? 'TIADA STOK'
                                : `${p.currentStock} ${p.unit}`}
                              {mode === 'addon' && existingInOrder > 0 && (
                                <span className="text-blue-700 ml-2">
                                  ({isMs ? 'Dalam pesanan:' : 'In order:'} {existingInOrder})
                                </span>
                              )}
                            </p>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={numVal <= 0}
                              onClick={() => stepProductQty(p, -1)}
                              aria-label={`Decrease ${p.name}`}
                              className="w-9 h-9 flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 disabled:opacity-35"
                            >
                              <Minus className="w-3.5 h-3.5" />
                            </button>
                            <input
                              type="number"
                              min={0}
                              max={maxAllowed}
                              step="any"
                              disabled={isDisabled}
                              value={valStr}
                              placeholder="0"
                              onChange={(e) => setProductQty(p.id, e.target.value)}
                              aria-label={`Quantity for ${p.name}`}
                              className={`w-16 h-9 px-2 text-center text-sm font-mono tabular-nums border rounded-lg bg-white focus:outline-none focus:ring-2 ${
                                isOver
                                  ? 'border-red-300 text-red-700 focus:ring-red-500'
                                  : numVal > 0
                                    ? 'border-blue-600 text-blue-800 font-semibold focus:ring-blue-600'
                                    : 'border-slate-200 text-slate-900 focus:ring-blue-600'
                              } disabled:bg-slate-100`}
                            />
                            <button
                              type="button"
                              disabled={isDisabled || numVal >= maxAllowed}
                              onClick={() => stepProductQty(p, 1)}
                              aria-label={`Increase ${p.name}`}
                              className="w-9 h-9 flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 disabled:opacity-35"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="hidden lg:block overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-200 bg-white text-xs font-medium text-slate-500">
                          <th className="py-2.5 px-6 w-32">SKU</th>
                          <th className="py-2.5 px-4">{isMs ? 'Nama Item' : 'Item Name'}</th>
                          <th className="py-2.5 px-4 text-right tabular-nums w-40">
                            {isMs ? 'Stok Tersedia' : 'Available Stock'}
                          </th>
                          {mode === 'addon' && (
                            <th className="py-2.5 px-4 text-right tabular-nums w-36">
                              {isMs ? 'Dalam Pesanan' : 'In Order'}
                            </th>
                          )}
                          <th className="py-2.5 px-6 text-right w-56">
                            {mode === 'addon'
                              ? isMs
                                ? 'Kuantiti Tambahan'
                                : 'Add-On Qty'
                              : isMs
                                ? 'Kuantiti Penghantaran'
                                : 'Delivery Qty'}
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-sm">
                        {group.items.map((p) => {
                          const valStr = qtyMap[p.id] ?? '';
                          const numVal = getQtyNum(p.id);
                          const maxAllowed = getMaxAllowedQty(p);
                          const existingInOrder = existingOrderQtyMap.get(p.id) || 0;
                          const isOver = numVal > maxAllowed;
                          const isDisabled = maxAllowed <= 0 && numVal === 0;

                          return (
                            <tr
                              key={p.id}
                              className={numVal > 0 ? 'bg-blue-50/40' : 'hover:bg-slate-50'}
                            >
                              <td className="py-2.5 px-6 font-mono text-xs text-slate-600 whitespace-nowrap">
                                {p.sku}
                              </td>
                              <td className="py-2.5 px-4 font-medium text-slate-900">{p.name}</td>
                              <td
                                className={`py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap ${
                                  maxAllowed <= 0
                                    ? 'text-red-600 font-semibold text-xs'
                                    : 'text-slate-700'
                                }`}
                              >
                                {p.currentStock <= 0 && mode !== 'edit'
                                  ? 'TIADA STOK'
                                  : `${p.currentStock.toLocaleString()} ${p.unit}`}
                              </td>
                              {mode === 'addon' && (
                                <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-blue-700 whitespace-nowrap">
                                  {existingInOrder > 0 ? `${existingInOrder} ${p.unit}` : '—'}
                                </td>
                              )}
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
                                    disabled={isDisabled}
                                    value={valStr}
                                    placeholder="0"
                                    onChange={(e) => setProductQty(p.id, e.target.value)}
                                    aria-label={`Quantity for ${p.name}`}
                                    className={`w-20 h-8 px-2 text-right text-sm font-mono tabular-nums border rounded-md bg-white focus:outline-none focus:ring-2 ${
                                      isOver
                                        ? 'border-red-300 text-red-700 focus:ring-red-500'
                                        : numVal > 0
                                          ? 'border-blue-600 text-blue-800 font-semibold focus:ring-blue-600'
                                          : 'border-slate-200 text-slate-900 focus:ring-blue-600'
                                    } disabled:bg-slate-100`}
                                  />
                                  <button
                                    type="button"
                                    disabled={isDisabled || numVal >= maxAllowed}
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

          <div className="px-4 sm:px-6 py-4 bg-slate-50 border-t border-slate-200 space-y-3">
            {errorMsg && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 px-3 py-2 rounded-lg">
                {errorMsg}
              </p>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-slate-700 space-y-0.5">
                <p className="font-semibold text-slate-900">
                  {selectedOutlet.name} ·{' '}
                  <span className="font-mono tabular-nums">
                    {selectedEntries.length} item · {totalSelectedQty}{' '}
                    {isMs ? 'jumlah' : 'total'}
                  </span>
                </p>
                <p className="text-slate-500">
                  {isMs ? 'Petugas:' : 'Assigned:'} {selectedAssignee.name} (
                  {formatDisplayLoginId(selectedAssignee.email)})
                </p>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={onBackToHome}
                  className="px-4 py-2.5 min-h-[42px] text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg whitespace-nowrap"
                >
                  {isMs ? 'Batal' : 'Cancel'}
                </button>
                <button
                  type="button"
                  disabled={submitting || selectedEntries.length === 0 || Boolean(shortageItem)}
                  onClick={handleConfirm}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[42px] text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-45 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Check className="w-4 h-4" />
                  <span>
                    {submitting
                      ? isMs
                        ? 'Menyimpan...'
                        : 'Saving...'
                      : mode === 'edit'
                        ? isMs
                          ? 'OK — Simpan Perubahan'
                          : 'OK — Save Changes'
                        : mode === 'addon'
                          ? isMs
                            ? 'OK — Sahkan Add-On'
                            : 'OK — Confirm Add-On'
                          : isMs
                            ? 'OK — Sahkan Penghantaran'
                            : 'OK — Confirm Delivery'}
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
