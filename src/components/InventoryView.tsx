import {
  AlertTriangle,
  FolderPlus,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import { t } from '../i18n';
import {
  createCategory,
  createProduct,
  deleteCategory,
  deleteProduct,
  updateCategory,
  updateProduct,
} from '../services/warehouseService';
import {
  BLUEPRINT_LIMITS,
  type AppView,
  type Category,
  type Language,
  type Product,
  type TeamRole,
} from '../types';

interface InventoryViewProps {
  lang: Language;
  products: Product[];
  categories: Category[];
  user: User;
  role: TeamRole;
  allowedEmails: string[];
  onNavigate: (view: AppView, preselectProductId?: string) => void;
}

export function InventoryView({
  lang,
  products,
  categories,
  user,
  role,
  allowedEmails,
  onNavigate,
}: InventoryViewProps) {
  const labels = t(lang);
  const [search, setSearch] = useState('');
  const [selectedCatId, setSelectedCatId] = useState<string>('ALL');
  const [lowStockOnly, setLowStockOnly] = useState(false);

  // Product modal state
  const [productModalOpen, setProductModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [sku, setSku] = useState('');
  const [prodName, setProdName] = useState('');
  const [prodCatId, setProdCatId] = useState('');
  const [unit, setUnit] = useState('pcs');
  const [initialStock, setInitialStock] = useState('0');
  const [minThreshold, setMinThreshold] = useState('10');
  const [unitCost, setUnitCost] = useState('0');
  const [prodBusy, setProdBusy] = useState(false);
  const [prodError, setProdError] = useState<string | null>(null);

  // Category modal state
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [catName, setCatName] = useState('');
  const [catCode, setCatCode] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catBusy, setCatBusy] = useState(false);
  const [catError, setCatError] = useState<string | null>(null);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCatId !== 'ALL' && p.categoryId !== selectedCatId) return false;
      if (lowStockOnly && p.currentStock > p.minStockThreshold) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.categoryName.toLowerCase().includes(q)
      );
    });
  }, [products, search, selectedCatId, lowStockOnly]);

  const openAddProduct = () => {
    setEditingProduct(null);
    setSku('');
    setProdName('');
    setProdCatId(categories[0]?.id || '');
    setUnit('pcs');
    setInitialStock('0');
    setMinThreshold('15');
    setUnitCost('0');
    setProdError(null);
    setProductModalOpen(true);
  };

  const openEditProduct = (p: Product) => {
    setEditingProduct(p);
    setSku(p.sku);
    setProdName(p.name);
    setProdCatId(p.categoryId);
    setUnit(p.unit);
    setInitialStock(String(p.currentStock));
    setMinThreshold(String(p.minStockThreshold));
    setUnitCost(String(p.unitCost));
    setProdError(null);
    setProductModalOpen(true);
  };

  const handleSaveProduct = async (e: FormEvent) => {
    e.preventDefault();
    setProdError(null);
    const cat = categories.find((c) => c.id === prodCatId);
    if (!cat) {
      setProdError(lang === 'bn' ? 'একটি ক্যাটাগরি নির্বাচন করুন।' : 'Please select a category.');
      return;
    }

    setProdBusy(true);
    try {
      if (editingProduct) {
        await updateProduct({
          id: editingProduct.id,
          sku,
          name: prodName,
          category: cat,
          unit,
          minStockThreshold: Number(minThreshold) || 0,
          unitCost: Number(unitCost) || 0,
        });
      } else {
        await createProduct({
          sku,
          name: prodName,
          category: cat,
          unit,
          currentStock: Number(initialStock) || 0,
          minStockThreshold: Number(minThreshold) || 0,
          unitCost: Number(unitCost) || 0,
          allowedEmails,
          uid: user.uid,
        });
      }
      setProductModalOpen(false);
    } catch (err) {
      setProdError(err instanceof Error ? err.message : 'Unable to save product.');
    } finally {
      setProdBusy(false);
    }
  };

  const openCategoryManager = () => {
    setEditingCat(null);
    setCatName('');
    setCatCode('');
    setCatDesc('');
    setCatError(null);
    setCatModalOpen(true);
  };

  const handleSaveCategory = async (e: FormEvent) => {
    e.preventDefault();
    setCatError(null);
    setCatBusy(true);
    try {
      if (editingCat) {
        await updateCategory({
          id: editingCat.id,
          name: catName,
          code: catCode,
          description: catDesc,
        });
      } else {
        await createCategory({
          name: catName,
          code: catCode,
          description: catDesc,
          allowedEmails,
          uid: user.uid,
        });
      }
      setEditingCat(null);
      setCatName('');
      setCatCode('');
      setCatDesc('');
    } catch (err) {
      setCatError(err instanceof Error ? err.message : 'Unable to save category.');
    } finally {
      setCatBusy(false);
    }
  };

  const handleDeleteProduct = async (p: Product) => {
    await deleteProduct(p.id);
  };

  const handleDeleteCategory = async (c: Category) => {
    const inUse = products.some((p) => p.categoryId === c.id);
    if (inUse) {
      setCatError(
        lang === 'bn'
          ? 'এই ক্যাটাগরিতে পণ্য রয়েছে; আগে পণ্যগুলো অন্য ক্যাটাগরিতে সরান।'
          : 'Cannot delete a category that still has products assigned.',
      );
      return;
    }
    await deleteCategory(c.id);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
            {labels.inventory.title}
          </h1>
          <p className="text-sm text-slate-600 mt-1">{labels.inventory.subtitle}</p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={openCategoryManager}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <FolderPlus className="w-4 h-4 text-slate-500" />
            <span>{labels.inventory.manageCategories}</span>
          </button>
          <button
            type="button"
            onClick={openAddProduct}
            disabled={categories.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>{labels.actions.addProduct}</span>
          </button>
        </div>
      </div>

      {categories.length === 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-center justify-between gap-4 text-sm text-amber-900">
          <span>
            {lang === 'bn'
              ? 'পণ্য যোগ করার আগে কমপক্ষে একটি ক্যাটাগরি তৈরি করুন।'
              : 'Create at least one category before adding products.'}
          </span>
          <button
            type="button"
            onClick={openCategoryManager}
            className="px-3 py-1.5 text-xs font-semibold bg-white border border-amber-300 rounded-lg hover:bg-amber-100 whitespace-nowrap shrink-0"
          >
            + {labels.actions.addCategory}
          </button>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          <button
            type="button"
            onClick={() => setSelectedCatId('ALL')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              selectedCatId === 'ALL'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {labels.inventory.allCategories} ({products.length})
          </button>
          {categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelectedCatId(c.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                selectedCatId === c.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setLowStockOnly((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              lowStockOnly
                ? 'bg-amber-50 border-amber-300 text-amber-800'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>{labels.inventory.lowStockOnly}</span>
          </button>

          <div className="relative flex-1 sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={lang === 'bn' ? 'পণ্য বা SKU খুঁজুন...' : 'Search SKU or product...'}
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>
      </div>

      {/* Inventory Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filteredProducts.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500">
            {lang === 'bn' ? 'কোনো পণ্য পাওয়া যায়নি।' : 'No matching products in inventory.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">{labels.inventory.sku}</th>
                  <th className="py-3 px-4">{labels.inventory.productName}</th>
                  <th className="py-3 px-4">{labels.inventory.category}</th>
                  <th className="py-3 px-4 text-right tabular-nums">{labels.inventory.stock}</th>
                  <th className="py-3 px-4 text-right tabular-nums">{labels.inventory.minAlert}</th>
                  <th className="py-3 px-4 text-right tabular-nums">{labels.inventory.unitCost}</th>
                  <th className="py-3 px-4">{labels.inventory.status}</th>
                  <th className="py-3 px-4 text-right">{lang === 'bn' ? 'অ্যাকশন' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredProducts.map((p) => {
                  const isOut = p.currentStock === 0;
                  const isLow = p.currentStock > 0 && p.currentStock <= p.minStockThreshold;
                  return (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                        {p.sku}
                      </td>
                      <td className="py-3 px-4 font-medium text-slate-900">{p.name}</td>
                      <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                        {p.categoryName}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 whitespace-nowrap">
                        {p.currentStock} <span className="text-xs font-normal text-slate-500">{p.unit}</span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        {p.minStockThreshold}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 whitespace-nowrap">
                        ৳{p.unitCost.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap text-xs font-medium">
                        {isOut ? (
                          <span className="text-red-700">{labels.inventory.statusOut}</span>
                        ) : isLow ? (
                          <span className="text-amber-700">{labels.inventory.statusLow}</span>
                        ) : (
                          <span className="text-emerald-700">{labels.inventory.statusOk}</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onNavigate('stock-in', p.id)}
                            className="text-xs font-medium text-emerald-700 hover:underline"
                          >
                            +In
                          </button>
                          <button
                            type="button"
                            onClick={() => onNavigate('stock-out', p.id)}
                            className="text-xs font-medium text-blue-700 hover:underline"
                          >
                            -Out
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditProduct(p)}
                            className="p-1 text-slate-500 hover:text-slate-900"
                            aria-label={`Edit ${p.name}`}
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {role === 'admin' && (
                            <button
                              type="button"
                              onClick={() => handleDeleteProduct(p)}
                              className="p-1 text-slate-400 hover:text-red-600"
                              aria-label={`Delete ${p.name}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Product Modal */}
      {productModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-slate-900">
                {editingProduct
                  ? lang === 'bn'
                    ? 'পণ্য এডিট করুন'
                    : 'Edit Product'
                  : labels.actions.addProduct}
              </h2>
              <button
                type="button"
                onClick={() => setProductModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveProduct} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {labels.inventory.sku}
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={BLUEPRINT_LIMITS.productSkuMax}
                    value={sku}
                    onChange={(e) => setSku(e.target.value.toUpperCase())}
                    placeholder="BEV-WTR-500"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {labels.inventory.category}
                  </label>
                  <select
                    value={prodCatId}
                    onChange={(e) => setProdCatId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {labels.inventory.productName}
                </label>
                <input
                  type="text"
                  required
                  maxLength={BLUEPRINT_LIMITS.productNameMax}
                  value={prodName}
                  onChange={(e) => setProdName(e.target.value)}
                  placeholder="Spring Mineral Water 500ml"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Unit</label>
                  <input
                    type="text"
                    required
                    maxLength={BLUEPRINT_LIMITS.productUnitMax}
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    placeholder="pcs / box"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                {!editingProduct && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Opening Stock
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={initialStock}
                      onChange={(e) => setInitialStock(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {labels.inventory.minAlert}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={minThreshold}
                    onChange={(e) => setMinThreshold(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {labels.inventory.unitCost}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={unitCost}
                    onChange={(e) => setUnitCost(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>

              {prodError && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 p-2.5 rounded-lg">
                  {prodError}
                </p>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setProductModalOpen(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg"
                >
                  {labels.actions.cancel}
                </button>
                <button
                  type="submit"
                  disabled={prodBusy}
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg"
                >
                  {prodBusy ? 'Saving...' : labels.actions.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manage Categories Modal */}
      {catModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-slate-900">
                {labels.inventory.manageCategories}
              </h2>
              <button
                type="button"
                onClick={() => setCatModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCategory} className="space-y-3 pb-5 border-b border-slate-200">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Category Name
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={BLUEPRINT_LIMITS.categoryNameMax}
                    value={catName}
                    onChange={(e) => setCatName(e.target.value)}
                    placeholder="Beverages"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Code</label>
                  <input
                    type="text"
                    required
                    maxLength={BLUEPRINT_LIMITS.categoryCodeMax}
                    value={catCode}
                    onChange={(e) => setCatCode(e.target.value.toUpperCase())}
                    placeholder="BEV"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Description
                </label>
                <input
                  type="text"
                  maxLength={BLUEPRINT_LIMITS.categoryDescMax}
                  value={catDesc}
                  onChange={(e) => setCatDesc(e.target.value)}
                  placeholder="Optional note..."
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              {catError && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 p-2 rounded-lg">
                  {catError}
                </p>
              )}
              <div className="flex justify-end gap-2">
                {editingCat && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingCat(null);
                      setCatName('');
                      setCatCode('');
                      setCatDesc('');
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg"
                  >
                    {labels.actions.cancel}
                  </button>
                )}
                <button
                  type="submit"
                  disabled={catBusy}
                  className="px-4 py-1.5 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                >
                  {editingCat ? labels.actions.save : labels.actions.addCategory}
                </button>
              </div>
            </form>

            <div className="pt-4 divide-y divide-slate-100">
              {categories.map((c) => (
                <div key={c.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-medium text-slate-900">
                      {c.name} <span className="font-mono text-xs text-slate-500">({c.code})</span>
                    </p>
                    {c.description && <p className="text-xs text-slate-500">{c.description}</p>}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingCat(c);
                        setCatName(c.name);
                        setCatCode(c.code);
                        setCatDesc(c.description);
                      }}
                      className="p-1 text-slate-500 hover:text-slate-900"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    {role === 'admin' && (
                      <button
                        type="button"
                        onClick={() => handleDeleteCategory(c)}
                        className="p-1 text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
