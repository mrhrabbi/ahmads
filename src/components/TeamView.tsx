import {
  ArrowLeft,
  Eye,
  EyeOff,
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
  type SlotId,
  type TeamMember,
  type TeamRole,
} from '../types';

interface TeamViewProps {
  lang: Language;
  teamMembers: TeamMember[];
  role: TeamRole;
  onAllowedEmailsUpdated: (emails: string[]) => void;
  onBack?: () => void;
}

export function TeamView({
  lang,
  teamMembers,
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

  const openAddModal = () => {
    setEditingSlotId(undefined);
    setName('');
    setLoginId(`staff${String(teamMembers.length + 1).padStart(2, '0')}`);
    setPassword('');
    setShowPassword(false);
    setMemberRole('operator');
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
      const updatedAllowed = await saveTeamMemberSlot({
        slotId: editingSlotId,
        userCode: loginId.includes('@') ? undefined : loginId,
        email: loginId,
        password,
        name,
        role: memberRole,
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
          ? 'শুধুমাত্র সুপার অ্যাডমিন ইউজার যোগ বা পরিবর্তন করতে পারবেন।'
          : 'Only Super Admin can manage warehouse users.'}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start sm:items-center gap-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{isBn ? 'হোম পেজ' : 'Home'}</span>
            </button>
          )}
          <div>
            <h1 className="font-display text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
              {isBn ? 'ইউজার ম্যানেজমেন্ট (সুপার অ্যাডমিন)' : 'User Management (Super Admin)'}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {isBn
                ? `সকল ডেটা ${ADMIN_EMAIL}-এর অধীনে রেকর্ড থাকে। Google ID ছাড়াই শুধু User ID ও পাসওয়ার্ড দিয়ে ইউজার যোগ করুন।`
                : `All warehouse data is recorded under ${ADMIN_EMAIL}. Add users with a User ID & Password (no Google ID required).`}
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
            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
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
            return (
              <div key={member.slotId} className="p-4 flex items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono font-semibold text-blue-700">{displayId}</span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize text-slate-600">{member.role}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        member.active ? 'text-emerald-700 font-semibold' : 'text-slate-400'
                      }
                    >
                      {member.active ? (isBn ? 'সক্রিয়' : 'Active') : isBn ? 'নিষ্ক্রিয়' : 'Disabled'}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-slate-900 truncate">{member.name}</p>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditModal(member)}
                    className="p-2 text-slate-500 hover:text-slate-900 border border-slate-200 rounded-lg"
                    aria-label={`Edit ${member.name}`}
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  {member.slotId !== 'slot_1' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleRemove(member.slotId)}
                      className="p-2 text-slate-400 hover:text-red-600 border border-slate-200 rounded-lg"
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
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-3 px-6">{isBn ? 'অ্যাসাইনড User ID' : 'Assigned User ID'}</th>
                <th className="py-3 px-4">{isBn ? 'নাম' : 'Full Name'}</th>
                <th className="py-3 px-4">{isBn ? 'রোল' : 'Role'}</th>
                <th className="py-3 px-4">{isBn ? 'অবস্থা' : 'Status'}</th>
                <th className="py-3 px-6 text-right">{isBn ? 'অ্যাকশন' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {sortedMembers.map((member) => {
                const displayId = formatDisplayLoginId(member.email);
                return (
                  <tr key={member.slotId} className="hover:bg-slate-50">
                    <td className="py-3.5 px-6 font-mono text-xs font-semibold text-blue-700 whitespace-nowrap">
                      {displayId}
                    </td>
                    <td className="py-3.5 px-4 font-medium text-slate-900">
                      {member.name}
                      {member.slotId === 'slot_1' && (
                        <span className="ml-2 text-[11px] font-semibold text-emerald-700">
                          (Super Admin)
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 capitalize text-slate-700">{member.role}</td>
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
            ? `সব স্টক, স্টক ইন, ডেলিভারি অর্ডার ও রেকর্ড ${ADMIN_EMAIL} অ্যাকাউন্টের অধীনে সংরক্ষিত থাকে। ইউজাররা হোমপেজ থেকে শুধু তাদের User ID ও পাসওয়ার্ড দিয়ে লগইন করে রিয়েল-টাইমে কাজ করতে পারবেন।`
            : `All stock, Stock In, delivery orders, and records stay under ${ADMIN_EMAIL}. Staff log in from the homepage using their assigned User ID and Password with live real-time access.`}
        </p>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-xl max-w-md w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-blue-700" />
                <h2 className="text-lg font-semibold text-slate-900">
                  {editingSlotId === 'slot_1'
                    ? isBn
                      ? 'সুপার অ্যাডমিন তথ্য'
                      : 'Edit Super Admin'
                    : editingSlotId
                      ? isBn
                        ? 'ইউজার এডিট করুন'
                        : 'Edit User'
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
                <label className="block text-xs font-medium text-slate-700 mb-1">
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
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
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
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg disabled:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                {!isEditingExisting && (
                  <p className="text-[11px] text-slate-500 mt-1">
                    {isBn
                      ? 'Google ID ছাড়াই যেকোনো ছোট ID (যেমন: staff01, karim) দিতে পারবেন।'
                      : 'Enter any short User ID (letters/numbers, no Google email needed).'}
                  </p>
                )}
              </div>

              {editingSlotId !== 'slot_1' && !isGoogleEmailInput && !isEditingExisting && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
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
                      className="w-full pl-3 pr-10 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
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
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {isBn ? 'দায়িত্ব / রোল' : 'Role'}
                    </label>
                    <select
                      value={memberRole}
                      onChange={(e) => setMemberRole(e.target.value as TeamRole)}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      <option value="operator">
                        {isBn ? 'স্টক অপারেটর (Stock Operator)' : 'Stock Operator'}
                      </option>
                      <option value="manager">
                        {isBn ? 'ওয়্যারহাউস ম্যানেজার (Manager)' : 'Warehouse Manager'}
                      </option>
                    </select>
                  </div>

                  <label className="flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={active}
                      onChange={(e) => setActive(e.target.checked)}
                      className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                    />
                    <span>{isBn ? 'লগইন অ্যাক্সেস সক্রিয় (Active)' : 'Active login access'}</span>
                  </label>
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
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg"
                >
                  {isBn ? 'বাতিল' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-50"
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
