import {
  ArrowDownToLine,
  ArrowUpFromLine,
  LayoutDashboard,
  Package,
  Store,
} from 'lucide-react';
import type { AppView, Language } from '../types';

interface MobileBottomNavProps {
  currentView: AppView;
  onSelectView: (view: AppView) => void;
  lang: Language;
  lowStockCount: number;
}

export function MobileBottomNav({
  currentView,
  onSelectView,
  lang,
  lowStockCount,
}: MobileBottomNavProps) {
  const tabs: Array<{
    id: AppView;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
  }> = [
    {
      id: 'dashboard',
      label: lang === 'bn' ? 'হোম' : 'Home',
      icon: LayoutDashboard,
    },
    {
      id: 'stock-in',
      label: lang === 'bn' ? 'স্টক ইন' : 'In',
      icon: ArrowDownToLine,
    },
    {
      id: 'stock-out',
      label: lang === 'bn' ? 'ডেলিভারি' : 'Out',
      icon: ArrowUpFromLine,
    },
    {
      id: 'inventory',
      label: lang === 'bn' ? 'স্টক' : 'Stock',
      icon: Package,
      badge: lowStockCount > 0 ? lowStockCount : undefined,
    },
    {
      id: 'outlets',
      label: lang === 'bn' ? 'আউটলেট' : 'Outlets',
      icon: Store,
    },
  ];

  return (
    <nav
      aria-label="Mobile Navigation"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 no-print"
    >
      <div className="grid grid-cols-5 h-16">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = currentView === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectView(tab.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 px-1 transition-colors relative ${
                active ? 'text-blue-700' : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[11px] font-medium tracking-tight leading-none whitespace-nowrap">
                {tab.label}
              </span>
              {tab.badge !== undefined && (
                <span className="absolute top-1.5 right-3 text-[10px] font-mono tabular-nums font-bold text-amber-700">
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
