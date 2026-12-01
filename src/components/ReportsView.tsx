import { Download, Printer } from 'lucide-react';
import { useMemo, useState } from 'react';
import { t } from '../i18n';
import type { Category, Language, Outlet, Product, StockTransaction } from '../types';
import {
  downloadCsvFile,
  exportInventoryCsv,
  exportTransactionsCsv,
  getTodayDateKey,
} from '../utils/export';

interface ReportsViewProps {
  lang: Language;
  products: Product[];
  categories: Category[];
  outlets: Outlet[];
  transactions: StockTransaction[];
}

type ReportType = 'ledger' | 'inventory' | 'outlet' | 'low-stock';

export function ReportsView({
  lang,
  products,
  categories,
  outlets,
  transactions,
}: ReportsViewProps) {
  const labels = t(lang);
  const [reportType, setReportType] = useState<ReportType>('ledger');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [categoryId, setCategoryId] = useState('ALL');
  const [outletId, setOutletId] = useState('ALL');
  const [txType, setTxType] = useState<'ALL' | 'IN' | 'OUT'>('ALL');

  const filteredTransactions = useMemo(() => {
    return transactions.filter((tx) => {
      if (dateFrom && tx.dateKey < dateFrom) return false;
      if (dateTo && tx.dateKey > dateTo) return false;
      if (categoryId !== 'ALL' && tx.categoryId !== categoryId) return false;
      if (outletId !== 'ALL' && tx.outletId !== outletId) return false;
      if (txType !== 'ALL' && tx.type !== txType) return false;
      return true;
    });
  }, [transactions, dateFrom, dateTo, categoryId, outletId, txType]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (categoryId !== 'ALL' && p.categoryId !== categoryId) return false;
      if (reportType === 'low-stock' && p.currentStock > p.minStockThreshold) return false;
      return true;
    });
  }, [products, categoryId, reportType]);

  const outletReportRows = useMemo(() => {
    const outOnly = filteredTransactions.filter((tx) => tx.type === 'OUT');
    return outlets.map((o) => {
      const matching = outOnly.filter((tx) => tx.outletId === o.id);
      const totalQty = matching.reduce((s, tx) => s + tx.quantity, 0);
      return {
        outlet: o,
        dispatches: matching.length,
        totalQty,
      };
    });
  }, [outlets, filteredTransactions]);

  const ledgerSummary = useMemo(() => {
    let totalIn = 0;
    let totalOut = 0;
    for (const tx of filteredTransactions) {
      if (tx.type === 'IN') totalIn += tx.quantity;
      else totalOut += tx.quantity;
    }
    return { totalIn, totalOut, net: totalIn - totalOut };
  }, [filteredTransactions]);

  const handleDownloadCsv = () => {
    if (reportType === 'ledger') {
      exportTransactionsCsv(filteredTransactions, 'godownflow-stock-ledger');
      return;
    }
    if (reportType === 'inventory') {
      exportInventoryCsv(filteredProducts, 'godownflow-inventory-valuation');
      return;
    }
    if (reportType === 'low-stock') {
      exportInventoryCsv(filteredProducts, 'godownflow-low-stock-reorder');
      return;
    }
    const headers = ['Outlet Code', 'Outlet Name', 'Location', 'Dispatches', 'Total Qty Delivered'];
    const rows = outletReportRows.map((r) => [
      r.outlet.code,
      r.outlet.name,
      r.outlet.location,
      r.dispatches,
      r.totalQty,
    ]);
    rows.push([
      'ALL',
      'All Outlets Combined',
      '-',
      outletReportRows.reduce((s, r) => s + r.dispatches, 0),
      outletReportRows.reduce((s, r) => s + r.totalQty, 0),
    ]);
    downloadCsvFile(`godownflow-outlet-summary-${getTodayDateKey()}.csv`, headers, rows);
  };

  const resetFilters = () => {
    setDateFrom('');
    setDateTo('');
    setCategoryId('ALL');
    setOutletId('ALL');
    setTxType('ALL');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 no-print">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            {labels.reports.title}
          </h1>
          <p className="text-sm text-slate-600 mt-1">{labels.reports.subtitle}</p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Printer className="w-4 h-4" />
            <span>{labels.actions.printReport}</span>
          </button>
          <button
            type="button"
            onClick={handleDownloadCsv}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>{labels.actions.downloadCsv}</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 no-print">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
          {(
            [
              { id: 'ledger', label: labels.reports.ledgerReport },
              { id: 'inventory', label: labels.reports.inventoryReport },
              { id: 'outlet', label: labels.reports.outletReport },
              { id: 'low-stock', label: labels.reports.lowStockReport },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setReportType(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                reportType === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
          {(reportType === 'ledger' || reportType === 'outlet') && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  {labels.reports.dateFrom}
                </label>
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  {labels.reports.dateTo}
                </label>
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-lg"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              {labels.inventory.category}
            </label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="ALL">{labels.inventory.allCategories}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {reportType === 'ledger' && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Outlet</label>
                <select
                  value={outletId}
                  onChange={(e) => setOutletId(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="ALL">All Outlets</option>
                  {outlets.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">Type</label>
                <select
                  value={txType}
                  onChange={(e) => setTxType(e.target.value as 'ALL' | 'IN' | 'OUT')}
                  className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                >
                  <option value="ALL">{labels.reports.allTypes}</option>
                  <option value="IN">{labels.reports.typeIn}</option>
                  <option value="OUT">{labels.reports.typeOut}</option>
                </select>
              </div>
            </>
          )}

          <div>
            <button
              type="button"
              onClick={resetFilters}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap"
            >
              {labels.actions.clearFilters}
            </button>
          </div>
        </div>
      </div>

      {/* Printable Header (visible in print & preview) */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 mb-4 border-b border-slate-200">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              GodownFlow —{' '}
              {reportType === 'ledger'
                ? labels.reports.ledgerReport
                : reportType === 'inventory'
                  ? labels.reports.inventoryReport
                  : reportType === 'outlet'
                    ? labels.reports.outletReport
                    : labels.reports.lowStockReport}
            </h2>
            <p className="text-xs text-slate-500 tabular-nums">
              Generated: {getTodayDateKey()}
              {dateFrom || dateTo ? ` · Range: ${dateFrom || 'Start'} to ${dateTo || 'Present'}` : ''}
            </p>
          </div>

          {reportType === 'ledger' && (
            <div className="flex items-center gap-4 text-xs font-mono tabular-nums">
              <span className="text-emerald-700">In: +{ledgerSummary.totalIn.toLocaleString()}</span>
              <span className="text-blue-700">Out: -{ledgerSummary.totalOut.toLocaleString()}</span>
              <span className="text-slate-900 font-semibold">
                Net: {ledgerSummary.net >= 0 ? `+${ledgerSummary.net}` : ledgerSummary.net}
              </span>
            </div>
          )}
        </div>

        {reportType === 'ledger' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2.5 pr-3">Date</th>
                  <th className="py-2.5 px-3">Type</th>
                  <th className="py-2.5 px-3">SKU</th>
                  <th className="py-2.5 px-3">Product</th>
                  <th className="py-2.5 px-3">Outlet / Source</th>
                  <th className="py-2.5 px-3 text-right tabular-nums">Qty</th>
                  <th className="py-2.5 px-3 text-right tabular-nums">New Bal</th>
                  <th className="py-2.5 pl-3">Staff</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredTransactions.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-500">
                      No matching ledger rows.
                    </td>
                  </tr>
                ) : (
                  filteredTransactions.map((tx) => (
                    <tr key={tx.id}>
                      <td className="py-2 pr-3 font-mono text-xs tabular-nums whitespace-nowrap">
                        {tx.dateKey}
                      </td>
                      <td
                        className={`py-2 px-3 text-xs font-semibold whitespace-nowrap ${
                          tx.type === 'IN' ? 'text-emerald-700' : 'text-blue-700'
                        }`}
                      >
                        {tx.type === 'IN' ? 'Stock In' : 'Stock Out'}
                      </td>
                      <td className="py-2 px-3 font-mono text-xs text-slate-600">{tx.sku}</td>
                      <td className="py-2 px-3 font-medium text-slate-900">{tx.productName}</td>
                      <td className="py-2 px-3 text-slate-600">
                        {tx.outletName || 'Main Warehouse'}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                        {tx.type === 'IN' ? '+' : '-'}
                        {tx.quantity} {tx.unit}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-700">
                        {tx.newStock}
                      </td>
                      <td className="py-2 pl-3 text-xs text-slate-500">{tx.performedByName}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {(reportType === 'inventory' || reportType === 'low-stock') && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2.5 pr-3">SKU</th>
                  <th className="py-2.5 px-3">Product</th>
                  <th className="py-2.5 px-3">Category</th>
                  <th className="py-2.5 px-3 text-right tabular-nums">Stock</th>
                  <th className="py-2.5 px-3 text-right tabular-nums">Min Alert</th>
                  <th className="py-2.5 px-3 text-right tabular-nums">Unit Cost</th>
                  <th className="py-2.5 pl-3 text-right tabular-nums">Stock Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      No products match this report filter.
                    </td>
                  </tr>
                ) : (
                  filteredProducts.map((p) => (
                    <tr key={p.id}>
                      <td className="py-2 pr-3 font-mono text-xs text-slate-600">{p.sku}</td>
                      <td className="py-2 px-3 font-medium text-slate-900">{p.name}</td>
                      <td className="py-2 px-3 text-slate-600">{p.categoryName}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-semibold">
                        {p.currentStock} {p.unit}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600">
                        {p.minStockThreshold}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-slate-600">
                        ৳{p.unitCost.toLocaleString()}
                      </td>
                      <td className="py-2 pl-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                        ৳{(p.currentStock * p.unitCost).toLocaleString()}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {reportType === 'outlet' && (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2.5 pr-3">Code</th>
                  <th className="py-2.5 px-3">Outlet Name</th>
                  <th className="py-2.5 px-3">Location</th>
                  <th className="py-2.5 px-3 text-right tabular-nums">Dispatches</th>
                  <th className="py-2.5 pl-3 text-right tabular-nums">Delivered Qty</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {outletReportRows.map((row) => (
                  <tr key={row.outlet.id}>
                    <td className="py-2 pr-3 font-mono text-xs text-slate-600">{row.outlet.code}</td>
                    <td className="py-2 px-3 font-medium text-slate-900">{row.outlet.name}</td>
                    <td className="py-2 px-3 text-slate-600">{row.outlet.location}</td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">{row.dispatches}</td>
                    <td className="py-2 pl-3 text-right font-mono tabular-nums font-semibold text-blue-700">
                      {row.totalQty.toLocaleString()}
                    </td>
                  </tr>
                ))}
                <tr className="bg-slate-50 font-semibold border-t border-slate-200">
                  <td className="py-2.5 pr-3 font-mono text-xs">ALL</td>
                  <td className="py-2.5 px-3 text-slate-900">All Outlets Combined</td>
                  <td className="py-2.5 px-3 text-slate-500">-</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {outletReportRows.reduce((s, r) => s + r.dispatches, 0)}
                  </td>
                  <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-blue-700">
                    {outletReportRows.reduce((s, r) => s + r.totalQty, 0).toLocaleString()}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
