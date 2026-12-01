import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCircle2,
  Database,
  Store,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { t } from '../i18n';
import type {
  AppView,
  Category,
  Language,
  Outlet,
  Product,
  StockTransaction,
} from '../types';
import { getLastNDatesKeys, getTodayDateKey } from '../utils/export';

interface DashboardViewProps {
  lang: Language;
  products: Product[];
  categories: Category[];
  outlets: Outlet[];
  transactions: StockTransaction[];
  onNavigate: (view: AppView, preselectProductId?: string) => void;
  onLoadSampleData: () => Promise<void>;
  loadingData: boolean;
}

export function DashboardView({
  lang,
  products,
  categories,
  outlets,
  transactions,
  onNavigate,
  onLoadSampleData,
  loadingData,
}: DashboardViewProps) {
  const labels = t(lang);
  const todayKey = getTodayDateKey();
  const [outletMode, setOutletMode] = useState<'daily' | 'combined'>('daily');
  const [selectedDateKey, setSelectedDateKey] = useState<string>(todayKey);
  const [seeding, setSeeding] = useState(false);

  const lowStockProducts = useMemo(
    () =>
      products
        .filter((p) => p.currentStock <= p.minStockThreshold)
        .sort((a, b) => a.currentStock - b.currentStock),
    [products],
  );

  const totalStockUnits = useMemo(
    () => products.reduce((sum, p) => sum + p.currentStock, 0),
    [products],
  );

  const totalInventoryValue = useMemo(
    () => products.reduce((sum, p) => sum + p.currentStock * p.unitCost, 0),
    [products],
  );

  const todayStats = useMemo(() => {
    let inQty = 0;
    let outQty = 0;
    let inCount = 0;
    let outCount = 0;
    for (const tx of transactions) {
      if (tx.dateKey === todayKey) {
        if (tx.type === 'IN') {
          inQty += tx.quantity;
          inCount++;
        } else {
          outQty += tx.quantity;
          outCount++;
        }
      }
    }
    return { inQty, outQty, inCount, outCount };
  }, [transactions, todayKey]);

  // 7-day Stock In vs Stock Out SVG chart data
  const sevenDayTrend = useMemo(() => {
    const keys = getLastNDatesKeys(7);
    return keys.map((dateKey) => {
      let inQty = 0;
      let outQty = 0;
      for (const tx of transactions) {
        if (tx.dateKey === dateKey) {
          if (tx.type === 'IN') inQty += tx.quantity;
          else outQty += tx.quantity;
        }
      }
      return {
        dateKey,
        shortLabel: dateKey.slice(5),
        inQty,
        outQty,
      };
    });
  }, [transactions]);

  const maxTrendValue = useMemo(
    () => Math.max(10, ...sevenDayTrend.flatMap((d) => [d.inQty, d.outQty])),
    [sevenDayTrend],
  );

  // Outlet Summary: Daily (for selectedDateKey) + All-Time Combined
  const outletSummary = useMemo(() => {
    return outlets.map((outlet) => {
      let dailyQty = 0;
      let dailyDispatches = 0;
      let combinedQty = 0;
      let combinedDispatches = 0;

      for (const tx of transactions) {
        if (tx.type === 'OUT' && tx.outletId === outlet.id) {
          combinedQty += tx.quantity;
          combinedDispatches++;
          if (tx.dateKey === selectedDateKey) {
            dailyQty += tx.quantity;
            dailyDispatches++;
          }
        }
      }

      return {
        outlet,
        dailyQty,
        dailyDispatches,
        combinedQty,
        combinedDispatches,
      };
    });
  }, [outlets, transactions, selectedDateKey]);

  const totalOutletsDailyQty = useMemo(
    () => outletSummary.reduce((sum, item) => sum + item.dailyQty, 0),
    [outletSummary],
  );
  const totalOutletsCombinedQty = useMemo(
    () => outletSummary.reduce((sum, item) => sum + item.combinedQty, 0),
    [outletSummary],
  );

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await onLoadSampleData();
    } finally {
      setSeeding(false);
    }
  };

  if (loadingData) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-24 bg-white border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-64 bg-white border border-slate-200 rounded-xl animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            {labels.dashboard.title}
          </h1>
          <p className="text-sm text-slate-600 mt-1">{labels.dashboard.subtitle}</p>
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('stock-in')}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowDownToLine className="w-4 h-4 text-emerald-600" />
            <span>{labels.actions.quickStockIn}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('stock-out')}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowUpFromLine className="w-4 h-4" />
            <span>{labels.actions.quickStockOut}</span>
          </button>
        </div>
      </div>

      {products.length === 0 && categories.length === 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-slate-900">
              {lang === 'bn' ? 'শুরু করার জন্য প্রস্তুত' : 'Ready to Set Up Your Warehouse'}
            </h2>
            <p className="text-sm text-slate-600">{labels.dashboard.loadSamplePrompt}</p>
          </div>
          <button
            type="button"
            onClick={handleSeed}
            disabled={seeding}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Database className="w-4 h-4" />
            <span>{seeding ? 'Loading...' : labels.actions.loadSample}</span>
          </button>
        </div>
      )}

      {/* 4-Column KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">{labels.dashboard.totalStockUnits}</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1.5">
            {totalStockUnits.toLocaleString()}
          </p>
          <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
            {products.length} SKUs · {categories.length} {lang === 'bn' ? 'ক্যাটাগরি' : 'categories'} · ৳
            {totalInventoryValue.toLocaleString()}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">{labels.dashboard.stockInToday}</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1.5">
            +{todayStats.inQty.toLocaleString()}
          </p>
          <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
            {todayStats.inCount} {lang === 'bn' ? 'টি রিসিভ এন্ট্রি' : 'incoming entries'} · {todayKey}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">{labels.dashboard.stockOutToday}</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-blue-700 mt-1.5">
            -{todayStats.outQty.toLocaleString()}
          </p>
          <p className="text-xs text-slate-500 mt-1.5 tabular-nums">
            {todayStats.outCount} {lang === 'bn' ? 'টি আউটলেট চালান' : 'outlet dispatches'} · {outlets.length}{' '}
            {lang === 'bn' ? 'আউটলেট' : 'outlets'}
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">{labels.dashboard.lowStockCount}</p>
          <p
            className={`text-2xl font-bold font-mono tabular-nums mt-1.5 ${
              lowStockProducts.length > 0 ? 'text-amber-700' : 'text-emerald-700'
            }`}
          >
            {lowStockProducts.length}
          </p>
          <p className="text-xs text-slate-500 mt-1.5">
            {lowStockProducts.length > 0
              ? lang === 'bn'
                ? 'ন্যূনতম সীমার নিচে পণ্য'
                : 'Items at or below threshold'
              : lang === 'bn'
                ? 'সব স্টক স্বাভাবিক আছে'
                : 'All SKUs above minimum'}
          </p>
        </div>
      </div>

      {/* Main Split: Outlet Daily vs Combined + 7-Day Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {labels.dashboard.outletOverview}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                {outletMode === 'daily'
                  ? `${lang === 'bn' ? 'তারিখ:' : 'Date:'} ${selectedDateKey} · ${lang === 'bn' ? 'মোট ডেলিভারি:' : 'Total:'} ${totalOutletsDailyQty.toLocaleString()} units`
                  : `${lang === 'bn' ? 'সব আউটলেটে সর্বমোট ডেলিভারি:' : 'Combined Total Across All Outlets:'} ${totalOutletsCombinedQty.toLocaleString()} units`}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {outletMode === 'daily' && (
                <input
                  type="date"
                  value={selectedDateKey}
                  onChange={(e) => setSelectedDateKey(e.target.value)}
                  className="px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded-lg text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              )}
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setOutletMode('daily')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    outletMode === 'daily'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {labels.dashboard.dailyMode}
                </button>
                <button
                  type="button"
                  onClick={() => setOutletMode('combined')}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                    outletMode === 'combined'
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {labels.dashboard.combinedMode}
                </button>
              </div>
            </div>
          </div>

          {outlets.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              {lang === 'bn' ? 'এখনো কোনো আউটলেট যোগ করা হয়নি।' : 'No outlets configured yet.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="py-2.5 pr-4">{lang === 'bn' ? 'আউটলেট' : 'Outlet'}</th>
                    <th className="py-2.5 px-3 text-right tabular-nums">
                      {outletMode === 'daily'
                        ? lang === 'bn'
                          ? 'আজকের/নির্বাচিত দিনের মাল'
                          : 'Selected Day Qty'
                        : lang === 'bn'
                          ? 'সর্বমোট মাল গেছে'
                          : 'All-Time Qty'}
                    </th>
                    <th className="py-2.5 px-3 text-right tabular-nums">
                      {lang === 'bn' ? 'চালান' : 'Dispatches'}
                    </th>
                    <th className="py-2.5 pl-3 text-right tabular-nums">
                      {lang === 'bn' ? 'শেয়ার' : 'Share'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {outletSummary.map((row) => {
                    const qty = outletMode === 'daily' ? row.dailyQty : row.combinedQty;
                    const dispatches =
                      outletMode === 'daily' ? row.dailyDispatches : row.combinedDispatches;
                    const denominator =
                      outletMode === 'daily' ? totalOutletsDailyQty : totalOutletsCombinedQty;
                    const pct = denominator > 0 ? Math.round((qty / denominator) * 100) : 0;

                    return (
                      <tr key={row.outlet.id} className="hover:bg-slate-50">
                        <td className="py-2.5 pr-4">
                          <div className="font-medium text-slate-900">{row.outlet.name}</div>
                          <div className="text-xs text-slate-500">
                            {row.outlet.code} · {row.outlet.location || 'Main Zone'}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {qty.toLocaleString()}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-600">
                          {dispatches}
                        </td>
                        <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-slate-600">
                          {pct}%
                        </td>
                      </tr>
                    );
                  })}
                  <tr className="bg-slate-50 font-semibold border-t border-slate-200">
                    <td className="py-2.5 pr-4 text-slate-900 flex items-center gap-2">
                      <Store className="w-4 h-4 text-blue-700" />
                      <span>
                        {lang === 'bn' ? 'সব আউটলেট একসাথে (মোট)' : 'All Outlets Combined Total'}
                      </span>
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-blue-700">
                      {(outletMode === 'daily'
                        ? totalOutletsDailyQty
                        : totalOutletsCombinedQty
                      ).toLocaleString()}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono tabular-nums text-slate-700">
                      {outletSummary.reduce(
                        (s, r) => s + (outletMode === 'daily' ? r.dailyDispatches : r.combinedDispatches),
                        0,
                      )}
                    </td>
                    <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-slate-700">
                      100%
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* 7-Day Stock In vs Stock Out Bar Chart */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-semibold text-slate-900">
                {lang === 'bn' ? 'গত ৭ দিনের স্টক ইন ও আউট' : '7-Day Stock In vs Out'}
              </h2>
              <div className="flex items-center gap-4 text-xs text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-emerald-600 inline-block" />
                  {lang === 'bn' ? 'ইন' : 'In'}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs bg-blue-700 inline-block" />
                  {lang === 'bn' ? 'আউট' : 'Out'}
                </span>
              </div>
            </div>

            <div className="h-52 flex items-end gap-2 pt-4 pb-2 border-b border-slate-200">
              {sevenDayTrend.map((day) => {
                const inPct = Math.round((day.inQty / maxTrendValue) * 100);
                const outPct = Math.round((day.outQty / maxTrendValue) * 100);
                return (
                  <div key={day.dateKey} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                    <div className="w-full flex items-end justify-center gap-1 h-40">
                      <div
                        title={`${day.dateKey} Stock In: ${day.inQty}`}
                        style={{ height: `${Math.max(day.inQty > 0 ? 6 : 0, inPct)}%` }}
                        className="w-3 sm:w-3.5 bg-emerald-600 rounded-t-sm transition-all"
                      />
                      <div
                        title={`${day.dateKey} Stock Out: ${day.outQty}`}
                        style={{ height: `${Math.max(day.outQty > 0 ? 6 : 0, outPct)}%` }}
                        className="w-3 sm:w-3.5 bg-blue-700 rounded-t-sm transition-all"
                      />
                    </div>
                    <span className="text-[11px] font-mono tabular-nums text-slate-500">
                      {day.shortLabel}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="pt-4 flex items-center justify-between text-xs text-slate-600">
            <span className="tabular-nums">
              7d In:{' '}
              <strong className="font-mono text-emerald-700">
                +{sevenDayTrend.reduce((s, d) => s + d.inQty, 0).toLocaleString()}
              </strong>
            </span>
            <span className="tabular-nums">
              7d Out:{' '}
              <strong className="font-mono text-blue-700">
                -{sevenDayTrend.reduce((s, d) => s + d.outQty, 0).toLocaleString()}
              </strong>
            </span>
          </div>
        </section>
      </div>

      {/* Low-Stock Alerts & Recent Ledger */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900 flex items-center gap-2">
              <AlertTriangle
                className={`w-4 h-4 ${lowStockProducts.length > 0 ? 'text-amber-600' : 'text-slate-400'}`}
              />
              <span>{labels.dashboard.lowStockPanel}</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
            >
              {lang === 'bn' ? 'সব পণ্য দেখুন' : 'View Inventory'}
            </button>
          </div>

          {lowStockProducts.length === 0 ? (
            <div className="py-8 flex flex-col items-center text-center text-slate-500 text-sm gap-2">
              <CheckCircle2 className="w-6 h-6 text-emerald-600" />
              <p>{labels.dashboard.allHealthy}</p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {lowStockProducts.slice(0, 6).map((item) => {
                const isZero = item.currentStock === 0;
                return (
                  <div key={item.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-900 truncate">{item.name}</p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        <span className="font-mono">{item.sku}</span> · {item.categoryName} ·{' '}
                        <span className={isZero ? 'text-red-700 font-medium' : 'text-amber-700 font-medium'}>
                          {isZero ? labels.inventory.statusOut : labels.inventory.statusLow}: {item.currentStock}{' '}
                          {item.unit} (Min {item.minStockThreshold})
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onNavigate('stock-in', item.id)}
                      className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      + {lang === 'bn' ? 'স্টক ইন' : 'Restock'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-slate-900">
              {labels.dashboard.recentMovements}
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('reports')}
              className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
            >
              {lang === 'bn' ? 'পূর্ণ রিপোর্ট' : 'Full Report'}
            </button>
          </div>

          {transactions.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500">
              {labels.dashboard.noMovements}
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {transactions.slice(0, 6).map((tx) => (
                <div key={tx.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 truncate">
                      {tx.productName}
                    </p>
                    <p className="text-xs text-slate-500 truncate tabular-nums">
                      {tx.dateKey} ·{' '}
                      {tx.type === 'IN'
                        ? lang === 'bn'
                          ? 'স্টক ইন'
                          : 'Warehouse Receipt'
                        : `${lang === 'bn' ? 'আউটলেট:' : 'To:'} ${tx.outletName}`}{' '}
                      · {tx.performedByName}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p
                      className={`text-sm font-mono tabular-nums font-semibold ${
                        tx.type === 'IN' ? 'text-emerald-700' : 'text-blue-700'
                      }`}
                    >
                      {tx.type === 'IN' ? '+' : '-'}
                      {tx.quantity} {tx.unit}
                    </p>
                    <p className="text-[11px] font-mono tabular-nums text-slate-500">
                      Bal: {tx.newStock}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
