'use client';

import { useMemo } from 'react';
import { CalendarRange } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { listBudgetPeriods, summarizeBudgetPeriod } from '@/lib/engine/periods';
import { formatINR } from '@/lib/money';
import { useLedgerStore } from '@/store/ledgerStore';

export default function MonthsPage() {
  const data = useLedgerStore((s) => s.data);

  const summaries = useMemo(() => {
    const start = data.settings.trackingStartDate;
    let maxDate = start;
    for (const tx of data.transactions) {
      if (tx.date >= start && tx.date > maxDate) {
        maxDate = tx.date;
      }
    }
    const periods = listBudgetPeriods(start, maxDate, data.settings.salaryDay);
    return periods
      .map((p) =>
        summarizeBudgetPeriod(
          p.periodStart,
          p.periodEnd,
          data.accounts,
          data.transactions,
          data.settings.salaryAmount,
          data.settings.trackingStartDate
        )
      )
      .reverse();
  }, [
    data.settings.trackingStartDate,
    data.settings.salaryDay,
    data.settings.salaryAmount,
    data.accounts,
    data.transactions,
  ]);

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Months & Carry-Forward</h2>
          <p className="text-sm text-slate-600 mt-1">
            Each period&apos;s closing balance carries forward as the next period&apos;s opening balance, computed directly from transactions.
          </p>
        </div>

        <div className="space-y-4">
          {summaries.map((s) => (
            <section
              key={`${s.periodStart}-${s.periodEnd}`}
              className="bg-white rounded-xl border border-slate-200 p-5 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CalendarRange className="h-5 w-5 text-emerald-600" />
                  <h3 className="font-semibold text-slate-900 font-mono text-sm">
                    {s.periodStart} → {s.periodEnd}
                  </h3>
                </div>
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700">
                  {s.hasReceivedSalary
                    ? `Salary received: ${formatINR(s.actualSalaryReceived)}`
                    : `Planned salary: ${formatINR(s.effectiveSalary)}`}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
                <div className="rounded-lg bg-slate-50 p-3">
                  <div className="text-slate-500">Opening Balance</div>
                  <div className="font-mono font-semibold text-sm mt-0.5 text-slate-900">
                    {formatINR(s.openingBalance)}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 p-3">
                  <div className="text-slate-500">Income</div>
                  <div className="font-mono font-semibold text-sm mt-0.5 text-emerald-700">
                    {formatINR(s.income)}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 p-3">
                  <div className="text-slate-500">Expenses</div>
                  <div className="font-mono font-semibold text-sm mt-0.5 text-rose-700">
                    {formatINR(s.expenses)}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 p-3">
                  <div className="text-slate-500">To Savings</div>
                  <div className="font-mono font-semibold text-sm mt-0.5 text-blue-700">
                    {formatINR(s.savingsTransfersIn)}
                  </div>
                </div>
                <div className="rounded-lg bg-slate-50 p-3">
                  <div className="text-slate-500">Closing Balance</div>
                  <div
                    className={`font-mono font-semibold text-sm mt-0.5 ${
                      s.closingBalance < 0 ? 'text-red-600' : 'text-slate-900'
                    }`}
                  >
                    {formatINR(s.closingBalance)}
                  </div>
                </div>
                <div className="rounded-lg bg-emerald-50 p-3">
                  <div className="text-emerald-800">Available (Spendable)</div>
                  <div className="font-mono font-semibold text-sm mt-0.5 text-emerald-900">
                    {formatINR(s.availableWithCarryForward)}
                  </div>
                </div>
              </div>
            </section>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
