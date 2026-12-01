import type { Product, StockTransaction } from '../types';

export function getTodayDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getLastNDatesKeys(days: number): string[] {
  const keys: string[] = [];
  const today = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    keys.push(`${y}-${m}-${day}`);
  }
  return keys;
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function downloadCsvFile(filename: string, headers: string[], rows: (string | number)[][]) {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  // UTF-8 BOM ensures Excel opens Bengali and English characters cleanly
  const csvContent = '\uFEFF' + lines.join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function exportTransactionsCsv(transactions: StockTransaction[], filenamePrefix = 'stock-ledger') {
  const headers = [
    'Date',
    'Type',
    'SKU',
    'Product Name',
    'Category',
    'Quantity',
    'Unit',
    'Previous Stock',
    'New Stock',
    'Outlet',
    'Reference No',
    'Note',
    'Recorded By',
  ];
  const rows = transactions.map((tx) => [
    tx.dateKey,
    tx.type === 'IN' ? 'Stock In' : 'Stock Out',
    tx.sku,
    tx.productName,
    tx.categoryName,
    tx.quantity,
    tx.unit,
    tx.previousStock,
    tx.newStock,
    tx.outletName || 'Main Warehouse',
    tx.referenceNo || '',
    tx.note || '',
    tx.performedByName,
  ]);
  downloadCsvFile(`${filenamePrefix}-${getTodayDateKey()}.csv`, headers, rows);
}

export function exportInventoryCsv(products: Product[], filenamePrefix = 'warehouse-inventory') {
  const headers = [
    'SKU',
    'Product Name',
    'Category',
    'Current Stock',
    'Unit',
    'Min Alert Threshold',
    'Status',
    'Unit Cost',
    'Stock Value',
  ];
  const rows = products.map((p) => {
    const status =
      p.currentStock === 0
        ? 'Out of Stock'
        : p.currentStock <= p.minStockThreshold
          ? 'Low Stock'
          : 'In Stock';
    return [
      p.sku,
      p.name,
      p.categoryName,
      p.currentStock,
      p.unit,
      p.minStockThreshold,
      status,
      p.unitCost,
      Number((p.currentStock * p.unitCost).toFixed(2)),
    ];
  });
  downloadCsvFile(`${filenamePrefix}-${getTodayDateKey()}.csv`, headers, rows);
}
