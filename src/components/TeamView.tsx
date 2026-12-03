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
  ROLE_PRESETS,
  STAFF_ASSIGNABLE_MODULES,
  formatDisplayLoginId,
  resolveUserModules,
  type AppModuleId,
  type Language,
  type Outlet,
  type RolePresetKey,
  type SlotId,
  type TeamMember,
  type TeamRole,
} from '../types';

const MODULE_LABELS: Record<AppModuleId, { en: string; ms: string }> = {
  'outlet-order': { en: 'Outlet Order', ms: 'Pesanan Outlet' },
  'order-receive': { en: 'Order Receive & Final List', ms: 'Terima Pesanan & Senarai Akhir' },
  'warehouse-pick': { en: 'Warehouse Picking', ms: 'Pilihan Stok Gudang' },
  'lalamove-dispatch': { en: 'Lalamove & Delivery Proof', ms: 'Lalamove & Bukti Penghantaran' },
  'stock-now': { en: 'View Stock Now', ms: 'Lihat Stok Semasa' },
  archive: { en: 'Old Archive', ms: 'Arkib Lama' },
  records: { en: 'Stock Records', ms: 'Rekod Stok' },
  'live-team': { en: 'Live Team & Chat', ms: 'Pasukan Langsung & Mesej' },
  users: { en: 'Users & Roles', ms: 'Pengguna & Peranan' },
  'outlets-manage': { en: 'Manage Outlets', ms: 'Urus Outlet' },
};

