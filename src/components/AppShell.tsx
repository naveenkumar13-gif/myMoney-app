'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeftRight,
  CalendarRange,
  Download,
  FileText,
  LayoutDashboard,
  PieChart,
  Settings,
  SlidersHorizontal,
  Wallet,
} from 'lucide-react';
import { isBackupReminderDue } from '@/lib/engine/dashboard';
import { useLedgerStore } from '@/store/ledgerStore';

const NAV_ITEMS = [
  { href: '/', label: 'Dashboard', icon: LayoutDashboard, ready: true },
  { href: '/transactions', label: 'Transactions', icon: ArrowLeftRight, ready: true },
  { href: '/budget', label: 'Budget', icon: PieChart, ready: true },
  { href: '/adjustments', label: 'Adjustments', icon: SlidersHorizontal, ready: true },
  { href: '/months', label: 'Months', icon: CalendarRange, ready: true },
  { href: '/pdf', label: 'PDF Analyzer', icon: FileText, ready: true },
  { href: '/settings', label: 'Settings & Backup', icon: Settings, ready: true },
] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const hydrate = useLedgerStore((s) => s.hydrate);
  const isHydrated = useLedgerStore((s) => s.isHydrated);
  const storageError = useLedgerStore((s) => s.storageError);
  const clearStorageError = useLedgerStore((s) => s.clearStorageError);
  const lastBackupExportAt = useLedgerStore((s) => s.data.settings.lastBackupExportAt);

  const [nowMs, setNowMs] = useState<number | null>(null);
  const [reminderDismissed, setReminderDismissed] = useState(false);

  useEffect(() => {
    hydrate();
    const timer = setTimeout(() => setNowMs(Date.now()), 0);
    return () => clearTimeout(timer);
  }, [hydrate]);

  const showBackupReminder =
    isHydrated &&
    !reminderDismissed &&
    nowMs !== null &&
    isBackupReminderDue(lastBackupExportAt, nowMs);

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-slate-50 text-slate-900">
      {/* Sidebar (desktop) / Top bar (mobile) */}
      <aside className="w-full md:w-64 bg-white border-b md:border-b-0 md:border-r border-slate-200 flex-shrink-0">
        <div className="px-4 py-4 border-b border-slate-200 flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center">
            <Wallet className="h-5 w-5" />
          </div>
          <div>
            <h1 className="font-semibold text-base leading-tight">MyMoney</h1>
            <p className="text-xs text-slate-500">INR (₹) Ledger</p>
          </div>
        </div>

        <nav className="p-2 flex md:flex-col gap-1 overflow-x-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'text-slate-700 hover:bg-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 flex-shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="hidden md:block p-4 mt-auto text-xs text-slate-500 border-t border-slate-100">
          Data is stored locally in this browser. Export a JSON backup regularly.
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 min-w-0 p-4 md:p-8 max-w-5xl w-full mx-auto">
        {storageError && (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-red-300 bg-red-50 p-4 text-red-900 flex items-start justify-between gap-4"
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-red-600 mt-0.5 flex-shrink-0" />
              <div>
                <p className="font-semibold text-sm">Storage Error</p>
                <p className="text-sm mt-0.5">{storageError}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={clearStorageError}
              className="text-xs font-medium text-red-700 hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {showBackupReminder && (
          <div
            role="status"
            className="mb-4 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-amber-950 flex flex-wrap items-center justify-between gap-3 text-xs"
          >
            <div className="flex items-center gap-2">
              <Download className="h-4 w-4 text-amber-700 flex-shrink-0" />
              <span>
                {lastBackupExportAt
                  ? 'It has been over 7 days since your last JSON backup.'
                  : 'You have not exported a JSON backup yet. Browser data can be cleared at any time.'}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <Link
                href="/settings"
                className="font-semibold text-amber-900 underline hover:text-amber-950"
              >
                Export Backup
              </Link>
              <button
                type="button"
                onClick={() => setReminderDismissed(true)}
                className="text-amber-700 hover:underline"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {!isHydrated ? (
          <div className="text-sm text-slate-500 py-12 text-center">
            Loading ledger from local storage...
          </div>
        ) : (
          children
        )}
      </main>
    </div>
  );
}
