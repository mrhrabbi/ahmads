import { ArrowLeft, Pencil, ShieldCheck, Trash2, UserPlus, Users, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { removeTeamMemberSlot, saveTeamMemberSlot } from '../services/warehouseService';
import {
  ADMIN_EMAIL,
  BLUEPRINT_LIMITS,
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
  const [userCode, setUserCode] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [memberRole, setMemberRole] = useState<TeamRole>('operator');
  const [active, setActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const sortedMembers = [...teamMembers].sort((a, b) => {
    if (a.slotId === 'slot_1') return -1;
    if (b.slotId === 'slot_1') return 1;
    return (a.userCode || a.name).localeCompare(b.userCode || b.name);
  });

  const activeCount = teamMembers.filter((m) => m.active).length;

  const openAddModal = () => {
    setEditingSlotId(undefined);
    setUserCode(`USR-${String(teamMembers.length + 1).padStart(2, '0')}`);
    setName('');
    setEmail('');
    setMemberRole('operator');
    setActive(true);
    setErrorMsg(null);
    setModalOpen(true);
  };

  const openEditModal = (member: TeamMember) => {
    setEditingSlotId(member.slotId);
    setUserCode(member.userCode || (member.slotId === 'slot_1' ? 'ADMIN-01' : ''));
    setName(member.name);
    setEmail(member.email);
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
        userCode,
        name,
        email,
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
                ? `সকল ডেটা ${ADMIN_EMAIL}-এর অধীনে সংরক্ষিত থাকে। অ্যাসাইন করা User ID দিয়ে ইউজাররা রিয়েল-টাইমে লগইন করতে পারবেন।`
                : `All warehouse data is recorded under ${ADMIN_EMAIL}. Assigned users log in with their assigned User ID for real-time access.`}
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
          {sortedMembers.map((member) => (
            <div key={member.slotId} className="p-4 flex items-start justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-mono font-semibold text-blue-700">
                    {member.userCode || (member.slotId === 'slot_1' ? 'ADMIN-01' : member.slotId)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="capitalize text-slate-600">{member.role}</span>
                  <span aria-hidden="true">·</span>
                  <span className={member.active ? 'text-emerald-700 font-semibold' : 'text-slate-400'}>
                    {member.active ? (isBn ? 'সক্রিয়' : 'Active') : isBn ? 'নিষ্ক্রিয়' : 'Disabled'}
                  </span>
                </div>
                <p className="text-sm font-semibold text-slate-900 truncate">{member.name}</p>
                <p className="text-xs font-mono text-slate-600 truncate">{member.email}</p>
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
          ))}
        </div>

        {/* Desktop Table */}
        <div className="hidden lg:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-3 px-6">{isBn ? 'ইউজার কোড' : 'User ID'}</th>
                <th className="py-3 px-4">{isBn ? 'নাম' : 'Full Name'}</th>
                <th className="py-3 px-4">{isBn ? 'লগইন ইমেইল (Assigned ID)' : 'Assigned Login ID (Email)'}</th>
                <th className="py-3 px-4">{isBn ? 'রোল' : 'Role'}</th>
                <th className="py-3 px-4">{isBn ? 'অবস্থা' : 'Status'}</th>
                <th className="py-3 px-6 text-right">{isBn ? 'অ্যাকশন' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {sortedMembers.map((member) => (
                <tr key={member.slotId} className="hover:bg-slate-50">
                  <td className="py-3.5 px-6 font-mono text-xs font-semibold text-blue-700 whitespace-nowrap">
                    {member.userCode || (member.slotId === 'slot_1' ? 'ADMIN-01' : member.slotId)}
                  </td>
                  <td className="py-3.5 px-4 font-medium text-slate-900">
                    {member.name}
                    {member.slotId === 'slot_1' && (
                      <span className="ml-2 text-[11px] font-semibold text-emerald-700">
                        (Super Admin)
                      </span>
                    )}
                  </td>
                  <td className="py-3.5 px-4 font-mono text-xs text-slate-600">{member.email}</td>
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
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex items-start gap-3 text-xs sm:text-sm text-slate-600">
        <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
        <p>
          {isBn
            ? `সব স্টক, স্টক ইন, ডেলিভারি অর্ডার ও রেকর্ড ${ADMIN_EMAIL} অ্যাকাউন্টের অধীনে স্থায়ীভাবে সংরক্ষিত হয়। এখানে যুক্ত ইউজাররা হোমপেজে লগইন অপশন থেকে তাদের অ্যাসাইনড User ID (ইমেইল) দিয়ে প্রবেশ করে সব তথ্য রিয়েল-টাইমে দেখতে ও কাজ করতে পারবেন।`
            : `All stock, Stock In, delivery orders, and records stay permanently under ${ADMIN_EMAIL}. Users added here log in from the homepage using their assigned User ID (Google Email) to view and update everything in real time.`}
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
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {isBn ? 'ইউজার ID কোড' : 'User ID Code'}
                  </label>
                  <input
                    type="text"
                    maxLength={BLUEPRINT_LIMITS.userCodeMax}
                    value={userCode}
                    onChange={(e) => setUserCode(e.target.value.toUpperCase())}
                    placeholder="USR-02"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>
                <div className="sm:col-span-2">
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
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {isBn ? 'অ্যাসাইনড লগইন ইমেইল ID' : 'Assigned Login User ID (Google Email)'}
                </label>
                <input
                  type="email"
                  required
                  disabled={editingSlotId === 'slot_1'}
                  maxLength={BLUEPRINT_LIMITS.emailMax}
                  value={email}
                  onChange={(e) => setEmail(e.target.value.toLowerCase())}
                  placeholder="staff@gmail.com"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg disabled:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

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
