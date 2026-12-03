import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  CalendarDays,
  ChevronRight,
  FileDown,
  ImageDown,
  MessageSquare,
  Store,
  Truck,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  ADMIN_EMAIL,
  formatDisplayLoginId,
  isPresenceOnline,
  type DeliveryOrder,
  type DeliveryOrderItem,
  type Language,
  type StockTransaction,
  type TeamMember,
  type TeamRole,
  type UserPresence,
} from '../types';
import { sanitizePhotoUrl } from '../utils/avatar';
import { downloadOrderAsImage, downloadOrderAsPdf } from '../utils/orderExport';
import { UserAvatar } from './UserAvatar';

interface TeamMemberDirectoryEntry {
  key: string;
  uid: string;
  email: string;
  loginId: string;
  name: string;
  photoURL: string;
  designation: string;
  role: TeamRole;
  online: boolean;
  activeOutletId: string;
  activeOutletName: string;
  activeTaskLabel: string;
  lastSeenMs: number | null;
}

interface TeamPresenceViewProps {
  lang: Language;
  currentUser: User;
  teamMembers: TeamMember[];
  presenceList: UserPresence[];
  deliveryOrders: DeliveryOrder[];
  deliveryOrderItems: DeliveryOrderItem[];
  transactions: StockTransaction[];
  onBack: () => void;
  onOpenChatWithUser: (targetEmail: string, targetName: string) => void;
  onOpenOrderAction?: (order: DeliveryOrder) => void;
}

