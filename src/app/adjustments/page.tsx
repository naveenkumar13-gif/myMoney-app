'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Pencil,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { generateAdjustmentProposal } from '@/lib/engine/adjustment';
import { getBudgetPeriodForDate } from '@/lib/engine/budget';
import { summarizeBudgetPeriod } from '@/lib/engine/periods';
import { formatINR, paiseToRupees, parseRupeesInput } from '@/lib/money';
import { useLedgerStore } from '@/store/ledgerStore';
import type { Proposal, ProposalItem } from '@/types/models';

export default function AdjustmentsPage() {
  const data = useLedgerStore((s) => s.data);
  const createProposal = useLedgerStore((s) => s.createProposal);
  const updateProposalItems = useLedgerStore((s) => s.updateProposalItems);
  const approveProposal = useLedgerStore((s) => s.approveProposal);
  const rejectProposal = useLedgerStore((s) => s.rejectProposal);

  const period = useMemo(
    () => getBudgetPeriodForDate(data.settings.trackingStartDate, data.settings.salaryDay),
    [data.settings.trackingStartDate, data.settings.salaryDay]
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

  const activeBudget = useMemo(
    () =>
      data.budgets.find(
        (b) => b.periodStart === period.periodStart && b.periodEnd === period.periodEnd
      ) ?? data.budgets[data.budgets.length - 1],
    [data.budgets, period.periodStart, period.periodEnd]
  );

  const budgetAllocations = useMemo(
    () =>
      activeBudget
        ? data.allocations.filter((a) => a.budgetId === activeBudget.id)
        : [],
    [data.allocations, activeBudget]
  );

  const categoryById = useMemo(
    () => new Map(data.categories.map((c) => [c.id, c])),
    [data.categories]
  );

  const [targetCategoryId, setTargetCategoryId] = useState('cat-family');
  const [increaseInput, setIncreaseInput] = useState('');
  const [reason, setReason] = useState('');
  const [useCarryForward, setUseCarryForward] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [shortfallNote, setShortfallNote] = useState<string | null>(null);

  // Inline editing state for pending proposal
  const [editingProposalId, setEditingProposalId] = useState<string | null>(null);
  const [editedAmounts, setEditedAmounts] = useState<Record<string, string>>({});

  function handleGenerateProposal(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setShortfallNote(null);

    if (!activeBudget || budgetAllocations.length === 0) {
      setFormError('Save a budget first on the Budget page before creating an adjustment.');
      return;
    }

    const parsed = parseRupeesInput(increaseInput);
    if (!parsed.ok || parsed.paise <= 0) {
      setFormError(parsed.ok ? 'Increase amount must be greater than zero.' : parsed.error);
      return;
    }

    const result = generateAdjustmentProposal({
      allocations: budgetAllocations,
      targetCategoryId,
      increaseAmount: parsed.paise,
      useCarryForward,
      availableCarryForward: Math.max(0, periodSummary.spendableOpeningBalance),
    });

    if (result.shortfall > 0) {
      setShortfallNote(
        `Shortfall of ${formatINR(result.shortfall)} could not be absorbed without breaking minimums or locked categories.`
      );
    }

    const ok = createProposal({
      budgetId: activeBudget.id,
      reason: reason.trim() || `Increase ${categoryById.get(targetCategoryId)?.name ?? targetCategoryId}`,
      items: result.items,
    });

    if (ok) {
      setIncreaseInput('');
      setReason('');
    }
  }

  function startEditProposal(proposal: Proposal) {
    setEditingProposalId(proposal.id);
    const map: Record<string, string> = {};
    for (const item of proposal.items) {
      map[item.categoryId] = String(paiseToRupees(item.newAmount));
    }
    setEditedAmounts(map);
  }

  function saveEditedProposal(proposal: Proposal) {
    const nextItems: ProposalItem[] = [];
    for (const item of proposal.items) {
      const parsed = parseRupeesInput(editedAmounts[item.categoryId] ?? '0');
      if (!parsed.ok || parsed.paise < 0) {
        setFormError('All edited amounts must be valid non-negative numbers.');
        return;
      }
      nextItems.push({
        categoryId: item.categoryId,
        oldAmount: item.oldAmount,
        newAmount: parsed.paise,
        difference: parsed.paise - item.oldAmount,
      });
    }
    if (updateProposalItems(proposal.id, nextItems)) {
      setEditingProposalId(null);
      setFormError(null);
    }
  }

  const proposalsReversed = useMemo(
    () => [...data.proposals].reverse(),
    [data.proposals]
  );

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Budget Adjustments</h2>
          <p className="text-sm text-slate-600 mt-1">
            Generate proposals when commitments increase. Locked categories and minimums are respected, and changes apply only after you approve.
          </p>
        </div>

        {!activeBudget && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            No saved budget found yet.{' '}
            <Link href="/budget" className="font-medium underline">
              Create and save a budget
            </Link>{' '}
            first.
          </div>
        )}

        {/* Proposal Generator */}
        <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-5 w-5 text-emerald-600" />
            <h3 className="text-base font-semibold text-slate-900">New Adjustment Proposal</h3>
          </div>

          {formError && (
            <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {formError}
            </div>
          )}

          {shortfallNote && (
            <div className="text-sm text-amber-900 bg-amber-50 border border-amber-300 rounded-lg px-3 py-2 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600 flex-shrink-0" />
              <span>{shortfallNote}</span>
            </div>
          )}

          <form onSubmit={handleGenerateProposal} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Category Increasing</label>
              <select
                value={targetCategoryId}
                onChange={(e) => setTargetCategoryId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white"
              >
                {data.categories
                  .filter((c) => c.isActive && (c.type === 'expense' || c.type === 'savings'))
                  .map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">Additional Amount (₹)</label>
              <input
                type="text"
                placeholder="e.g. 5000"
                value={increaseInput}
                onChange={(e) => setIncreaseInput(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">Reason</label>
              <input
                type="text"
                placeholder="e.g. Unexpected medical bill"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>

            <div className="sm:col-span-3 flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={useCarryForward}
                  onChange={(e) => setUseCarryForward(e.target.checked)}
                />
                <span>
                  Allow using spendable carry-forward (
                  <span className="font-mono font-medium">
                    {formatINR(Math.max(0, periodSummary.spendableOpeningBalance))}
                  </span>
                  ) if needed
                </span>
              </label>

              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700"
              >
                Generate Proposal
              </button>
            </div>
          </form>
        </section>

        {/* Proposals List */}
        <section className="space-y-4">
          {proposalsReversed.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
              No adjustment proposals yet.
            </div>
          ) : (
            proposalsReversed.map((proposal) => {
              const isEditing = editingProposalId === proposal.id;
              const totalOld = proposal.items.reduce((s, i) => s + i.oldAmount, 0);
              const totalNew = proposal.items.reduce((s, i) => s + i.newAmount, 0);
              const netDiff = totalNew - totalOld;

              return (
                <div
                  key={proposal.id}
                  className="bg-white rounded-xl border border-slate-200 p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="font-semibold text-slate-900">{proposal.reason}</h4>
                        <span
                          className={`text-xs px-2 py-0.5 rounded-full font-medium capitalize ${
                            proposal.status === 'approved'
                              ? 'bg-emerald-100 text-emerald-800'
                              : proposal.status === 'rejected'
                                ? 'bg-slate-100 text-slate-600'
                                : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {proposal.status}
                        </span>
                      </div>
                      {proposal.approvedAt && (
                        <p className="text-xs text-slate-500 mt-0.5">
                          Approved at {proposal.approvedAt}
                        </p>
                      )}
                    </div>

                    {proposal.status === 'pending' && (
                      <div className="flex flex-wrap gap-2">
                        {isEditing ? (
                          <>
                            <button
                              type="button"
                              onClick={() => saveEditedProposal(proposal)}
                              className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium"
                            >
                              Save Edits
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingProposalId(null)}
                              className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-700"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => startEditProposal(proposal)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => approveProposal(proposal.id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Approve & Apply
                            </button>
                            <button
                              type="button"
                              onClick={() => rejectProposal(proposal.id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-200 text-red-700 text-xs font-medium hover:bg-red-50"
                            >
                              <X className="h-3.5 w-3.5" />
                              Reject
                            </button>
                          </>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                          <th className="py-1.5 pr-3">Category</th>
                          <th className="py-1.5 pr-3 text-right">Original</th>
                          <th className="py-1.5 pr-3 text-right">Revised</th>
                          <th className="py-1.5 text-right">Difference</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {proposal.items.map((item) => (
                          <tr key={item.categoryId}>
                            <td className="py-1.5 pr-3 font-medium text-slate-800">
                              {categoryById.get(item.categoryId)?.name ?? item.categoryId}
                            </td>
                            <td className="py-1.5 pr-3 text-right font-mono text-xs">
                              {formatINR(item.oldAmount)}
                            </td>
                            <td className="py-1.5 pr-3 text-right font-mono text-xs">
                              {isEditing ? (
                                <input
                                  type="text"
                                  value={editedAmounts[item.categoryId] ?? ''}
                                  onChange={(e) =>
                                    setEditedAmounts((prev) => ({
                                      ...prev,
                                      [item.categoryId]: e.target.value,
                                    }))
                                  }
                                  className="w-24 rounded border border-slate-300 px-2 py-0.5 text-right font-mono text-xs"
                                />
                              ) : (
                                formatINR(item.newAmount)
                              )}
                            </td>
                            <td
                              className={`py-1.5 text-right font-mono text-xs font-medium ${
                                item.difference > 0
                                  ? 'text-emerald-700'
                                  : item.difference < 0
                                    ? 'text-rose-700'
                                    : 'text-slate-400'
                              }`}
                            >
                              {item.difference > 0 ? '+' : ''}
                              {formatINR(item.difference)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="border-t border-slate-200 font-semibold text-xs">
                          <td className="py-2 pr-3">Total</td>
                          <td className="py-2 pr-3 text-right font-mono">{formatINR(totalOld)}</td>
                          <td className="py-2 pr-3 text-right font-mono">{formatINR(totalNew)}</td>
                          <td className="py-2 text-right font-mono">
                            {netDiff > 0 ? '+' : ''}
                            {formatINR(netDiff)}
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>

                  {proposal.status === 'approved' && (
                    <div className="flex items-center gap-2 text-xs text-emerald-700">
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Applied to budget allocations (no transactions created).</span>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </section>
      </div>
    </AppShell>
  );
}
