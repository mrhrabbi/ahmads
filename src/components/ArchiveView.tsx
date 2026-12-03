import {
  Archive,
  ArrowLeft,
  Calendar,
  FileDown,
  ImageDown,
  Printer,
  Search,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  formatDisplayLoginId,
  type DeliveryOrder,
  type DeliveryOrderItem,
  type Language,
  type Outlet,
  type StockTransaction,
} from '../types';
import { getTodayDateKey } from '../utils/export';
import {
  downloadArchiveReportAsImage,
  downloadArchiveReportAsPdf,
  downloadOrderAsImage,
  downloadOrderAsPdf,
  type ArchiveReportRow,
} from '../utils/orderExport';

interface ArchiveViewProps {
  lang: Language;
  outlets: Outlet[];
  deliveryOrders: DeliveryOrder[];
  deliveryOrderItems: DeliveryOrderItem[];
  transactions: StockTransaction[];
  assignedOutletId?: string;
  isSuperAdmin?: boolean;
  onBack: () => void;
}

export function ArchiveView({
  lang,
  outlets,
  deliveryOrders,
  deliveryOrderItems,
  transactions,
  assignedOutletId,
  isSuperAdmin = false,
  onBack,
}: ArchiveViewProps) {
  const isMs = lang === 'ms';
  const todayKey = getTodayDateKey();
  const cleanAssignedOutletId = (assignedOutletId || '').trim();
  const isOutletLocked = !isSuperAdmin && Boolean(cleanAssignedOutletId);

  const [selectedDate, setSelectedDate] = useState<string>('');
  const [fromDate, setFromDate] = useState<string>('');
  const [toDate, setToDate] = useState<string>('');
  const [outletFilter, setOutletFilter] = useState<string>(
    isOutletLocked ? cleanAssignedOutletId : 'all',
  );
  const effectiveOutletFilter = isOutletLocked ? cleanAssignedOutletId : outletFilter;
  const [search, setSearch] = useState<string>('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [printReportData, setPrintReportData] = useState<{
    title: string;
    subtitle: string;
    rows: ArchiveReportRow[];
  } | null>(null);

  const orderItemsByOrderId = useMemo(() => {
    const map = new Map<string, DeliveryOrderItem[]>();
    for (const item of deliveryOrderItems) {
      const arr = map.get(item.orderId) || [];
      arr.push(item);
      map.set(item.orderId, arr);
    }
    return map;
  }, [deliveryOrderItems]);

  const availableDates = useMemo(() => {
    const set = new Set<string>();
    for (const o of deliveryOrders) {
      if (o.dateKey) set.add(o.dateKey);
    }
    for (const tx of transactions) {
      if (tx.type === 'OUT' && tx.dateKey) set.add(tx.dateKey);
    }
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [deliveryOrders, transactions]);

  const matchesDateFilters = (dateKey: string): boolean => {
    if (selectedDate && dateKey !== selectedDate) return false;
    if (fromDate && dateKey < fromDate) return false;
    if (toDate && dateKey > toDate) return false;
    return true;
  };

  const archiveRows = useMemo<ArchiveReportRow[]>(() => {
    const q = search.trim().toLowerCase();
    const list: ArchiveReportRow[] = [];
    const coveredRefs = new Set<string>();

    for (const order of deliveryOrders) {
      coveredRefs.add(order.orderNo);
      if (!matchesDateFilters(order.dateKey)) continue;
      if (effectiveOutletFilter !== 'all' && order.outletId !== effectiveOutletFilter) continue;

      const items = orderItemsByOrderId.get(order.id) || [];
      for (const item of items) {
        if (q) {
          const hay = `${order.orderNo} ${order.outletName} ${item.sku} ${item.productName} ${item.categoryName} ${order.assignedName}`.toLowerCase();
          if (!hay.includes(q)) continue;
        }
        list.push({
          dateKey: order.dateKey,
          outletName: order.outletName,
          sku: item.sku,
          productName: item.productName,
          categoryName: item.categoryName,
          unit: item.unit,
          quantity: item.quantity,
          userName: order.assignedName || order.createdByName,
          refNo: order.orderNo,
        });
      }
    }

    for (const tx of transactions) {
      if (tx.type !== 'OUT') continue;
      if (tx.referenceNo && coveredRefs.has(tx.referenceNo)) continue;
      if (!matchesDateFilters(tx.dateKey)) continue;
      if (effectiveOutletFilter !== 'all' && tx.outletId !== effectiveOutletFilter) continue;
      if (q) {
        const hay = `${tx.referenceNo} ${tx.outletName} ${tx.sku} ${tx.productName} ${tx.categoryName} ${tx.performedByName}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      list.push({
        dateKey: tx.dateKey,
        outletName: tx.outletName || 'Delivery',
        sku: tx.sku,
        productName: tx.productName,
        categoryName: tx.categoryName,
        unit: tx.unit,
        quantity: tx.quantity,
        userName: tx.performedByName,
        refNo: tx.referenceNo || 'TX',
      });
    }

    return list.sort((a, b) => {
      if (b.dateKey !== a.dateKey) return b.dateKey.localeCompare(a.dateKey);
      const outCmp = a.outletName.localeCompare(b.outletName);
      if (outCmp !== 0) return outCmp;
      return a.sku.localeCompare(b.sku);
    });
  }, [deliveryOrders, orderItemsByOrderId, transactions, selectedDate, fromDate, toDate, effectiveOutletFilter, search]);

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return deliveryOrders.filter((order) => {
      if (!matchesDateFilters(order.dateKey)) return false;
      if (effectiveOutletFilter !== 'all' && order.outletId !== effectiveOutletFilter) return false;
      if (!q) return true;
      const items = orderItemsByOrderId.get(order.id) || [];
      return (
        order.orderNo.toLowerCase().includes(q) ||
        order.outletName.toLowerCase().includes(q) ||
        order.assignedName.toLowerCase().includes(q) ||
        items.some(
          (i) => i.productName.toLowerCase().includes(q) || i.sku.toLowerCase().includes(q),
        )
      );
    });
  }, [deliveryOrders, orderItemsByOrderId, selectedDate, fromDate, toDate, effectiveOutletFilter, search]);

  const groupedByDate = useMemo(() => {
    const map = new Map<string, ArchiveReportRow[]>();
    for (const row of archiveRows) {
      const arr = map.get(row.dateKey) || [];
      arr.push(row);
      map.set(row.dateKey, arr);
    }
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [archiveRows]);

  const totalUnits = useMemo(
    () => archiveRows.reduce((s, r) => s + (Number(r.quantity) || 0), 0),
    [archiveRows],
  );

  const handleDownloadFullArchive = async (kind: 'pdf' | 'image') => {
    if (archiveRows.length === 0) return;
    setBusyKey(`all_${kind}`);
    const outletLabel =
      effectiveOutletFilter === 'all'
        ? 'All-Outlets'
        : outlets.find((o) => o.id === effectiveOutletFilter)?.name || 'Outlet';
    const dateLabel = selectedDate
      ? selectedDate
      : fromDate || toDate
        ? `${fromDate || 'Start'}_to_${toDate || 'Latest'}`
        : 'All-Dates';

    try {
      const payload = {
        title: isMs ? 'LAPORAN ARKIB PENGHANTARAN' : 'ARCHIVE DELIVERY REPORT',
        subtitle: `${dateLabel} · ${outletLabel}`,
        rows: archiveRows,
        fileNameBase: `Ahmads-Archive-${dateLabel}-${outletLabel}`,
        lang,
      };
      if (kind === 'pdf') {
        await downloadArchiveReportAsPdf(payload);
      } else {
        await downloadArchiveReportAsImage(payload);
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handleDownloadDateArchive = async (
    dateKey: string,
    rows: ArchiveReportRow[],
    kind: 'pdf' | 'image',
  ) => {
    setBusyKey(`${dateKey}_${kind}`);
    try {
      const payload = {
        title: isMs ? 'LAPORAN ARKIB HARIAN' : 'DAILY ARCHIVE REPORT',
        subtitle: `${dateKey} · ${rows.length} item`,
        rows,
        fileNameBase: `Ahmads-Archive-${dateKey}`,
        lang,
      };
      if (kind === 'pdf') {
        await downloadArchiveReportAsPdf(payload);
      } else {
        await downloadArchiveReportAsImage(payload);
      }
    } finally {
      setBusyKey(null);
    }
  };

  const handlePrintArchive = (title: string, subtitle: string, rows: ArchiveReportRow[]) => {
    setPrintReportData({ title, subtitle, rows });
    setTimeout(() => {
      window.print();
    }, 150);
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Top Bar */}
      <section className="no-print bg-white border border-slate-200 rounded-xl px-4 sm:px-6 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{isMs ? 'Menu Utama' : 'Back'}</span>
          </button>
          <div>
            <h1 className="text-base sm:text-lg font-semibold text-slate-900 flex items-center gap-2">
              <Archive className="w-4 h-4 text-slate-700" />
              <span>{isMs ? 'Arkib Lama — Item Mengikut Tarikh' : 'Old Archive — Date-Wise Items'}</span>
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {isMs
                ? 'Semak item dan pesanan terdahulu mengikut tarikh serta muat turun PDF, Imej PNG, atau Cetak A4.'
                : 'Browse historical date-wise items and orders, and download as PDF, PNG Image, or Print A4.'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={archiveRows.length === 0 || busyKey !== null}
            onClick={() =>
              handlePrintArchive(
                isMs ? 'LAPORAN ARKIB PENGHANTARAN' : 'ARCHIVE DELIVERY REPORT',
                selectedDate || `${fromDate || 'All'} – ${toDate || 'Latest'}`,
                archiveRows,
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 disabled:opacity-45 rounded-lg whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>{isMs ? 'Cetak A4' : 'Print A4'}</span>
          </button>

          <button
            type="button"
            disabled={archiveRows.length === 0 || busyKey !== null}
            onClick={() => handleDownloadFullArchive('image')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 disabled:opacity-45 rounded-lg whitespace-nowrap"
          >
            <ImageDown className="w-3.5 h-3.5" />
            <span>{busyKey === 'all_image' ? '...' : isMs ? 'Muat Turun Imej' : 'Download Image'}</span>
          </button>

          <button
            type="button"
            disabled={archiveRows.length === 0 || busyKey !== null}
            onClick={() => handleDownloadFullArchive('pdf')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-45 rounded-lg whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>{busyKey === 'all_pdf' ? '...' : isMs ? 'Muat Turun PDF' : 'Download PDF'}</span>
          </button>
        </div>
      </section>

      {/* Filters & Quick Dates */}
      <section className="no-print bg-white border border-slate-200 rounded-xl p-4 sm:px-6 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              {isMs ? 'Tarikh Tepat' : 'Exact Date'}
            </label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                setSelectedDate(e.target.value);
                if (e.target.value) {
                  setFromDate('');
                  setToDate('');
                }
              }}
              className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              {isMs ? 'Dari Tarikh' : 'From Date'}
            </label>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => {
                setSelectedDate('');
                setFromDate(e.target.value);
              }}
              className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              {isMs ? 'Hingga Tarikh' : 'To Date'}
            </label>
            <input
              type="date"
              value={toDate}
              onChange={(e) => {
                setSelectedDate('');
                setToDate(e.target.value);
              }}
              className="w-full px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">Outlet</label>
            <select
              value={effectiveOutletFilter}
              disabled={isOutletLocked}
              onChange={(e) => setOutletFilter(e.target.value)}
              className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white disabled:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {!isOutletLocked && <option value="all">{isMs ? 'Semua Outlet' : 'All Outlets'}</option>}
              {(isOutletLocked ? outlets.filter((o) => o.id === cleanAssignedOutletId) : outlets).map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-slate-500 mb-1">
              {isMs ? 'Cari' : 'Search'}
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={isMs ? 'Item, SKU, pesanan...' : 'Item, SKU, order...'}
                className="w-full pl-8 pr-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>
        </div>

        {/* Recorded Dates Bar */}
        {availableDates.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pt-1 pb-0.5">
            <button
              type="button"
              onClick={() => {
                setSelectedDate('');
                setFromDate('');
                setToDate('');
              }}
              className={`px-2.5 py-1 text-xs font-medium rounded-lg border whitespace-nowrap shrink-0 ${
                !selectedDate && !fromDate && !toDate
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {isMs ? 'Semua Tarikh' : 'All Dates'} ({availableDates.length})
            </button>
            {availableDates.slice(0, 14).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => {
                  setFromDate('');
                  setToDate('');
                  setSelectedDate(d);
                }}
                className={`px-2.5 py-1 text-xs font-mono rounded-lg border whitespace-nowrap shrink-0 ${
                  selectedDate === d
                    ? 'bg-blue-700 text-white border-blue-700'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {d === todayKey ? `${d} (${isMs ? 'Hari Ini' : 'Today'})` : d}
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs text-slate-600">
          <span>
            {isMs ? 'Tarikh:' : 'Dates:'}{' '}
            <strong className="font-mono text-slate-900">{groupedByDate.length}</strong> ·{' '}
            {isMs ? 'Pesanan:' : 'Orders:'}{' '}
            <strong className="font-mono text-slate-900">{filteredOrders.length}</strong> ·{' '}
            {isMs ? 'Baris Item:' : 'Item Lines:'}{' '}
            <strong className="font-mono text-slate-900">{archiveRows.length}</strong>
          </span>
          <span className="font-mono tabular-nums font-bold text-blue-700">
            {isMs ? 'Jumlah Kuantiti:' : 'Total Qty:'} {totalUnits.toLocaleString()}
          </span>
        </div>
      </section>

      {/* Date-Wise Archive Sections */}
      {groupedByDate.length === 0 ? (
        <section className="no-print bg-white border border-slate-200 rounded-xl py-12 px-4 text-center text-sm text-slate-500">
          {isMs
            ? 'Tiada rekod arkib sepadan dengan penapis anda.'
            : 'No archived delivery records match your filters.'}
        </section>
      ) : (
        <div className="no-print space-y-4">
          {groupedByDate.map(([dateKey, rows]) => {
            const dateTotal = rows.reduce((s, r) => s + (Number(r.quantity) || 0), 0);
            const ordersOnDate = filteredOrders.filter((o) => o.dateKey === dateKey);

            return (
              <section
                key={dateKey}
                className="bg-white border border-slate-200 rounded-xl overflow-hidden"
              >
                <div className="px-4 sm:px-6 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <Calendar className="w-4 h-4 text-blue-700 shrink-0" />
                    <h2 className="text-sm font-bold font-mono text-slate-900">{dateKey}</h2>
                    <span className="text-xs text-slate-500">
                      · {rows.length} item · {dateTotal.toLocaleString()} qty
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() =>
                        handlePrintArchive(
                          isMs ? 'LAPORAN ARKIB HARIAN' : 'DAILY ARCHIVE REPORT',
                          dateKey,
                          rows,
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>{isMs ? 'Cetak' : 'Print'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => handleDownloadDateArchive(dateKey, rows, 'image')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg"
                    >
                      <ImageDown className="w-3.5 h-3.5" />
                      <span>
                        {busyKey === `${dateKey}_image`
                          ? '...'
                          : isMs
                            ? 'Imej'
                            : 'Image'}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => handleDownloadDateArchive(dateKey, rows, 'pdf')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg"
                    >
                      <FileDown className="w-3.5 h-3.5" />
                      <span>{busyKey === `${dateKey}_pdf` ? '...' : 'PDF'}</span>
                    </button>
                  </div>
                </div>

                {ordersOnDate.length > 0 && (
                  <div className="px-4 sm:px-6 py-2.5 bg-white border-b border-slate-100 flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                      {isMs ? 'Pesanan:' : 'Orders:'}
                    </span>
                    {ordersOnDate.map((ord) => {
                      const items = orderItemsByOrderId.get(ord.id) || [];
                      return (
                        <div
                          key={ord.id}
                          className="inline-flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1 text-xs"
                        >
                          <span className="font-semibold text-slate-800">{ord.outletName}</span>
                          <span className="font-mono text-[11px] text-blue-700">{ord.orderNo}</span>
                          <span className="text-slate-400">
                            ({formatDisplayLoginId(ord.assignedEmail)})
                          </span>
                          <button
                            type="button"
                            onClick={() => downloadOrderAsImage(ord, items, lang)}
                            title="Save Order Image"
                            className="p-1 text-slate-500 hover:text-slate-900"
                          >
                            <ImageDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => downloadOrderAsPdf(ord, items, lang)}
                            title="Save Order PDF"
                            className="p-1 text-blue-700 hover:text-blue-900"
                          >
                            <FileDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="hidden lg:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-white text-[11px] font-semibold text-slate-500 uppercase">
                        <th className="py-2.5 px-6">Outlet</th>
                        <th className="py-2.5 px-4">SKU</th>
                        <th className="py-2.5 px-4">{isMs ? 'Nama Item' : 'Item Name'}</th>
                        <th className="py-2.5 px-4">{isMs ? 'Kategori' : 'Category'}</th>
                        <th className="py-2.5 px-4">{isMs ? 'Pengguna' : 'User'}</th>
                        <th className="py-2.5 px-6 text-right">{isMs ? 'Kuantiti' : 'Qty'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {rows.map((r, idx) => (
                        <tr key={`${r.refNo}-${r.sku}-${idx}`} className="hover:bg-slate-50">
                          <td className="py-2.5 px-6 font-semibold text-slate-900 whitespace-nowrap">
                            {r.outletName}
                          </td>
                          <td className="py-2.5 px-4 font-mono text-slate-600 whitespace-nowrap">
                            {r.sku}
                          </td>
                          <td className="py-2.5 px-4 font-medium text-slate-900">
                            {r.productName}
                          </td>
                          <td className="py-2.5 px-4 text-slate-500 whitespace-nowrap">
                            {r.categoryName}
                          </td>
                          <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                            {r.userName}
                          </td>
                          <td className="py-2.5 px-6 text-right font-mono tabular-nums font-bold text-slate-900 whitespace-nowrap">
                            {r.quantity} {r.unit}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="divide-y divide-slate-100 lg:hidden">
                  {rows.map((r, idx) => (
                    <div
                      key={`${r.refNo}-${r.sku}-m-${idx}`}
                      className="p-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-blue-700 truncate">
                          {r.outletName} · <span className="font-mono text-slate-500">{r.sku}</span>
                        </p>
                        <p className="text-sm font-medium text-slate-900 truncate">
                          {r.productName}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {r.categoryName} · {r.userName}
                        </p>
                      </div>
                      <span className="font-mono tabular-nums text-xs font-bold text-slate-900 shrink-0">
                        {r.quantity} {r.unit}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}

      {printReportData && (
        <section className="print-only bg-white text-slate-900 p-4 max-w-[210mm] mx-auto">
          <div className="flex items-center justify-between border-b-2 border-slate-300 pb-3 mb-4">
            <img
              src="/ahmads-logo-v2.png"
              alt="Ahmads Warehouse"
              className="h-11 w-auto object-contain"
            />
            <div className="text-right">
              <h1 className="text-lg font-bold text-slate-900">{printReportData.title}</h1>
              <p className="text-xs font-mono text-slate-600">{printReportData.subtitle}</p>
            </div>
          </div>

          <table className="w-full border-collapse border border-slate-300 text-xs">
            <thead>
              <tr className="bg-slate-900 text-white text-left">
                <th className="py-2 px-2.5">{isMs ? 'Tarikh' : 'Date'}</th>
                <th className="py-2 px-2.5">Outlet</th>
                <th className="py-2 px-2.5">SKU</th>
                <th className="py-2 px-2.5">{isMs ? 'Item' : 'Item'}</th>
                <th className="py-2 px-2.5">{isMs ? 'Pengguna' : 'User'}</th>
                <th className="py-2 px-2.5 text-right">{isMs ? 'Kuantiti' : 'Qty'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {printReportData.rows.map((r, i) => (
                <tr key={`pr-${i}`}>
                  <td className="py-1.5 px-2.5 font-mono">{r.dateKey}</td>
                  <td className="py-1.5 px-2.5 font-semibold">{r.outletName}</td>
                  <td className="py-1.5 px-2.5 font-mono">{r.sku}</td>
                  <td className="py-1.5 px-2.5">{r.productName}</td>
                  <td className="py-1.5 px-2.5">{r.userName}</td>
                  <td className="py-1.5 px-2.5 text-right font-mono font-bold">
                    {r.quantity} {r.unit}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </div>
  );
}
