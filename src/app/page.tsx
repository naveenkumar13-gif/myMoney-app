'use client';

import Link from 'next/link';
import { ArrowRight, Database, ShieldCheck, Wallet } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { calculateBalances } from '@/lib/engine/ledger';
import { formatINR } from '@/lib/money';
import { useLedgerStore } from '@/store/ledgerStore';

export default function HomePage() {
  const data = useLedgerStore((s) => s.data);
  const balances = calculateBalances(
    data.accounts,
    data.transactions,
    data.settings.trackingStartDate
  );

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">MyMoney — Overview</h2>
            <p className="text-sm text-slate-600 mt-1">
              Tracking since <span className="font-mono font-medium">{data.settings.trackingStartDate}</span>.
            </p>
          </div>
          <Link
            href="/transactions"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700"
          >
            Add Transaction
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-medium text-slate-500 uppercase">Total Balance</p>
            <p
              className={`text-2xl font-bold mt-1 ${
                balances.totalBalance < 0 ? 'text-red-600' : 'text-slate-900'
              }`}
            >
              {formatINR(balances.totalBalance)}
            </p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-medium text-slate-500 uppercase">Spendable Balance</p>
            <p
              className={`text-2xl font-bold mt-1 ${
                balances.spendableBalance < 0 ? 'text-red-600' : 'text-emerald-700'
              }`}
            >
              {formatINR(balances.spendableBalance)}
            </p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-medium text-slate-500 uppercase">Savings Balance</p>
            <p
              className={`text-2xl font-bold mt-1 ${
                balances.savingsBalance < 0 ? 'text-red-600' : 'text-blue-700'
              }`}
            >
              {formatINR(balances.savingsBalance)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <div className="flex items-center gap-2 text-slate-900 font-semibold">
              <Wallet className="h-5 w-5 text-emerald-600" />
              <h3>Accounts ({data.accounts.length})</h3>
            </div>
            <ul className="divide-y divide-slate-100 text-sm">
              {data.accounts.map((acc) => {
                const bal = balances.accountBalances[acc.id] ?? acc.openingBalance;
                return (
                  <li key={acc.id} className="py-2 flex items-center justify-between">
                    <div>
                      <span className="font-medium">{acc.name}</span>
                      <span className="ml-2 text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                        {acc.type}
                      </span>
                    </div>
                    <span
                      className={`font-mono font-medium ${
                        bal < 0 ? 'text-red-600' : 'text-slate-900'
                      }`}
                    >
                      {formatINR(bal)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <div className="flex items-center gap-2 text-slate-900 font-semibold">
              <Database className="h-5 w-5 text-emerald-600" />
              <h3>Ledger Summary</h3>
            </div>
            <p className="text-sm text-slate-600">
              Income: <span className="font-mono font-medium text-emerald-700">{formatINR(balances.totalIncome)}</span>{' '}
              · Expenses:{' '}
              <span className="font-mono font-medium text-rose-700">{formatINR(balances.totalExpenses)}</span>{' '}
              · Transactions:{' '}
              <span className="font-medium">{data.transactions.length}</span>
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
