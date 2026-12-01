import {
  AlertCircle,
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCircle2,
  Search,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import { t } from '../i18n';
import { recordStockMovement } from '../services/warehouseService';
import {
  BLUEPRINT_LIMITS,
  type AppView,
  type Language,
  type Outlet,
  type Product,
  type StockTransaction,
  type TransactionType,
} from '../types';
import { getTodayDateKey } from '../utils/export';

interface StockEntryViewProps {
  mode: TransactionType;
  lang: Language;
  products: Product[];
  outlets: Outlet[];
  transactions: StockTransaction[];
  user: User;
  allowedEmails: string[];
  preselectedProductId?: string | null;
  onNavigate: (view: AppView) => void;
}

export function StockEntryView({
  mode,
  lang,
  products,
  outlets,
  transactions,
  user,
  allowedEmails,
  preselectedProductId,
  onNavigate,
}: StockEntryViewProps) {
  const labels = t(lang);
  const [productSearch, setProductSearch] = useState('');
  const [selectedProductId, setSelectedProductId] = useState('');
  const [selectedOutletId, setSelectedOutletId] = useState('');
  const [quantity, setQuantity] = useState('1');
  const [dateKey, setDateKey] = useState(getTodayDateKey());
  const [referenceNo, setReferenceNo] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const activeOutlets = useMemo(() => outlets.filter((o) => o.active), [outlets]);

  useEffect(() => {
    if (preselectedProductId && products.some((p) => p.id === preselectedProductId)) {
      setSelectedProductId(preselectedProductId);
    } else if (!selectedProductId && products.length > 0) {
      setSelectedProductId(products[0].id);
    }
  }, [preselectedProductId, products, selectedProductId]);

  useEffect(() => {
    if (mode === 'OUT' && !selectedOutletId && activeOutlets.length > 0) {
      setSelectedOutletId(activeOutlets[0].id);
    }
  }, [mode, activeOutlets, selectedOutletId]);

  const filteredProducts = useMemo(() => {
    const q = productSearch.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q),
    );
  }, [products, productSearch]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) || null,
    [products, selectedProductId],
  );

  const selectedOutlet = useMemo(
    () => outlets.find((o) => o.id === selectedOutletId) || null,
    [outlets, selectedOutletId],
  );

  const numericQty = Number(quantity) || 0;
  const projectedStock = selectedProduct
    ? mode === 'IN'
      ? selectedProduct.currentStock + numericQty
      : selectedProduct.currentStock - numericQty
    : 0;

  const isInsufficient =
    mode === 'OUT' && selectedProduct !== null && numericQty > selectedProduct.currentStock;

  const recentModeTransactions = useMemo(
    () => transactions.filter((tx) => tx.type === mode).slice(0, 15),
    [transactions, mode],
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!selectedProduct) {
      setErrorMsg(lang === 'bn' ? 'একটি পণ্য নির্বাচন করুন।' : 'Please select a product.');
      return;
    }
    if (numericQty <= 0) {
      setErrorMsg(lang === 'bn' ? 'পরিমাণ ০ এর বেশি হতে হবে।' : 'Quantity must be greater than 0.');
      return;
    }
    if (mode === 'OUT' && !selectedOutlet) {
      setErrorMsg(lang === 'bn' ? 'একটি আউটলেট নির্বাচন করুন।' : 'Please select a destination outlet.');
      return;
    }
    if (isInsufficient) {
      setErrorMsg(labels.stock.insufficientStock);
      return;
    }

    setSubmitting(true);
    try {
      await recordStockMovement({
        type: mode,
        productId: selectedProduct.id,
        quantity: numericQty,
        outlet: mode === 'OUT' ? selectedOutlet : null,
        referenceNo,
        note,
        dateKey,
        performedByUid: user.uid,
        performedByName: user.displayName || user.email?.split('@')[0] || 'Staff',
        performedByEmail: user.email || '',
        allowedEmails,
      });

      setSuccessMsg(
        mode === 'IN'
          ? lang === 'bn'
            ? `${selectedProduct.name} — +${numericQty} ${selectedProduct.unit} স্টক ইন সম্পন্ন হয়েছে।`
            : `Stock In recorded: +${numericQty} ${selectedProduct.unit} for ${selectedProduct.name}.`
          : lang === 'bn'
            ? `${selectedOutlet?.name}-এ ${numericQty} ${selectedProduct.unit} ${selectedProduct.name} পাঠানো হয়েছে।`
            : `Dispatched ${numericQty} ${selectedProduct.unit} of ${selectedProduct.name} to ${selectedOutlet?.name}.`,
      );
      setQuantity('1');
      setReferenceNo('');
      setNote('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save entry.');
    } finally {
      setSubmitting(false);
    }
  };

  if (products.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-xl mx-auto">
        <h2 className="text-lg font-semibold text-slate-900 mb-2">
          {lang === 'bn' ? 'প্রথমে পণ্য যোগ করুন' : 'No Products Available Yet'}
        </h2>
        <p className="text-sm text-slate-600 mb-5">
          {lang === 'bn'
            ? 'স্টক ইন বা আউট এন্ট্রি করার আগে ইনভেন্টরিতে কমপক্ষে একটি পণ্য যোগ করুন।'
            : 'Add at least one product under Inventory & Categories before recording Stock In or Stock Out.'}
        </p>
        <button
          type="button"
          onClick={() => onNavigate('inventory')}
          className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap"
        >
          {labels.nav.inventory}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            {mode === 'IN' ? labels.stock.inTitle : labels.stock.outTitle}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {mode === 'IN' ? labels.stock.inSubtitle : labels.stock.outSubtitle}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          <button
            type="button"
            onClick={() => onNavigate('stock-in')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              mode === 'IN' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {labels.nav.stockIn}
          </button>
          <button
            type="button"
            onClick={() => onNavigate('stock-out')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              mode === 'OUT' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {labels.nav.stockOut}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              {lang === 'bn' ? 'পণ্য খুঁজুন (নাম বা SKU)' : 'Quick Search Product / SKU'}
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder={lang === 'bn' ? 'নাম বা কোড লিখুন...' : 'Filter by product name or SKU...'}
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          <div>
            <label htmlFor="stock-product" className="block text-xs font-medium text-slate-700 mb-1.5">
              {labels.stock.selectProduct}
            </label>
            <select
              id="stock-product"
              value={selectedProductId}
              onChange={(e) => setSelectedProductId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {filteredProducts.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.sku} — {p.name} ({p.currentStock} {p.unit})
                </option>
              ))}
            </select>
          </div>

          {mode === 'OUT' && (
            <div>
              <label htmlFor="stock-outlet" className="block text-xs font-medium text-slate-700 mb-1.5">
                {labels.stock.selectOutlet}
              </label>
              {activeOutlets.length === 0 ? (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-800 flex items-center justify-between gap-2">
                  <span>
                    {lang === 'bn'
                      ? 'কোনো সক্রিয় আউটলেট নেই। আগে আউটলেট যোগ করুন।'
                      : 'No active outlets found. Add an outlet first.'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate('outlets')}
                    className="font-semibold underline whitespace-nowrap"
                  >
                    {labels.actions.addOutlet}
                  </button>
                </div>
              ) : (
                <select
                  id="stock-outlet"
                  value={selectedOutletId}
                  onChange={(e) => setSelectedOutletId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {activeOutlets.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name} ({o.code})
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="stock-qty" className="block text-xs font-medium text-slate-700 mb-1.5">
                {labels.stock.quantity} ({selectedProduct?.unit || 'unit'})
              </label>
              <input
                id="stock-qty"
                type="number"
                min={1}
                step="any"
                required
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="stock-date" className="block text-xs font-medium text-slate-700 mb-1.5">
                {labels.stock.date}
              </label>
              <input
                id="stock-date"
                type="date"
                required
                value={dateKey}
                onChange={(e) => setDateKey(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
          </div>

          {selectedProduct && (
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-xs">
              <div>
                <p className="text-slate-500">{labels.stock.currentBalance}</p>
                <p className="font-mono tabular-nums font-semibold text-slate-900 text-sm mt-0.5">
                  {selectedProduct.currentStock} {selectedProduct.unit}
                </p>
              </div>
              <div className="text-right">
                <p className="text-slate-500">{labels.stock.projectedBalance}</p>
                <p
                  className={`font-mono tabular-nums font-semibold text-sm mt-0.5 ${
                    isInsufficient
                      ? 'text-red-700'
                      : projectedStock <= selectedProduct.minStockThreshold
                        ? 'text-amber-700'
                        : 'text-emerald-700'
                  }`}
                >
                  {projectedStock} {selectedProduct.unit}
                </p>
              </div>
            </div>
          )}

          <div>
            <label htmlFor="stock-ref" className="block text-xs font-medium text-slate-700 mb-1.5">
              {labels.stock.reference}
            </label>
            <input
              id="stock-ref"
              type="text"
              maxLength={BLUEPRINT_LIMITS.txRefMax}
              value={referenceNo}
              onChange={(e) => setReferenceNo(e.target.value)}
              placeholder={mode === 'IN' ? 'e.g. PO-2026-104' : 'e.g. CHL-5092'}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label htmlFor="stock-note" className="block text-xs font-medium text-slate-700 mb-1.5">
              {labels.stock.note}
            </label>
            <textarea
              id="stock-note"
              rows={2}
              maxLength={BLUEPRINT_LIMITS.txNoteMax}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={
                mode === 'IN'
                  ? 'Supplier batch or shelf note...'
                  : 'Delivery van, driver, or outlet note...'
              }
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
            />
          </div>

          {errorMsg && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successMsg && (
            <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || isInsufficient || (mode === 'OUT' && activeOutlets.length === 0)}
            className={`w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap ${
              mode === 'IN' ? 'bg-emerald-700 hover:bg-emerald-800' : 'bg-blue-700 hover:bg-blue-800'
            }`}
          >
            {mode === 'IN' ? (
              <ArrowDownToLine className="w-4 h-4" />
            ) : (
              <ArrowUpFromLine className="w-4 h-4" />
            )}
            <span>
              {submitting
                ? lang === 'bn'
                  ? 'সেভ হচ্ছে...'
                  : 'Saving...'
                : mode === 'IN'
                  ? labels.stock.submitIn
                  : labels.stock.submitOut}
            </span>
          </button>
        </form>

        {/* Recent History for this mode */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-base font-semibold text-slate-900 mb-4">
            {mode === 'IN' ? labels.stock.recentIn : labels.stock.recentOut}
          </h2>

          {recentModeTransactions.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">
              {labels.dashboard.noMovements}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                    <th className="py-2.5 pr-3">{lang === 'bn' ? 'তারিখ' : 'Date'}</th>
                    <th className="py-2.5 px-3">{lang === 'bn' ? 'পণ্য' : 'Product'}</th>
                    {mode === 'OUT' && (
                      <th className="py-2.5 px-3">{lang === 'bn' ? 'আউটলেট' : 'Outlet'}</th>
                    )}
                    <th className="py-2.5 px-3 text-right tabular-nums">
                      {lang === 'bn' ? 'পরিমাণ' : 'Qty'}
                    </th>
                    <th className="py-2.5 pl-3 text-right tabular-nums">
                      {lang === 'bn' ? 'নতুন স্টক' : 'New Bal'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {recentModeTransactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-3 font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                        {tx.dateKey}
                      </td>
                      <td className="py-2.5 px-3">
                        <p className="font-medium text-slate-900">{tx.productName}</p>
                        <p className="text-xs text-slate-500">
                          <span className="font-mono">{tx.sku}</span>
                          {tx.referenceNo ? ` · Ref: ${tx.referenceNo}` : ''} · {tx.performedByName}
                        </p>
                      </td>
                      {mode === 'OUT' && (
                        <td className="py-2.5 px-3 text-xs font-medium text-slate-700 whitespace-nowrap">
                          {tx.outletName}
                        </td>
                      )}
                      <td
                        className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                          mode === 'IN' ? 'text-emerald-700' : 'text-blue-700'
                        }`}
                      >
                        {mode === 'IN' ? '+' : '-'}
                        {tx.quantity} {tx.unit}
                      </td>
                      <td className="py-2.5 pl-3 text-right font-mono tabular-nums text-slate-700 whitespace-nowrap">
                        {tx.newStock}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
