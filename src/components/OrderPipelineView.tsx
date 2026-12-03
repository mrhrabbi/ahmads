import {
  Camera,
  Check,
  CheckCircle2,
  ClipboardCheck,
  FileDown,
  ImageDown,
  Minus,
  PackageCheck,
  Pencil,
  Plus,
  PlusCircle,
  Printer,
  Send,
  Truck,
  UserCheck,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  assignWarehousePicker,
  completeDeliveryWithProof,
  dispatchOrderWithLalamove,
  finalizeOrderToWarehouse,
  markOrderReadyForMove,
  receiveOutletOrder,
  toggleOrderItemPicked,
} from '../services/warehouseService';
import {
  formatDisplayLoginId,
  type DeliveryOrder,
  type DeliveryOrderItem,
  type Language,
  type OrderStatus,
  type Outlet,
  type Product,
  type TeamMember,
} from '../types';
import { compressProofImage, sanitizeProofImageUrl } from '../utils/avatar';
import { downloadOrderAsImage, downloadOrderAsPdf } from '../utils/orderExport';

type StageTab =
  | 'new'
  | 'picking'
  | 'ready_for_move'
  | 'out_for_delivery'
  | 'delivered'
  | 'all';

interface OrderPipelineViewProps {
  lang: Language;
  outlets: Outlet[];
  products: Product[];
  deliveryOrders: DeliveryOrder[];
  deliveryOrderItems: DeliveryOrderItem[];
  teamMembers: TeamMember[];
  user: User;
  currentDisplayName: string;
  isSuperAdmin: boolean;
  allowedEmails: string[];
  onPrintOrder: (order: DeliveryOrder, items: DeliveryOrderItem[]) => void;
  onEditConfirmedOrder: (order: DeliveryOrder) => void;
  onAddOnConfirmedOrder: (order: DeliveryOrder) => void;
  onNewOutletOrder: () => void;
  onToast: (msg: string) => void;
}

export function getEffectiveOrderStatus(order: DeliveryOrder): OrderStatus {
  if (order.status) return order.status;
  // Orders created before the multi-stage pipeline were already deducted & dispatched
  return 'delivered';
}

