import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { LogOut } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AuthGate } from './components/AuthGate';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MinimalWarehouseView } from './components/MinimalWarehouseView';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { auth, db, handleFirestoreError, OperationType, testConnection } from './firebase';
import {
  seedSampleWarehouseData,
  syncUserAndTeamOnSignIn,
} from './services/warehouseService';
import {
  ADMIN_EMAIL,
  type Category,
  type Language,
  type Outlet,
  type OutletDispatchItem,
  type Product,
  type StockTransaction,
} from './types';

function WarehouseApp() {
  const [lang, setLang] = useState<Language>('en');

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authorized, setAuthorized] = useState(false);
  const [allowedEmails, setAllowedEmails] = useState<string[]>([ADMIN_EMAIL]);

  const [loadingData, setLoadingData] = useState(true);
  const [categories, setCategories] = useState<Category[]>([]);
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [transactions, setTransactions] = useState<StockTransaction[]>([]);
  const [outletDispatchItems, setOutletDispatchItems] = useState<OutletDispatchItem[]>([]);

  useEffect(() => {
    testConnection();
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      if (!nextUser) {
        setUser(null);
        setAuthorized(false);
        setAuthReady(true);
        setLoadingData(false);
        return;
      }

      setUser(nextUser);
      try {
        const result = await syncUserAndTeamOnSignIn(nextUser);
        setAuthorized(result.authorized);
        setAllowedEmails(result.allowedEmails);
      } catch {
        setAuthorized(false);
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!authReady || !user || !authorized) {
      return;
    }

    setLoadingData(true);
    const email = (user.email || '').trim().toLowerCase();
    const isAdminUser = email === ADMIN_EMAIL;

    const makeQuery = (colName: string) =>
      isAdminUser
        ? collection(db, colName)
        : query(collection(db, colName), where('allowedEmails', 'array-contains', email));

    let pendingStreams = 5;
    const markLoaded = () => {
      pendingStreams = Math.max(0, pendingStreams - 1);
      if (pendingStreams === 0) setLoadingData(false);
    };

    const unsubCats = onSnapshot(
      makeQuery('categories'),
      (snap) => {
        const items = snap.docs.map((d) => d.data() as Category);
        items.sort((a, b) => a.name.localeCompare(b.name));
        setCategories(items);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'categories'),
    );

    const unsubOutlets = onSnapshot(
      makeQuery('outlets'),
      (snap) => {
        const items = snap.docs.map((d) => d.data() as Outlet);
        items.sort((a, b) => a.name.localeCompare(b.name));
        setOutlets(items);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'outlets'),
    );

    const unsubProducts = onSnapshot(
      makeQuery('products'),
      (snap) => {
        const items = snap.docs.map((d) => d.data() as Product);
        items.sort((a, b) => a.name.localeCompare(b.name));
        setProducts(items);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'products'),
    );

    const unsubTxs = onSnapshot(
      makeQuery('transactions'),
      (snap) => {
        const items = snap.docs.map((d) => d.data() as StockTransaction);
        items.sort((a, b) => {
          if (b.dateKey !== a.dateKey) return b.dateKey.localeCompare(a.dateKey);
          const ta = a.createdAt?.toMillis?.() ?? 0;
          const tb = b.createdAt?.toMillis?.() ?? 0;
          return tb - ta;
        });
        setTransactions(items);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'transactions'),
    );

    const unsubDispatchItems = onSnapshot(
      makeQuery('outletDispatchItems'),
      (snap) => {
        const items = snap.docs.map((d) => d.data() as OutletDispatchItem);
        items.sort((a, b) => a.productName.localeCompare(b.productName));
        setOutletDispatchItems(items);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'outletDispatchItems'),
    );

    return () => {
      unsubCats();
      unsubOutlets();
      unsubProducts();
      unsubTxs();
      unsubDispatchItems();
    };
  }, [authReady, user, authorized]);

  const handleLoadSampleData = async () => {
    if (!user) return;
    await seedSampleWarehouseData({
      uid: user.uid,
      userName: user.displayName || user.email?.split('@')[0] || 'Admin',
      userEmail: (user.email || '').toLowerCase(),
      allowedEmails,
    });
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-600">
        {lang === 'bn' ? 'লোড হচ্ছে...' : 'Loading warehouse...'}
      </div>
    );
  }

  if (!user) {
    return (
      <AuthGate
        lang={lang}
        onToggleLang={() => setLang((l) => (l === 'en' ? 'bn' : 'en'))}
      />
    );
  }

  if (!authorized) {
    return (
      <AuthGate
        lang={lang}
        onToggleLang={() => setLang((l) => (l === 'en' ? 'bn' : 'en'))}
        unauthorizedUser={user}
      />
    );
  }

  const isSuperAdmin = (user.email || '').trim().toLowerCase() === ADMIN_EMAIL;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="h-14 lg:h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto h-full flex items-center justify-between gap-4">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Ahmads Warehouse
          </span>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <PWAInstallButton lang={lang} />
            <button
              type="button"
              onClick={() => setLang((l) => (l === 'en' ? 'bn' : 'en'))}
              className="px-3 py-1.5 min-h-[36px] text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {lang === 'en' ? 'বাংলা' : 'EN'}
            </button>
            <button
              type="button"
              onClick={() => signOut(auth)}
              title={user.email || 'Sign out'}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {lang === 'bn' ? 'সাইন আউট' : 'Sign Out'}
              </span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 px-4 pt-5 pb-20 sm:px-6 lg:px-8 lg:py-8 max-w-7xl w-full mx-auto">
        <MinimalWarehouseView
          lang={lang}
          products={products}
          categories={categories}
          outlets={outlets}
          transactions={transactions}
          outletDispatchItems={outletDispatchItems}
          user={user}
          isSuperAdmin={isSuperAdmin}
          allowedEmails={allowedEmails}
          loadingData={loadingData}
          onLoadSampleData={handleLoadSampleData}
        />
      </main>

      <OfflineIndicator lang={lang} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WarehouseApp />
    </ErrorBoundary>
  );
}
