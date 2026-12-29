'use client';

import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Lock, RotateCcw, Save } from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import {
  allocateByPercentage,
  calculateWeeklyLimitsForCategory,
  evaluateBudgetAllocations,
  getBudgetPeriodForDate,
  validateBudgetTotal,
} from '@/lib/engine/budget';
import { summarizeBudgetPeriod } from '@/lib/engine/periods';
import { formatINR, paiseToRupees, rupeesToPaise } from '@/lib/money';
import { useLedgerStore } from '@/store/ledgerStore';
import type { Allocation, BudgetMethod, TemplateItem } from '@/types/models';

interface DraftRow {
  categoryId: string;
  percent: number;
  amountRupees: string;
  locked: boolean;
  priority: number;
  minimumRupees: string;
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
        amountRupees: String(paiseToRupees(paise)),
        locked: t.locked,
        priority: t.priority,
        minimumRupees: String(paiseToRupees(t.minimum)),
        weekly: t.weekly,
      };
    }
    return {
      categoryId: cat.id,
      percent: 0,
      amountRupees: '0',
      locked: false,
      priority: 10 + idx,
      minimumRupees: '0',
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
        amountRupees: String(paiseToRupees(a.amount)),
        locked: a.locked,
        priority: a.priority,
        minimumRupees: String(paiseToRupees(a.minimum)),
        weekly: a.weekly,
      };
    }
    return {
      categoryId: cat.id,
      percent: 0,
      amountRupees: '0',
      locked: false,
      priority: 10 + idx,
      minimumRupees: '0',
      weekly: false,
    };
  });
}

