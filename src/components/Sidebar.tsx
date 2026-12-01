import {
  ArrowDownToLine,
  ArrowUpFromLine,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Package,
  Store,
  Users,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import { t } from '../i18n';
import type { AppView, Language, TeamRole } from '../types';

interface SidebarProps {
  currentView: AppView;
  onSelectView: (view: AppView) => void;
  lang: Language;
  lowStockCount: number;
  user: User;
  role: TeamRole;
  onSignOut: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  currentView,
  onSelectView,
  lang,
  lowStockCount,
  user,
  role,
  onSignOut,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const labels = t(lang);

  const navItems: Array<{
    id: AppView;
    label: string;
    icon: typeof LayoutDashboard;
    count?: number;
  }> = [
    { id: 'dashboard', label: labels.nav.dashboard, icon: LayoutDashboard },
    { id: 'stock-in', label: labels.nav.stockIn, icon: ArrowDownToLine },
    { id: 'stock-out', label: labels.nav.stockOut, icon: ArrowUpFromLine },
    { id: 'inventory', label: labels.nav.inventory, icon: Package, count: lowStockCount > 0 ? lowStockCount : undefined },
    { id: 'outlets', label: labels.nav.outlets, icon: Store },
    { id: 'reports', label: labels.nav.reports, icon: FileSpreadsheet },
    { id: 'team', label: labels.nav.team, icon: Users },
  ];

  const handleNavClick = (id: AppView) => {
    onSelectView(id);
    onCloseMobile();
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-white border-r border-slate-200 w-64 shrink-0">
      <div className="h-16 px-5 flex items-center justify-between border-b border-slate-200">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          {labels.brand}
        </span>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md"
          aria-label="Close navigation"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Main Navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = currentView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.id)}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 text-sm font-medium rounded-lg transition-colors text-left ${
                active
                  ? 'bg-blue-50 text-blue-800'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-blue-700' : 'text-slate-400'}`} />
                <span className="truncate whitespace-nowrap">{item.label}</span>
              </span>
              {item.count !== undefined && (
                <span className="text-xs font-mono tabular-nums font-semibold text-amber-700 shrink-0">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-200 space-y-3">
        <div className="min-w-0">
          <p className="text-sm font-medium text-slate-900 truncate">
            {user.displayName || user.email}
          </p>
          <p className="text-xs text-slate-500 truncate">
            {user.email} · <span className="capitalize">{role}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>{labels.actions.signOut}</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block no-print">{sidebarContent}</aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex no-print">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{sidebarContent}</div>
        </div>
      )}
    </>
  );
}
