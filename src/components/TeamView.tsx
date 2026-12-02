import { ArrowLeft, Pencil, Trash2, UserPlus, Users, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { t } from '../i18n';
import { removeTeamMemberSlot, saveTeamMemberSlot } from '../services/warehouseService';
import {
  BLUEPRINT_LIMITS,
  TEAM_SLOTS,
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
  const labels = t(lang);
  const isAdmin = role === 'admin';

  const [modalSlot, setModalSlot] = useState<SlotId | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [memberRole, setMemberRole] = useState<TeamRole>('operator');
  const [active, setActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const memberBySlot = new Map<SlotId, TeamMember>();
  for (const m of teamMembers) {
    memberBySlot.set(m.slotId, m);
  }

  const assignedCount = teamMembers.filter((m) => m.active).length;

  const openSlotModal = (slotId: SlotId, existing?: TeamMember) => {
    setModalSlot(slotId);
    setName(existing?.name || '');
    setEmail(existing?.email || '');
    setMemberRole(existing?.role || 'operator');
    setActive(existing?.active ?? true);
    setErrorMsg(null);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!modalSlot) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const updatedAllowed = await saveTeamMemberSlot({
        slotId: modalSlot,
        name,
        email,
        role: memberRole,
        active,
        existingMembers: teamMembers,
      });
      onAllowedEmailsUpdated(updatedAllowed);
      setModalSlot(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save team slot.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (slotId: SlotId) => {
    setBusy(true);
    try {
      const updatedAllowed = await removeTeamMemberSlot(slotId, teamMembers);
      onAllowedEmailsUpdated(updatedAllowed);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-start sm:items-center gap-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{lang === 'bn' ? 'আউটলেট লিস্ট' : 'Outlets'}</span>
            </button>
          )}
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              {labels.team.title}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 mt-0.5">{labels.team.subtitle}</p>
          </div>
        </div>
        <div className="text-xs font-mono tabular-nums text-slate-700 bg-white border border-slate-200 px-3.5 py-2 rounded-lg shrink-0 self-start sm:self-auto">
          {lang === 'bn' ? 'সক্রিয় ইউজার:' : 'Active Seats:'} <strong>{assignedCount}</strong> / 5
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                <th className="py-3 px-4">{labels.team.slot}</th>
                <th className="py-3 px-4">{labels.team.name}</th>
                <th className="py-3 px-4">{labels.team.email}</th>
                <th className="py-3 px-4">{labels.team.role}</th>
                <th className="py-3 px-4">{labels.team.status}</th>
                {isAdmin && <th className="py-3 px-4 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {TEAM_SLOTS.map((slotId, index) => {
                const member = memberBySlot.get(slotId);
                return (
                  <tr key={slotId} className="hover:bg-slate-50">
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-500 whitespace-nowrap">
                      User {index + 1} / 5
                    </td>
                    <td className="py-3.5 px-4 font-medium text-slate-900">
                      {member ? (
                        member.name
                      ) : (
                        <span className="text-slate-400 font-normal">{labels.team.emptySlot}</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-600">
                      {member ? member.email : '—'}
                    </td>
                    <td className="py-3.5 px-4 capitalize text-slate-700">
                      {member ? member.role : '—'}
                    </td>
                    <td className="py-3.5 px-4 text-xs font-medium">
                      {member ? (
                        member.active ? (
                          <span className="text-emerald-700">{labels.team.active}</span>
                        ) : (
                          <span className="text-slate-500">{labels.team.disabled}</span>
                        )
                      ) : (
                        <span className="text-slate-400">Unassigned</span>
                      )}
                    </td>
                    {isAdmin && (
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        {member ? (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openSlotModal(slotId, member)}
                              className="p-1 text-slate-500 hover:text-slate-900"
                              aria-label={`Edit ${member.name}`}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            {slotId !== 'slot_1' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleRemove(slotId)}
                                className="p-1 text-slate-400 hover:text-red-600"
                                aria-label={`Remove ${member.name}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openSlotModal(slotId)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-lg transition-colors"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            <span>{labels.team.assignUser}</span>
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 flex items-start gap-3 text-sm text-slate-600">
        <Users className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" />
        <p>
          {lang === 'bn'
            ? 'এখানে যোগ করা প্রতিটি ইউজার তাদের নিজস্ব Google অ্যাকাউন্ট দিয়ে লগইন করে একই ওয়্যারহাউসের স্টক ইন, স্টক আউট ও রিপোর্ট দেখতে এবং এন্ট্রি করতে পারবেন।'
            : 'Each assigned team member can sign in with their Google account to share live inventory, record Stock In / Stock Out dispatches, and export reports.'}
        </p>
      </div>

      {modalSlot && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-slate-900">
                {modalSlot === 'slot_1' ? 'Edit Admin Slot' : labels.team.assignUser}
              </h2>
              <button
                type="button"
                onClick={() => setModalSlot(null)}
                className="p-1 text-slate-400 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {labels.team.name}
                </label>
                <input
                  type="text"
                  required
                  maxLength={BLUEPRINT_LIMITS.userNameMax}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Staff Full Name"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {labels.team.email}
                </label>
                <input
                  type="email"
                  required
                  disabled={modalSlot === 'slot_1'}
                  maxLength={BLUEPRINT_LIMITS.emailMax}
                  value={email}
                  onChange={(e) => setEmail(e.target.value.toLowerCase())}
                  placeholder="staff@gmail.com"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg disabled:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              {modalSlot !== 'slot_1' && (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      {labels.team.role}
                    </label>
                    <select
                      value={memberRole}
                      onChange={(e) => setMemberRole(e.target.value as TeamRole)}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      <option value="manager">Warehouse Manager</option>
                      <option value="operator">Stock Operator</option>
                    </select>
                  </div>

                  <label className="flex items-center gap-2 text-sm text-slate-700">
                    <input
                      type="checkbox"
                      checked={active}
                      onChange={(e) => setActive(e.target.checked)}
                      className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                    />
                    <span>Active access</span>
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
                  onClick={() => setModalSlot(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg"
                >
                  {labels.actions.cancel}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-sm font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg"
                >
                  {busy ? 'Saving...' : labels.actions.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
