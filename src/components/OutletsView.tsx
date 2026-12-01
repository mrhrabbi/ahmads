import { Pencil, Plus, Store, Trash2, X } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import { t } from '../i18n';
import { createOutlet, deleteOutlet, updateOutlet } from '../services/warehouseService';
import {
  BLUEPRINT_LIMITS,
  type Language,
  type Outlet,
  type StockTransaction,
  type TeamRole,
} from '../types';
import { getLastNDatesKeys, getTodayDateKey } from '../utils/export';

interface OutletsViewProps {
  lang: Language;
  outlets: Outlet[];
  transactions: StockTransaction[];
  user: User;
  role: TeamRole;
  allowedEmails: string[];
}

export function OutletsView({
  lang,
  outlets,
  transactions,
  user,
  role,
  allowedEmails,
}: OutletsViewProps) {
  const labels = t(lang);
  const [selectedDateKey, setSelectedDateKey] = useState(getTodayDateKey());
  const [selectedOutletFilter, setSelectedOutletFilter] = useState<string>('ALL');
  const [breakdownScope, setBreakdownScope] = useState<'daily' | 'all'>('daily');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingOutlet, setEditingOutlet] = useState<Outlet | null>(null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [location, setLocation] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [active, setActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const last7Keys = useMemo(() => new Set(getLastNDatesKeys(7)), []);

  const outletMetrics = useMemo(() => {
    return outlets.map((outlet) => {
      let dayQty = 0;
      let dayDispatches = 0;
      let weekQty = 0;
      let totalQty = 0;
      let totalDispatches = 0;

      for (const tx of transactions) {
        if (tx.type !== 'OUT' || tx.outletId !== outlet.id) continue;
        totalQty += tx.quantity;
        totalDispatches++;
        if (last7Keys.has(tx.dateKey)) {
          weekQty += tx.quantity;
        }
        if (tx.dateKey === selectedDateKey) {
          dayQty += tx.quantity;
          dayDispatches++;
        }
      }

      return {
        outlet,
        dayQty,
        dayDispatches,
        weekQty,
        totalQty,
        totalDispatches,
      };
    });
  }, [outlets, transactions, selectedDateKey, last7Keys]);

  const combinedTotals = useMemo(
    () =>
      outletMetrics.reduce(
        (acc, m) => ({
          dayQty: acc.dayQty + m.dayQty,
          dayDispatches: acc.dayDispatches + m.dayDispatches,
          weekQty: acc.weekQty + m.weekQty,
          totalQty: acc.totalQty + m.totalQty,
          totalDispatches: acc.totalDispatches + m.totalDispatches,
        }),
        { dayQty: 0, dayDispatches: 0, weekQty: 0, totalQty: 0, totalDispatches: 0 },
      ),
    [outletMetrics],
  );

  // Product-wise breakdown for selected outlet (or ALL outlets combined) on selected date or all-time
  const productBreakdown = useMemo(() => {
    const map = new Map<
      string,
      {
        productId: string;
        sku: string;
        productName: string;
        categoryName: string;
        unit: string;
        quantity: number;
        dispatches: number;
        outletsSet: Set<string>;
      }
    >();

    for (const tx of transactions) {
      if (tx.type !== 'OUT') continue;
      if (breakdownScope === 'daily' && tx.dateKey !== selectedDateKey) continue;
      if (selectedOutletFilter !== 'ALL' && tx.outletId !== selectedOutletFilter) continue;

      const existing = map.get(tx.productId);
      if (existing) {
        existing.quantity += tx.quantity;
        existing.dispatches += 1;
        existing.outletsSet.add(tx.outletName);
      } else {
        map.set(tx.productId, {
          productId: tx.productId,
          sku: tx.sku,
          productName: tx.productName,
          categoryName: tx.categoryName,
          unit: tx.unit,
          quantity: tx.quantity,
          dispatches: 1,
          outletsSet: new Set([tx.outletName]),
        });
      }
    }

    return Array.from(map.values()).sort((a, b) => b.quantity - a.quantity);
  }, [transactions, breakdownScope, selectedDateKey, selectedOutletFilter]);

  const openAdd = () => {
    setEditingOutlet(null);
    setName('');
    setCode('');
    setLocation('');
    setContactPerson('');
    setActive(true);
    setErrorMsg(null);
    setModalOpen(true);
  };

  const openEdit = (o: Outlet) => {
    setEditingOutlet(o);
    setName(o.name);
    setCode(o.code);
    setLocation(o.location);
    setContactPerson(o.contactPerson);
    setActive(o.active);
    setErrorMsg(null);
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      if (editingOutlet) {
        await updateOutlet({
          id: editingOutlet.id,
          name,
          code,
          location,
          contactPerson,
          active,
        });
      } else {
        await createOutlet({
          name,
          code,
          location,
          contactPerson,
          active,
          allowedEmails,
          uid: user.uid,
        });
      }
      setModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save outlet.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            {labels.outlets.title}
          </h1>
          <p className="text-sm text-slate-600 mt-1">{labels.outlets.subtitle}</p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          <span>{labels.actions.addOutlet}</span>
        </button>
      </div>

      {/* Outlet Matrix: Daily & Combined */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {lang === 'bn'
                ? 'সকল আউটলেটের দৈনিক ও সম্মিলিত ডেলিভারি'
                : 'Per-Outlet & Combined Delivery Matrix'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
              {labels.outlets.selectedDate}: {selectedDateKey}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="outlet-matrix-date" className="text-xs font-medium text-slate-600">
              {labels.outlets.selectedDate}:
            </label>
            <input
              id="outlet-matrix-date"
              type="date"
              value={selectedDateKey}
              onChange={(e) => setSelectedDateKey(e.target.value)}
              className="px-3 py-1.5 text-xs font-mono border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        {outlets.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            {lang === 'bn' ? 'কোনো আউটলেট নেই। নতুন আউটলেট যোগ করুন।' : 'No outlets yet. Add your first delivery outlet.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">{lang === 'bn' ? 'আউটলেট' : 'Outlet'}</th>
                  <th className="py-3 px-4 text-right tabular-nums">{labels.outlets.todayDispatch}</th>
                  <th className="py-3 px-4 text-right tabular-nums">{labels.outlets.last7Days}</th>
                  <th className="py-3 px-4 text-right tabular-nums">{labels.outlets.allTimeTotal}</th>
                  <th className="py-3 px-4 text-right tabular-nums">{labels.outlets.dispatchCount}</th>
                  <th className="py-3 px-4 text-right">{lang === 'bn' ? 'অ্যাকশন' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {outletMetrics.map((m) => (
                  <tr key={m.outlet.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => setSelectedOutletFilter(m.outlet.id)}
                        className="text-left group"
                      >
                        <p className="font-medium text-slate-900 group-hover:text-blue-700">
                          {m.outlet.name}{' '}
                          {!m.outlet.active && (
                            <span className="text-xs text-slate-400 font-normal">(Inactive)</span>
                          )}
                        </p>
                        <p className="text-xs text-slate-500">
                          <span className="font-mono">{m.outlet.code}</span> ·{' '}
                          {m.outlet.location || 'No address'} · {m.outlet.contactPerson || 'No contact'}
                        </p>
                      </button>
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-blue-700">
                      {m.dayQty.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                      {m.weekQty.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {m.totalQty.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                      {m.totalDispatches}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEdit(m.outlet)}
                          className="p-1 text-slate-500 hover:text-slate-900"
                          aria-label={`Edit ${m.outlet.name}`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {role === 'admin' && (
                          <button
                            type="button"
                            onClick={() => deleteOutlet(m.outlet.id)}
                            className="p-1 text-slate-400 hover:text-red-600"
                            aria-label={`Delete ${m.outlet.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}

                {/* Combined Total Row */}
                <tr className="bg-slate-50 border-t border-slate-200 font-semibold">
                  <td className="py-3 px-4 text-slate-900 flex items-center gap-2">
                    <Store className="w-4 h-4 text-blue-700" />
                    <span>{labels.outlets.allOutletsTotal}</span>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-blue-700">
                    {combinedTotals.dayQty.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                    {combinedTotals.weekQty.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                    {combinedTotals.totalQty.toLocaleString()}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700">
                    {combinedTotals.totalDispatches}
                  </td>
                  <td className="py-3 px-4" />
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Product-wise Outlet Delivery Breakdown */}
      <section className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {selectedOutletFilter === 'ALL'
                ? labels.outlets.allOutletsCombinedView
                : labels.outlets.productBreakdown}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {breakdownScope === 'daily'
                ? `${lang === 'bn' ? 'তারিখ:' : 'Showing date:'} ${selectedDateKey}`
                : lang === 'bn'
                  ? 'সকল তারিখের সম্মিলিত হিসাব'
                  : 'Showing all dates combined'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedOutletFilter}
              onChange={(e) => setSelectedOutletFilter(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="ALL">{labels.outlets.allOutletsTotal}</option>
              {outlets.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>

            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setBreakdownScope('daily')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  breakdownScope === 'daily'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lang === 'bn' ? 'নির্বাচিত দিন' : 'Selected Day'}
              </button>
              <button
                type="button"
                onClick={() => setBreakdownScope('all')}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  breakdownScope === 'all'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lang === 'bn' ? 'সব দিন একসাথে' : 'All Dates'}
              </button>
            </div>
          </div>
        </div>

        {productBreakdown.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">
            {lang === 'bn'
              ? 'এই তারিখে বা আউটলেটে কোনো ডেলিভারি রেকর্ড নেই।'
              : 'No outlet deliveries found for the selected filter.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="py-2.5 pr-4">SKU</th>
                  <th className="py-2.5 px-3">{lang === 'bn' ? 'পণ্য' : 'Product'}</th>
                  <th className="py-2.5 px-3">{lang === 'bn' ? 'ক্যাটাগরি' : 'Category'}</th>
                  <th className="py-2.5 px-3">{lang === 'bn' ? 'আউটলেট' : 'Outlets'}</th>
                  <th className="py-2.5 pl-3 text-right tabular-nums">
                    {lang === 'bn' ? 'ডেলিভারি পরিমাণ' : 'Qty Delivered'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {productBreakdown.map((item) => (
                  <tr key={item.productId} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-4 font-mono text-xs text-slate-600">{item.sku}</td>
                    <td className="py-2.5 px-3 font-medium text-slate-900">{item.productName}</td>
                    <td className="py-2.5 px-3 text-slate-600">{item.categoryName}</td>
                    <td className="py-2.5 px-3 text-xs text-slate-600">
                      {Array.from(item.outletsSet).join(' · ')}
                    </td>
                    <td className="py-2.5 pl-3 text-right font-mono tabular-nums font-semibold text-blue-700">
                      {item.quantity.toLocaleString()} {item.unit}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Add / Edit Outlet Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-slate-900">
                {editingOutlet ? 'Edit Outlet' : labels.actions.addOutlet}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Outlet Name
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={BLUEPRINT_LIMITS.outletNameMax}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Dhanmondi Outlet"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Code</label>
                  <input
                    type="text"
                    required
                    maxLength={BLUEPRINT_LIMITS.outletCodeMax}
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="OUT-DMD"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Location</label>
                <input
                  type="text"
                  maxLength={BLUEPRINT_LIMITS.outletLocationMax}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Satmasjid Road, Dhaka"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Contact Person
                </label>
                <input
                  type="text"
                  maxLength={BLUEPRINT_LIMITS.outletContactMax}
                  value={contactPerson}
                  onChange={(e) => setContactPerson(e.target.value)}
                  placeholder="Store Manager Name"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                />
                <span>Active for Stock Out dispatches</span>
              </label>

              {errorMsg && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 p-2.5 rounded-lg">
                  {errorMsg}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg"
                >
                  {labels.actions.cancel}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                >
                  {busy ? 'Saving...' : labels.actions.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
