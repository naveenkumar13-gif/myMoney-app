'use client';

import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  FileText,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { getBudgetPeriodForDate } from '@/lib/engine/budget';
import {
  analyzePdfLines,
  validatePdfFileMeta,
  type ExtractedItem,
  type ExtractedKind,
  type PdfStatus,
} from '@/lib/engine/pdfAnalyzer';
import { buildSamplePdfBytes } from '@/lib/engine/samplePdf';
import { formatINR, paiseToRupees, parseRupeesInput } from '@/lib/money';
import { readPdfLines } from '@/lib/pdf/pdfReader';
import { useLedgerStore } from '@/store/ledgerStore';
import type { ProposalItem } from '@/types/models';

export default function PdfAnalyzerPage() {
  const data = useLedgerStore((s) => s.data);
  const createProposal = useLedgerStore((s) => s.createProposal);
  const approveProposal = useLedgerStore((s) => s.approveProposal);
  const rejectProposal = useLedgerStore((s) => s.rejectProposal);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [status, setStatus] = useState<PdfStatus>('Idle');
  const [fileName, setFileName] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [items, setItems] = useState<ExtractedItem[]>([]);
  const [amountDrafts, setAmountDrafts] = useState<Record<string, string>>({});
  const [generatedProposalId, setGeneratedProposalId] = useState<string | null>(null);

  const period = useMemo(
    () => getBudgetPeriodForDate(data.settings.trackingStartDate, data.settings.salaryDay),
    [data.settings.trackingStartDate, data.settings.salaryDay]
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

  const generatedProposal = useMemo(
    () => data.proposals.find((p) => p.id === generatedProposalId),
    [data.proposals, generatedProposalId]
  );

  async function processBytes(bytes: Uint8Array, name: string) {
    setError(null);
    setWarnings([]);
    setItems([]);
    setGeneratedProposalId(null);
    setFileName(name);
    setStatus('Processing');

    const readRes = await readPdfLines(bytes);
    if (!readRes.ok) {
      setStatus('Idle');
      setPageCount(null);
      setError(readRes.error);
      return;
    }

    setPageCount(readRes.pageCount);
    setStatus('Extracted');

    const analysis = analyzePdfLines(readRes.lines, data.categories);
    setItems(analysis.items);
    setWarnings(analysis.warnings);

    const drafts: Record<string, string> = {};
    for (const item of analysis.items) {
      drafts[item.id] = item.amount !== null ? String(paiseToRupees(item.amount)) : '';
    }
    setAmountDrafts(drafts);
    setStatus('Awaiting confirmation');
  }

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setError(null);
    setStatus('Uploaded');

    const metaCheck = validatePdfFileMeta({
      name: file.name,
      type: file.type,
      size: file.size,
    });
    if (!metaCheck.ok) {
      setStatus('Idle');
      setError(metaCheck.error);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    try {
      const buffer = await file.arrayBuffer();
      await processBytes(new Uint8Array(buffer), file.name);
    } catch {
      setStatus('Idle');
      setError('Could not read the selected PDF file.');
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  }

  async function handleLoadSample(kind: 'clean' | 'unclear') {
    const lines =
      kind === 'clean'
        ? [
            'MyMoney Monthly Plan - December 2026',
            'Previous balance: Rs. 4,000',
            'Salary income 2026-12-01: Rs. 20,000',
            'Rent commitment: Rs. 5,000',
            'Food and groceries: Rs. 3,000',
            'Family commitment: Rs. 6,000',
            'Transportation: Rs. 2,000',
            'Savings target: Rs. 3,000',
            'Total commitments: Rs. 16,000',
          ]
        : [
            'Monthly Statement (Draft)',
            'Salary: TBD',
            'Rent 5,000 or 5,500?',
            'Groceries: Rs. 3,000',
            'Groceries: Rs. 3,000',
            'Misc item 1,200',
            'Total expenses: Rs. 12,000',
          ];
    const bytes = buildSamplePdfBytes([lines]);
    await processBytes(bytes, kind === 'clean' ? 'sample-monthly-plan.pdf' : 'sample-unclear.pdf');
  }

  function updateItem(id: string, patch: Partial<ExtractedItem>) {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  }

  function removeItem(id: string) {
    setItems((prev) => prev.filter((it) => it.id !== id));
  }

  function handleGenerateProposal() {
    setError(null);
    if (!activeBudget) {
      setError('Save a budget on the Budget page first before generating a proposal.');
      return;
    }

    const parsedItems: ExtractedItem[] = [];
    for (const item of items) {
      const rawAmount = amountDrafts[item.id] ?? '';
      const parsed = parseRupeesInput(rawAmount);
      if (!parsed.ok || parsed.paise < 0) {
        setError(`Enter a valid non-negative amount for "${item.label}" or remove it.`);
        return;
      }
      parsedItems.push({ ...item, amount: parsed.paise });
    }

    // Group target amounts by category for commitments, expenses, and savings targets
    const targetByCat = new Map<string, number>();
    for (const item of parsedItems) {
      if (
        (item.kind === 'commitment' ||
          item.kind === 'expense' ||
          item.kind === 'savings_target') &&
        item.categoryId &&
        item.amount !== null
      ) {
        targetByCat.set(
          item.categoryId,
          (targetByCat.get(item.categoryId) ?? 0) + item.amount
        );
      }
    }

    if (targetByCat.size === 0) {
      setError('Keep at least one commitment, expense, or savings target item to create a proposal.');
      return;
    }

    const allocByCat = new Map(activeAllocations.map((a) => [a.categoryId, a.amount]));
    const allCatIds = new Set([...allocByCat.keys(), ...targetByCat.keys()]);

    const proposalItems: ProposalItem[] = [];
    for (const catId of allCatIds) {
      const oldAmount = allocByCat.get(catId) ?? 0;
      const newAmount = targetByCat.has(catId) ? targetByCat.get(catId)! : oldAmount;
      if (oldAmount !== newAmount || targetByCat.has(catId)) {
        proposalItems.push({
          categoryId: catId,
          oldAmount,
          newAmount,
          difference: newAmount - oldAmount,
        });
      }
    }

    const prevCount = data.proposals.length;
    const ok = createProposal({
      budgetId: activeBudget.id,
      reason: `PDF import: ${fileName ?? 'document'}`,
      items: proposalItems,
    });

    if (ok) {
      const newest = useLedgerStore.getState().data.proposals[prevCount];
      if (newest) setGeneratedProposalId(newest.id);
      setStatus('Proposal generated');
    }
  }

  function handleApproveGenerated() {
    if (!generatedProposalId) return;
    if (approveProposal(generatedProposalId)) {
      setStatus('Approved');
    }
  }

  function handleRejectGenerated() {
    if (!generatedProposalId) return;
    if (rejectProposal(generatedProposalId)) {
      setStatus('Rejected');
    }
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">PDF Analyzer</h2>
            <p className="text-sm text-slate-600 mt-1">
              Extract monthly plans or statements in your browser, review every line, and create a budget proposal.
            </p>
          </div>
          <span className="text-xs font-medium px-3 py-1 rounded-full bg-slate-200 text-slate-800">
            Status: {status}
          </span>
        </div>

        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900 flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-emerald-700 flex-shrink-0" />
          <span>
            100% browser-only processing with pdf.js. Your PDF is never uploaded or stored, and extraction never changes your ledger or budget without approval.
          </span>
        </div>

        {/* Upload Section */}
        <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Select Text PDF</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Max 10 MB · Max 20 pages · Text PDFs only (no scanned OCR or password-protected files).
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 cursor-pointer">
                <Upload className="h-4 w-4" />
                <span>Choose PDF</span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={handleFileSelect}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={() => handleLoadSample('clean')}
                className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Sample Plan PDF
              </button>
              <button
                type="button"
                onClick={() => handleLoadSample('unclear')}
                className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Sample Unclear PDF
              </button>
            </div>
          </div>

          {fileName && (
            <div className="text-xs text-slate-600 flex items-center gap-2">
              <FileText className="h-4 w-4 text-slate-400" />
              <span>
                <strong>{fileName}</strong>
                {pageCount !== null ? ` · ${pageCount} page${pageCount === 1 ? '' : 's'}` : ''}
              </span>
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-red-600 flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {warnings.length > 0 && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 space-y-1">
              {warnings.map((w, i) => (
                <div key={i} className="flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-600 flex-shrink-0" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Extracted Items Review */}
        {items.length > 0 && status === 'Awaiting confirmation' && (
          <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Review Extracted Values ({items.length})
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Edit or remove any item before creating a budget proposal.
                </p>
              </div>
              <button
                type="button"
                onClick={handleGenerateProposal}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
              >
                Confirm & Generate Proposal
              </button>
            </div>

            {!activeBudget && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                No saved budget found.{' '}
                <Link href="/budget" className="underline font-medium">
                  Save a budget first
                </Link>{' '}
                to generate a proposal.
              </div>
            )}

            <div className="space-y-3">
              {items.map((item) => (
                <div
                  key={item.id}
                  className={`rounded-lg border p-3 space-y-2 ${
                    item.confidence === 'uncertain'
                      ? 'border-amber-300 bg-amber-50/40'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-slate-500 font-mono break-all">
                      Source: &ldquo;{item.sourceLine}&rdquo;
                    </p>
                    <button
                      type="button"
                      onClick={() => removeItem(item.id)}
                      className="inline-flex items-center gap-1 text-xs text-red-600 hover:underline"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  </div>

                  {item.flags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {item.flags.map((flag, idx) => (
                        <span
                          key={idx}
                          className="text-[11px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-medium"
                        >
                          {flag}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-0.5">Type</label>
                      <select
                        value={item.kind}
                        onChange={(e) =>
                          updateItem(item.id, { kind: e.target.value as ExtractedKind })
                        }
                        className="w-full rounded border border-slate-300 px-2 py-1 text-xs bg-white"
                      >
                        <option value="income">income</option>
                        <option value="previous_balance">previous_balance</option>
                        <option value="commitment">commitment</option>
                        <option value="expense">expense</option>
                        <option value="savings_target">savings_target</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-500 mb-0.5">Category</label>
                      <select
                        value={item.categoryId ?? ''}
                        onChange={(e) =>
                          updateItem(item.id, { categoryId: e.target.value || undefined })
                        }
                        className="w-full rounded border border-slate-300 px-2 py-1 text-xs bg-white"
                      >
                        <option value="">None</option>
                        {data.categories
                          .filter((c) => c.isActive)
                          .map((cat) => (
                            <option key={cat.id} value={cat.id}>
                              {cat.name}
                            </option>
                          ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-500 mb-0.5">Label</label>
                      <input
                        type="text"
                        value={item.label}
                        onChange={(e) => updateItem(item.id, { label: e.target.value })}
                        className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] text-slate-500 mb-0.5">Amount (₹)</label>
                      <input
                        type="text"
                        placeholder="Enter amount"
                        value={amountDrafts[item.id] ?? ''}
                        onChange={(e) =>
                          setAmountDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                        }
                        className="w-full rounded border border-slate-300 px-2 py-1 text-xs font-mono"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Proposal Action Banner */}
        {generatedProposal && (
          <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  {generatedProposal.reason}
                </h3>
                <p className="text-xs text-slate-500">
                  Proposal status: <strong className="capitalize">{generatedProposal.status}</strong>
                </p>
              </div>

              {generatedProposal.status === 'pending' && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleApproveGenerated}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Approve & Apply
                  </button>
                  <button
                    type="button"
                    onClick={handleRejectGenerated}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-200 text-red-700 text-xs font-medium hover:bg-red-50"
                  >
                    <X className="h-3.5 w-3.5" />
                    Reject
                  </button>
                </div>
              )}
            </div>

            <div className="divide-y divide-slate-100 text-xs">
              {generatedProposal.items.map((pi) => {
                const catName =
                  data.categories.find((c) => c.id === pi.categoryId)?.name ?? pi.categoryId;
                return (
                  <div key={pi.categoryId} className="py-1.5 flex justify-between font-mono">
                    <span className="font-sans font-medium text-slate-800">{catName}</span>
                    <span>
                      {formatINR(pi.oldAmount)} → {formatINR(pi.newAmount)} (
                      {pi.difference >= 0 ? '+' : ''}
                      {formatINR(pi.difference)})
                    </span>
                  </div>
                );
              })}
            </div>

            {generatedProposal.status === 'approved' && (
              <div className="flex items-center gap-2 text-xs text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
                <span>Budget updated. No transactions were created.</span>
              </div>
            )}
          </section>
        )}
      </div>
    </AppShell>
  );
}
