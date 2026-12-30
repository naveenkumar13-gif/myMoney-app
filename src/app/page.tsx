'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Alert,
  Button,
  Card,
  Empty,
  Progress,
  Select,
  Statistic,
  Tag,
  Typography,
} from 'antd';
import {
  ArrowRightOutlined,
  CalendarOutlined,
  PieChartOutlined,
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
import {
  buildDashboardAlerts,
  buildMonthlyMoneyFlowSeries,
  buildPersonalExpenseBreakdown,
} from '@/lib/engine/dashboard';
import {
  calculateFamilySummary,
  calculatePeriodFinancialOverview,
} from '@/lib/engine/family';
import { calculateBalances } from '@/lib/engine/ledger';
import { listBudgetPeriods, summarizeBudgetPeriod } from '@/lib/engine/periods';
import { formatINR, rupeesToPaise } from '@/lib/money';
import { useLedgerStore } from '@/store/ledgerStore';

export default function DashboardPage() {
  const data = useLedgerStore((s) => s.data);

  const latestDate = useMemo(() => {
    let maxDate = data.settings.trackingStartDate;
    for (const tx of data.transactions) {
      if (tx.date >= data.settings.trackingStartDate && tx.date > maxDate) {
        maxDate = tx.date;
      }
    }
    return maxDate;
  }, [data.settings.trackingStartDate, data.transactions]);

  const availablePeriods = useMemo(
    () =>
      listBudgetPeriods(
        data.settings.trackingStartDate,
        latestDate,
        data.settings.salaryDay
      ).reverse(),
    [data.settings.trackingStartDate, latestDate, data.settings.salaryDay]
  );

  const [selectedPeriodStart, setSelectedPeriodStart] = useState<string>('');
  const activePeriod =
    availablePeriods.find((p) => p.periodStart === selectedPeriodStart) ??
    availablePeriods[0];

  const periodStart = activePeriod?.periodStart ?? data.settings.trackingStartDate;
  const periodEnd = activePeriod?.periodEnd ?? data.settings.trackingStartDate;

  const balances = useMemo(
    () =>
      calculateBalances(
        data.accounts,
        data.transactions,
        data.settings.trackingStartDate
      ),
    [data.accounts, data.transactions, data.settings.trackingStartDate]
  );

  const periodSummary = useMemo(
    () =>
      summarizeBudgetPeriod(
        periodStart,
        periodEnd,
        data.accounts,
        data.transactions,
        data.settings.salaryAmount,
        data.settings.trackingStartDate
      ),
    [
      periodStart,
      periodEnd,
      data.accounts,
      data.transactions,
      data.settings.salaryAmount,
      data.settings.trackingStartDate,
    ]
  );

  const currentCommitment = useMemo(
    () =>
      data.familyCommitments.find(
        (c) => c.periodStart === periodStart && c.periodEnd === periodEnd
      ),
    [data.familyCommitments, periodStart, periodEnd]
  );

  const familySummary = useMemo(
    () =>
      calculateFamilySummary(
        currentCommitment,
        data.familyPayments,
        data.transactions,
        periodStart,
        periodEnd,
        data.settings.trackingStartDate
      ),
    [
      currentCommitment,
      data.familyPayments,
      data.transactions,
      periodStart,
      periodEnd,
      data.settings.trackingStartDate,
    ]
  );

  const overview = useMemo(
    () =>
      calculatePeriodFinancialOverview({
        availableFunds: periodSummary.availableWithCarryForward,
        familySummary,
        transactions: data.transactions,
        periodStart,
        periodEnd,
        trackingStartDate: data.settings.trackingStartDate,
      }),
    [
      periodSummary.availableWithCarryForward,
      familySummary,
      data.transactions,
      periodStart,
      periodEnd,
      data.settings.trackingStartDate,
    ]
  );

  const moneyFlowSeries = useMemo(
    () =>
      buildMonthlyMoneyFlowSeries({
        trackingStartDate: data.settings.trackingStartDate,
        endDate: latestDate,
        salaryDay: data.settings.salaryDay,
        accounts: data.accounts,
        transactions: data.transactions,
        familyCommitments: data.familyCommitments,
        familyPayments: data.familyPayments,
        plannedSalary: data.settings.salaryAmount,
      }),
    [
      data.settings.trackingStartDate,
      latestDate,
      data.settings.salaryDay,
      data.accounts,
      data.transactions,
      data.familyCommitments,
      data.familyPayments,
      data.settings.salaryAmount,
    ]
  );

  const personalBreakdown = useMemo(
    () =>
      buildPersonalExpenseBreakdown({
        categories: data.categories,
        transactions: data.transactions,
        familyCommitments: data.familyCommitments,
        familyPayments: data.familyPayments,
        periodStart,
        periodEnd,
        trackingStartDate: data.settings.trackingStartDate,
      }),
    [
      data.categories,
      data.transactions,
      data.familyCommitments,
      data.familyPayments,
      periodStart,
      periodEnd,
      data.settings.trackingStartDate,
    ]
  );

  const activeBudget = useMemo(
    () =>
      data.budgets.find(
        (b) => b.periodStart === periodStart && b.periodEnd === periodEnd
      ),
    [data.budgets, periodStart, periodEnd]
  );

  const allocatedPersonalTotal = useMemo(
    () =>
      activeBudget
        ? data.allocations
            .filter((a) => a.budgetId === activeBudget.id)
            .reduce((sum, a) => sum + a.amount, 0)
        : 0,
    [data.allocations, activeBudget]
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
        periodStart,
        periodEnd,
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
      periodStart,
      periodEnd,
      data.settings.trackingStartDate,
    ]
  );

  const accountById = useMemo(
    () => new Map(data.accounts.map((a) => [a.id, a])),
    [data.accounts]
  );

  const familyPaidPct =
    familySummary.plannedAmount > 0
      ? Math.min(
          100,
          Math.round((familySummary.paidAmount / familySummary.plannedAmount) * 100)
        )
      : familySummary.paidAmount > 0
        ? 100
        : 0;

  return (
    <AppShell>
      <div className="space-y-6">
        {/* Header + Period Filter */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Typography.Title level={3} className="!mb-0">
              Dashboard
            </Typography.Title>
            <Typography.Text type="secondary" className="text-sm">
              Monthly money flow at a glance
            </Typography.Text>
          </div>
          {availablePeriods.length > 0 && (
            <Select
              size="large"
              value={periodStart}
              onChange={setSelectedPeriodStart}
              className="min-w-[220px]"
              options={availablePeriods.map((p) => ({
                label: `${p.periodStart} → ${p.periodEnd}`,
                value: p.periodStart,
              }))}
            />
          )}
        </div>

        {/* 1. Three Prominent Primary Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card>
            <Statistic
              title="Income"
              value={formatINR(periodSummary.income)}
              styles={{
                content: { color: '#059669', fontWeight: 700, fontSize: 28 },
              }}
            />
            <Typography.Text type="secondary" className="text-xs mt-1 block">
              Recorded this period
            </Typography.Text>
          </Card>

          <Card>
            <Statistic
              title="Personal Expenses"
              value={formatINR(overview.personalExpenses)}
              styles={{
                content: { color: '#e11d48', fontWeight: 700, fontSize: 28 },
              }}
            />
            <Typography.Text type="secondary" className="text-xs mt-1 block">
              Excludes Family Support
            </Typography.Text>
          </Card>

          <Card>
            <Statistic
              title="Family Support"
              value={formatINR(overview.familyPaid)}
              styles={{
                content: { color: '#2563eb', fontWeight: 700, fontSize: 28 },
              }}
            />
            <Typography.Text type="secondary" className="text-xs mt-1 block">
              Actual family payments made
            </Typography.Text>
          </Card>
        </div>

        {/* Smaller Secondary Closing Balance Summary */}
        <Card size="small">
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <div className="flex items-center gap-2">
              <Typography.Text type="secondary">Actual Closing Balance:</Typography.Text>
              <Typography.Text
                strong
                className={`font-mono text-base ${
                  periodSummary.closingBalance < 0 ? 'text-red-600' : 'text-slate-900'
                }`}
              >
                {formatINR(periodSummary.closingBalance)}
              </Typography.Text>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
              <span>
                Opening:{' '}
                <strong className="font-mono text-slate-700">
                  {formatINR(periodSummary.openingBalance)}
                </strong>
              </span>
              <span>
                Total Outflow:{' '}
                <strong className="font-mono text-slate-700">
                  {formatINR(overview.totalActualExpenses)}
                </strong>
              </span>
            </div>
          </div>
        </Card>

        {/* 2. Main Chart — Income vs Personal Expenses vs Family Support */}
        <Card
          title="Income vs Personal Expenses vs Family Support"
          size="small"
          className="min-w-0"
        >
          <div className="h-64 sm:h-72 w-full min-w-0">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={moneyFlowSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} width={56} />
                <Tooltip
                  formatter={(value) => formatINR(rupeesToPaise(Number(value ?? 0)))}
                />
                <Legend />
                <Bar
                  dataKey="income"
                  name="Income"
                  fill="#059669"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="personalExpenses"
                  name="Personal Expenses"
                  fill="#e11d48"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="familySupport"
                  name="Family Support"
                  fill="#2563eb"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        {/* 3. Where Your Money Goes + 4. Family Support */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Card
            title="Where Your Money Goes"
            size="small"
            extra={
              <Link href="/transactions">
                <Button size="small" type="link">
                  Transactions
                </Button>
              </Link>
            }
          >
            {personalBreakdown.items.length === 0 ? (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description="No personal expenses recorded in this period."
              />
            ) : (
              <div className="space-y-3">
                {personalBreakdown.items.map((item) => (
                  <div key={item.categoryId} className="space-y-1">
                    <div className="flex items-center justify-between text-sm">
                      <Typography.Text strong>{item.name}</Typography.Text>
                      <div className="font-mono text-xs">
                        <strong>{formatINR(item.paise)}</strong>
                        <span className="text-slate-500 ml-1.5">({item.percent}%)</span>
                      </div>
                    </div>
                    <Progress
                      percent={Math.min(100, Math.round(item.percent))}
                      strokeColor="#e11d48"
                      size="small"
                      showInfo={false}
                    />
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card
            title="Family Support"
            size="small"
            extra={
              <Link href="/family">
                <Button size="small" type="link">
                  Manage
                </Button>
              </Link>
            }
          >
            <div className="grid grid-cols-3 gap-2 mb-4">
              <div className="rounded-lg bg-slate-50 p-2.5">
                <Typography.Text type="secondary" className="text-[11px] block">
                  Planned
                </Typography.Text>
                <span className="font-mono font-semibold text-sm">
                  {formatINR(familySummary.plannedAmount)}
                </span>
              </div>
              <div className="rounded-lg bg-slate-50 p-2.5">
                <Typography.Text type="secondary" className="text-[11px] block">
                  Paid
                </Typography.Text>
                <span className="font-mono font-semibold text-sm text-blue-700">
                  {formatINR(familySummary.paidAmount)}
                </span>
              </div>
              <div className="rounded-lg bg-slate-50 p-2.5">
                <Typography.Text type="secondary" className="text-[11px] block">
                  Remaining
                </Typography.Text>
                <span
                  className={`font-mono font-semibold text-sm ${
                    familySummary.remainingCommitment > 0
                      ? 'text-amber-600'
                      : 'text-emerald-700'
                  }`}
                >
                  {formatINR(familySummary.remainingCommitment)}
                </span>
              </div>
            </div>

            <Progress
              percent={familyPaidPct}
              strokeColor={
                familySummary.remainingCommitment === 0 ? '#059669' : '#2563eb'
              }
              size="small"
            />

            <div className="mt-4">
              <Typography.Text type="secondary" className="text-xs block mb-2">
                Recent Family Payments
              </Typography.Text>
              {familySummary.paymentTransactions.length === 0 ? (
                <Typography.Text type="secondary" className="text-xs">
                  No family payments recorded in this period.
                </Typography.Text>
              ) : (
                <div className="divide-y divide-slate-100">
                  {familySummary.paymentTransactions.slice(0, 4).map((tx) => (
                    <div
                      key={tx.id}
                      className="py-2 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-medium block truncate">
                          {tx.description || 'Family payment'}
                        </span>
                        <span className="text-slate-400 font-mono">
                          {tx.date} · {accountById.get(tx.accountId)?.name ?? 'Main'}
                        </span>
                      </div>
                      <Tag color="blue" className="font-mono !m-0">
                        {formatINR(tx.amount)}
                      </Tag>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>
        </div>

        {/* 5. Secondary Information (Alerts & Links to Budget / History / Adjustments) */}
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

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Link href="/budget">
            <Card hoverable size="small">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <PieChartOutlined className="text-xl text-emerald-600" />
                  <div>
                    <Typography.Text strong className="block">
                      Budget Planner
                    </Typography.Text>
                    <Typography.Text type="secondary" className="text-xs">
                      Capacity {formatINR(overview.personalBudgetCapacity)} · Allocated{' '}
                      {formatINR(allocatedPersonalTotal)}
                    </Typography.Text>
                  </div>
                </div>
                <ArrowRightOutlined className="text-slate-400" />
              </div>
            </Card>
          </Link>

          <Link href="/months">
            <Card hoverable size="small">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <CalendarOutlined className="text-xl text-emerald-600" />
                  <div>
                    <Typography.Text strong className="block">
                      Monthly History
                    </Typography.Text>
                    <Typography.Text type="secondary" className="text-xs">
                      Carry-forward &amp; past periods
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
                      Budget Adjustments
                    </Typography.Text>
                    <Typography.Text type="secondary" className="text-xs">
                      {data.proposals.length} proposal
                      {data.proposals.length === 1 ? '' : 's'}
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
