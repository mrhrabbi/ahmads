import {
  ArrowLeft,
  Eye,
  EyeOff,
  Lock,
  Pencil,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { removeTeamMemberSlot, saveTeamMemberSlot } from '../services/warehouseService';
import {
  ADMIN_EMAIL,
  BLUEPRINT_LIMITS,
  formatDisplayLoginId,
  type Language,
  type Outlet,
  type SlotId,
  type TeamMember,
  type TeamRole,
} from '../types';

const DESIGNATION_PRESETS = [
  'Outlet Manager',
  'Order Receiver',
  'Warehouse Worker',
  'Lalamove Coordinator',
  'Warehouse Manager',
  'Warehouse Staff',
] as const;

interface TeamViewProps {
  lang: Language;
  teamMembers: TeamMember[];
  outlets: Outlet[];
  role: TeamRole;
  onAllowedEmailsUpdated: (emails: string[]) => void;
  onBack?: () => void;
}

export function TeamView({
  lang,
  teamMembers,
  outlets,
  role,
  onAllowedEmailsUpdated,
  onBack,
}: TeamViewProps) {
  const isBn = lang === 'bn';
  const isAdmin = role === 'admin';

  const [modalOpen, setModalOpen] = useState(false);
  const [editingSlotId, setEditingSlotId] = useState<SlotId | undefined>(undefined);
  const [name, setName] = useState('');
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [memberRole, setMemberRole] = useState<TeamRole>('operator');
  const [designation, setDesignation] = useState('Warehouse Worker');
  const [canEditStock, setCanEditStock] = useState(false);
  const [assignedOutletId, setAssignedOutletId] = useState('');
  const [active, setActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const sortedMembers = [...teamMembers].sort((a, b) => {
    if (a.slotId === 'slot_1') return -1;
    if (b.slotId === 'slot_1') return 1;
    return formatDisplayLoginId(a.email).localeCompare(formatDisplayLoginId(b.email));
  });

  const activeCount = teamMembers.filter((m) => m.active).length;
  const isEditingExisting = Boolean(editingSlotId);
  const isGoogleEmailInput = loginId.trim().includes('@');
  const activeOutlets = outlets.filter((o) => o.active);

  const openAddModal = () => {
    setEditingSlotId(undefined);
    setName('');
    setLoginId(`staff${String(teamMembers.length + 1).padStart(2, '0')}`);
    setPassword('');
    setShowPassword(false);
    setMemberRole('operator');
    setDesignation('Warehouse Worker');
    setCanEditStock(false);
    setAssignedOutletId('');
    setActive(true);
    setErrorMsg(null);
    setModalOpen(true);
  };

  const openEditModal = (member: TeamMember) => {
    setEditingSlotId(member.slotId);
    setName(member.name);
    setLoginId(formatDisplayLoginId(member.email));
    setPassword('');
    setShowPassword(false);
    setMemberRole(member.role);
    setDesignation(
      member.designation || (member.slotId === 'slot_1' ? 'Super Admin' : 'Warehouse Worker'),
    );
    setCanEditStock(member.slotId === 'slot_1' ? true : Boolean(member.canEditStock));
    setAssignedOutletId(member.assignedOutletId || '');
    setActive(member.active);
    setErrorMsg(null);
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const matchedOutlet = outlets.find((o) => o.id === assignedOutletId);
      const updatedAllowed = await saveTeamMemberSlot({
        slotId: editingSlotId,
        userCode: loginId.includes('@') ? undefined : loginId,
        email: loginId,
        password,
        name,
        role: memberRole,
        designation: editingSlotId === 'slot_1' ? 'Super Admin' : designation,
        canEditStock: editingSlotId === 'slot_1' ? true : canEditStock,
        assignedOutletId: matchedOutlet ? matchedOutlet.id : '',
        assignedOutletName: matchedOutlet ? matchedOutlet.name : '',
        active,
        existingMembers: teamMembers,
      });
      onAllowedEmailsUpdated(updatedAllowed);
      setModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save user.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (slotId: SlotId) => {
    if (!isAdmin || slotId === 'slot_1') return;
    setBusy(true);
    try {
      const updatedAllowed = await removeTeamMemberSlot(slotId, teamMembers);
      onAllowedEmailsUpdated(updatedAllowed);
    } finally {
      setBusy(false);
    }
  };

  if (!isAdmin) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
        {isBn
          ? 'শুধুমাত্র সুপার অ্যাডমিন ইউজার, পদবী ও স্টক এডিট অনুমতি নির্ধারণ করতে পারবেন।'
          : 'Only Super Admin can manage warehouse users, designations, and stock edit permissions.'}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{isBn ? 'ফিরে যান' : 'Back'}</span>
            </button>
          )}
          <div>
            <h1 className="font-display text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
              {isBn ? 'ইউজার, পদবী ও স্টক অনুমতি' : 'Users, Designations & Stock Permissions'}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {isBn
                ? `সকল ডেটা ${ADMIN_EMAIL}-এর অধীনে সংরক্ষিত। ইউজারকে পদবী ও Stock Now এডিট অনুমতি দিন।`
                : `All data lives under ${ADMIN_EMAIL}. Set each staff designation, assigned outlet, and Stock Now edit permission.`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <span className="text-xs font-mono tabular-nums text-slate-600">
            {isBn ? 'সক্রিয়:' : 'Active:'} <strong className="text-slate-900">{activeCount}</strong> /{' '}
            {BLUEPRINT_LIMITS.maxTeamSize}
          </span>
          <button
            type="button"
            onClick={openAddModal}
            disabled={teamMembers.length >= BLUEPRINT_LIMITS.maxTeamSize}
            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[42px] text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <UserPlus className="w-4 h-4" />
            <span>{isBn ? 'নতুন ইউজার যোগ' : 'Add User'}</span>
          </button>
        </div>
      </div>

      {/* User List: Mobile Cards (< lg) & Desktop Table (lg+) */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {/* Mobile Cards */}
        <div className="divide-y divide-slate-100 lg:hidden">
          {sortedMembers.map((member) => {
            const displayId = formatDisplayLoginId(member.email);
            const hasStockEdit = member.slotId === 'slot_1' || Boolean(member.canEditStock);
            const desig =
              member.designation || (member.slotId === 'slot_1' ? 'Super Admin' : 'Staff');
            return (
              <div key={member.slotId} className="p-4 flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="font-mono font-semibold text-blue-700">{displayId}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-semibold text-slate-700">{desig}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        member.active ? 'text-emerald-700 font-semibold' : 'text-slate-400'
                      }
                    >
                      {member.active ? (isBn ? 'সক্রিয়' : 'Active') : isBn ? 'নিষ্ক্রিয়' : 'Disabled'}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-slate-900 truncate">{member.name}</p>
                  <p className="text-xs text-slate-500 flex flex-wrap items-center gap-x-2">
                    <span className={hasStockEdit ? 'text-emerald-700 font-semibold' : 'text-slate-500'}>
                      {hasStockEdit
                        ? isBn
                          ? 'Stock Now এডিট অনুমতি: হ্যাঁ'
                          : 'Stock Edit: Permitted'
                        : isBn
                          ? 'Stock Now: শুধু দেখা'
                          : 'Stock Edit: View Only'}
                    </span>
                    {member.assignedOutletName && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          {isBn ? 'আউটলেট:' : 'Outlet:'} {member.assignedOutletName}
                        </span>
                      </>
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditModal(member)}
                    className="min-h-[42px] min-w-[42px] flex items-center justify-center text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg"
                    aria-label={`Edit ${member.name}`}
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  {member.slotId !== 'slot_1' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRemove(member.slotId)}
                      className="min-h-[42px] min-w-[42px] flex items-center justify-center text-slate-400 hover:text-red-600 border border-slate-200 rounded-lg"
                      aria-label={`Remove ${member.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop Table */}
        <div className="hidden lg:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                <th className="py-3 px-6">{isBn ? 'User ID' : 'User ID'}</th>
                <th className="py-3 px-4">{isBn ? 'নাম' : 'Full Name'}</th>
                <th className="py-3 px-4">{isBn ? 'পদবী (Designation)' : 'Designation'}</th>
                <th className="py-3 px-4">{isBn ? 'Stock Now অনুমতি' : 'Stock Edit Access'}</th>
                <th className="py-3 px-4">{isBn ? 'আউটলেট' : 'Assigned Outlet'}</th>
                <th className="py-3 px-4">{isBn ? 'অবস্থা' : 'Status'}</th>
                <th className="py-3 px-6 text-right">{isBn ? 'অ্যাকশন' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {sortedMembers.map((member) => {
                const displayId = formatDisplayLoginId(member.email);
                const hasStockEdit = member.slotId === 'slot_1' || Boolean(member.canEditStock);
                const desig =
                  member.designation || (member.slotId === 'slot_1' ? 'Super Admin' : 'Staff');
                return (
                  <tr key={member.slotId} className="hover:bg-slate-50">
                    <td className="py-3.5 px-6 font-mono text-xs font-semibold text-blue-700 whitespace-nowrap">
                      {displayId}
                    </td>
                    <td className="py-3.5 px-4 font-semibold text-slate-900">
                      {member.name}
                      {member.slotId === 'slot_1' && (
                        <span className="ml-2 text-[11px] font-semibold text-emerald-700">
                          (Super Admin)
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-xs font-semibold text-slate-700">{desig}</td>
                    <td className="py-3.5 px-4 text-xs font-semibold whitespace-nowrap">
                      {hasStockEdit ? (
                        <span className="text-emerald-700">
                          {isBn ? 'এডিট করতে পারবেন' : 'Can Edit Stock'}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-slate-500">
                          <Lock className="w-3 h-3" />
                          {isBn ? 'শুধু দেখা' : 'View Only'}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600">
                      {member.assignedOutletName || '—'}
                    </td>
                    <td className="py-3.5 px-4 text-xs font-semibold">
                      {member.active ? (
                        <span className="text-emerald-700">{isBn ? 'সক্রিয়' : 'Active'}</span>
                      ) : (
                        <span className="text-slate-400">{isBn ? 'নিষ্ক্রিয়' : 'Disabled'}</span>
                      )}
                    </td>
                    <td className="py-3.5 px-6 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditModal(member)}
                          className="p-1.5 text-slate-500 hover:text-slate-900"
                          aria-label={`Edit ${member.name}`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {member.slotId !== 'slot_1' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleRemove(member.slotId)}
                            className="p-1.5 text-slate-400 hover:text-red-600"
                            aria-label={`Remove ${member.name}`}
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
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex items-start gap-3 text-xs sm:text-sm text-slate-600">
        <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
        <p>
          {isBn
            ? `সব স্টক, অর্ডার, পিকিং, লালামুভ ও ডেলিভারি প্রুফ ${ADMIN_EMAIL}-এর অধীনে সংরক্ষিত। ইউজার শুধু Stock Now দেখতে পারবেন; আপনি অনুমতি দিলে Stock Now এডিট করতে পারবেন।`
            : `All stock, orders, picking lists, Lalamove records, and delivery proofs stay under ${ADMIN_EMAIL}. Regular users view Stock Now; only Super Admin or permitted users can edit Stock Now.`}
        </p>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-xl max-w-md w-full p-6 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-blue-700" />
                <h2 className="text-lg font-bold text-slate-900">
                  {editingSlotId === 'slot_1'
                    ? isBn
                      ? 'সুপার অ্যাডমিন তথ্য'
                      : 'Edit Super Admin'
                    : editingSlotId
                      ? isBn
                        ? 'ইউজার ও অনুমতি এডিট'
                        : 'Edit User & Permissions'
                      : isBn
                        ? 'নতুন ইউজার যোগ করুন'
                        : 'Add New User'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-900"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {isBn ? 'পুরো নাম' : 'Full Name'}
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  maxLength={BLUEPRINT_LIMITS.userNameMax}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Staff Name"
                  className="w-full px-3 py-2 min-h-[42px] text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {isBn ? 'User ID (যেমন: staff01)' : 'Assigned User ID (e.g. staff01)'}
                </label>
                <input
                  type="text"
                  required
                  disabled={isEditingExisting}
                  maxLength={BLUEPRINT_LIMITS.emailMax}
                  value={loginId}
                  onChange={(e) => setLoginId(e.target.value.toLowerCase().replace(/\s+/g, ''))}
                  placeholder="staff01"
                  className="w-full px-3 py-2 min-h-[42px] text-sm font-mono border border-slate-200 rounded-lg disabled:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              {editingSlotId !== 'slot_1' && !isGoogleEmailInput && !isEditingExisting && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {isBn ? 'লগইন পাসওয়ার্ড (কমপক্ষে ৬ অক্ষর)' : 'Login Password (min 6 chars)'}
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••"
                      className="w-full pl-3 pr-10 py-2 min-h-[42px] text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="p-1.5 text-slate-400 hover:text-slate-700 absolute right-1.5 top-1/2 -translate-y-1/2"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              {editingSlotId !== 'slot_1' && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {isBn ? 'পদবী (হেডারে দেখাবে)' : 'Designation (Shown in Header)'}
                    </label>
                    <input
                      type="text"
                      list="designation-presets"
                      required
                      maxLength={BLUEPRINT_LIMITS.designationMax}
                      value={designation}
                      onChange={(e) => setDesignation(e.target.value)}
                      placeholder="Outlet Manager / Order Receiver / Warehouse Worker"
                      className="w-full px-3 py-2 min-h-[42px] text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                    <datalist id="designation-presets">
                      {DESIGNATION_PRESETS.map((d) => (
                        <option key={d} value={d} />
                      ))}
                    </datalist>
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      {DESIGNATION_PRESETS.slice(0, 4).map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setDesignation(preset)}
                          className={`px-2 py-1 text-[11px] font-medium rounded border ${
                            designation === preset
                              ? 'bg-blue-700 text-white border-blue-700'
                              : 'bg-slate-50 text-slate-700 border-slate-200'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {isBn ? 'অ্যাসাইনড আউটলেট (ঐচ্ছিক)' : 'Assigned Outlet (Optional — for Outlet Managers)'}
                    </label>
                    <select
                      value={assignedOutletId}
                      onChange={(e) => setAssignedOutletId(e.target.value)}
                      className="w-full px-3 py-2 min-h-[42px] text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      <option value="">{isBn ? 'সব আউটলেট / ওয়্যারহাউস' : 'None (Warehouse / All Outlets)'}</option>
                      {activeOutlets.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2.5 pt-1 border-t border-slate-100">
                    <label className="flex items-start gap-2.5 text-sm text-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={canEditStock}
                        onChange={(e) => setCanEditStock(e.target.checked)}
                        className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                      />
                      <span>
                        <strong className="block text-xs font-semibold">
                          {isBn ? 'Stock Now এডিট করার অনুমতি দিন' : 'Allow editing Stock Now'}
                        </strong>
                        <span className="block text-[11px] text-slate-500">
                          {isBn
                            ? 'চালু থাকলে ইউজার নতুন পণ্য যোগ, স্টক ইন ও স্টক পরিবর্তন করতে পারবেন।'
                            : 'Allows adding items, Stock In, and editing live warehouse quantities.'}
                        </span>
                      </span>
                    </label>

                    <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={active}
                        onChange={(e) => setActive(e.target.checked)}
                        className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                      />
                      <span>{isBn ? 'লগইন অ্যাক্সেস সক্রিয় (Active)' : 'Active login access'}</span>
                    </label>
                  </div>
                </>
              )}

              {errorMsg && (
                <p className="text-xs text-red-700 bg-red-50 border border-red-200 p-2.5 rounded-lg">
                  {errorMsg}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 min-h-[42px] text-xs font-semibold text-slate-700 bg-slate-100 rounded-lg"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2.5 min-h-[42px] text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-50"
                >
                  {busy ? (isBn ? 'সেভ হচ্ছে...' : 'Saving...') : isBn ? 'সেভ করুন' : 'Save User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
