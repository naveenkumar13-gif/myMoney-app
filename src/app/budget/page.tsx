'use client';

import { useMemo, useState } from 'react';
import {
  Alert,
  App as AntdApp,
  Button,
  Card,
  InputNumber,
  Progress,
  Radio,
  Statistic,
  Switch,
  Table,
  Tag,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  LockOutlined,
  ReloadOutlined,
  SaveOutlined,
} from '@ant-design/icons';
import { AppShell } from '@/components/AppShell';
import { WeeklyLimitsSection } from '@/components/WeeklyLimitsSection';
import {
  allocateByPercentage,
  evaluateBudgetAllocations,
  getBudgetPeriodForDate,
  validateBudgetTotal,
} from '@/lib/engine/budget';
import { buildWeeklyWidgetItems } from '@/lib/engine/dashboard';
import { calculateFamilySummary } from '@/lib/engine/family';
import { summarizeBudgetPeriod } from '@/lib/engine/periods';
import { formatINR, paiseToRupees, rupeesToPaise } from '@/lib/money';
import { useLedgerStore } from '@/store/ledgerStore';
import type { Allocation, BudgetMethod, TemplateItem } from '@/types/models';

interface DraftRow {
  categoryId: string;
  percent: number;
  amountRupees: number;
  locked: boolean;
  priority: number;
  minimumRupees: number;
  weekly: boolean;
}

function buildRowsFromTemplate(
  template: TemplateItem[],
  salaryPaise: number,
  budgetableCategories: Array<{ id: string }>
): DraftRow[] {
  const byId = new Map(template.map((t) => [t.categoryId, t]));
  const percentAllocations = allocateByPercentage(
    salaryPaise,
    template.map((t) => ({ categoryId: t.categoryId, percent: t.percent, priority: t.priority }))
  );

  return budgetableCategories.map((cat, idx) => {
    const t = byId.get(cat.id);
    if (t) {
      const paise = percentAllocations[cat.id] ?? t.amount;
      return {
        categoryId: cat.id,
        percent: t.percent,
        amountRupees: paiseToRupees(paise),
        locked: t.locked,
        priority: t.priority,
        minimumRupees: paiseToRupees(t.minimum),
        weekly: t.weekly,
      };
    }
    return {
      categoryId: cat.id,
      percent: 0,
      amountRupees: 0,
      locked: false,
      priority: 10 + idx,
      minimumRupees: 0,
      weekly: false,
    };
  });
}

function buildRowsFromAllocations(
  allocations: Allocation[],
  budgetableCategories: Array<{ id: string }>
): DraftRow[] {
  const byId = new Map(allocations.map((a) => [a.categoryId, a]));
  return budgetableCategories.map((cat, idx) => {
    const a = byId.get(cat.id);
    if (a) {
      return {
        categoryId: cat.id,
        percent: a.percent,
        amountRupees: paiseToRupees(a.amount),
        locked: a.locked,
        priority: a.priority,
        minimumRupees: paiseToRupees(a.minimum),
        weekly: a.weekly,
      };
    }
    return {
      categoryId: cat.id,
      percent: 0,
      amountRupees: 0,
      locked: false,
      priority: 10 + idx,
      minimumRupees: 0,
      weekly: false,
    };
  });
}