function detectPresetKey(
  designation: string,
  modules: AppModuleId[],
  canEditStock: boolean,
): RolePresetKey {
  for (const preset of ROLE_PRESETS) {
    if (preset.key === 'custom') continue;
    const sameDesig = preset.designation.toLowerCase() === designation.trim().toLowerCase();
    const sameStock = preset.defaultCanEditStock === canEditStock;
    const sameMods =
      preset.defaultModules.length === modules.length &&
      preset.defaultModules.every((m) => modules.includes(m));
    if (sameDesig && sameStock && sameMods) {
      return preset.key;
    }
  }
  return 'custom';
}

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
  const isMs = lang === 'ms';
  const isAdmin = role === 'admin';

  const [modalOpen, setModalOpen] = useState(false);
  const [editingSlotId, setEditingSlotId] = useState<SlotId | undefined>(undefined);
  const [name, setName] = useState('');
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [presetKey, setPresetKey] = useState<RolePresetKey>('warehouse_worker');
  const [memberRole, setMemberRole] = useState<TeamRole>('operator');
  const [designation, setDesignation] = useState('Warehouse Worker');
  const [assignedModules, setAssignedModules] = useState<AppModuleId[]>([
    'warehouse-pick',
    'lalamove-dispatch',
    'stock-now',
  ]);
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

  const applyPreset = (key: RolePresetKey) => {
    setPresetKey(key);
    const preset = ROLE_PRESETS.find((p) => p.key === key);
    if (!preset) return;
    setDesignation(preset.designation);
    setMemberRole(preset.teamRole);
    setAssignedModules([...preset.defaultModules]);
    setCanEditStock(preset.defaultCanEditStock);
    if (preset.requiresOutlet) {
      setAssignedOutletId((prev) => prev || activeOutlets[0]?.id || '');
    } else {
      setAssignedOutletId('');
    }
  };

  const toggleModule = (modId: AppModuleId) => {
    setPresetKey('custom');
    setAssignedModules((prev) =>
      prev.includes(modId) ? prev.filter((m) => m !== modId) : [...prev, modId],
    );
  };

  const openAddModal = () => {
    setEditingSlotId(undefined);
    setName('');
    setLoginId(`staff${String(teamMembers.length + 1).padStart(2, '0')}`);
    setPassword('');
    setShowPassword(false);
    applyPreset('outlet_manager');
    setAssignedOutletId(activeOutlets[0]?.id || '');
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
    const desig =
      member.designation || (member.slotId === 'slot_1' ? 'Super Admin' : 'Warehouse Worker');
    setDesignation(desig);
    const editStock = member.slotId === 'slot_1' ? true : Boolean(member.canEditStock);
    setCanEditStock(editStock);
    const resolvedMods = resolveUserModules({
      isSuperAdmin: member.slotId === 'slot_1',
      assignedModules: member.assignedModules,
      designation: desig,
      assignedOutletId: member.assignedOutletId,
    }).filter((m) => STAFF_ASSIGNABLE_MODULES.includes(m));
    setAssignedModules(resolvedMods);
    setPresetKey(detectPresetKey(desig, resolvedMods, editStock));
    setAssignedOutletId(member.assignedOutletId || '');
    setActive(member.active);
    setErrorMsg(null);
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setErrorMsg(null);

    const isNonAdminSlot = editingSlotId !== 'slot_1';
    if (isNonAdminSlot && assignedModules.length === 0) {
      setErrorMsg(
        isMs
          ? 'Sila pilih sekurang-kurangnya satu pilihan akses untuk pengguna ini.'
          : 'Select at least one assigned option/module for this user.',
      );
      return;
    }

    const requiresOutlet =
      isNonAdminSlot &&
      (presetKey === 'outlet_manager' ||
        (assignedModules.includes('outlet-order') && assignedModules.length === 1));
    if (requiresOutlet && !assignedOutletId) {
      setErrorMsg(
        isMs
          ? 'Sila pilih Outlet Tugasan untuk Pengurus Outlet ini.'
          : 'Please select an Assigned Outlet for this Outlet Manager.',
      );
      return;
    }

    setBusy(true);
    try {
      const keepOutletLock =
        isNonAdminSlot &&
        (presetKey === 'outlet_manager' || assignedModules.includes('outlet-order'));
      const matchedOutlet = keepOutletLock
        ? outlets.find((o) => o.id === assignedOutletId)
        : undefined;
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
        assignedModules:
          editingSlotId === 'slot_1' ? undefined : Array.from(new Set(assignedModules)),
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
        {isMs
          ? 'Hanya Super Admin boleh menentukan peranan pengguna, outlet tugasan, dan kebenaran modul.'
          : 'Only Super Admin can assign user roles, outlets, and module permissions.'}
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
              <span>{isMs ? 'Kembali' : 'Back'}</span>
            </button>
          )}
          <div>
            <h1 className="font-display text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
              {isMs ? 'Pengguna, Peranan & Akses Modul' : 'Users, Roles & Module Permissions'}
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              {isMs
                ? `Hanya Super Admin (${ADMIN_EMAIL}) memilih peranan, outlet tugasan, dan pilihan akses setiap pengguna.`
                : `Only Super Admin (${ADMIN_EMAIL}) selects each user's role, assigned outlet, and allowed options.`}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <span className="text-xs font-mono tabular-nums text-slate-600">
            {isMs ? 'Aktif:' : 'Active:'} <strong className="text-slate-900">{activeCount}</strong> /{' '}
            {BLUEPRINT_LIMITS.maxTeamSize}
          </span>
          <button
            type="button"
            onClick={openAddModal}
            disabled={teamMembers.length >= BLUEPRINT_LIMITS.maxTeamSize}
            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[42px] text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <UserPlus className="w-4 h-4" />
            <span>{isMs ? 'Tambah Pengguna' : 'Add User'}</span>
          </button>
        </div>
      </div>

      {/* User List */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {/* Mobile Cards (< lg) */}
        <div className="divide-y divide-slate-100 lg:hidden">
          {sortedMembers.map((member) => {
            const displayId = formatDisplayLoginId(member.email);
            const isOwnerSlot = member.slotId === 'slot_1';
            const hasStockEdit = isOwnerSlot || Boolean(member.canEditStock);
            const desig = member.designation || (isOwnerSlot ? 'Super Admin' : 'Staff');
            const mods = resolveUserModules({
              isSuperAdmin: isOwnerSlot,
              assignedModules: member.assignedModules,
              designation: desig,
              assignedOutletId: member.assignedOutletId,
            });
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
                      {member.active ? (isMs ? 'Aktif' : 'Active') : isMs ? 'Dinyahaktifkan' : 'Disabled'}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-slate-900 truncate">{member.name}</p>
                  <p className="text-xs text-slate-600">
                    {isOwnerSlot
                      ? isMs
                        ? 'Akses Penuh Super Admin'
                        : 'Full Super Admin Access'
                      : mods
                          .map((m) => (isMs ? MODULE_LABELS[m].ms : MODULE_LABELS[m].en))
                          .join(' · ')}
                  </p>
                  <p className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2">
                    {member.assignedOutletName && (
                      <span>
                        {isMs ? 'Outlet:' : 'Outlet:'}{' '}
                        <strong className="text-slate-700">{member.assignedOutletName}</strong>
                      </span>
                    )}
                    {hasStockEdit && (
                      <span className="text-emerald-700 font-semibold">
                        · {isMs ? 'Boleh Ubah Stok' : 'Can Edit Stock'}
                      </span>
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

        {/* Desktop Table (lg+) */}
        <div className="hidden lg:block overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-500">
                <th className="py-3 px-6">User ID</th>
                <th className="py-3 px-4">{isMs ? 'Nama Penuh' : 'Full Name'}</th>
                <th className="py-3 px-4">{isMs ? 'Peranan / Jawatan' : 'Role / Designation'}</th>
                <th className="py-3 px-4">{isMs ? 'Pilihan Akses' : 'Assigned Options'}</th>
                <th className="py-3 px-4">{isMs ? 'Outlet Tugasan' : 'Assigned Outlet'}</th>
                <th className="py-3 px-4">{isMs ? 'Status' : 'Status'}</th>
                <th className="py-3 px-6 text-right">{isMs ? 'Tindakan' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {sortedMembers.map((member) => {
                const displayId = formatDisplayLoginId(member.email);
                const isOwnerSlot = member.slotId === 'slot_1';
                const hasStockEdit = isOwnerSlot || Boolean(member.canEditStock);
                const desig = member.designation || (isOwnerSlot ? 'Super Admin' : 'Staff');
                const mods = resolveUserModules({
                  isSuperAdmin: isOwnerSlot,
                  assignedModules: member.assignedModules,
                  designation: desig,
                  assignedOutletId: member.assignedOutletId,
                });

                return (
                  <tr key={member.slotId} className="hover:bg-slate-50">
                    <td className="py-3.5 px-6 font-mono text-xs font-semibold text-blue-700 whitespace-nowrap">
                      {displayId}
                    </td>
                    <td className="py-3.5 px-4 font-semibold text-slate-900 whitespace-nowrap">
                      {member.name}
                      {isOwnerSlot && (
                        <span className="ml-2 text-[11px] font-semibold text-emerald-700">
                          (Super Admin)
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-xs font-semibold text-slate-700 whitespace-nowrap">
                      {desig}
                      {hasStockEdit && !isOwnerSlot && (
                        <span className="block text-[11px] text-emerald-700 font-normal">
                          {isMs ? 'Boleh ubah Stok Semasa' : 'Can Edit Stock'}
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 max-w-xs">
                      {isOwnerSlot ? (
                        <span className="font-semibold text-emerald-700">
                          {isMs ? 'Semua Modul' : 'All Modules'}
                        </span>
                      ) : (
                        mods
                          .map((m) => (isMs ? MODULE_LABELS[m].ms : MODULE_LABELS[m].en))
                          .join(' · ')
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {member.assignedOutletName || (
                        <span className="inline-flex items-center gap-1 text-slate-400">
                          <Lock className="w-3 h-3" /> —
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-xs font-semibold whitespace-nowrap">
                      {member.active ? (
                        <span className="text-emerald-700">{isMs ? 'Aktif' : 'Active'}</span>
                      ) : (
                        <span className="text-slate-400">
                          {isMs ? 'Dinyahaktifkan' : 'Disabled'}
                        </span>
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
                        {!isOwnerSlot && (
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
          {isMs
            ? `Semua data kekal di bawah ${ADMIN_EMAIL}. Setiap pengguna hanya boleh melihat dan melaksanakan modul yang dipilih oleh Super Admin.`
            : `All data stays under ${ADMIN_EMAIL}. Each staff user can only view and perform actions for the options assigned to them by Super Admin.`}
        </p>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white border border-slate-200 rounded-t-2xl sm:rounded-xl max-w-lg w-full p-6 max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-blue-700" />
                <h2 className="text-lg font-bold text-slate-900">
                  {editingSlotId === 'slot_1'
                    ? isMs
                      ? 'Maklumat Super Admin'
                      : 'Edit Super Admin'
                    : editingSlotId
                      ? isMs
                        ? 'Ubah Pengguna & Peranan'
                        : 'Edit User & Role Permissions'
                      : isMs
                        ? 'Tambah Pengguna Baharu'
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
                  {isMs ? 'Nama Penuh' : 'Full Name'}
                </label>
                <input
                  type="text"
                  required
                  autoFocus
                  maxLength={BLUEPRINT_LIMITS.userNameMax}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={isMs ? 'Nama Staf' : 'Staff Name'}
                  className="w-full px-3 py-2 min-h-[42px] text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {isMs ? 'User ID Ditetapkan (cth: staff01)' : 'Assigned User ID (e.g. staff01)'}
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
                    {isMs ? 'Kata Laluan Log Masuk (min 6 aksara)' : 'Login Password (min 6 chars)'}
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
                  {/* Role Preset Selection (Super Admin Only) */}
                  <div>
                    <p className="text-xs font-semibold text-slate-700 mb-1.5">
                      {isMs ? 'Pilih Peranan (Role Preset)' : 'Select Role Preset'}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {ROLE_PRESETS.map((preset) => {
                        const selected = presetKey === preset.key;
                        return (
                          <button
                            key={preset.key}
                            type="button"
                            onClick={() => applyPreset(preset.key)}
                            className={`px-3 py-2 min-h-[40px] text-xs font-semibold rounded-lg border text-left transition-colors ${
                              selected
                                ? 'bg-blue-700 text-white border-blue-700'
                                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                            }`}
                          >
                            {isMs ? preset.labelMs : preset.labelEn}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {isMs ? 'Jawatan (Dipapar di Pengepala)' : 'Designation (Shown in Header)'}
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={BLUEPRINT_LIMITS.designationMax}
                      value={designation}
                      onChange={(e) => setDesignation(e.target.value)}
                      placeholder="Outlet Manager / Order Receiver / Warehouse Worker"
                      className="w-full px-3 py-2 min-h-[42px] text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>

                  {/* Assigned Outlet Lock */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      {presetKey === 'outlet_manager'
                        ? isMs
                          ? 'Outlet Tugasan (Wajib untuk Pengurus Outlet)'
                          : 'Assigned Outlet (Required for Outlet Manager)'
                        : isMs
                          ? 'Outlet Tugasan (Pilihan — mengunci pesanan outlet)'
                          : 'Assigned Outlet (Optional — locks Outlet Order)'}
                    </label>
                    <select
                      value={assignedOutletId}
                      onChange={(e) => setAssignedOutletId(e.target.value)}
                      className="w-full px-3 py-2 min-h-[42px] text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      <option value="">
                        {isMs ? 'Tiada / Semua Outlet' : 'None (Not Outlet-Locked)'}
                      </option>
                      {activeOutlets.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Granular Assigned Options Checkboxes */}
                  <div className="pt-2 border-t border-slate-100 space-y-2">
                    <p className="text-xs font-semibold text-slate-700">
                      {isMs
                        ? 'Pilihan Akses yang Dibenarkan (Hanya ini akan muncul selepas log masuk)'
                        : 'Assigned App Options (Only checked items appear after login)'}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {STAFF_ASSIGNABLE_MODULES.map((modId) => {
                        const checked = assignedModules.includes(modId);
                        return (
                          <label
                            key={modId}
                            className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                              checked
                                ? 'bg-blue-50/70 border-blue-300 text-blue-900'
                                : 'bg-white border-slate-200 text-slate-700'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleModule(modId)}
                              className="rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                            />
                            <span>{isMs ? MODULE_LABELS[modId].ms : MODULE_LABELS[modId].en}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {/* Stock Edit & Active Flags */}
                  <div className="space-y-2.5 pt-2 border-t border-slate-100">
                    <label className="flex items-start gap-2.5 text-sm text-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={canEditStock}
                        onChange={(e) => {
                          setPresetKey('custom');
                          const nextVal = e.target.checked;
                          setCanEditStock(nextVal);
                          if (nextVal && !assignedModules.includes('stock-now')) {
                            setAssignedModules((prev) => [...prev, 'stock-now']);
                          }
                        }}
                        className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                      />
                      <span>
                        <strong className="block text-xs font-semibold">
                          {isMs ? 'Benarkan Ubah Stok Semasa' : 'Allow editing Stock Now'}
                        </strong>
                        <span className="block text-[11px] text-slate-500">
                          {isMs
                            ? 'Membenarkan pengguna menambah item, Stok Masuk, dan mengubah kuantiti gudang.'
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
                      <span>{isMs ? 'Akses log masuk aktif' : 'Active login access'}</span>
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
                  {isMs ? 'Batal' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2.5 min-h-[42px] text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 rounded-lg disabled:opacity-50"
                >
                  {busy ? (isMs ? 'Menyimpan...' : 'Saving...') : isMs ? 'Simpan Pengguna' : 'Save User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
