import {
  ArrowDownToLine,
  ArrowLeft,
  Database,
  Lock,
  PackagePlus,
  Pencil,
  Search,
  ShoppingCart,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import {
  adjustStockProduct,
  deleteProduct,
  ensureDefaultCategory,
  findOrCreateCategory,
} from '../services/warehouseService';
import {
  BLUEPRINT_LIMITS,
  type Category,
  type Language,
  type Product,
} from '../types';

interface StockNowViewProps {
  lang: Language;
  products: Product[];
  categories: Category[];
  canEditStock: boolean;
  canCreateOrder?: boolean;
  isSuperAdmin: boolean;
  uid: string;
  userEmail: string;
  allowedEmails: string[];
  onBack?: () => void;
  onOpenStockIn: (productId?: string) => void;
  onOpenAddItem: () => void;
  onOpenOutletOrder: () => void;
  onLoadSampleData?: () => Promise<void>;
  onToast: (msg: string) => void;
}

export function StockNowView({
  lang,
  products,
  categories,
  canEditStock,
  canCreateOrder = false,
  isSuperAdmin,
  uid,
  userEmail,
  allowedEmails,
  onBack,
  onOpenStockIn,
  onOpenAddItem,
  onOpenOutletOrder,
  onLoadSampleData,
  onToast,
}: StockNowViewProps) {
  const isMs = lang === 'ms';
  const hasStockEditAccess = isSuperAdmin || canEditStock;

  const [search, setSearch] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState('all');
  const [stockFilter, setStockFilter] = useState<'all' | 'in_stock' | 'out'>('all');
  const [seeding, setSeeding] = useState(false);

  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [editSku, setEditSku] = useState('');
  const [editName, setEditName] = useState('');
  const [editCategoryId, setEditCategoryId] = useState('');
  const [editCustomCategory, setEditCustomCategory] = useState('');
  const [editUnit, setEditUnit] = useState('ctn');
  const [editCurrentStock, setEditCurrentStock] = useState('0');
  const [editBusy, setEditBusy] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, { id: string; name: string; count: number }>();
    for (const c of categories) {
      counts.set(c.id, { id: c.id, name: c.name, count: 0 });
    }
    for (const p of products) {
      const existing = counts.get(p.categoryId);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(p.categoryId, {
          id: p.categoryId,
          name: p.categoryName || 'General',
          count: 1,
        });
      }
    }
    return Array.from(counts.values())
      .filter((c) => c.count > 0)
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [categories, products]);

  const summary = useMemo(() => {
    let inStockCount = 0;
    let outCount = 0;
    let totalUnits = 0;
    for (const p of products) {
      const qty = Number(p.currentStock) || 0;
      totalUnits += qty;
      if (qty > 0) inStockCount += 1;
      else outCount += 1;
    }
    return { inStockCount, outCount, totalUnits };
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategoryId !== 'all' && p.categoryId !== selectedCategoryId) return false;
      const qty = Number(p.currentStock) || 0;
      if (stockFilter === 'in_stock' && qty <= 0) return false;
      if (stockFilter === 'out' && qty > 0) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q)
      );
    });
  }, [products, selectedCategoryId, stockFilter, search]);

  const openEditModal = (product: Product) => {
    if (!hasStockEditAccess) return;
    setEditingProduct(product);
    setEditSku(product.sku);
    setEditName(product.name);
    setEditCategoryId(product.categoryId || categories[0]?.id || '__custom__');
    setEditCustomCategory('');
    setEditUnit(product.unit);
    setEditCurrentStock(String(product.currentStock));
    setEditError(null);
  };

  const handleSaveEdit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingProduct || !hasStockEditAccess) return;
    setEditError(null);
    setEditBusy(true);
    try {
      let cat: Category;
      if (editCategoryId === '__custom__') {
        const customName = editCustomCategory.trim();
        if (!customName) {
          throw new Error(isMs ? 'Masukkan nama kategori.' : 'Enter a category name.');
        }
        cat = await findOrCreateCategory({
          name: customName,
          existingCategories: categories,
          allowedEmails,
          uid,
          userEmail,
        });
      } else {
        const found = categories.find((c) => c.id === editCategoryId);
        cat = found || (await ensureDefaultCategory({ uid, allowedEmails }));
      }

      const nextQty = Math.max(0, Number(editCurrentStock) || 0);
      await adjustStockProduct({
        id: editingProduct.id,
        sku: editSku,
        name: editName,
        category: cat,
        unit: editUnit,
        currentStock: nextQty,
        minStockThreshold: editingProduct.minStockThreshold,
        unitCost: editingProduct.unitCost,
      });

      setEditingProduct(null);
      onToast(
        isMs
          ? `Stok "${editName.trim()}" dikemas kini (${nextQty} ${editUnit.trim()}).`
          : `Updated stock for "${editName.trim()}" (${nextQty} ${editUnit.trim()}).`,
      );
    } catch (err) {
      setEditError(err instanceof Error ? err.message : 'Unable to update stock.');
    } finally {
      setEditBusy(false);
    }
  };

  const handleDelete = async (product: Product) => {
    if (!hasStockEditAccess) return;
    try {
      await deleteProduct(product.id);
      onToast(
        isMs
          ? `"${product.name}" dipadam daripada stok.`
          : `Removed "${product.name}" from stock.`,
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to delete item.');
    }
  };

  const handleSeed = async () => {
    if (!isSuperAdmin || !onLoadSampleData) return;
    setSeeding(true);
    try {
      await onLoadSampleData();
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Overview + Primary Actions */}
      <section className="bg-white border border-slate-200 rounded-xl p-4 sm:px-6 sm:py-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>{isMs ? 'Kembali' : 'Back'}</span>
              </button>
            )}
            <div>
              <div className="flex items-center gap-2">
                <h1 className="font-display text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
                  {isMs ? 'Stok Semasa — Inventori Gudang Langsung' : 'Stock Now — Live Warehouse Inventory'}
                </h1>
              </div>
              <p className="text-xs text-slate-500 mt-0.5 flex flex-wrap items-center gap-x-2">
                <span className="font-mono tabular-nums text-slate-700 font-semibold">
                  {summary.inStockCount}/{products.length} {isMs ? 'ada stok' : 'in stock'}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  {summary.totalUnits.toLocaleString()} {isMs ? 'jumlah unit' : 'total units'}
                </span>
                {!hasStockEditAccess && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 text-slate-500">
                      <Lock className="w-3 h-3" />
                      {isMs ? 'Lihat sahaja' : 'View only'}
                    </span>
                  </>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {hasStockEditAccess && (
              <>
                <button
                  type="button"
                  onClick={() => onOpenStockIn()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[44px] text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <ArrowDownToLine className="w-4 h-4" />
                  <span>{isMs ? 'Stok Masuk' : 'Stock In'}</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenAddItem}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[44px] text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  <PackagePlus className="w-4 h-4" />
                  <span>{isMs ? 'Tambah Item' : 'Add Item'}</span>
                </button>
              </>
            )}

            {(isSuperAdmin || canCreateOrder) && (
              <button
                type="button"
                onClick={onOpenOutletOrder}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 min-h-[44px] text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                <ShoppingCart className="w-4 h-4" />
                <span>{isMs ? 'Pesanan Outlet' : 'Outlet Order'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Search & Stock Availability Filter */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={
                isMs ? 'Cari nama item, SKU, atau kategori...' : 'Search item name, SKU, or category...'
              }
              className="w-full pl-9 pr-3 py-2.5 min-h-[44px] text-sm border border-slate-200 rounded-lg bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="grid grid-cols-3 sm:flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setStockFilter('all')}
              className={`px-3 py-2 min-h-[44px] text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                stockFilter === 'all'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {isMs ? 'Semua' : 'All'} ({products.length})
            </button>
            <button
              type="button"
              onClick={() => setStockFilter('in_stock')}
              className={`px-3 py-2 min-h-[44px] text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                stockFilter === 'in_stock'
                  ? 'bg-emerald-700 text-white border-emerald-700'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {isMs ? 'Ada Stok' : 'In Stock'} ({summary.inStockCount})
            </button>
            <button
              type="button"
              onClick={() => setStockFilter('out')}
              className={`px-3 py-2 min-h-[44px] text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                stockFilter === 'out'
                  ? 'bg-red-700 text-white border-red-700'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {isMs ? 'Habis' : 'Out'} ({summary.outCount})
            </button>
          </div>
        </div>

        {/* Category Filter Tabs */}
        {categoryCounts.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1">
            <button
              type="button"
              onClick={() => setSelectedCategoryId('all')}
              className={`px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg border whitespace-nowrap shrink-0 transition-colors ${
                selectedCategoryId === 'all'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {isMs ? 'Semua Kategori' : 'All Categories'}
            </button>
            {categoryCounts.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setSelectedCategoryId(c.id)}
                className={`px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg border whitespace-nowrap shrink-0 transition-colors ${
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
      </section>

      {/* Stock List */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredProducts.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-3">
            <p className="text-sm text-slate-500">
              {products.length === 0
                ? isMs
                  ? 'Tiada item stok dalam gudang lagi.'
                  : 'No stock items in warehouse yet.'
                : isMs
                  ? 'Tiada item stok sepadan dengan carian atau penapis anda.'
                  : 'No stock items match your search or filter.'}
            </p>
            {hasStockEditAccess && (
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={onOpenAddItem}
                  className="px-4 py-2.5 min-h-[44px] text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                >
                  {isMs ? '+ Tambah Item Stok' : '+ Add Stock Item'}
                </button>
                {isSuperAdmin && products.length === 0 && onLoadSampleData && (
                  <button
                    type="button"
                    onClick={handleSeed}
                    disabled={seeding}
                    className="inline-flex items-center gap-1.5 px-4 py-2.5 min-h-[44px] text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                  >
                    <Database className="w-4 h-4" />
                    <span>{seeding ? '...' : isMs ? 'Muat Data Contoh' : 'Load Sample'}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Mobile Cards (< lg) */}
            <div className="divide-y divide-slate-100 lg:hidden">
              {filteredProducts.map((p) => {
                const qty = Number(p.currentStock) || 0;
                const isLow = qty > 0 && p.minStockThreshold > 0 && qty <= p.minStockThreshold;
                return (
                  <div key={p.id} className="p-4 flex items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-mono text-slate-500 truncate">
                        {p.sku} · <span className="font-sans font-semibold text-slate-600">{p.categoryName}</span>
                      </p>
                      <p className="text-sm font-semibold text-slate-900 leading-snug mt-0.5">
                        {p.name}
                      </p>
                      <div className="mt-1 flex items-center gap-2">
                        <span
                          className={`text-sm font-mono tabular-nums font-bold ${
                            qty <= 0
                              ? 'text-red-600'
                              : isLow
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                          }`}
                        >
                          {qty <= 0
                            ? isMs
                              ? `0 ${p.unit} · Habis Stok`
                              : `0 ${p.unit} · Out of Stock`
                            : `${qty.toLocaleString()} ${p.unit}`}
                        </span>
                      </div>
                    </div>

                    {hasStockEditAccess && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onOpenStockIn(p.id)}
                          aria-label={`Stock in ${p.name}`}
                          className="min-h-[44px] px-3 text-xs font-semibold text-emerald-800 bg-emerald-50 active:bg-emerald-100 rounded-lg"
                        >
                          + In
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(p)}
                          aria-label={`Edit ${p.name}`}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-700 bg-slate-100 active:bg-slate-200 rounded-lg"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Desktop Table (lg+) */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                    <th className="py-3 px-6">SKU</th>
                    <th className="py-3 px-4">{isMs ? 'Nama Item' : 'Item Name'}</th>
                    <th className="py-3 px-4">{isMs ? 'Kategori' : 'Category'}</th>
                    <th className="py-3 px-4 text-right tabular-nums">
                      {isMs ? 'Stok Semasa' : 'Stock Now'}
                    </th>
                    <th className="py-3 px-4">{isMs ? 'Status' : 'Status'}</th>
                    {hasStockEditAccess && (
                      <th className="py-3 px-6 text-right">{isMs ? 'Tindakan' : 'Actions'}</th>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredProducts.map((p) => {
                    const qty = Number(p.currentStock) || 0;
                    const isLow = qty > 0 && p.minStockThreshold > 0 && qty <= p.minStockThreshold;
                    return (
                      <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3.5 px-6 font-mono text-xs text-slate-600 whitespace-nowrap">
                          {p.sku}
                        </td>
                        <td className="py-3.5 px-4 font-semibold text-slate-900">{p.name}</td>
                        <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                          {p.categoryName}
                        </td>
                        <td
                          className={`py-3.5 px-4 text-right font-mono tabular-nums font-bold whitespace-nowrap ${
                            qty <= 0 ? 'text-red-600' : 'text-slate-900'
                          }`}
                        >
                          {qty.toLocaleString()}{' '}
                          <span className="text-xs font-normal text-slate-500">{p.unit}</span>
                        </td>
                        <td className="py-3.5 px-4 text-xs font-semibold whitespace-nowrap">
                          {qty <= 0 ? (
                            <span className="text-red-600">
                              {isMs ? 'Habis Stok' : 'Out of Stock'}
                            </span>
                          ) : isLow ? (
                            <span className="text-amber-700">
                              {isMs ? 'Stok Rendah' : 'Low Stock'}
                            </span>
                          ) : (
                            <span className="text-emerald-700">
                              {isMs ? 'Tersedia' : 'Available'}
                            </span>
                          )}
                        </td>
                        {hasStockEditAccess && (
                          <td className="py-3.5 px-6 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onOpenStockIn(p.id)}
                                className="px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded-md"
                              >
                                {isMs ? '+ Stok Masuk' : '+ Stock In'}
                              </button>
                              <button
                                type="button"
                                onClick={() => openEditModal(p)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                <span>{isMs ? 'Ubah' : 'Edit'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(p)}
                                className="p-1.5 text-slate-400 hover:text-red-600"
                                aria-label={`Delete ${p.name}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Edit Stock Modal */}
      {editingProduct && hasStockEditAccess && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">
                {isMs ? 'Kemaskini Item Stok' : 'Edit Stock Item'}
              </h2>
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="p-1.5 text-slate-400 hover:text-slate-900"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">SKU</label>
                  <input
                    type="text"
                    required
                    maxLength={BLUEPRINT_LIMITS.productSkuMax}
                    value={editSku}
                    onChange={(e) => setEditSku(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {isMs ? 'Kategori' : 'Category'}
                  </label>
                  <select
                    value={editCategoryId}
                    onChange={(e) => setEditCategoryId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                    <option value="__custom__">
                      {isMs ? '+ Taip Kategori Baharu' : '+ Type Category'}
                    </option>
                  </select>
                </div>
              </div>

              {editCategoryId === '__custom__' && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {isMs ? 'Nama Kategori' : 'Category Name'}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={BLUEPRINT_LIMITS.categoryNameMax}
                    value={editCustomCategory}
                    onChange={(e) => setEditCustomCategory(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {isMs ? 'Nama Item' : 'Item Name'}
                </label>
                <input
                  type="text"
                  required
                  maxLength={BLUEPRINT_LIMITS.productNameMax}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {isMs ? 'Kuantiti Stok' : 'Stock Quantity'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    required
                    value={editCurrentStock}
                    onChange={(e) => setEditCurrentStock(e.target.value)}
                    className="w-full px-3 py-2 text-base font-mono tabular-nums font-bold border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {isMs ? 'Unit (ctn/pack)' : 'Unit'}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={BLUEPRINT_LIMITS.productUnitMax}
                    value={editUnit}
                    onChange={(e) => setEditUnit(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              {editError && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 p-2.5 rounded-lg">
                  {editError}
                </p>
              )}

              <div className="flex items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    const target = editingProduct;
                    setEditingProduct(null);
                    handleDelete(target);
                  }}
                  className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{isMs ? 'Padam' : 'Delete'}</span>
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setEditingProduct(null)}
                    className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg"
                  >
                    {isMs ? 'Batal' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    disabled={editBusy}
                    className="px-5 py-2 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-50"
                  >
                    {editBusy
                      ? isMs
                        ? 'Menyimpan...'
                        : 'Saving...'
                      : isMs
                        ? 'Simpan Stok'
                        : 'Save Stock'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
