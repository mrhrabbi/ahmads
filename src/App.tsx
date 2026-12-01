import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { Menu, Plus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { AuthGate } from './components/AuthGate';
import { DashboardView } from './components/DashboardView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { InventoryView } from './components/InventoryView';
import { MobileBottomNav } from './components/MobileBottomNav';
import { OutletsView } from './components/OutletsView';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { ReportsView } from './components/ReportsView';
import { Sidebar } from './components/Sidebar';
import { StockEntryView } from './components/StockEntryView';
import { TeamView } from './components/TeamView';
import { auth, db, handleFirestoreError, OperationType, testConnection } from './firebase';
import { t } from './i18n';
import {
  seedSampleWarehouseData,
  syncUserAndTeamOnSignIn,
} from './services/warehouseService';
import {
  ADMIN_EMAIL,
  type AppView,
  type Category,
  type Language,
  type Outlet,
  type Product,
  type StockTransaction,
  type TeamMember,
  type TeamRole,
} from './types';

function WarehouseApp() {
  const [lang, setLang] = useState<Language>('en');
  const [currentView, setCurrentView] = useState<AppView>('dashboard');
  const [preselectedProductId, setPreselectedProductId] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authorized, setAuthorized] = useState(false);
  const [role, setRole] = useState<TeamRole>('operator');
  const [allowedEmails, setAllowedEmails] = useState<string[]>([ADMIN_EMAIL]);

  const [loadingData, setLoadingData] = useState(true);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [outlets, setOutlets] = useState<Outlet[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [transactions, setTransactions] = useState<StockTransaction[]>([]);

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
        setRole(result.role);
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

    const unsubTeam = onSnapshot(
      makeQuery('teamMembers'),
      (snap) => {
        const items = snap.docs.map((d) => d.data() as TeamMember);
        items.sort((a, b) => a.slotId.localeCompare(b.slotId));
        setTeamMembers(items);
        const slot1 = items.find((m) => m.slotId === 'slot_1');
        if (slot1?.allowedEmails?.length) {
          setAllowedEmails(slot1.allowedEmails);
        }
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'teamMembers'),
    );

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

    return () => {
      unsubTeam();
      unsubCats();
      unsubOutlets();
      unsubProducts();
      unsubTxs();
    };
  }, [authReady, user, authorized]);

  const lowStockCount = useMemo(
    () => products.filter((p) => p.currentStock <= p.minStockThreshold).length,
    [products],
  );

  const handleNavigate = (view: AppView, productId?: string) => {
    setPreselectedProductId(productId || null);
    setCurrentView(view);
  };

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
        Loading workspace...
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

  const labels = t(lang);
  const currentBreadcrumb =
    currentView === 'dashboard'
      ? labels.nav.dashboard
      : currentView === 'stock-in'
        ? labels.nav.stockIn
        : currentView === 'stock-out'
          ? labels.nav.stockOut
          : currentView === 'inventory'
            ? labels.nav.inventory
            : currentView === 'outlets'
              ? labels.nav.outlets
              : currentView === 'reports'
                ? labels.nav.reports
                : labels.nav.team;

  return (
    <div className="min-h-screen bg-slate-50 flex">
      <Sidebar
        currentView={currentView}
        onSelectView={(v) => handleNavigate(v)}
        lang={lang}
        lowStockCount={lowStockCount}
        user={user}
        role={role}
        onSignOut={() => signOut(auth)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on left, clean controls on right */}
        <header className="h-14 lg:h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center -ml-2 text-slate-600 hover:text-slate-900 rounded-lg"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline">Warehouse</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <span className="font-medium text-slate-900 truncate">{currentBreadcrumb}</span>
            </div>
          </div>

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
              onClick={() => handleNavigate(currentView === 'stock-out' ? 'stock-in' : 'stock-out')}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>
                {currentView === 'stock-out' ? labels.nav.stockIn : labels.nav.stockOut}
              </span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 pb-24 lg:p-8 lg:pb-8 max-w-7xl w-full mx-auto">
          {currentView === 'dashboard' && (
            <DashboardView
              lang={lang}
              products={products}
              categories={categories}
              outlets={outlets}
              transactions={transactions}
              onNavigate={handleNavigate}
              onLoadSampleData={handleLoadSampleData}
              loadingData={loadingData}
            />
          )}

          {currentView === 'stock-in' && (
            <StockEntryView
              mode="IN"
              lang={lang}
              products={products}
              outlets={outlets}
              transactions={transactions}
              user={user}
              allowedEmails={allowedEmails}
              preselectedProductId={preselectedProductId}
              onNavigate={handleNavigate}
            />
          )}

          {currentView === 'stock-out' && (
            <StockEntryView
              mode="OUT"
              lang={lang}
              products={products}
              outlets={outlets}
              transactions={transactions}
              user={user}
              allowedEmails={allowedEmails}
              preselectedProductId={preselectedProductId}
              onNavigate={handleNavigate}
            />
          )}

          {currentView === 'inventory' && (
            <InventoryView
              lang={lang}
              products={products}
              categories={categories}
              user={user}
              role={role}
              allowedEmails={allowedEmails}
              onNavigate={handleNavigate}
            />
          )}

          {currentView === 'outlets' && (
            <OutletsView
              lang={lang}
              outlets={outlets}
              transactions={transactions}
              user={user}
              role={role}
              allowedEmails={allowedEmails}
            />
          )}

          {currentView === 'reports' && (
            <ReportsView
              lang={lang}
              products={products}
              categories={categories}
              outlets={outlets}
              transactions={transactions}
            />
          )}

          {currentView === 'team' && (
            <TeamView
              lang={lang}
              teamMembers={teamMembers}
              role={role}
              onAllowedEmailsUpdated={setAllowedEmails}
            />
          )}
        </main>
      </div>
      <MobileBottomNav
        currentView={currentView}
        onSelectView={(v) => handleNavigate(v)}
        lang={lang}
        lowStockCount={lowStockCount}
      />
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
