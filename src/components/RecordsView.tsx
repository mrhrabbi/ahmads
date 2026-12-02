import { ArrowLeft, Download, History, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatDisplayLoginId, type Language, type Outlet, type StockTransaction } from '../types';
import { exportTransactionsCsv } from '../utils/export';

interface RecordsViewProps {
  lang: Language;
  transactions: StockTransaction[];
  outlets: Outlet[];
  onBackToOutlets: () => void;
}

function formatRecordTime(tx: StockTransaction): string {
  const dateObj = tx.createdAt?.toDate?.();
  if (!dateObj) return tx.dateKey;
  const hh = String(dateObj.getHours()).padStart(2, '0');
  const mm = String(dateObj.getMinutes()).padStart(2, '0');
  return `${tx.dateKey} · ${hh}:${mm}`;
}

export function RecordsView({
  lang,
  transactions,
  outlets,
  onBackToOutlets,
}: RecordsViewProps) {
  const isBn = lang === 'bn';

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'IN' | 'OUT'>('ALL');
  const [outletFilter, setOutletFilter] = useState('ALL');
  const [dateFilter, setDateFilter] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (typeFilter !== 'ALL' && tx.type !== typeFilter) return false;
      if (outletFilter !== 'ALL' && tx.outletId !== outletFilter) return false;
      if (dateFilter && tx.dateKey !== dateFilter) return false;
      if (!q) return true;
      return (
        tx.productName.toLowerCase().includes(q) ||
        tx.outletName.toLowerCase().includes(q) ||
        tx.performedByName.toLowerCase().includes(q) ||
        tx.performedByEmail.toLowerCase().includes(q) ||
        tx.note.toLowerCase().includes(q)
      );
    });
  }, [transactions, search, typeFilter, outletFilter, dateFilter]);

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-4 sm:px-6 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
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
              {isBn ? 'স্থায়ী রেকর্ড ও হিসাব (সকল ইউজার)' : 'Permanent Stock & Delivery Records'}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {isBn
                ? 'প্রতিটি স্টক ইন ও স্টক আউট স্থায়ীভাবে সংরক্ষিত থাকে এবং টিমের সব ইউজার দেখতে পান।'
                : 'Every Stock In and Stock Out entry is permanently saved and synced live for all team users.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={filtered.length === 0}
          onClick={() => exportTransactionsCsv(filtered, 'ahmads-warehouse-records')}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-40 rounded-lg whitespace-nowrap shrink-0 self-start lg:self-auto"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{isBn ? 'CSV ডাউনলোড' : 'Download CSV'}</span>
        </button>
      </div>

      {/* Filters */}
      <div className="px-4 sm:px-6 py-3 bg-slate-50/70 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={
              isBn ? 'পণ্য, আউটলেট বা ইউজার খুঁজুন...' : 'Search item, outlet, or user...'
            }
            className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value as 'ALL' | 'IN' | 'OUT')}
          aria-label="Filter by movement type"
          className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
        >
          <option value="ALL">{isBn ? 'সব ধরন (ইন ও আউট)' : 'All Types (In & Out)'}</option>
          <option value="IN">{isBn ? 'শুধু স্টক ইন' : 'Stock In Only'}</option>
          <option value="OUT">{isBn ? 'শুধু স্টক আউট / ডেলিভারি' : 'Stock Out Only'}</option>
        </select>

        <select
          value={outletFilter}
          onChange={(e) => setOutletFilter(e.target.value)}
          aria-label="Filter by outlet"
          className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
        >
          <option value="ALL">{isBn ? 'সব আউটলেট' : 'All Outlets'}</option>
          {outlets.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-2">
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
            aria-label="Filter by date"
            className="flex-1 px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          {(search || typeFilter !== 'ALL' || outletFilter !== 'ALL' || dateFilter) && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setTypeFilter('ALL');
                setOutletFilter('ALL');
                setDateFilter('');
              }}
              className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg whitespace-nowrap"
            >
              {isBn ? 'রিসেট' : 'Reset'}
            </button>
          )}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="py-12 px-4 text-center space-y-2">
          <History className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm text-slate-500">
            {isBn ? 'কোনো স্থায়ী রেকর্ড পাওয়া যায়নি।' : 'No permanent records match these filters.'}
          </p>
        </div>
      ) : (
        <>
          {/* Mobile Cards (< lg) */}
          <div className="divide-y divide-slate-100 lg:hidden">
            {filtered.map((tx) => (
              <div key={tx.id} className="p-4 space-y-1.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">
                      {tx.productName}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      <span
                        className={
                          tx.type === 'IN'
                            ? 'text-emerald-700 font-semibold'
                            : 'text-blue-700 font-semibold'
                        }
                      >
                        {tx.type === 'IN'
                          ? isBn
                            ? 'স্টক ইন'
                            : 'Stock In'
                          : isBn
                            ? 'স্টক আউট'
                            : 'Stock Out'}
                      </span>
                      <span aria-hidden="true"> · </span>
                      <span>{tx.outletName || (isBn ? 'মেইন ওয়্যারহাউস' : 'Main Warehouse')}</span>
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p
                      className={`text-sm font-bold font-mono tabular-nums ${
                        tx.type === 'IN' ? 'text-emerald-700' : 'text-blue-700'
                      }`}
                    >
                      {tx.type === 'IN' ? '+' : '-'}
                      {tx.quantity} {tx.unit}
                    </p>
                    <p className="text-[11px] font-mono tabular-nums text-slate-500">
                      {tx.previousStock} → {tx.newStock}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 pt-1">
                  <span className="font-mono tabular-nums">{formatRecordTime(tx)}</span>
                  <span>
                    {isBn ? 'আপডেট করেছেন:' : 'By:'} {tx.performedByName}
                  </span>
                </div>
                {tx.note && <p className="text-xs text-slate-600">{tx.note}</p>}
              </div>
            ))}
          </div>

          {/* Pure Desktop Table (lg+) */}
          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-6">{isBn ? 'তারিখ ও সময়' : 'Date & Time'}</th>
                  <th className="py-3 px-4">{isBn ? 'ধরন' : 'Type'}</th>
                  <th className="py-3 px-4">{isBn ? 'পণ্য' : 'Item'}</th>
                  <th className="py-3 px-4">{isBn ? 'আউটলেট' : 'Outlet / Source'}</th>
                  <th className="py-3 px-4 text-right tabular-nums">{isBn ? 'পরিমাণ' : 'Qty'}</th>
                  <th className="py-3 px-4 text-right tabular-nums">
                    {isBn ? 'স্টক পরিবর্তন' : 'Stock Change'}
                  </th>
                  <th className="py-3 px-4">{isBn ? 'আপডেট করেছেন' : 'Updated By'}</th>
                  <th className="py-3 px-6">{isBn ? 'নোট' : 'Note'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50">
                    <td className="py-3 px-6 font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                      {formatRecordTime(tx)}
                    </td>
                    <td
                      className={`py-3 px-4 text-xs font-semibold whitespace-nowrap ${
                        tx.type === 'IN' ? 'text-emerald-700' : 'text-blue-700'
                      }`}
                    >
                      {tx.type === 'IN'
                        ? isBn
                          ? 'স্টক ইন'
                          : 'Stock In'
                        : isBn
                          ? 'স্টক আউট'
                          : 'Stock Out'}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-900">{tx.productName}</td>
                    <td className="py-3 px-4 text-slate-700 whitespace-nowrap">
                      {tx.outletName || (isBn ? 'মেইন ওয়্যারহাউস' : 'Main Warehouse')}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                        tx.type === 'IN' ? 'text-emerald-700' : 'text-blue-700'
                      }`}
                    >
                      {tx.type === 'IN' ? '+' : '-'}
                      {tx.quantity} {tx.unit}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-slate-600 whitespace-nowrap">
                      {tx.previousStock} → <strong className="text-slate-900">{tx.newStock}</strong>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="text-xs font-medium text-slate-800">{tx.performedByName}</p>
                      <p className="text-[11px] font-mono text-slate-400">
                        {formatDisplayLoginId(tx.performedByEmail)}
                      </p>
                    </td>
                    <td className="py-3 px-6 text-xs text-slate-500 max-w-xs truncate">
                      {tx.note || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