export default function BudgetPage() {
  const { message } = AntdApp.useApp();
  const data = useLedgerStore((s) => s.data);
  const saveBudget = useLedgerStore((s) => s.saveBudget);
  const updateDefaultTemplate = useLedgerStore((s) => s.updateDefaultTemplate);

  const period = useMemo(
    () => getBudgetPeriodForDate(data.settings.trackingStartDate, data.settings.salaryDay),
    [data.settings.trackingStartDate, data.settings.salaryDay]
  );

  const budgetableCategories = useMemo(
    () =>
      data.categories.filter(
        (c) =>
          c.isActive &&
          c.id !== 'cat-family' &&
          (c.type === 'expense' || c.type === 'savings')
      ),
    [data.categories]
  );

  const existingBudget = useMemo(
    () =>
      data.budgets.find(
        (b) => b.periodStart === period.periodStart && b.periodEnd === period.periodEnd
      ),
    [data.budgets, period.periodStart, period.periodEnd]
  );

  const existingAllocations = useMemo(
    () =>
      existingBudget
        ? data.allocations.filter((a) => a.budgetId === existingBudget.id)
        : [],
    [data.allocations, existingBudget]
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

  const effectiveSalary = periodSummary.effectiveSalary;
  const personalBudgetCapacity = Math.max(
    0,
    periodSummary.availableWithCarryForward - familySummary.plannedAmount
  );
  const availableFunds = personalBudgetCapacity;

  const [method, setMethod] = useState<BudgetMethod>(existingBudget?.method ?? 'percentage');
  const [rows, setRows] = useState<DraftRow[]>(() =>
    existingAllocations.length > 0
      ? buildRowsFromAllocations(existingAllocations, budgetableCategories)
      : buildRowsFromTemplate(
          data.settings.defaultTemplate,
          data.settings.salaryAmount,
          budgetableCategories
        )
  );
  const [budgetError, setBudgetError] = useState<string | null>(null);

  const computedAllocations: Allocation[] = useMemo(() => {
    const budgetId = existingBudget?.id ?? 'preview';
    if (method === 'percentage') {
      const paiseMap = allocateByPercentage(
        personalBudgetCapacity,
        rows.map((r) => ({ categoryId: r.categoryId, percent: r.percent, priority: r.priority }))
      );
      return rows.map((r) => ({
        budgetId,
        categoryId: r.categoryId,
        amount: paiseMap[r.categoryId] ?? 0,
        percent: r.percent,
        locked: r.locked,
        priority: r.priority,
        minimum: Math.max(0, rupeesToPaise(r.minimumRupees || 0)),
        weekly: r.weekly,
      }));
    }

    return rows.map((r) => {
      const amount = Math.max(0, rupeesToPaise(r.amountRupees || 0));
      const percent =
        personalBudgetCapacity > 0
          ? Math.round((amount / personalBudgetCapacity) * 1000) / 10
          : 0;
      return {
        budgetId,
        categoryId: r.categoryId,
        amount,
        percent,
        locked: r.locked,
        priority: r.priority,
        minimum: Math.max(0, rupeesToPaise(r.minimumRupees || 0)),
        weekly: r.weekly,
      };
    });
  }, [existingBudget?.id, method, rows, personalBudgetCapacity]);

  const budgetValidation = useMemo(
    () => validateBudgetTotal(computedAllocations, availableFunds),
    [computedAllocations, availableFunds]
  );

  const evaluation = useMemo(
    () =>
      evaluateBudgetAllocations(
        computedAllocations.filter((a) => a.amount > 0),
        data.categories,
        data.transactions,
        data.accounts,
        period.periodStart,
        period.periodEnd,
        data.settings.trackingStartDate
      ),
    [
      computedAllocations,
      data.categories,
      data.transactions,
      data.accounts,
      period.periodStart,
      period.periodEnd,
      data.settings.trackingStartDate,
    ]
  );

  const weeklyWidgetItems = useMemo(() => {
    let refDate = data.settings.trackingStartDate;
    for (const tx of data.transactions) {
      if (tx.date >= period.periodStart && tx.date <= period.periodEnd && tx.date > refDate) {
        refDate = tx.date;
      }
    }
    return buildWeeklyWidgetItems(
      computedAllocations,
      data.categories,
      data.transactions,
      data.accounts,
      period.periodStart,
      period.periodEnd,
      refDate,
      data.settings.trackingStartDate
    );
  }, [
    computedAllocations,
    data.categories,
    data.transactions,
    data.accounts,
    period.periodStart,
    period.periodEnd,
    data.settings.trackingStartDate,
  ]);

  const categoryById = useMemo(
    () => new Map(data.categories.map((c) => [c.id, c])),
    [data.categories]
  );

  function updateRow(categoryId: string, patch: Partial<DraftRow>) {
    setBudgetError(null);
    setRows((prev) =>
      prev.map((r) => (r.categoryId === categoryId ? { ...r, ...patch } : r))
    );
  }

  function handleLoadTemplate() {
    setRows(
      buildRowsFromTemplate(
        data.settings.defaultTemplate,
        personalBudgetCapacity,
        budgetableCategories
      )
    );
    setMethod('percentage');
    setBudgetError(null);
    message.info('Loaded default template.');
  }

  function handleSaveBudget() {
    setBudgetError(null);
    if (!budgetValidation.valid) {
      setBudgetError(
        `Total allocated (${formatINR(budgetValidation.totalAllocated)}) exceeds available funds (${formatINR(budgetValidation.availableFunds)}).`
      );
      return;
    }
    const ok = saveBudget({
      periodStart: period.periodStart,
      periodEnd: period.periodEnd,
      method,
      allocations: computedAllocations.map(({ budgetId: _omit, ...rest }) => {
        void _omit;
        return rest;
      }),
    });
    if (ok) {
      message.success('Budget saved for this month.');
    }
  }

  function handleSaveAsDefaultTemplate() {
    const template: TemplateItem[] = computedAllocations
      .filter((a) => a.amount > 0 || a.percent > 0)
      .map((a) => ({
        categoryId: a.categoryId,
        percent: a.percent,
        amount: a.amount,
        locked: a.locked,
        priority: a.priority,
        minimum: a.minimum,
        weekly: a.weekly,
      }));
    if (updateDefaultTemplate(template)) {
      message.success('Default template updated.');
    }
  }

  const columns: ColumnsType<DraftRow> = [
    {
      title: 'Category',
      key: 'category',
      fixed: 'left',
      render: (_, row) => {
        const cat = categoryById.get(row.categoryId);
        return (
          <div className="flex items-center gap-1.5">
            <span className="font-medium">{cat?.name ?? row.categoryId}</span>
            {cat?.type === 'savings' && <Tag color="blue">transfers</Tag>}
          </div>
        );
      },
    },
    {
      title: method === 'percentage' ? 'Percent (%)' : 'Amount (₹)',
      key: 'input',
      render: (_, row) =>
        method === 'percentage' ? (
          <InputNumber
            min={0}
            max={100}
            step={0.5}
            value={row.percent}
            onChange={(val) => updateRow(row.categoryId, { percent: Number(val ?? 0) })}
            className="w-24 font-mono"
          />
        ) : (
          <InputNumber
            min={0}
            value={row.amountRupees}
            onChange={(val) => updateRow(row.categoryId, { amountRupees: Number(val ?? 0) })}
            className="w-28 font-mono"
          />
        ),
    },
    {
      title: 'Allocated',
      key: 'allocated',
      render: (_, row) => {
        const comp = computedAllocations.find((a) => a.categoryId === row.categoryId);
        return <span className="font-mono">{formatINR(comp?.amount ?? 0)}</span>;
      },
    },
    {
      title: 'Min (₹)',
      key: 'minimum',
      render: (_, row) => (
        <InputNumber
          min={0}
          value={row.minimumRupees}
          onChange={(val) => updateRow(row.categoryId, { minimumRupees: Number(val ?? 0) })}
          className="w-24 font-mono"
        />
      ),
    },
    {
      title: 'Priority',
      key: 'priority',
      render: (_, row) => (
        <InputNumber
          min={1}
          value={row.priority}
          onChange={(val) =>
            updateRow(row.categoryId, { priority: Math.max(1, Number(val ?? 1)) })
          }
          className="w-16 font-mono"
        />
      ),
    },
    {
      title: 'Locked',
      key: 'locked',
      render: (_, row) => (
        <Switch
          size="small"
          checked={row.locked}
          onChange={(checked) => updateRow(row.categoryId, { locked: checked })}
          aria-label={`Lock ${categoryById.get(row.categoryId)?.name ?? row.categoryId}`}
        />
      ),
    },
    {
      title: 'Weekly',
      key: 'weekly',
      render: (_, row) => (
        <Switch
          size="small"
          checked={row.weekly}
          onChange={(checked) => updateRow(row.categoryId, { weekly: checked })}
          aria-label={`Weekly limit for ${categoryById.get(row.categoryId)?.name ?? row.categoryId}`}
        />
      ),
    },
  ];

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Typography.Title level={3} className="!mb-0">
              Budget Planner
            </Typography.Title>
            <Typography.Text type="secondary" className="text-sm">
              Period:{' '}
              <span className="font-mono font-medium">
                {period.periodStart} to {period.periodEnd}
              </span>{' '}
              · {periodSummary.hasReceivedSalary ? 'Actual Salary Received:' : 'Planned Salary:'}{' '}
              <span className="font-mono font-medium">{formatINR(effectiveSalary)}</span>
            </Typography.Text>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button icon={<ReloadOutlined />} onClick={handleLoadTemplate}>
              Load Default Template
            </Button>
            <Button onClick={handleSaveAsDefaultTemplate}>Save as Template</Button>
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Card size="small">
            <Statistic
              title="Personal Budget Capacity"
              value={formatINR(availableFunds)}
              styles={{ content: { color: '#1d4ed8', fontWeight: 700 } }}
            />
          </Card>
          <Card size="small">
            <Statistic
              title="Allocated"
              value={formatINR(evaluation.totalAllocated)}
              styles={{
                content: {
                  color: !budgetValidation.valid ? '#dc2626' : '#0f172a',
                  fontWeight: 700,
                },
              }}
            />
          </Card>
          <Card size="small">
            <Statistic
              title="Spent / Saved"
              value={formatINR(evaluation.totalSpent)}
              styles={{ content: { color: '#be123c', fontWeight: 700 } }}
            />
          </Card>
          <Card size="small">
            <Statistic
              title="Remaining"
              value={formatINR(evaluation.totalRemaining)}
              styles={{
                content: {
                  color: evaluation.totalRemaining < 0 ? '#dc2626' : '#059669',
                  fontWeight: 700,
                },
              }}
            />
          </Card>
        </div>

        {budgetError && (
          <Alert type="error" showIcon title={budgetError} />
        )}

        {/* Allocation Editor Table */}
        <Card
          size="small"
          title="Category Allocations"
          extra={
            <div className="flex flex-wrap items-center gap-2">
              <Radio.Group
                value={method}
                onChange={(e) => setMethod(e.target.value as BudgetMethod)}
                optionType="button"
                buttonStyle="solid"
                size="small"
                options={[
                  { label: 'Percentage', value: 'percentage' },
                  { label: 'Fixed', value: 'fixed' },
                ]}
              />
              <Button
                type="primary"
                size="small"
                icon={<SaveOutlined />}
                onClick={handleSaveBudget}
              >
                Save Budget
              </Button>
            </div>
          }
        >
          <Table
            rowKey="categoryId"
            columns={columns}
            dataSource={rows}
            pagination={false}
            size="small"
            scroll={{ x: 'max-content' }}
          />
        </Card>

        {/* Budget Progress */}
        <Card size="small" title="Budget Progress">
          <div className="space-y-4">
            {evaluation.items.map((item) => {
              const tagColor =
                item.status === 'Exceeded'
                  ? 'red'
                  : item.status === 'Approaching limit'
                    ? 'orange'
                    : 'green';
              const strokeColor =
                item.status === 'Exceeded'
                  ? '#dc2626'
                  : item.status === 'Approaching limit'
                    ? '#d97706'
                    : '#059669';

              return (
                <div key={item.allocation.categoryId} className="space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Typography.Text strong>
                        {item.category?.name ?? item.allocation.categoryId}
                      </Typography.Text>
                      {item.allocation.locked && (
                        <LockOutlined className="text-slate-400 text-xs" />
                      )}
                      <Tag color={tagColor}>{item.status}</Tag>
                    </div>
                    <div className="font-mono text-sm">
                      <strong>{formatINR(item.spent)}</strong>
                      <span className="text-slate-400"> / {formatINR(item.allocated)}</span>
                    </div>
                  </div>
                  <Progress
                    percent={Math.min(100, Math.round(item.percentUsed))}
                    strokeColor={strokeColor}
                    status={item.status === 'Exceeded' ? 'exception' : 'normal'}
                    size="small"
                  />
                  <Typography.Text type="secondary" className="text-xs">
                    {item.percentUsed}% used · Remaining:{' '}
                    <span
                      className={`font-mono font-medium ${
                        item.remaining < 0 ? 'text-red-600' : 'text-slate-700'
                      }`}
                    >
                      {formatINR(item.remaining)}
                    </span>
                  </Typography.Text>
                </div>
              );
            })}
          </div>
        </Card>

        {/* Weekly Limits (3 cards per row on desktop, 1 on phones) */}
        <WeeklyLimitsSection items={weeklyWidgetItems} />
      </div>
    </AppShell>
  );
}