export function OrderPipelineView({
  lang,
  outlets,
  products,
  deliveryOrders,
  deliveryOrderItems,
  teamMembers,
  user,
  currentDisplayName,
  isSuperAdmin,
  allowedEmails,
  onPrintOrder,
  onEditConfirmedOrder,
  onAddOnConfirmedOrder,
  onNewOutletOrder,
  onToast,
}: OrderPipelineViewProps) {
  const isBn = lang === 'bn';

  const [stageTab, setStageTab] = useState<StageTab>('new');
  const [outletFilter, setOutletFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [exportingId, setExportingId] = useState<string | null>(null);

  // Order Receiver Final List Editor modal state
  const [finalizingOrder, setFinalizingOrder] = useState<DeliveryOrder | null>(null);
  const [finalQtyMap, setFinalQtyMap] = useState<Record<string, string>>({});
  const [finalNote, setFinalNote] = useState('');
  const [finalPickerEmail, setFinalPickerEmail] = useState('');
  const [finalAddSearch, setFinalAddSearch] = useState('');
  const [finalError, setFinalError] = useState<string | null>(null);

  // Lalamove dispatch inline/modal state
  const [lalamoveOrder, setLalamoveOrder] = useState<DeliveryOrder | null>(null);
  const [lalamoveInput, setLalamoveInput] = useState('');
  const [lalamoveError, setLalamoveError] = useState<string | null>(null);

  // Delivery Proof Upload modal state
  const [proofOrder, setProofOrder] = useState<DeliveryOrder | null>(null);
  const [proofPreviewUrl, setProofPreviewUrl] = useState('');
  const [proofBusy, setProofBusy] = useState(false);
  const [proofError, setProofError] = useState<string | null>(null);

  // Fullscreen Proof Image Viewer modal
  const [viewingProofOrder, setViewingProofOrder] = useState<DeliveryOrder | null>(null);

  const performerEmail = (user.email || '').trim().toLowerCase();
  const performerName =
    currentDisplayName ||
    user.displayName ||
    formatDisplayLoginId(performerEmail) ||
    'Staff';

  const assignableStaff = useMemo(() => {
    const map = new Map<string, { uid: string; name: string; email: string; designation: string }>();
    for (const m of teamMembers) {
      if (!m.active) continue;
      const em = m.email.trim().toLowerCase();
      map.set(em, {
        uid: m.uid || m.slotId,
        name: m.name,
        email: em,
        designation: m.designation || m.role,
      });
    }
    if (performerEmail && !map.has(performerEmail)) {
      map.set(performerEmail, {
        uid: user.uid,
        name: performerName,
        email: performerEmail,
        designation: isSuperAdmin ? 'Super Admin' : 'Staff',
      });
    } else if (performerEmail && map.has(performerEmail)) {
      const existing = map.get(performerEmail)!;
      map.set(performerEmail, { ...existing, uid: user.uid });
    }
    return Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
  }, [teamMembers, user, performerEmail, performerName, isSuperAdmin]);

  const orderItemsByOrderId = useMemo(() => {
    const map = new Map<string, DeliveryOrderItem[]>();
    for (const item of deliveryOrderItems) {
      const arr = map.get(item.orderId) || [];
      arr.push(item);
      map.set(item.orderId, arr);
    }
    return map;
  }, [deliveryOrderItems]);

  const stageCounts = useMemo(() => {
    const c = {
      new: 0,
      picking: 0,
      ready_for_move: 0,
      out_for_delivery: 0,
      delivered: 0,
      all: deliveryOrders.length,
    };
    for (const o of deliveryOrders) {
      const st = getEffectiveOrderStatus(o);
      if (st === 'pending_review' || st === 'received') c.new += 1;
      else if (st === 'picking') c.picking += 1;
      else if (st === 'ready_for_move') c.ready_for_move += 1;
      else if (st === 'out_for_delivery') c.out_for_delivery += 1;
      else c.delivered += 1;
    }
    return c;
  }, [deliveryOrders]);

  const visibleOrders = useMemo(() => {
    return deliveryOrders.filter((order) => {
      if (outletFilter !== 'all' && order.outletId !== outletFilter) return false;
      if (dateFilter && order.dateKey !== dateFilter) return false;
      if (stageTab === 'all') return true;
      const st = getEffectiveOrderStatus(order);
      if (stageTab === 'new') return st === 'pending_review' || st === 'received';
      return st === stageTab;
    });
  }, [deliveryOrders, outletFilter, dateFilter, stageTab]);

  const getStatusLabel = (status: OrderStatus): { label: string; colorClass: string } => {
    switch (status) {
      case 'pending_review':
        return {
          label: isBn ? 'নতুন অর্ডার' : 'New Order',
          colorClass: 'text-amber-700',
        };
      case 'received':
        return {
          label: isBn ? 'রিসিভ হয়েছে' : 'Received',
          colorClass: 'text-blue-700',
        };
      case 'picking':
        return {
          label: isBn ? 'ওয়্যারহাউস পিকিং' : 'Warehouse Picking',
          colorClass: 'text-indigo-700',
        };
      case 'ready_for_move':
        return {
          label: isBn ? 'মুভের জন্য রেডি' : 'Ready for Move',
          colorClass: 'text-teal-700',
        };
      case 'out_for_delivery':
        return {
          label: isBn ? 'লালামুভে পথে আছে' : 'Out for Delivery',
          colorClass: 'text-orange-700',
        };
      case 'delivered':
        return {
          label: isBn ? 'ডেলিভারি সম্পন্ন' : 'Delivered',
          colorClass: 'text-emerald-700',
        };
    }
  };

  const handleMarkReceived = async (order: DeliveryOrder) => {
    setBusyId(order.id);
    try {
      await receiveOutletOrder({
        orderId: order.id,
        performedByUid: user.uid,
        performedByName: performerName,
        performedByEmail: performerEmail,
      });
      onToast(
        isBn
          ? `${order.orderNo} অর্ডার রিসিভ করা হয়েছে।`
          : `Marked ${order.orderNo} as received.`,
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to mark order received.');
    } finally {
      setBusyId(null);
    }
  };

  const openFinalizeModal = (order: DeliveryOrder) => {
    const lines = orderItemsByOrderId.get(order.id) || [];
    const map: Record<string, string> = {};
    for (const line of lines) {
      if (line.quantity > 0) map[line.productId] = String(line.quantity);
    }
    setFinalQtyMap(map);
    setFinalNote(order.note || '');
    setFinalPickerEmail(order.pickerEmail || '');
    setFinalAddSearch('');
    setFinalError(null);
    setFinalizingOrder(order);
  };

  const finalizingOrderLines = useMemo(
    () => (finalizingOrder ? orderItemsByOrderId.get(finalizingOrder.id) || [] : []),
    [finalizingOrder, orderItemsByOrderId],
  );

  const productsAvailableForFinalList = useMemo(() => {
    const q = finalAddSearch.trim().toLowerCase();
    return products
      .filter((p) => {
        const hasQty = Number(finalQtyMap[p.id] || 0) > 0;
        const inStock = (Number(p.currentStock) || 0) > 0;
        if (!hasQty && !inStock) return false;
        if (!q) return true;
        return (
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          p.categoryName.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const aSel = Number(finalQtyMap[a.id] || 0) > 0 ? 0 : 1;
        const bSel = Number(finalQtyMap[b.id] || 0) > 0 ? 0 : 1;
        if (aSel !== bSel) return aSel - bSel;
        return a.categoryName.localeCompare(b.categoryName) || a.sku.localeCompare(b.sku);
      });
  }, [products, finalQtyMap, finalAddSearch]);

  const handleSubmitFinalList = async () => {
    if (!finalizingOrder) return;
    setFinalError(null);

    const finalItems: Array<{ productId: string; quantity: number }> = [];
    for (const [productId, raw] of Object.entries(finalQtyMap)) {
      const qty = Number(raw);
      if (Number.isFinite(qty) && qty > 0) {
        finalItems.push({ productId, quantity: qty });
      }
    }

    if (finalItems.length === 0) {
      setFinalError(
        isBn
          ? 'ফাইনাল লিস্টে অন্তত একটি পণ্য রাখতে হবে।'
          : 'Final list must include at least one item.',
      );
      return;
    }

    const picker = assignableStaff.find((s) => s.email === finalPickerEmail.toLowerCase()) || null;

    setBusyId(finalizingOrder.id);
    try {
      await finalizeOrderToWarehouse({
        order: finalizingOrder,
        existingItems: finalizingOrderLines,
        finalItems,
        note: finalNote,
        pickerUser: picker ? { uid: picker.uid, name: picker.name, email: picker.email } : null,
        performedByUid: user.uid,
        performedByName: performerName,
        performedByEmail: performerEmail,
        allowedEmails,
      });

      const orderNo = finalizingOrder.orderNo;
      const outletName = finalizingOrder.outletName;
      setFinalizingOrder(null);
      setStageTab('picking');
      onToast(
        isBn
          ? `${outletName} (${orderNo}) ফাইনাল লিস্ট ওয়্যারহাউসে পাঠানো হয়েছে এবং স্টক সমন্বয় হয়েছে।`
          : `Final list for ${outletName} (${orderNo}) sent to Warehouse Picking & deducted from stock.`,
      );
    } catch (err) {
      setFinalError(err instanceof Error ? err.message : 'Unable to finalize order.');
    } finally {
      setBusyId(null);
    }
  };

  const handleAssignPicker = async (order: DeliveryOrder, targetEmail: string) => {
    const picker = assignableStaff.find((s) => s.email === targetEmail.toLowerCase());
    if (!picker) return;
    setBusyId(order.id);
    try {
      await assignWarehousePicker({
        orderId: order.id,
        picker: { uid: picker.uid, name: picker.name, email: picker.email },
        performedByUid: user.uid,
        performedByName: performerName,
        performedByEmail: performerEmail,
      });
      onToast(
        isBn
          ? `${order.outletName} পিকিং দায়িত্ব ${picker.name}-কে দেওয়া হয়েছে।`
          : `Assigned ${picker.name} to pick ${order.outletName} (${order.orderNo}).`,
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to assign picker.');
    } finally {
      setBusyId(null);
    }
  };

  const handleTogglePicked = async (
    order: DeliveryOrder,
    line: DeliveryOrderItem,
    allLines: DeliveryOrderItem[],
  ) => {
    try {
      await toggleOrderItemPicked({
        orderId: order.id,
        lineId: line.id,
        allOrderLines: allLines,
        nextPicked: !line.picked,
        performedByUid: user.uid,
        performedByName: performerName,
        performedByEmail: performerEmail,
      });
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to update item pick state.');
    }
  };

  const handleReadyForMove = async (order: DeliveryOrder) => {
    setBusyId(order.id);
    try {
      await markOrderReadyForMove({
        orderId: order.id,
        performedByUid: user.uid,
        performedByName: performerName,
        performedByEmail: performerEmail,
      });
      onToast(
        isBn
          ? `${order.outletName} (${order.orderNo}) "Ready for Move"-এ পাঠানো হয়েছে।`
          : `${order.outletName} (${order.orderNo}) marked Ready for Move.`,
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to mark Ready for Move.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmLalamove = async () => {
    if (!lalamoveOrder) return;
    setLalamoveError(null);
    if (!lalamoveInput.trim()) {
      setLalamoveError(
        isBn
          ? 'লালামুভ ড্রাইভারের নাম, ফোন বা বুকিং রেফারেন্স লিখুন।'
          : 'Enter Lalamove driver name, phone, or booking ref.',
      );
      return;
    }
    setBusyId(lalamoveOrder.id);
    try {
      await dispatchOrderWithLalamove({
        orderId: lalamoveOrder.id,
        lalamoveDriver: lalamoveInput,
        performedByUid: user.uid,
        performedByName: performerName,
        performedByEmail: performerEmail,
      });
      const oNo = lalamoveOrder.orderNo;
      setLalamoveOrder(null);
      setLalamoveInput('');
      setStageTab('out_for_delivery');
      onToast(
        isBn
          ? `${oNo} লালামুভে ডেলিভারির জন্য পাঠানো হয়েছে।`
          : `${oNo} dispatched via Lalamove (Out for Delivery).`,
      );
    } catch (err) {
      setLalamoveError(err instanceof Error ? err.message : 'Unable to dispatch Lalamove.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSelectProofFile = async (file: File | undefined) => {
    if (!file) return;
    setProofError(null);
    setProofBusy(true);
    try {
      const compressed = await compressProofImage(file);
      setProofPreviewUrl(compressed);
    } catch (err) {
      setProofError(err instanceof Error ? err.message : 'Unable to process image.');
    } finally {
      setProofBusy(false);
    }
  };

  const handleCompleteDelivery = async () => {
    if (!proofOrder) return;
    setProofError(null);
    const safe = sanitizeProofImageUrl(proofPreviewUrl);
    if (!safe) {
      setProofError(
        isBn
          ? 'ডেলিভারি প্রুফ হিসেবে একটি ছবি আপলোড করুন।'
          : 'Please attach a delivery proof photo first.',
      );
      return;
    }
    setBusyId(proofOrder.id);
    try {
      await completeDeliveryWithProof({
        orderId: proofOrder.id,
        deliveryProofUrl: safe,
        performedByUid: user.uid,
        performedByName: performerName,
        performedByEmail: performerEmail,
      });
      const oNo = proofOrder.orderNo;
      setProofOrder(null);
      setProofPreviewUrl('');
      setStageTab('delivered');
      onToast(
        isBn
          ? `${oNo} ডেলিভারি প্রুফ সহ সম্পন্ন হয়েছে।`
          : `${oNo} marked Delivered with proof photo.`,
      );
    } catch (err) {
      setProofError(err instanceof Error ? err.message : 'Unable to complete delivery.');
    } finally {
      setBusyId(null);
    }
  };

  const handleExportImage = async (order: DeliveryOrder, items: DeliveryOrderItem[]) => {
    setExportingId(order.id);
    try {
      await downloadOrderAsImage(order, items, lang);
      onToast(isBn ? `${order.orderNo} ইমেজ ডাউনলোড হয়েছে।` : `Saved ${order.orderNo} PNG.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save image.');
    } finally {
      setExportingId(null);
    }
  };

  const handleExportPdf = async (order: DeliveryOrder, items: DeliveryOrderItem[]) => {
    setExportingId(order.id);
    try {
      await downloadOrderAsPdf(order, items, lang);
      onToast(isBn ? `${order.orderNo} PDF ডাউনলোড হয়েছে।` : `Saved ${order.orderNo} PDF.`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Failed to save PDF.');
    } finally {
      setExportingId(null);
    }
  };

  const tabs: Array<{ key: StageTab; label: string; count: number }> = [
    {
      key: 'new',
      label: isBn ? '১. নতুন ও ফাইনাল লিস্ট' : '1. New & Finalize',
      count: stageCounts.new,
    },
    {
      key: 'picking',
      label: isBn ? '২. ওয়্যারহাউস পিক' : '2. Warehouse Pick',
      count: stageCounts.picking,
    },
    {
      key: 'ready_for_move',
      label: isBn ? '৩. রেডি ফর মুভ' : '3. Ready for Move',
      count: stageCounts.ready_for_move,
    },
    {
      key: 'out_for_delivery',
      label: isBn ? '৪. লালামুভ ডেলিভারি' : '4. Lalamove Out',
      count: stageCounts.out_for_delivery,
    },
    {
      key: 'delivered',
      label: isBn ? '৫. ডেলিভার্ড (প্রুফ)' : '5. Delivered',
      count: stageCounts.delivered,
    },
    {
      key: 'all',
      label: isBn ? 'সব' : 'All',
      count: stageCounts.all,
    },
  ];

  return (
    <div className="space-y-4">
      {/* Stage Navigation & Filters */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 sm:px-6 sm:py-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
              {isBn ? 'অর্ডার ও ডেলিভারি ওয়ার্কফ্লো' : 'Live Order & Delivery Workflow'}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {isBn
                ? 'অর্ডার রিসিভ -> ফাইনাল লিস্ট -> ওয়্যারহাউস পিক -> রেডি ফর মুভ -> লালামুভ ও ডেলিভারি প্রুফ।'
                : 'Outlet Order -> Receiver Final List -> Warehouse Picking -> Ready for Move -> Lalamove -> Proof Photo.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <select
              value={outletFilter}
              onChange={(e) => setOutletFilter(e.target.value)}
              aria-label={isBn ? 'আউটলেট ফিল্টার' : 'Filter by outlet'}
              className="px-3 py-2 min-h-[40px] text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="all">{isBn ? 'সব আউটলেট' : 'All Outlets'}</option>
              {outlets.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>

            <input
              type="date"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              aria-label={isBn ? 'তারিখ ফিল্টার' : 'Filter by date'}
              className="px-3 py-2 min-h-[40px] text-xs font-mono border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />

            <button
              type="button"
              onClick={onNewOutletOrder}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>{isBn ? 'নতুন অর্ডার' : 'New Order'}</span>
            </button>
          </div>
        </div>

        {/* Horizontal Scrollable Stage Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1">
          {tabs.map((t) => {
            const active = stageTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setStageTab(t.key)}
                className={`px-3.5 py-2 min-h-[40px] text-xs font-semibold rounded-lg border whitespace-nowrap shrink-0 transition-colors tabular-nums ${
                  active
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {t.label} ({t.count})
              </button>
            );
          })}
        </div>
      </section>

      {/* Order Cards */}
      {visibleOrders.length === 0 ? (
        <section className="bg-white border border-slate-200 rounded-xl py-12 px-4 text-center space-y-3">
          <p className="text-sm text-slate-500">
            {isBn
              ? 'এই ধাপে এখন কোনো অর্ডার নেই।'
              : 'No orders currently in this stage.'}
          </p>
          {stageTab === 'new' && (
            <button
              type="button"
              onClick={onNewOutletOrder}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-white bg-blue-700 rounded-lg"
            >
              <Plus className="w-4 h-4" />
              <span>{isBn ? 'আউটলেট থেকে অর্ডার দিন' : 'Place Outlet Order'}</span>
            </button>
          )}
        </section>
      ) : (
        <div className="space-y-4">
          {visibleOrders.map((order) => {
            const status = getEffectiveOrderStatus(order);
            const stMeta = getStatusLabel(status);
            const items = orderItemsByOrderId.get(order.id) || [];
            const pickedTotal = items.filter((it) => it.picked).length;
            const isBusy = busyId === order.id;
            const isExporting = exportingId === order.id;
            const safeProof = sanitizeProofImageUrl(order.deliveryProofUrl || '');

            // Group items category-wise
            const grouped = new Map<string, DeliveryOrderItem[]>();
            for (const it of items) {
              const key = it.categoryName || 'General';
              const arr = grouped.get(key) || [];
              arr.push(it);
              grouped.set(key, arr);
            }
            const categoryGroups = Array.from(grouped.entries()).sort((a, b) =>
              a[0].localeCompare(b[0]),
            );

            return (
              <article
                key={order.id}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden"
              >
                {/* Order Header */}
                <div className="p-4 sm:px-6 sm:py-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                      <h2 className="text-base sm:text-lg font-bold text-slate-900">
                        {order.outletName}
                      </h2>
                      <span className="text-xs font-mono font-semibold text-blue-700">
                        {order.orderNo}
                      </span>
                      <span className="text-xs font-mono text-slate-500">{order.dateKey}</span>
                      <span className={`text-xs font-bold ${stMeta.colorClass}`}>
                        · {stMeta.label}
                      </span>
                    </div>

                    <p className="text-xs text-slate-600 flex flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                      <span className="font-semibold text-slate-800">
                        {items.length} {isBn ? 'টি পণ্য' : 'items'} · {order.totalQty}{' '}
                        {isBn ? 'ইউনিট' : 'units'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {isBn ? 'অর্ডার:' : 'Ordered by:'}{' '}
                        <strong className="text-slate-800">{order.createdByName}</strong>
                      </span>
                      {order.receivedByName && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            {isBn ? 'রিসিভার:' : 'Received:'}{' '}
                            <strong className="text-slate-800">{order.receivedByName}</strong>
                          </span>
                        </>
                      )}
                      {(order.pickerName || order.assignedName) && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            {isBn ? 'পিকার:' : 'Picker:'}{' '}
                            <strong className="text-slate-800">
                              {order.pickerName || order.assignedName}
                            </strong>
                          </span>
                        </>
                      )}
                    </p>

                    {order.lalamoveDriver && (
                      <p className="text-xs font-semibold text-orange-700 flex items-center gap-1.5 pt-0.5">
                        <Truck className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Lalamove: {order.lalamoveDriver}
                          {order.lalamoveBookedBy ? ` (${order.lalamoveBookedBy})` : ''}
                        </span>
                      </p>
                    )}

                    {order.note && (
                      <p className="text-xs text-slate-500">
                        {isBn ? 'নোট:' : 'Note:'} {order.note}
                      </p>
                    )}
                  </div>

                  {/* Action Controls based on Stage */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {(status === 'pending_review' || status === 'received') && (
                      <>
                        {status === 'pending_review' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleMarkReceived(order)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[42px] text-xs font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg whitespace-nowrap"
                          >
                            <ClipboardCheck className="w-4 h-4" />
                            <span>{isBn ? 'অর্ডার রিসিভ' : 'Receive Order'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => openFinalizeModal(order)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[42px] text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap"
                        >
                          <Send className="w-4 h-4" />
                          <span>
                            {isBn ? 'এডিট ও ফাইনাল লিস্ট পাঠান' : 'Edit Final List & Send to Warehouse'}
                          </span>
                        </button>
                      </>
                    )}

                    {status === 'picking' && (
                      <>
                        <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1 min-h-[42px]">
                          <UserCheck className="w-3.5 h-3.5 text-indigo-700 shrink-0" />
                          <select
                            aria-label={`Assign picker for ${order.orderNo}`}
                            value={order.pickerEmail || order.assignedEmail || ''}
                            onChange={(e) => handleAssignPicker(order, e.target.value)}
                            className="text-xs font-semibold text-slate-800 bg-transparent focus:outline-none"
                          >
                            <option value="">
                              {isBn ? 'পিকার অ্যাসাইন করুন...' : 'Assign Picker...'}
                            </option>
                            {assignableStaff.map((s) => (
                              <option key={s.email} value={s.email}>
                                {s.name} ({s.designation})
                              </option>
                            ))}
                          </select>
                        </div>

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleReadyForMove(order)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[42px] text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg whitespace-nowrap"
                        >
                          <PackageCheck className="w-4 h-4" />
                          <span>
                            {isBn ? 'রেডি ফর মুভ' : 'Mark Ready for Move'} ({pickedTotal}/{items.length})
                          </span>
                        </button>
                      </>
                    )}

                    {status === 'ready_for_move' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setLalamoveOrder(order);
                          setLalamoveInput(order.lalamoveDriver || '');
                          setLalamoveError(null);
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[42px] text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg whitespace-nowrap"
                      >
                        <Truck className="w-4 h-4" />
                        <span>{isBn ? 'লালামুভ বুক ও ডেলিভারি' : 'Dispatch via Lalamove'}</span>
                      </button>
                    )}

                    {status === 'out_for_delivery' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setProofOrder(order);
                          setProofPreviewUrl('');
                          setProofError(null);
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[42px] text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap"
                      >
                        <Camera className="w-4 h-4" />
                        <span>
                          {isBn ? 'প্রুফ ছবি দিয়ে ডেলিভারি শেষ করুন' : 'Upload Delivery Proof'}
                        </span>
                      </button>
                    )}

                    {/* Standard Export / Edit Utilities */}
                    <button
                      type="button"
                      onClick={() => onPrintOrder(order, items)}
                      className="inline-flex items-center gap-1 px-2.5 py-2 min-h-[40px] text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">{isBn ? 'প্রিন্ট' : 'Print'}</span>
                    </button>

                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={() => handleExportImage(order, items)}
                      className="inline-flex items-center gap-1 px-2.5 py-2 min-h-[40px] text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
                    >
                      <ImageDown className="w-3.5 h-3.5" />
                      <span>PNG</span>
                    </button>

                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={() => handleExportPdf(order, items)}
                      className="inline-flex items-center gap-1 px-2.5 py-2 min-h-[40px] text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
                    >
                      <FileDown className="w-3.5 h-3.5" />
                      <span>PDF</span>
                    </button>

                    {(status !== 'delivered' || isSuperAdmin) && order.stockDeducted && (
                      <>
                        <button
                          type="button"
                          onClick={() => onEditConfirmedOrder(order)}
                          className="inline-flex items-center gap-1 px-2.5 py-2 min-h-[40px] text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg whitespace-nowrap"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                          <span>{isBn ? 'এডিট' : 'Edit'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onAddOnConfirmedOrder(order)}
                          className="inline-flex items-center gap-1 px-2.5 py-2 min-h-[40px] text-xs font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg whitespace-nowrap"
                        >
                          <PlusCircle className="w-3.5 h-3.5" />
                          <span>Add On</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Delivery Proof Thumbnail Banner (when Delivered) */}
                {safeProof && (
                  <div className="px-4 sm:px-6 py-3 bg-emerald-50/60 border-b border-emerald-100 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => setViewingProofOrder(order)}
                        className="w-12 h-12 rounded-lg overflow-hidden border border-emerald-200 shrink-0 bg-white"
                      >
                        <img
                          src={safeProof}
                          alt={`Delivery proof for ${order.orderNo}`}
                          className="w-full h-full object-cover"
                        />
                      </button>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                          <span>{isBn ? 'ডেলিভারি প্রুফ ছবি সংযুক্ত' : 'Delivery Proof Verified'}</span>
                        </p>
                        <p className="text-[11px] text-emerald-800 truncate">
                          {order.deliveredByName ? `${order.deliveredByName}` : ''}
                          {order.deliveredDateKey ? ` · ${order.deliveredDateKey}` : ''}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setViewingProofOrder(order)}
                      className="px-3 py-1.5 min-h-[36px] text-xs font-semibold text-emerald-800 bg-white border border-emerald-200 hover:bg-emerald-50 rounded-lg whitespace-nowrap shrink-0"
                    >
                      {isBn ? 'ছবি দেখুন' : 'View Photo'}
                    </button>
                  </div>
                )}

                {/* Category-Grouped Items (Interactive Checklist during Picking) */}
                {categoryGroups.length > 0 && (
                  <div className="divide-y divide-slate-200">
                    {categoryGroups.map(([catName, catItems]) => (
                      <div key={catName}>
                        <div className="px-4 sm:px-6 py-1.5 bg-slate-50 border-b border-slate-100 text-[11px] font-bold tracking-wide text-slate-600 uppercase">
                          {catName}
                        </div>
                        <div className="divide-y divide-slate-100">
                          {catItems.map((it) => {
                            const isPicked = Boolean(it.picked);
                            const canPick = status === 'picking';

                            if (canPick) {
                              return (
                                <button
                                  key={it.id}
                                  type="button"
                                  onClick={() => handleTogglePicked(order, it, items)}
                                  className={`w-full px-4 sm:px-6 py-3 flex items-center justify-between gap-3 text-left transition-colors ${
                                    isPicked ? 'bg-emerald-50/50' : 'hover:bg-slate-50'
                                  }`}
                                >
                                  <div className="flex items-center gap-3 min-w-0">
                                    <span
                                      className={`w-6 h-6 rounded-md border flex items-center justify-center shrink-0 ${
                                        isPicked
                                          ? 'bg-emerald-700 border-emerald-700 text-white'
                                          : 'bg-white border-slate-300'
                                      }`}
                                    >
                                      {isPicked && <Check className="w-4 h-4" />}
                                    </span>
                                    <div className="min-w-0">
                                      <p
                                        className={`text-sm font-medium truncate ${
                                          isPicked ? 'line-through text-slate-500' : 'text-slate-900'
                                        }`}
                                      >
                                        <span className="font-mono text-xs text-slate-400 mr-2">
                                          {it.sku}
                                        </span>
                                        {it.productName}
                                      </p>
                                      {isPicked && it.pickedByName && (
                                        <p className="text-[11px] text-emerald-700">
                                          {isBn ? 'পিক করেছেন:' : 'Picked by'} {it.pickedByName}
                                        </p>
                                      )}
                                    </div>
                                  </div>
                                  <span className="font-mono tabular-nums text-sm font-bold text-slate-900 shrink-0">
                                    {it.quantity} {it.unit}
                                  </span>
                                </button>
                              );
                            }

                            return (
                              <div
                                key={it.id}
                                className="px-4 sm:px-6 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm"
                              >
                                <div className="min-w-0 flex items-center gap-2">
                                  <span className="font-mono text-[11px] text-slate-400 shrink-0">
                                    {it.sku}
                                  </span>
                                  <span className="font-medium text-slate-900 truncate">
                                    {it.productName}
                                  </span>
                                  {it.isAddOn && (
                                    <span className="text-[11px] font-semibold text-blue-700 shrink-0">
                                      [Add-on]
                                    </span>
                                  )}
                                </div>
                                <span className="font-mono tabular-nums font-bold text-slate-900 shrink-0">
                                  {it.quantity} {it.unit}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Modal 1: Order Receiver Final List Editor */}
      {finalizingOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-slate-900">
                  {isBn
                    ? `ফাইনাল লিস্ট তৈরি — ${finalizingOrder.outletName}`
                    : `Prepare Final List — ${finalizingOrder.outletName}`}
                </h2>
                <p className="text-xs text-slate-500 font-mono">
                  {finalizingOrder.orderNo} · {finalizingOrder.dateKey}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setFinalizingOrder(null)}
                className="p-1.5 text-slate-400 hover:text-slate-900"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-5 overflow-y-auto space-y-4 flex-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {isBn ? 'ওয়্যারহাউস পিকার (ঐচ্ছিক)' : 'Assign Warehouse Picker (Optional)'}
                  </label>
                  <select
                    value={finalPickerEmail}
                    onChange={(e) => setFinalPickerEmail(e.target.value)}
                    className="w-full px-3 py-2 min-h-[42px] text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">{isBn ? 'পরে অ্যাসাইন হবে' : 'Assign later in Warehouse'}</option>
                    {assignableStaff.map((s) => (
                      <option key={s.email} value={s.email}>
                        {s.name} ({s.designation})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {isBn ? 'ফাইনাল নোট' : 'Final Note'}
                  </label>
                  <input
                    type="text"
                    maxLength={250}
                    value={finalNote}
                    onChange={(e) => setFinalNote(e.target.value)}
                    placeholder={isBn ? 'নোট লিখুন...' : 'Optional instructions...'}
                    className="w-full px-3 py-2 min-h-[42px] text-xs border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <input
                  type="text"
                  value={finalAddSearch}
                  onChange={(e) => setFinalAddSearch(e.target.value)}
                  placeholder={isBn ? 'পণ্য খুঁজুন বা আরও যোগ করুন...' : 'Search or add other in-stock items...'}
                  className="w-full px-3 py-2 min-h-[40px] text-xs border border-slate-200 rounded-lg bg-slate-50"
                />
              </div>

              <div className="border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-80 overflow-y-auto">
                {productsAvailableForFinalList.map((p) => {
                  const valStr = finalQtyMap[p.id] ?? '';
                  const numVal = Number(valStr) || 0;
                  const maxStock = Number(p.currentStock) || 0;
                  return (
                    <div
                      key={p.id}
                      className={`px-3 py-2.5 flex items-center justify-between gap-2 ${
                        numVal > 0 ? 'bg-blue-50/40' : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 truncate">{p.name}</p>
                        <p className="text-[11px] font-mono text-slate-500">
                          {p.sku} · {p.categoryName} · {isBn ? 'স্টক:' : 'Stock:'} {maxStock}{' '}
                          {p.unit}
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            const next = Math.max(0, numVal - 1);
                            setFinalQtyMap((prev) => ({
                              ...prev,
                              [p.id]: next === 0 ? '' : String(next),
                            }));
                          }}
                          className="w-9 h-9 flex items-center justify-center rounded-md border border-slate-200 bg-white"
                          aria-label={`Decrease ${p.name}`}
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <input
                          type="number"
                          min={0}
                          max={maxStock}
                          step="any"
                          value={valStr}
                          placeholder="0"
                          onChange={(e) =>
                            setFinalQtyMap((prev) => ({ ...prev, [p.id]: e.target.value }))
                          }
                          className="w-16 h-9 px-1.5 text-center text-xs font-mono tabular-nums border border-slate-200 rounded-md"
                        />
                        <button
                          type="button"
                          disabled={numVal >= maxStock}
                          onClick={() => {
                            const next = Math.min(maxStock, numVal + 1);
                            setFinalQtyMap((prev) => ({ ...prev, [p.id]: String(next) }));
                          }}
                          className="w-9 h-9 flex items-center justify-center rounded-md border border-slate-200 bg-white disabled:opacity-35"
                          aria-label={`Increase ${p.name}`}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              {finalError && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 p-2.5 rounded-lg">
                  {finalError}
                </p>
              )}
            </div>

            <div className="px-5 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
              <p className="text-xs text-slate-600">
                {isBn
                  ? 'সাবমিট করলে স্টক থেকে মাইনাস হয়ে ওয়্যারহাউস পিকিং-এ যাবে।'
                  : 'Submitting deducts Stock Now & sends list to Warehouse Workers.'}
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setFinalizingOrder(null)}
                  className="px-3.5 py-2 min-h-[42px] text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="button"
                  disabled={busyId === finalizingOrder.id}
                  onClick={handleSubmitFinalList}
                  className="px-4 py-2 min-h-[42px] text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-50"
                >
                  {busyId === finalizingOrder.id
                    ? isBn
                      ? 'পাঠানো হচ্ছে...'
                      : 'Submitting...'
                    : isBn
                      ? 'ওয়্যারহাউসে পাঠান'
                      : 'Submit Final List'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal 2: Lalamove Booking / Dispatch */}
      {lalamoveOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                {isBn ? 'লালামুভ ডেলিভারি কনফার্ম' : 'Dispatch via Lalamove'}
              </h2>
              <button
                type="button"
                onClick={() => setLalamoveOrder(null)}
                className="p-1.5 text-slate-400 hover:text-slate-900"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-600">
              {lalamoveOrder.outletName} · <span className="font-mono">{lalamoveOrder.orderNo}</span>
            </p>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {isBn ? 'লালামুভ ড্রাইভার / গাড়ি নম্বর / বুকিং তথ্য' : 'Lalamove Driver / Plate / Booking Ref'}
              </label>
              <input
                type="text"
                autoFocus
                maxLength={120}
                value={lalamoveInput}
                onChange={(e) => setLalamoveInput(e.target.value)}
                placeholder="e.g. Lalamove Van #LLM-4821 · Ali 012-3456789"
                className="w-full px-3 py-2.5 min-h-[44px] text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {lalamoveError && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 p-2.5 rounded-lg">
                {lalamoveError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setLalamoveOrder(null)}
                className="px-4 py-2.5 min-h-[42px] text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg"
              >
                {isBn ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={busyId === lalamoveOrder.id}
                onClick={handleConfirmLalamove}
                className="px-5 py-2.5 min-h-[42px] text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg disabled:opacity-50"
              >
                {busyId === lalamoveOrder.id
                  ? isBn
                    ? 'সেভ হচ্ছে...'
                    : 'Saving...'
                  : isBn
                    ? 'আউট ফর ডেলিভারি'
                    : 'Out for Delivery'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 3: Delivery Proof Image Upload */}
      {proofOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                {isBn ? 'ডেলিভারি প্রুফ ছবি দিন' : 'Upload Delivery Proof'}
              </h2>
              <button
                type="button"
                onClick={() => setProofOrder(null)}
                className="p-1.5 text-slate-400 hover:text-slate-900"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-600">
              {proofOrder.outletName} · <span className="font-mono">{proofOrder.orderNo}</span>
            </p>

            <label className="block border-2 border-dashed border-slate-300 hover:border-blue-500 rounded-xl p-5 text-center cursor-pointer bg-slate-50">
              <Camera className="w-7 h-7 text-blue-700 mx-auto mb-2" />
              <span className="block text-xs font-semibold text-slate-800">
                {proofBusy
                  ? isBn
                    ? 'ছবি প্রসেস হচ্ছে...'
                    : 'Processing photo...'
                  : isBn
                    ? 'ক্যামেরা দিয়ে ছবি তুলুন বা গ্যালারি থেকে দিন'
                    : 'Tap to take photo or choose from gallery'}
              </span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                className="hidden"
                onChange={(e) => handleSelectProofFile(e.target.files?.[0])}
              />
            </label>

            {proofPreviewUrl && (
              <div className="border border-slate-200 rounded-xl overflow-hidden bg-slate-50">
                <img
                  src={proofPreviewUrl}
                  alt="Delivery proof preview"
                  className="w-full max-h-56 object-contain"
                />
              </div>
            )}

            {proofError && (
              <p className="text-xs text-red-700 bg-red-50 border border-red-200 p-2.5 rounded-lg">
                {proofError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setProofOrder(null)}
                className="px-4 py-2.5 min-h-[42px] text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg"
              >
                {isBn ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={busyId === proofOrder.id || proofBusy || !proofPreviewUrl}
                onClick={handleCompleteDelivery}
                className="px-5 py-2.5 min-h-[42px] text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-45"
              >
                {busyId === proofOrder.id
                  ? isBn
                    ? 'সেভ হচ্ছে...'
                    : 'Completing...'
                  : isBn
                    ? 'ডেলিভারি কনফার্ম'
                    : 'Confirm Delivered'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal 4: Fullscreen Delivery Proof Viewer */}
      {viewingProofOrder && sanitizeProofImageUrl(viewingProofOrder.deliveryProofUrl || '') && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 flex items-center justify-center p-4"
          onClick={() => setViewingProofOrder(null)}
        >
          <div
            className="bg-white rounded-xl max-w-xl w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <div>
                <p className="text-sm font-bold text-slate-900">
                  {viewingProofOrder.outletName} · {viewingProofOrder.orderNo}
                </p>
                <p className="text-xs text-slate-500">
                  {viewingProofOrder.deliveredByName}
                  {viewingProofOrder.deliveredDateKey ? ` · ${viewingProofOrder.deliveredDateKey}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingProofOrder(null)}
                className="p-1.5 text-slate-500 hover:text-slate-900"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3 bg-slate-100 flex items-center justify-center">
              <img
                src={sanitizeProofImageUrl(viewingProofOrder.deliveryProofUrl || '')}
                alt={`Proof ${viewingProofOrder.orderNo}`}
                className="max-h-[75vh] w-auto object-contain rounded-lg"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
