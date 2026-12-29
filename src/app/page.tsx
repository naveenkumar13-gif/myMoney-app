'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowRight,
  CalendarRange,
  Info,
  SlidersHorizontal,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AppShell } from '@/components/AppShell';
import { getBudgetPeriodForDate } from '@/lib/engine/budget';
import {
  buildBudgetUseSeries,
  buildCategoryBreakdown,
  buildDashboardAlerts,
  buildMonthlyChartSeries,
  buildWeeklyWidgetItems,
} from '@/lib/engine/dashboard';
import { calculateBalances } from '@/lib/engine/ledger';
import { formatINR } from '@/lib/money';
import { useLedgerStore } from '@/store/ledgerStore';

export default function DashboardPage() {
  const data = useLedgerStore((s) => s.data);

  const balances = useMemo(
    () =>
      calculateBalances(
        data.accounts,
        data.transactions,
        data.settings.trackingStartDate
      ),
    [data.accounts, data.transactions, data.settings.trackingStartDate]
  );

  const latestDate = useMemo(() => {
    let maxDate = data.settings.trackingStartDate;
    for (const tx of data.transactions) {
      if (tx.date >= data.settings.trackingStartDate && tx.date > maxDate) {
        maxDate = tx.date;
      }
    }
    return maxDate;
  }, [data.settings.trackingStartDate, data.transactions]);

  const period = useMemo(
    () => getBudgetPeriodForDate(latestDate, data.settings.salaryDay),
    [latestDate, data.settings.salaryDay]
  );

  const activeBudget = useMemo(
    () =>
      data.budgets.find(
        (b) => b.periodStart === period.periodStart && b.periodEnd === period.periodEnd
      ) ?? data.budgets[data.budgets.length - 1],
    [data.budgets, period.periodStart, period.periodEnd]
  );

  const activeAllocations = useMemo(
    () =>
      activeBudget
        ? data.allocations.filter((a) => a.budgetId === activeBudget.id)
        : [],
    [data.allocations, activeBudget]
  );

  const allocatedTotal = useMemo(
    () => activeAllocations.reduce((sum, a) => sum + a.amount, 0),
    [activeAllocations]
  );

  const monthlySeries = useMemo(
    () =>
      buildMonthlyChartSeries(
        data.settings.trackingStartDate,
        latestDate,
        data.settings.salaryDay,
        data.accounts,
        data.transactions,
        data.settings.salaryAmount
      ),
    [
      data.settings.trackingStartDate,
      latestDate,
      data.settings.salaryDay,
      data.accounts,
      data.transactions,
      data.settings.salaryAmount,
    ]
  );

  const categoryBreakdown = useMemo(
    () =>
      buildCategoryBreakdown(
        data.categories,
        data.transactions,
        period.periodStart,
        period.periodEnd,
        data.settings.trackingStartDate
      ),
    [
      data.categories,
      data.transactions,
      period.periodStart,
      period.periodEnd,
      data.settings.trackingStartDate,
    ]
  );

  const budgetUseSeries = useMemo(
    () =>
      buildBudgetUseSeries(
        activeAllocations,
        data.categories,
        data.transactions,
        data.accounts,
        period.periodStart,
        period.periodEnd,
        data.settings.trackingStartDate
      ),
    [
      activeAllocations,
      data.categories,
      data.transactions,
      data.accounts,
      period.periodStart,
      period.periodEnd,
      data.settings.trackingStartDate,
    ]
  );

  const weeklyWidgets = useMemo(
    () =>
      buildWeeklyWidgetItems(
        activeAllocations,
        data.categories,
        data.transactions,
        data.accounts,
        period.periodStart,
        period.periodEnd,
        latestDate,
        data.settings.trackingStartDate
      ),
    [
      activeAllocations,
      data.categories,
      data.transactions,
      data.accounts,
      period.periodStart,
      period.periodEnd,
      latestDate,
      data.settings.trackingStartDate,
    ]
  );

  const alerts = useMemo(
    () =>
      buildDashboardAlerts({
        spendableBalance: balances.spendableBalance,
        activeBudget,
        allocations: data.allocations,
        categories: data.categories,
        transactions: data.transactions,
        accounts: data.accounts,
        proposals: data.proposals,
        periodStart: period.periodStart,
        periodEnd: period.periodEnd,
        trackingStartDate: data.settings.trackingStartDate,
      }),
    [
      balances.spendableBalance,
      activeBudget,
      data.allocations,
      data.categories,
      data.transactions,
      data.accounts,
      data.proposals,
      period.periodStart,
      period.periodEnd,
      data.settings.trackingStartDate,
    ]
  );

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">Dashboard</h2>
            <p className="text-sm text-slate-600 mt-1">
              Period:{' '}
              <span className="font-mono font-medium">
                {period.periodStart} → {period.periodEnd}
              </span>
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

        {/* 6 Core Metric Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-medium text-slate-500 uppercase">Total Balance</p>
            <p
              className={`text-xl sm:text-2xl font-bold mt-1 ${
                balances.totalBalance < 0 ? 'text-red-600' : 'text-slate-900'
              }`}
            >
              {formatINR(balances.totalBalance)}
            </p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-medium text-slate-500 uppercase">Spendable Balance</p>
            <p
              className={`text-xl sm:text-2xl font-bold mt-1 ${
                balances.spendableBalance < 0 ? 'text-red-600' : 'text-emerald-700'
              }`}
            >
              {formatINR(balances.spendableBalance)}
            </p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-medium text-slate-500 uppercase">Savings</p>
            <p className="text-xl sm:text-2xl font-bold mt-1 text-blue-700">
              {formatINR(balances.savingsBalance)}
            </p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-medium text-slate-500 uppercase">Total Income</p>
            <p className="text-xl sm:text-2xl font-bold mt-1 text-emerald-700">
              {formatINR(balances.totalIncome)}
            </p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-medium text-slate-500 uppercase">Total Expenses</p>
            <p className="text-xl sm:text-2xl font-bold mt-1 text-rose-700">
              {formatINR(balances.totalExpenses)}
            </p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-medium text-slate-500 uppercase">Allocated Budget</p>
            <p className="text-xl sm:text-2xl font-bold mt-1 text-slate-900">
              {formatINR(allocatedTotal)}
            </p>
          </div>
        </div>

        {/* Alerts */}
        {alerts.length > 0 && (
          <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-2">
            <h3 className="text-sm font-semibold text-slate-900">Alerts</h3>
            <div className="space-y-2">
              {alerts.map((alert) => (
                <Link
                  key={alert.id}
                  href={alert.href}
                  className={`flex items-start justify-between gap-3 rounded-lg border px-3 py-2 text-xs transition-colors ${
                    alert.severity === 'danger'
                      ? 'border-red-200 bg-red-50 text-red-900 hover:bg-red-100'
                      : alert.severity === 'warning'
                        ? 'border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100'
                        : 'border-blue-200 bg-blue-50 text-blue-900 hover:bg-blue-100'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    {alert.severity === 'info' ? (
                      <Info className="h-4 w-4 mt-0.5 flex-shrink-0" />
                    ) : (
                      <AlertTriangle className="h-4 w-4 mt-0.5 flex-shrink-0" />
                    )}
                    <div>
                      <p className="font-semibold">{alert.title}</p>
                      <p className="opacity-90">{alert.detail}</p>
                    </div>
                  </div>
                  <ArrowRight className="h-4 w-4 flex-shrink-0 mt-0.5" />
                </Link>
              ))}
            </div>
          </section>
        )}

        {/* Weekly Limits Widget */}
        {weeklyWidgets.length > 0 && (
          <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Weekly Limits</h3>
              <Link href="/budget" className="text-xs font-medium text-emerald-700 hover:underline">
                View all weeks
              </Link>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {weeklyWidgets.map((w) => (
                <div
                  key={w.categoryId}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">{w.categoryName}</span>
                    <span className="text-slate-500">
                      Week {w.currentWeek.weekIndex} · {w.daysLeftInWeek}d left
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Weekly limit</span>
                    <span className="font-mono font-semibold">{formatINR(w.currentWeek.limit)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Spent this week</span>
                    <span className="font-mono">{formatINR(w.currentWeek.spent)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Remaining</span>
                    <span
                      className={`font-mono font-semibold ${
                        w.currentWeek.remaining < 0 ? 'text-red-600' : 'text-emerald-700'
                      }`}
                    >
                      {formatINR(w.currentWeek.remaining)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Charts */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Income vs Expense & Monthly Spending */}
          <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <h3 className="text-base font-semibold text-slate-900">
              Income vs. Expenses (Monthly)
            </h3>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="income" name="Income (₹)" fill="#059669" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expenses" name="Expenses (₹)" fill="#e11d48" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Category Breakdown */}
          <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <h3 className="text-base font-semibold text-slate-900">
              Spending by Category (Current Period)
            </h3>
            {categoryBreakdown.length === 0 ? (
              <p className="text-sm text-slate-500 py-16 text-center">
                No expenses recorded in this period yet.
              </p>
            ) : (
              <div className="h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={categoryBreakdown}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 12 }} />
                    <Tooltip />
                    <Bar dataKey="amount" name="Spent (₹)" fill="#0f172a" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>
        </div>

        {/* Budget Use Chart */}
        {budgetUseSeries.length > 0 && (
          <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <h3 className="text-base font-semibold text-slate-900">
              Budget Use (Allocated vs. Spent)
            </h3>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={budgetUseSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 12 }} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="allocated" name="Allocated (₹)" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="spent" name="Spent / Saved (₹)" fill="#0284c7" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        )}

        {/* History Links */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Link
            href="/months"
            className="bg-white rounded-xl border border-slate-200 p-4 hover:border-emerald-300 transition-colors flex items-center justify-between"
          >
            <div className="flex items-center gap-3">
              <CalendarRange className="h-5 w-5 text-emerald-600" />
              <div>
                <p className="font-semibold text-sm text-slate-900">Previous Months & Savings</p>
                <p className="text-xs text-slate-500">Compare monthly carry-forward and savings growth</p>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 text-slate-400" />
          </Link>

          <Link
            href="/adjustments"
            className="bg-white rounded-xl border border-slate-200 p-4 hover:border-emerald-300 transition-colors flex items-center justify-between"
          >
            <div className="flex items-center gap-3">
              <SlidersHorizontal className="h-5 w-5 text-emerald-600" />
              <div>
                <p className="font-semibold text-sm text-slate-900">Past Adjustments</p>
                <p className="text-xs text-slate-500">
                  {data.proposals.length} proposal{data.proposals.length === 1 ? '' : 's'} recorded
                </p>
              </div>
            </div>
            <ArrowRight className="h-4 w-4 text-slate-400" />
          </Link>
        </div>
      </div>
    </AppShell>
  );
}