export default function BudgetPage() {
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
        (c) => c.isActive && (c.type === 'expense' || c.type === 'savings')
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
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [budgetError, setBudgetError] = useState<string | null>(null);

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

  const effectiveSalary = periodSummary.effectiveSalary;
  const availableFunds = periodSummary.availableWithCarryForward;

  const computedAllocations: Allocation[] = useMemo(() => {
    const budgetId = existingBudget?.id ?? 'preview';
    if (method === 'percentage') {
      const paiseMap = allocateByPercentage(
        effectiveSalary,
        rows.map((r) => ({ categoryId: r.categoryId, percent: r.percent, priority: r.priority }))
      );
      return rows.map((r) => ({
        budgetId,
        categoryId: r.categoryId,
        amount: paiseMap[r.categoryId] ?? 0,
        percent: r.percent,
        locked: r.locked,
        priority: r.priority,
        minimum: Math.max(0, rupeesToPaise(Number(r.minimumRupees) || 0)),
        weekly: r.weekly,
      }));
    }

    return rows.map((r) => {
      const amount = Math.max(0, rupeesToPaise(Number(r.amountRupees) || 0));
      const percent =
        effectiveSalary > 0
          ? Math.round((amount / effectiveSalary) * 1000) / 10
          : 0;
      return {
        budgetId,
        categoryId: r.categoryId,
        amount,
        percent,
        locked: r.locked,
        priority: r.priority,
        minimum: Math.max(0, rupeesToPaise(Number(r.minimumRupees) || 0)),
        weekly: r.weekly,
      };
    });
  }, [existingBudget?.id, method, rows, effectiveSalary]);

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

  const weeklyCategories = useMemo(
    () =>
      evaluation.items.filter((item) => item.allocation.weekly && item.allocated > 0),
    [evaluation.items]
  );

  const categoryById = useMemo(
    () => new Map(data.categories.map((c) => [c.id, c])),
    [data.categories]
  );

  function updateRow(categoryId: string, patch: Partial<DraftRow>) {
    setSaveMessage(null);
    setBudgetError(null);
    setRows((prev) =>
      prev.map((r) => (r.categoryId === categoryId ? { ...r, ...patch } : r))
    );
  }

  function handleLoadTemplate() {
    setRows(
      buildRowsFromTemplate(
        data.settings.defaultTemplate,
        effectiveSalary,
        budgetableCategories
      )
    );
    setMethod('percentage');
    setSaveMessage(null);
    setBudgetError(null);
  }

  function handleSaveBudget() {
    setBudgetError(null);
    setSaveMessage(null);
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
      setSaveMessage('Budget saved for this month.');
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
      setSaveMessage('Default template updated.');
    }
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">Budget Planner</h2>
            <p className="text-sm text-slate-600 mt-1">
              Period:{' '}
              <span className="font-mono font-medium">
                {period.periodStart} to {period.periodEnd}
              </span>{' '}
              · {periodSummary.hasReceivedSalary ? 'Actual Salary Received:' : 'Planned Salary:'}{' '}
              <span className="font-mono font-medium">
                {formatINR(effectiveSalary)}
              </span>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleLoadTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Load Default Template
            </button>
            <button
              type="button"
              onClick={handleSaveAsDefaultTemplate}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Save as Template
            </button>
          </div>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-medium text-slate-500 uppercase">Available Funds</p>
            <p className="text-xl font-bold mt-1 text-slate-900">{formatINR(availableFunds)}</p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-medium text-slate-500 uppercase">Allocated</p>
            <p
              className={`text-xl font-bold mt-1 ${
                !budgetValidation.valid ? 'text-red-600' : 'text-slate-900'
              }`}
            >
              {formatINR(evaluation.totalAllocated)}
            </p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-medium text-slate-500 uppercase">Spent / Saved</p>
            <p className="text-xl font-bold mt-1 text-rose-700">{formatINR(evaluation.totalSpent)}</p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-medium text-slate-500 uppercase">Remaining</p>
            <p
              className={`text-xl font-bold mt-1 ${
                evaluation.totalRemaining < 0 ? 'text-red-600' : 'text-emerald-700'
              }`}
            >
              {formatINR(evaluation.totalRemaining)}
            </p>
          </div>
        </div>

        {budgetError && (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-red-600 flex-shrink-0" />
            <span>{budgetError}</span>
          </div>
        )}

        {saveMessage && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-600 flex-shrink-0" />
            <span>{saveMessage}</span>
          </div>
        )}

        {/* Allocation Editor */}
        <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-semibold text-slate-900">Category Allocations</h3>
            <div className="flex items-center gap-3">
              <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50">
                {(['percentage', 'fixed'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMethod(m)}
                    className={`px-3 py-1 rounded-md text-xs font-medium capitalize ${
                      method === m
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleSaveBudget}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700"
              >
                <Save className="h-3.5 w-3.5" />
                Save Budget
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2 pr-3">{method === 'percentage' ? 'Percent (%)' : 'Amount (₹)'}</th>
                  <th className="py-2 pr-3">Allocated</th>
                  <th className="py-2 pr-3">Min (₹)</th>
                  <th className="py-2 pr-3">Priority</th>
                  <th className="py-2 pr-3">Locked</th>
                  <th className="py-2">Weekly</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => {
                  const cat = categoryById.get(row.categoryId);
                  const comp = computedAllocations.find((a) => a.categoryId === row.categoryId);
                  return (
                    <tr key={row.categoryId}>
                      <td className="py-2 pr-3 font-medium text-slate-900">
                        {cat?.name ?? row.categoryId}
                        {cat?.type === 'savings' && (
                          <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-700">
                            transfers
                          </span>
                        )}
                      </td>
                      <td className="py-2 pr-3">
                        {method === 'percentage' ? (
                          <input
                            type="number"
                            min={0}
                            max={100}
                            step={0.5}
                            value={row.percent}
                            onChange={(e) =>
                              updateRow(row.categoryId, { percent: Number(e.target.value) || 0 })
                            }
                            className="w-20 rounded border border-slate-300 px-2 py-1 text-xs font-mono"
                          />
                        ) : (
                          <input
                            type="number"
                            min={0}
                            value={row.amountRupees}
                            onChange={(e) =>
                              updateRow(row.categoryId, { amountRupees: e.target.value })
                            }
                            className="w-24 rounded border border-slate-300 px-2 py-1 text-xs font-mono"
                          />
                        )}
                      </td>
                      <td className="py-2 pr-3 font-mono text-xs text-slate-700">
                        {formatINR(comp?.amount ?? 0)}
                      </td>
                      <td className="py-2 pr-3">
                        <input
                          type="number"
                          min={0}
                          value={row.minimumRupees}
                          onChange={(e) =>
                            updateRow(row.categoryId, { minimumRupees: e.target.value })
                          }
                          className="w-20 rounded border border-slate-300 px-2 py-1 text-xs font-mono"
                        />
                      </td>
                      <td className="py-2 pr-3">
                        <input
                          type="number"
                          min={1}
                          value={row.priority}
                          onChange={(e) =>
                            updateRow(row.categoryId, {
                              priority: Math.max(1, Number(e.target.value) || 1),
                            })
                          }
                          className="w-14 rounded border border-slate-300 px-2 py-1 text-xs font-mono"
                        />
                      </td>
                      <td className="py-2 pr-3">
                        <input
                          type="checkbox"
                          checked={row.locked}
                          onChange={(e) => updateRow(row.categoryId, { locked: e.target.checked })}
                          aria-label={`Lock ${cat?.name ?? row.categoryId}`}
                        />
                      </td>
                      <td className="py-2">
                        <input
                          type="checkbox"
                          checked={row.weekly}
                          onChange={(e) => updateRow(row.categoryId, { weekly: e.target.checked })}
                          aria-label={`Weekly limit for ${cat?.name ?? row.categoryId}`}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Budget Progress & Status */}
        <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <h3 className="text-base font-semibold text-slate-900">Budget Progress</h3>
          <div className="divide-y divide-slate-100">
            {evaluation.items.map((item) => (
              <div
                key={item.allocation.categoryId}
                className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-sm text-slate-900">
                      {item.category?.name ?? item.allocation.categoryId}
                    </span>
                    {item.allocation.locked && (
                      <Lock className="h-3.5 w-3.5 text-slate-400" />
                    )}
                    <span
                      className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                        item.status === 'Exceeded'
                          ? 'bg-red-100 text-red-700'
                          : item.status === 'Approaching limit'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-50 text-emerald-700'
                      }`}
                    >
                      {item.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {item.percentUsed}% used · Remaining:{' '}
                    <span
                      className={`font-mono font-medium ${
                        item.remaining < 0 ? 'text-red-600' : 'text-slate-700'
                      }`}
                    >
                      {formatINR(item.remaining)}
                    </span>
                  </p>
                </div>
                <div className="text-sm font-mono">
                  <span className="font-semibold text-slate-900">{formatINR(item.spent)}</span>
                  <span className="text-slate-400"> / {formatINR(item.allocated)}</span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Weekly Limits */}
        {weeklyCategories.length > 0 && (
          <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Weekly Limits</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                7-day blocks from {period.periodStart}. Limit = remaining category amount × days in week ÷ days left in month.
              </p>
            </div>
            <div className="space-y-4">
              {weeklyCategories.map((item) => {
                const weeks = calculateWeeklyLimitsForCategory(
                  item.allocated,
                  item.category,
                  item.allocation.categoryId,
                  data.transactions,
                  data.accounts,
                  period.periodStart,
                  period.periodEnd,
                  data.settings.trackingStartDate
                );
                return (
                  <div key={item.allocation.categoryId} className="border border-slate-200 rounded-lg p-3">
                    <h4 className="text-sm font-semibold text-slate-900 mb-2">
                      {item.category?.name} ({formatINR(item.allocated)})
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                      {weeks.map((w) => (
                        <div
                          key={w.weekIndex}
                          className="rounded border border-slate-100 bg-slate-50 p-2 text-xs space-y-0.5"
                        >
                          <div className="font-semibold text-slate-800">
                            Week {w.weekIndex} ({w.daysInWeek}d)
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {w.startDate} → {w.endDate}
                          </div>
                          <div>
                            Limit: <strong className="font-mono">{formatINR(w.limit)}</strong>
                          </div>
                          <div>
                            Spent: <span className="font-mono">{formatINR(w.spent)}</span>
                          </div>
                          <div className={w.remaining < 0 ? 'text-red-600 font-medium' : 'text-emerald-700'}>
                            Left: <span className="font-mono">{formatINR(w.remaining)}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        )}
      </div>
    </AppShell>
  );
}
