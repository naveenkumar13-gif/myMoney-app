'use client';

import Link from 'next/link';
import { ArrowRight, Database, ShieldCheck, Wallet } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { formatINR } from '@/lib/money';
import { useLedgerStore } from '@/store/ledgerStore';

export default function HomePage() {
  const data = useLedgerStore((s) => s.data);

  const totalOpening = data.accounts.reduce((sum, acc) => sum + acc.openingBalance, 0);
  const savingsOpening = data.accounts
    .filter((acc) => acc.type === 'savings')
    .reduce((sum, acc) => sum + acc.openingBalance, 0);
  const spendableOpening = totalOpening - savingsOpening;

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">MyMoney — Foundation</h2>
          <p className="text-sm text-slate-600 mt-1">
            Phase 1 is active: accounts, opening balances, default categories, and localStorage backup.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-medium text-slate-500 uppercase">Total Opening Balance</p>
            <p className="text-2xl font-bold mt-1 text-slate-900">{formatINR(totalOpening)}</p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-medium text-slate-500 uppercase">Spendable Opening</p>
            <p className="text-2xl font-bold mt-1 text-emerald-700">{formatINR(spendableOpening)}</p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-medium text-slate-500 uppercase">Savings Opening</p>
            <p className="text-2xl font-bold mt-1 text-blue-700">{formatINR(savingsOpening)}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <div className="flex items-center gap-2 text-slate-900 font-semibold">
              <Wallet className="h-5 w-5 text-emerald-600" />
              <h3>Accounts ({data.accounts.length})</h3>
            </div>
            <ul className="divide-y divide-slate-100 text-sm">
              {data.accounts.map((acc) => (
                <li key={acc.id} className="py-2 flex items-center justify-between">
                  <div>
                    <span className="font-medium">{acc.name}</span>
                    <span className="ml-2 text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                      {acc.type}
                    </span>
                  </div>
                  <span className="font-mono font-medium">{formatINR(acc.openingBalance)}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <div className="flex items-center gap-2 text-slate-900 font-semibold">
              <Database className="h-5 w-5 text-emerald-600" />
              <h3>Storage & Schema</h3>
            </div>
            <p className="text-sm text-slate-600">
              Schema version: <span className="font-mono font-medium">{data.schemaVersion}</span> ·
              Active categories:{' '}
              <span className="font-medium">
                {data.categories.filter((c) => c.isActive).length}
              </span>{' '}
              · Change log entries:{' '}
              <span className="font-medium">{data.changeLogs.length}</span>
            </p>
            <div className="flex items-center gap-2 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
              <ShieldCheck className="h-4 w-4 flex-shrink-0 text-amber-600" />
              <span>
                Clearing browser data deletes your ledger. Export a JSON backup from Settings.
              </span>
            </div>
            <Link
              href="/settings"
              className="inline-flex items-center gap-2 text-sm font-medium text-emerald-700 hover:text-emerald-800"
            >
              Open Settings & Backup
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