export function TeamPresenceView({
  lang,
  currentUser,
  teamMembers,
  presenceList,
  deliveryOrders,
  deliveryOrderItems,
  transactions,
  onBack,
  onOpenChatWithUser,
}: TeamPresenceViewProps) {
  const isBn = lang === 'bn';
  const [selectedEmail, setSelectedEmail] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [busyExportId, setBusyExportId] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowTick(Date.now());
    }, 15_000);
    return () => window.clearInterval(timer);
  }, []);

  const presenceByEmail = useMemo(() => {
    const map = new Map<string, UserPresence>();
    for (const p of presenceList) {
      const em = p.email.trim().toLowerCase();
      if (!em) continue;
      const existing = map.get(em);
      const nextTs = p.lastSeenAt?.toMillis?.() ?? 0;
      const prevTs = existing?.lastSeenAt?.toMillis?.() ?? 0;
      if (!existing || nextTs >= prevTs) {
        map.set(em, p);
      }
    }
    return map;
  }, [presenceList]);

  const directory = useMemo<TeamMemberDirectoryEntry[]>(() => {
    const map = new Map<string, TeamMemberDirectoryEntry>();

    for (const m of teamMembers) {
      if (!m.active) continue;
      const em = m.email.trim().toLowerCase();
      const pres = presenceByEmail.get(em);
      const isOnline = isPresenceOnline(pres, nowTick);
      const photoURL = sanitizePhotoUrl(pres?.photoURL || m.photoURL || '');
      map.set(em, {
        key: em,
        uid: pres?.uid || m.uid || '',
        email: em,
        loginId: formatDisplayLoginId(em),
        name: pres?.displayName || m.name || formatDisplayLoginId(em),
        photoURL,
        designation:
          pres?.designation || m.designation || (m.slotId === 'slot_1' ? 'Super Admin' : 'Staff'),
        role: m.role,
        online: isOnline,
        activeOutletId: isOnline ? pres?.activeOutletId || '' : '',
        activeOutletName: isOnline ? pres?.activeOutletName || '' : '',
        activeTaskLabel: isOnline ? pres?.activeTaskLabel || '' : '',
        lastSeenMs: pres?.lastSeenAt?.toMillis?.() ?? null,
      });
    }

    for (const p of presenceList) {
      const em = p.email.trim().toLowerCase();
      if (!em || map.has(em)) continue;
      const isOnline = isPresenceOnline(p, nowTick);
      map.set(em, {
        key: em,
        uid: p.uid,
        email: em,
        loginId: formatDisplayLoginId(em),
        name: p.displayName || formatDisplayLoginId(em),
        photoURL: sanitizePhotoUrl(p.photoURL || ''),
        designation: p.designation || (em === ADMIN_EMAIL ? 'Super Admin' : 'Staff'),
        role: em === ADMIN_EMAIL ? 'admin' : p.role,
        online: isOnline,
        activeOutletId: isOnline ? p.activeOutletId || '' : '',
        activeOutletName: isOnline ? p.activeOutletName || '' : '',
        activeTaskLabel: isOnline ? p.activeTaskLabel || '' : '',
        lastSeenMs: p.lastSeenAt?.toMillis?.() ?? null,
      });
    }

    const myEmail = (currentUser.email || '').trim().toLowerCase();
    if (myEmail && !map.has(myEmail)) {
      const pres = presenceByEmail.get(myEmail);
      map.set(myEmail, {
        key: myEmail,
        uid: currentUser.uid,
        email: myEmail,
        loginId: formatDisplayLoginId(myEmail),
        name: pres?.displayName || currentUser.displayName || formatDisplayLoginId(myEmail),
        photoURL: sanitizePhotoUrl(pres?.photoURL || currentUser.photoURL || ''),
        designation: pres?.designation || (myEmail === ADMIN_EMAIL ? 'Super Admin' : 'Staff'),
        role: myEmail === ADMIN_EMAIL ? 'admin' : 'operator',
        online: true,
        activeOutletId: pres?.activeOutletId || '',
        activeOutletName: pres?.activeOutletName || '',
        activeTaskLabel: pres?.activeTaskLabel || '',
        lastSeenMs: nowTick,
      });
    }

    return Array.from(map.values()).sort((a, b) => {
      if (a.online !== b.online) return a.online ? -1 : 1;
      if (a.activeOutletName && !b.activeOutletName) return -1;
      if (!a.activeOutletName && b.activeOutletName) return 1;
      return a.name.localeCompare(b.name);
    });
  }, [teamMembers, presenceList, presenceByEmail, currentUser, nowTick]);

  const onlineCount = useMemo(() => directory.filter((u) => u.online).length, [directory]);
  const selectedUser = useMemo(
    () => directory.find((u) => u.email === selectedEmail) || null,
    [directory, selectedEmail],
  );

  const orderItemsByOrderId = useMemo(() => {
    const map = new Map<string, DeliveryOrderItem[]>();
    for (const item of deliveryOrderItems) {
      const arr = map.get(item.orderId) || [];
      arr.push(item);
      map.set(item.orderId, arr);
    }
    return map;
  }, [deliveryOrderItems]);

  // Date-wise outlets worked on by selectedUser (combining deliveryOrders & legacy OUT transactions)
  const dateWiseOutletActivity = useMemo(() => {
    if (!selectedUser) return [];
    const targetEmail = selectedUser.email.toLowerCase();
    const targetUid = selectedUser.uid;

    const matchesUser = (email?: string, uid?: string) => {
      const em = (email || '').trim().toLowerCase();
      if (em && em === targetEmail) return true;
      if (targetUid && uid && uid === targetUid) return true;
      return false;
    };

    type OutletBucket = {
      outletId: string;
      outletName: string;
      orders: Array<{ order: DeliveryOrder; roles: string[]; items: DeliveryOrderItem[] }>;
      legacyTxs: StockTransaction[];
      totalUnits: number;
    };

    const dateMap = new Map<string, Map<string, OutletBucket>>();

    const ensureBucket = (dateKey: string, outletId: string, outletName: string): OutletBucket => {
      let outletsInDate = dateMap.get(dateKey);
      if (!outletsInDate) {
        outletsInDate = new Map<string, OutletBucket>();
        dateMap.set(dateKey, outletsInDate);
      }
      const key = outletId || outletName || 'general';
      let bucket = outletsInDate.get(key);
      if (!bucket) {
        bucket = {
          outletId: key,
          outletName: outletName || 'Outlet',
          orders: [],
          legacyTxs: [],
          totalUnits: 0,
        };
        outletsInDate.set(key, bucket);
      }
      return bucket;
    };

    const coveredOrderNos = new Set<string>();

    for (const order of deliveryOrders) {
      const roles: string[] = [];
      if (matchesUser(order.assignedEmail, order.assignedUid)) {
        roles.push(isBn ? 'অ্যাসাইনড' : 'Assigned');
      }
      if (matchesUser(order.createdByEmail, order.createdByUid)) {
        roles.push(isBn ? 'তৈরি' : 'Created');
      }
      if (
        matchesUser(order.updatedByEmail, order.updatedByUid) &&
        !matchesUser(order.createdByEmail, order.createdByUid)
      ) {
        roles.push(isBn ? 'আপডেট' : 'Updated');
      }
      if (roles.length === 0) continue;

      coveredOrderNos.add(order.orderNo);
      const bucket = ensureBucket(order.dateKey, order.outletId, order.outletName);
      const items = orderItemsByOrderId.get(order.id) || [];
      bucket.orders.push({ order, roles, items });
      bucket.totalUnits += Number(order.totalQty) || 0;
    }

    for (const tx of transactions) {
      if (tx.type !== 'OUT' || !tx.outletName) continue;
      if (tx.referenceNo && coveredOrderNos.has(tx.referenceNo)) continue;
      if (!matchesUser(tx.performedByEmail, tx.performedByUid)) continue;

      const bucket = ensureBucket(tx.dateKey, tx.outletId, tx.outletName);
      bucket.legacyTxs.push(tx);
      bucket.totalUnits += Number(tx.quantity) || 0;
    }

    return Array.from(dateMap.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([dateKey, outletsInDate]) => ({
        dateKey,
        outlets: Array.from(outletsInDate.values()).sort((a, b) =>
          a.outletName.localeCompare(b.outletName),
        ),
      }));
  }, [selectedUser, deliveryOrders, orderItemsByOrderId, transactions, isBn]);

  const myEmail = (currentUser.email || '').trim().toLowerCase();

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header Bar */}
      <section className="bg-white border border-slate-200 rounded-xl px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={selectedUser ? () => setSelectedEmail(null) : onBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>
              {selectedUser
                ? isBn
                  ? 'সব ইউজার'
                  : 'All Users'
                : isBn
                  ? 'হোম পেজ'
                  : 'Outlets'}
            </span>
          </button>
          <div>
            <h1 className="text-base sm:text-lg font-semibold text-slate-900">
              {selectedUser
                ? `${selectedUser.name} — ${isBn ? 'তারিখ অনুযায়ী আউটলেট কাজ' : 'Date-Wise Outlets'}`
                : isBn
                  ? `লাইভ টিম ও অনলাইন অবস্থা (${onlineCount}/${directory.length} অনলাইন)`
                  : `Live Team & Active Outlets (${onlineCount}/${directory.length} Online)`}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {selectedUser
                ? `${selectedUser.loginId} · ${selectedUser.online ? (isBn ? 'এখন অনলাইন' : 'Currently Online') : isBn ? 'অফলাইন' : 'Offline'}`
                : isBn
                  ? 'কে অনলাইন/অফলাইন ও কোন আউটলেটে কাজ করছে তা রিয়েল-টাইমে দেখুন। ইউজার আইডিতে ক্লিক করলে তারিখ অনুযায়ী আউটলেট হিস্ট্রি দেখা যাবে।'
                  : 'See who is online/offline and which outlet they are working on in real time. Click any user to view date-wise outlets worked on.'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() =>
            onOpenChatWithUser(
              selectedUser && selectedUser.email !== myEmail ? selectedUser.email : 'all',
              selectedUser && selectedUser.email !== myEmail
                ? selectedUser.name
                : isBn
                  ? 'সব টিম'
                  : 'All Team',
            )
          }
          className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[38px] text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg whitespace-nowrap shrink-0"
        >
          <MessageSquare className="w-4 h-4" />
          <span>
            {selectedUser && selectedUser.email !== myEmail
              ? isBn
                ? `${selectedUser.name}-কে মেসেজ`
                : `Message ${selectedUser.name}`
              : isBn
                ? 'টিম লাইভ মেসেজ'
                : 'Open Live Chat'}
          </span>
        </button>
      </section>

      {/* Selected User Detail View: Date-Wise Outlets Worked On */}
      {selectedUser ? (
        <section className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4 min-w-0">
              <UserAvatar
                name={selectedUser.name}
                photoURL={selectedUser.photoURL}
                size="lg"
                online={selectedUser.online}
                showStatusDot
              />
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-lg font-bold text-slate-900">{selectedUser.name}</h2>
                  <span
                    className={`text-xs font-semibold ${
                      selectedUser.online ? 'text-emerald-700' : 'text-slate-500'
                    }`}
                  >
                    · {selectedUser.online ? (isBn ? 'অনলাইন' : 'Online') : isBn ? 'অফলাইন' : 'Offline'}
                  </span>
                </div>
                <p className="text-xs font-mono text-slate-500">
                  ID: {selectedUser.loginId} · {selectedUser.designation}
                </p>
                {selectedUser.online && selectedUser.activeOutletName && (
                  <p className="text-xs font-semibold text-blue-700 flex items-center gap-1.5">
                    <Truck className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {isBn
                        ? `এখন কাজ করছে: ${selectedUser.activeOutletName}`
                        : `Working on: ${selectedUser.activeOutletName}`}
                      {selectedUser.activeTaskLabel ? ` (${selectedUser.activeTaskLabel})` : ''}
                    </span>
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-3 text-xs text-slate-600 shrink-0">
              <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2 text-center">
                <p className="text-base font-bold font-mono tabular-nums text-slate-900">
                  {dateWiseOutletActivity.length}
                </p>
                <p className="text-[11px] text-slate-500">{isBn ? 'মোট দিন' : 'Active Days'}</p>
              </div>
              <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2 text-center">
                <p className="text-base font-bold font-mono tabular-nums text-blue-700">
                  {dateWiseOutletActivity.reduce((s, d) => s + d.outlets.length, 0)}
                </p>
                <p className="text-[11px] text-slate-500">
                  {isBn ? 'আউটলেট ভিজিট' : 'Outlet Entries'}
                </p>
              </div>
            </div>
          </div>

          {dateWiseOutletActivity.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl py-12 px-4 text-center text-sm text-slate-500">
              {isBn
                ? `${selectedUser.name} এখনো কোনো আউটলেট ডেলিভারির কাজ করেননি।`
                : `No outlet delivery work recorded yet for ${selectedUser.name}.`}
            </div>
          ) : (
            <div className="space-y-4">
              {dateWiseOutletActivity.map((day) => (
                <section
                  key={day.dateKey}
                  className="bg-white border border-slate-200 rounded-xl overflow-hidden"
                >
                  <div className="px-4 sm:px-6 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <CalendarDays className="w-4 h-4 text-slate-600" />
                      <h3 className="text-sm font-bold font-mono text-slate-900">{day.dateKey}</h3>
                    </div>
                    <span className="text-xs font-medium text-slate-600">
                      {day.outlets.length} {isBn ? 'টি আউটলেট' : 'outlets'}
                    </span>
                  </div>

                  <div className="divide-y divide-slate-200">
                    {day.outlets.map((bucket) => (
                      <div key={bucket.outletId} className="p-4 sm:px-6 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Store className="w-4 h-4 text-blue-700 shrink-0" />
                            <h4 className="text-sm font-bold text-slate-900">{bucket.outletName}</h4>
                          </div>
                          <span className="text-xs font-mono tabular-nums font-bold text-blue-700">
                            {bucket.totalUnits.toLocaleString()} {isBn ? 'মোট ইউনিট' : 'units'}
                          </span>
                        </div>

                        {bucket.orders.map(({ order, roles, items }) => (
                          <div
                            key={order.id}
                            className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span className="font-mono font-semibold text-blue-700">
                                  {order.orderNo}
                                </span>
                                <span className="text-slate-500">· {roles.join(' / ')}</span>
                                <span className="font-mono tabular-nums text-slate-700">
                                  · {items.length} {isBn ? 'টি আইটেম' : 'items'} · {order.totalQty}{' '}
                                  {isBn ? 'মোট' : 'qty'}
                                </span>
                              </div>

                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={busyExportId === order.id}
                                  onClick={async () => {
                                    setBusyExportId(order.id);
                                    try {
                                      await downloadOrderAsImage(order, items, lang);
                                    } finally {
                                      setBusyExportId(null);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
                                >
                                  <ImageDown className="w-3 h-3" />
                                  <span>PNG</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={busyExportId === order.id}
                                  onClick={async () => {
                                    setBusyExportId(order.id);
                                    try {
                                      await downloadOrderAsPdf(order, items, lang);
                                    } finally {
                                      setBusyExportId(null);
                                    }
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-md"
                                >
                                  <FileDown className="w-3 h-3" />
                                  <span>PDF</span>
                                </button>
                              </div>
                            </div>

                            {items.length > 0 && (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1 border-t border-slate-200">
                                {items.map((it) => (
                                  <div
                                    key={it.id}
                                    className="flex items-center justify-between gap-2 text-xs bg-white px-2.5 py-1.5 rounded border border-slate-100"
                                  >
                                    <span className="text-slate-700 truncate">
                                      <span className="font-mono text-[11px] text-slate-400 mr-1.5">
                                        {it.sku}
                                      </span>
                                      {it.productName}
                                    </span>
                                    <span className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                                      {it.quantity} {it.unit}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        ))}

                        {bucket.legacyTxs.length > 0 && (
                          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1.5">
                            {bucket.legacyTxs.map((tx) => (
                              <div
                                key={tx.id}
                                className="flex items-center justify-between gap-2 text-xs"
                              >
                                <span className="text-slate-700 truncate">
                                  <span className="font-mono text-[11px] text-slate-400 mr-1.5">
                                    {tx.sku}
                                  </span>
                                  {tx.productName}
                                </span>
                                <span className="font-mono tabular-nums font-semibold text-slate-900 shrink-0">
                                  {tx.quantity} {tx.unit}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </section>
      ) : (
        /* Live Team Roster Grid */
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {directory.length === 0 ? (
            <div className="py-12 px-4 text-center text-sm text-slate-500">
              {isBn ? 'কোনো ইউজার পাওয়া যায়নি।' : 'No team users found yet.'}
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {directory.map((member) => {
                const isSelf = member.email === myEmail;
                return (
                  <div
                    key={member.key}
                    className="p-4 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => setSelectedEmail(member.email)}
                      className="flex items-center gap-3.5 text-left min-w-0 flex-1 group"
                    >
                      <UserAvatar
                        name={member.name}
                        photoURL={member.photoURL}
                        size="md"
                        online={member.online}
                        showStatusDot
                      />

                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-slate-900 group-hover:text-blue-700 truncate">
                            {member.name}
                          </span>
                          {isSelf && (
                            <span className="text-[11px] font-semibold text-slate-500">
                              ({isBn ? 'আপনি' : 'You'})
                            </span>
                          )}
                          <span
                            className={`text-xs font-semibold ${
                              member.online ? 'text-emerald-700' : 'text-slate-400'
                            }`}
                          >
                            · {member.online ? (isBn ? 'অনলাইন' : 'Online') : isBn ? 'অফলাইন' : 'Offline'}
                          </span>
                        </div>

                        <p className="text-xs font-mono text-slate-500 truncate">
                          ID: {member.loginId} · <span className="font-sans font-semibold text-blue-700">{member.designation}</span>
                        </p>

                        {member.online ? (
                          member.activeOutletName ? (
                            <p className="text-xs font-semibold text-blue-700 flex items-center gap-1.5 pt-0.5">
                              <Truck className="w-3.5 h-3.5 shrink-0" />
                              <span className="truncate">
                                {isBn
                                  ? `কাজ করছে: ${member.activeOutletName}`
                                  : `Working on: ${member.activeOutletName}`}
                                {member.activeTaskLabel ? ` · ${member.activeTaskLabel}` : ''}
                              </span>
                            </p>
                          ) : (
                            <p className="text-xs text-emerald-700 pt-0.5">
                              {isBn ? 'অনলাইন · ওয়্যারহাউসে আছেন' : 'Online · Active in Warehouse'}
                            </p>
                          )
                        ) : (
                          <p className="text-xs text-slate-400 pt-0.5">
                            {member.lastSeenMs
                              ? `${isBn ? 'সর্বশেষ দেখা:' : 'Last seen:'} ${new Date(member.lastSeenMs).toLocaleString()}`
                              : isBn
                                ? 'এখন অফলাইন'
                                : 'Currently offline'}
                          </p>
                        )}
                      </div>
                    </button>

                    <div className="flex items-center gap-2 shrink-0 pl-14 sm:pl-0">
                      {!isSelf && (
                        <button
                          type="button"
                          onClick={() => onOpenChatWithUser(member.email, member.name)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-semibold text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg whitespace-nowrap"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>{isBn ? 'মেসেজ' : 'Message'}</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setSelectedEmail(member.email)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[36px] text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg whitespace-nowrap"
                      >
                        <span>{isBn ? 'আউটলেট হিস্ট্রি' : 'Outlets Worked'}</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
