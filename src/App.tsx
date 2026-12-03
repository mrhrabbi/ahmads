import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { LogOut } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AuthGate } from './components/AuthGate';
import { ErrorBoundary } from './components/ErrorBoundary';
import { MinimalWarehouseView } from './components/MinimalWarehouseView';
import { ProfileModal } from './components/ProfileModal';
import { OfflineIndicator } from './components/PWAInstallButton';
import { UserAvatar } from './components/UserAvatar';
import { auth, db, handleFirestoreError, OperationType, testConnection } from './firebase';
import {
  ensureAhmadsOutlets,
  ensureFrozenCategoryAndItems,
  normalizeAllowedEmails,
  seedSampleWarehouseData,
  syncUserAndTeamOnSignIn,
  upsertUserPresence,
} from './services/warehouseService';
import {
  ADMIN_EMAIL,
  formatDisplayLoginId,
  resolveUserModules,
  type Category,
  type ChatMessage,
  type DeliveryOrder,
  type DeliveryOrderItem,
  type Language,
  type Outlet,
  type OutletDispatchItem,
  type Product,
  type StockTransaction,
  type TeamMember,
  type TeamRole,
  type UserPresence,
  type UserProfile,
} from './types';
import { sanitizePhotoUrl } from './utils/avatar';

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
  const [deliveryOrders, setDeliveryOrders] = useState<DeliveryOrder[]>([]);
  const [deliveryOrderItems, setDeliveryOrderItems] = useState<DeliveryOrderItem[]>([]);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>([]);
  const [userPresenceList, setUserPresenceList] = useState<UserPresence[]>([]);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [ownProfile, setOwnProfile] = useState<UserProfile | null>(null);

  const [activeOutletWork, setActiveOutletWork] = useState<{
    outletId: string;
    outletName: string;
    taskLabel: string;
  } | null>(null);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [logoSrc, setLogoSrc] = useState('https://ahmads.com.my/ahmads-logo-v2.png');
  const seededOutletsRef = useRef(false);
  const seededFrozenRef = useRef(false);

  useEffect(() => {
    testConnection();
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      if (!nextUser) {
        seededOutletsRef.current = false;
        seededFrozenRef.current = false;
        setUser(null);
        setOwnProfile(null);
        setUserPresenceList([]);
        setChatMessages([]);
        setActiveOutletWork(null);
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

    let pendingStreams = 10;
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
          const ta = a.createdAt?.toMillis?.() ?? Date.now();
          const tb = b.createdAt?.toMillis?.() ?? Date.now();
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

    const unsubTeam = onSnapshot(
      makeQuery('teamMembers'),
      (snap) => {
        const items = snap.docs.map((d) => d.data() as TeamMember);
        items.sort((a, b) => a.slotId.localeCompare(b.slotId));
        setTeamMembers(items);
        const slot1 = items.find((m) => m.slotId === 'slot_1');
        if (slot1?.allowedEmails?.length) {
          const liveAllowed = normalizeAllowedEmails(slot1.allowedEmails);
          setAllowedEmails(liveAllowed);
          if (!isAdminUser && !liveAllowed.includes(email)) {
            setAuthorized(false);
          }
        }
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'teamMembers'),
    );

    const unsubDeliveryOrders = onSnapshot(
      makeQuery('deliveryOrders'),
      (snap) => {
        const items = snap.docs.map((d) => d.data() as DeliveryOrder);
        items.sort((a, b) => {
          if (b.dateKey !== a.dateKey) return b.dateKey.localeCompare(a.dateKey);
          const ta = a.createdAt?.toMillis?.() ?? Date.now();
          const tb = b.createdAt?.toMillis?.() ?? Date.now();
          return tb - ta;
        });
        setDeliveryOrders(items);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'deliveryOrders'),
    );

    const unsubDeliveryOrderItems = onSnapshot(
      makeQuery('deliveryOrderItems'),
      (snap) => {
        const items = snap.docs.map((d) => d.data() as DeliveryOrderItem);
        items.sort((a, b) => {
          const catCmp = a.categoryName.localeCompare(b.categoryName);
          if (catCmp !== 0) return catCmp;
          return a.sku.localeCompare(b.sku);
        });
        setDeliveryOrderItems(items);
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'deliveryOrderItems'),
    );

    const unsubPresence = onSnapshot(
      makeQuery('userPresence'),
      (snap) => {
        setUserPresenceList(snap.docs.map((d) => d.data() as UserPresence));
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'userPresence'),
    );

    const unsubChat = onSnapshot(
      isAdminUser
        ? collection(db, 'chatMessages')
        : query(collection(db, 'chatMessages'), where('participants', 'array-contains', email)),
      (snap) => {
        setChatMessages(snap.docs.map((d) => d.data() as ChatMessage));
        markLoaded();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'chatMessages'),
    );

    const unsubOwnProfile = onSnapshot(
      doc(db, 'users', user.uid),
      (snap) => {
        if (snap.exists()) {
          setOwnProfile(snap.data() as UserProfile);
        }
      },
      () => {
        // Non-fatal if user profile doc has not finished creating yet
      },
    );

    return () => {
      unsubCats();
      unsubOutlets();
      unsubProducts();
      unsubTxs();
      unsubDispatchItems();
      unsubTeam();
      unsubDeliveryOrders();
      unsubDeliveryOrderItems();
      unsubPresence();
      unsubChat();
      unsubOwnProfile();
    };
  }, [authReady, user, authorized]);

  const userEmail = (user?.email || '').trim().toLowerCase();
  const isSuperAdmin = userEmail === ADMIN_EMAIL;

  const matchedTeamMember = useMemo(
    () => teamMembers.find((m) => m.email.trim().toLowerCase() === userEmail) || null,
    [teamMembers, userEmail],
  );

  const currentUserRole: TeamRole = isSuperAdmin
    ? 'admin'
    : matchedTeamMember?.role || ownProfile?.role || 'operator';

  const currentDesignation = isSuperAdmin
    ? 'Super Admin'
    : (matchedTeamMember?.designation || ownProfile?.designation || 'Warehouse Staff').trim();

  const canEditStock =
    isSuperAdmin || Boolean(matchedTeamMember?.canEditStock ?? ownProfile?.canEditStock);

  const assignedOutletId = (
    matchedTeamMember?.assignedOutletId ??
    ownProfile?.assignedOutletId ??
    ''
  ).trim();

  const assignedOutletName = (
    matchedTeamMember?.assignedOutletName ??
    ownProfile?.assignedOutletName ??
    ''
  ).trim();

  const assignedModules = useMemo(
    () =>
      resolveUserModules({
        isSuperAdmin,
        assignedModules: matchedTeamMember?.assignedModules ?? ownProfile?.assignedModules,
        designation: currentDesignation,
        assignedOutletId,
      }),
    [isSuperAdmin, matchedTeamMember, ownProfile, currentDesignation, assignedOutletId],
  );

  const currentDisplayName =
    ownProfile?.displayName ||
    matchedTeamMember?.name ||
    user?.displayName ||
    formatDisplayLoginId(userEmail) ||
    'Staff';

  const currentPhotoURL = sanitizePhotoUrl(
    ownProfile?.photoURL || matchedTeamMember?.photoURL || user?.photoURL || '',
  );

  useEffect(() => {
    if (!authReady || !user || !authorized) return;
    const email = (user.email || '').trim().toLowerCase();
    const isAdminUser = email === ADMIN_EMAIL;

    if (isAdminUser && !seededOutletsRef.current) {
      seededOutletsRef.current = true;
      ensureAhmadsOutlets({
        uid: user.uid,
        allowedEmails,
      }).catch(() => {
        seededOutletsRef.current = false;
      });
    }

    if ((isAdminUser || canEditStock) && !seededFrozenRef.current && email) {
      seededFrozenRef.current = true;
      ensureFrozenCategoryAndItems({
        uid: user.uid,
        userEmail: email,
        allowedEmails,
      }).catch(() => {
        seededFrozenRef.current = false;
      });
    }
  }, [authReady, user, authorized, allowedEmails, canEditStock]);

  // Live online/offline + active outlet heartbeat
  useEffect(() => {
    if (!authReady || !user || !authorized || !userEmail) return;

    const sendHeartbeat = (online: boolean) => {
      upsertUserPresence({
        uid: user.uid,
        email: userEmail,
        displayName: currentDisplayName,
        photoURL: currentPhotoURL,
        designation: currentDesignation,
        role: currentUserRole,
        online,
        activeOutletId: online ? activeOutletWork?.outletId || '' : '',
        activeOutletName: online ? activeOutletWork?.outletName || '' : '',
        activeTaskLabel: online ? activeOutletWork?.taskLabel || '' : '',
        allowedEmails,
      });
    };

    sendHeartbeat(true);
    const intervalId = window.setInterval(() => {
      sendHeartbeat(true);
    }, 25_000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        sendHeartbeat(true);
      }
    };
    const handleUnload = () => {
      sendHeartbeat(false);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('beforeunload', handleUnload);
    };
  }, [
    authReady,
    user,
    authorized,
    userEmail,
    currentDisplayName,
    currentPhotoURL,
    currentDesignation,
    currentUserRole,
    activeOutletWork,
    allowedEmails,
  ]);

  const handleSignOut = useCallback(async () => {
    if (user && userEmail) {
      await upsertUserPresence({
        uid: user.uid,
        email: userEmail,
        displayName: currentDisplayName,
        photoURL: currentPhotoURL,
        designation: currentDesignation,
        role: currentUserRole,
        online: false,
        activeOutletId: '',
        activeOutletName: '',
        activeTaskLabel: '',
        allowedEmails,
      });
    }
    await signOut(auth);
  }, [user, userEmail, currentDisplayName, currentPhotoURL, currentDesignation, currentUserRole, allowedEmails]);

  const handleLoadSampleData = async () => {
    if (!user) return;
    await seedSampleWarehouseData({
      uid: user.uid,
      userName: currentDisplayName,
      userEmail,
      allowedEmails,
    });
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-600">
        {lang === 'ms' ? 'Memuatkan gudang...' : 'Loading warehouse...'}
      </div>
    );
  }

  if (!user) {
    return (
      <AuthGate
        lang={lang}
        onToggleLang={() => setLang((l) => (l === 'en' ? 'ms' : 'en'))}
      />
    );
  }

  if (!authorized) {
    return (
      <AuthGate
        lang={lang}
        onToggleLang={() => setLang((l) => (l === 'en' ? 'ms' : 'en'))}
        unauthorizedUser={user}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="no-print h-14 lg:h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto h-full flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0 shrink-0">
            <img
              src={logoSrc}
              alt="Ahmads Warehouse"
              referrerPolicy="no-referrer"
              onError={() => {
                if (logoSrc !== '/ahmads-logo-v2.png') {
                  setLogoSrc('/ahmads-logo-v2.png');
                }
              }}
              className="h-8 sm:h-9 w-auto object-contain shrink-0"
            />
            <span className="font-display text-sm sm:text-base font-bold tracking-tight text-slate-900 border-l border-slate-200 pl-2.5 whitespace-nowrap shrink-0">
              Warehouse
            </span>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setProfileModalOpen(true)}
              title={lang === 'ms' ? 'Kemas Kini Profil & Foto' : 'Update Profile & Photo'}
              className="inline-flex items-center gap-2 px-2 sm:px-2.5 py-1 min-h-[40px] bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <UserAvatar
                name={currentDisplayName}
                photoURL={currentPhotoURL}
                size="xs"
                online
                showStatusDot
              />
              <div className="text-left min-w-0 leading-tight">
                <p className="text-xs font-bold text-slate-900 max-w-[100px] sm:max-w-[150px] truncate">
                  {currentDisplayName}
                </p>
                <p className="text-[10px] font-semibold text-blue-700 max-w-[100px] sm:max-w-[150px] truncate">
                  {currentDesignation}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setLang((l) => (l === 'en' ? 'ms' : 'en'))}
              className="px-2.5 sm:px-3 py-1.5 min-h-[40px] text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {lang === 'en' ? 'BM' : 'EN'}
            </button>

            <button
              type="button"
              onClick={handleSignOut}
              title={user.email ? formatDisplayLoginId(user.email) : 'Sign out'}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 min-h-[40px] text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">
                {lang === 'ms' ? 'Log Keluar' : 'Sign Out'}
              </span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 px-4 pt-4 pb-20 sm:px-6 lg:px-8 lg:py-6 max-w-7xl w-full mx-auto">
        <MinimalWarehouseView
          lang={lang}
          products={products}
          categories={categories}
          outlets={outlets}
          transactions={transactions}
          outletDispatchItems={outletDispatchItems}
          deliveryOrders={deliveryOrders}
          deliveryOrderItems={deliveryOrderItems}
          teamMembers={teamMembers}
          presenceList={userPresenceList}
          chatMessages={chatMessages}
          user={user}
          currentDisplayName={currentDisplayName}
          currentPhotoURL={currentPhotoURL}
          currentDesignation={currentDesignation}
          canEditStock={canEditStock}
          assignedOutletId={assignedOutletId}
          assignedOutletName={assignedOutletName}
          assignedModules={assignedModules}
          isSuperAdmin={isSuperAdmin}
          allowedEmails={allowedEmails}
          loadingData={loadingData}
          onAllowedEmailsUpdated={setAllowedEmails}
          onLoadSampleData={handleLoadSampleData}
          onActiveOutletChange={setActiveOutletWork}
          onOpenProfile={() => setProfileModalOpen(true)}
        />
      </main>

      {profileModalOpen && (
        <ProfileModal
          lang={lang}
          user={user}
          currentName={currentDisplayName}
          currentPhotoURL={currentPhotoURL}
          role={currentUserRole}
          allowedEmails={allowedEmails}
          onClose={() => setProfileModalOpen(false)}
          onSaved={(updated) => {
            setOwnProfile((prev) => ({
              uid: user.uid,
              email: userEmail,
              displayName: updated.displayName,
              photoURL: updated.photoURL,
              role: prev?.role || currentUserRole,
              createdAt: prev?.createdAt,
              updatedAt: prev?.updatedAt,
            }));
            setProfileModalOpen(false);
          }}
        />
      )}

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
