'use client';

import { useMemo } from 'react';
import Link from 'next/link';
import {
  Alert,
  Button,
  Card,
  Progress,
  Statistic,
  Tag,
  Typography,
} from 'antd';
import {
  ArrowRightOutlined,
  CalendarOutlined,
  PlusOutlined,
  SlidersOutlined,
} from '@ant-design/icons';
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
import { WeeklyLimitsSection } from '@/components/WeeklyLimitsSection';
import { getBudgetPeriodForDate } from '@/lib/engine/budget';
import {
  calculateFamilySummary,
  calculatePeriodFinancialOverview,
} from '@/lib/engine/family';
import {
  buildBudgetUseSeries,
  buildCategoryBreakdown,
  buildDashboardAlerts,
  buildMonthlyChartSeries,
  buildWeeklyWidgetItems,
} from '@/lib/engine/dashboard';
import { calculateBalances } from '@/lib/engine/ledger';
import { summarizeBudgetPeriod } from '@/lib/engine/periods';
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

  const periodSummary = useMemo(
    () =>
      summarizeBudgetPeriod(
        period.periodStart,
        period.periodEnd,
        data.accounts,
        data.transactions,
        data.settings.salaryAmount,
        data.settings.trackingStartDate
      ),
    [
      period.periodStart,
      period.periodEnd,
      data.accounts,
      data.transactions,
      data.settings.salaryAmount,
      data.settings.trackingStartDate,
    ]
  );

  const currentCommitment = useMemo(
    () =>
      data.familyCommitments.find(
        (c) => c.periodStart === period.periodStart && c.periodEnd === period.periodEnd
      ),
    [data.familyCommitments, period.periodStart, period.periodEnd]
  );

  const familySummary = useMemo(
    () =>
      calculateFamilySummary(
        currentCommitment,
        data.familyPayments,
        data.transactions,
        period.periodStart,
        period.periodEnd,
        data.settings.trackingStartDate
      ),
    [
      currentCommitment,
      data.familyPayments,
      data.transactions,
      period.periodStart,
      period.periodEnd,
      data.settings.trackingStartDate,
    ]
  );

  const overview = useMemo(
    () =>
      calculatePeriodFinancialOverview({
        availableFunds: periodSummary.availableWithCarryForward,
        familySummary,
        transactions: data.transactions,
        periodStart: period.periodStart,
        periodEnd: period.periodEnd,
        trackingStartDate: data.settings.trackingStartDate,
      }),
    [
      periodSummary.availableWithCarryForward,
      familySummary,
      data.transactions,
      period.periodStart,
      period.periodEnd,
      data.settings.trackingStartDate,
    ]
  );

  const recentTransactions = useMemo(
    () =>
      [...data.transactions]
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 5),
    [data.transactions]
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
            <Typography.Title level={3} className="!mb-0">
              Dashboard
            </Typography.Title>
            <Typography.Text type="secondary" className="text-sm">
              Period:{' '}
              <span className="font-mono font-medium">
                {period.periodStart} → {period.periodEnd}
              </span>
            </Typography.Text>
          </div>
          <Link href="/transactions">
            <Button type="primary" size="large" icon={<PlusOutlined />} className="!min-h-[44px]">
              Add Transaction
            </Button>
          </Link>
        </div>

        {/* 7 Primary Financial Summary Cards (Section 5) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <Card size="small">
            <Statistic
              title="Monthly Income"
              value={formatINR(periodSummary.income)}
              styles={{ content: { color: '#059669', fontWeight: 700 } }}
            />
          </Card>
          <Card size="small">
            <Statistic
              title="Planned Family Commitment"
              value={formatINR(overview.plannedFamilyCommitment)}
              styles={{ content: { fontWeight: 700 } }}
            />
          </Card>
          <Card size="small">
            <Statistic
              title="Family Amount Paid"
              value={formatINR(overview.familyPaid)}
              styles={{ content: { color: '#059669', fontWeight: 700 } }}
            />
          </Card>
          <Card size="small">
            <Statistic
              title="Remaining Family Commitment"
              value={formatINR(overview.remainingFamilyCommitment)}
              styles={{
                content: {
                  color: overview.remainingFamilyCommitment > 0 ? '#d97706' : '#059669',
                  fontWeight: 700,
                },
              }}
            />
          </Card>
          <Card size="small">
            <Statistic
              title="Personal Budget Capacity"
              value={formatINR(overview.personalBudgetCapacity)}
              styles={{
                content: {
                  color: overview.personalBudgetCapacity < 0 ? '#dc2626' : '#1d4ed8',
                  fontWeight: 700,
                },
              }}
            />
          </Card>
          <Card size="small">
            <Statistic
              title="Actual Personal Expenses"
              value={formatINR(overview.personalExpenses)}
              styles={{ content: { color: '#be123c', fontWeight: 700 } }}
            />
          </Card>
          <Card size="small">
            <Statistic
              title="Actual Closing Balance"
              value={formatINR(periodSummary.closingBalance)}
              styles={{
                content: {
                  color: periodSummary.closingBalance < 0 ? '#dc2626' : '#0f172a',
                  fontWeight: 700,
                },
              }}
            />
          </Card>
          <Card size="small">
            <Statistic
              title="Allocated Personal Budget"
              value={formatINR(allocatedTotal)}
              styles={{ content: { color: '#0f172a', fontWeight: 700 } }}
            />
          </Card>
        </div>

        {/* Family Commitment Progress */}
        <Card
          size="small"
          title="Family Commitment Progress"
          extra={
            <Link href="/family">
              <Button size="small" type="link">
                Manage family
              </Button>
            </Link>
          }
        >
          <div className="flex flex-wrap justify-between text-xs text-slate-600 mb-1">
            <span>
              Paid <strong className="font-mono">{formatINR(overview.familyPaid)}</strong> of{' '}
              <strong className="font-mono">{formatINR(overview.plannedFamilyCommitment)}</strong>
            </span>
            <span>
              Remaining:{' '}
              <strong className="font-mono">{formatINR(overview.remainingFamilyCommitment)}</strong>
            </span>
          </div>
          <Progress
            percent={
              overview.plannedFamilyCommitment > 0
                ? Math.min(
                    100,
                    Math.round((overview.familyPaid / overview.plannedFamilyCommitment) * 100)
                  )
                : overview.familyPaid > 0
                  ? 100
                  : 0
            }
            strokeColor={overview.remainingFamilyCommitment === 0 ? '#059669' : '#0284c7'}
            size="small"
          />
        </Card>

        {/* Alerts */}
        {alerts.length > 0 && (
          <Card title="Alerts" size="small">
            <div className="space-y-2">
              {alerts.map((alert) => (
                <Alert
                  key={alert.id}
                  showIcon
                  type={
                    alert.severity === 'danger'
                      ? 'error'
                      : alert.severity === 'warning'
                        ? 'warning'
                        : 'info'
                  }
                  title={alert.title}
                  description={alert.detail}
                  action={
                    <Link href={alert.href}>
                      <Button size="small" type="link" icon={<ArrowRightOutlined />}>
                        Open
                      </Button>
                    </Link>
                  }
                />
              ))}
            </div>
          </Card>
        )}

        {/* Weekly Limits Widget */}
        <WeeklyLimitsSection
          items={weeklyWidgets}
          extra={
            <Link href="/budget">
              <Button size="small" type="link">
                View budget
              </Button>
            </Link>
          }
        />

        {/* Recharts inside Ant Design Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card title="Income vs. Expenses (Monthly)" size="small" className="min-w-0">
            <div className="h-60 sm:h-64 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlySeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} width={48} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="income" name="Income (₹)" fill="#059669" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="expenses" name="Expenses (₹)" fill="#e11d48" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          <Card title="Spending by Category (Current Period)" size="small" className="min-w-0">
            {categoryBreakdown.length === 0 ? (
              <div className="py-16 text-center text-slate-500 text-sm">
                No expenses recorded in this period yet.
              </div>
            ) : (
              <div className="h-60 sm:h-64 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={categoryBreakdown}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 12 }} width={48} />
                    <Tooltip />
                    <Bar dataKey="amount" name="Spent (₹)" fill="#0f172a" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>
        </div>

        {budgetUseSeries.length > 0 && (
          <Card title="Budget Use (Allocated vs. Spent)" size="small" className="min-w-0">
            <div className="h-60 sm:h-64 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={budgetUseSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 12 }} width={48} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="allocated" name="Allocated (₹)" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="spent" name="Spent / Saved (₹)" fill="#0284c7" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>
        )}

        {/* Recent Transactions */}
        <Card
          size="small"
          title="Recent Transactions"
          extra={
            <Link href="/transactions">
              <Button size="small" type="link">
                View all
              </Button>
            </Link>
          }
        >
          {recentTransactions.length === 0 ? (
            <Typography.Text type="secondary" className="text-xs">
              No transactions recorded yet.
            </Typography.Text>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentTransactions.map((tx) => {
                const cat = data.categories.find((c) => c.id === tx.categoryId);
                return (
                  <div key={tx.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <Tag
                        color={
                          tx.type === 'income' ? 'green' : tx.type === 'expense' ? 'red' : 'blue'
                        }
                      >
                        {tx.type}
                      </Tag>
                      <span className="font-medium">{tx.description || cat?.name || tx.type}</span>
                      <span className="ml-2 text-slate-400 font-mono">{tx.date}</span>
                    </div>
                    <span className="font-mono font-semibold flex-shrink-0">
                      {tx.type === 'income' || tx.type === 'transferIn' ? '+' : '-'}
                      {formatINR(tx.amount)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        {/* History Links */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Link href="/months">
            <Card hoverable size="small">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <CalendarOutlined className="text-xl text-emerald-600" />
                  <div>
                    <Typography.Text strong className="block">
                      Previous Months & Savings
                    </Typography.Text>
                    <Typography.Text type="secondary" className="text-xs">
                      Compare monthly carry-forward and savings growth
                    </Typography.Text>
                  </div>
                </div>
                <ArrowRightOutlined className="text-slate-400" />
              </div>
            </Card>
          </Link>

          <Link href="/adjustments">
            <Card hoverable size="small">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <SlidersOutlined className="text-xl text-emerald-600" />
                  <div>
                    <Typography.Text strong className="block">
                      Past Adjustments
                    </Typography.Text>
                    <Typography.Text type="secondary" className="text-xs">
                      {data.proposals.length} proposal{data.proposals.length === 1 ? '' : 's'} recorded
                    </Typography.Text>
                  </div>
                </div>
                <ArrowRightOutlined className="text-slate-400" />
              </div>
            </Card>
          </Link>
        </div>
      </div>
    </AppShell>
  );
}
