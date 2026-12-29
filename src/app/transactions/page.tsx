'use client';

import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Pencil,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { getTodayIsoDate } from '@/lib/defaults';
import {
  calculateBalances,
  calculatePeriodTotals,
  filterTransactions,
  isBeforeTrackingStartDate,
} from '@/lib/engine/ledger';
import { formatINR, paiseToRupees, parseRupeesInput } from '@/lib/money';
import { useLedgerStore } from '@/store/ledgerStore';
import type { Transaction } from '@/types/models';

type FormMode = 'expense' | 'income' | 'transfer';

export default function TransactionsPage() {
  const data = useLedgerStore((s) => s.data);
  const addTransaction = useLedgerStore((s) => s.addTransaction);
  const updateTransaction = useLedgerStore((s) => s.updateTransaction);
  const addTransfer = useLedgerStore((s) => s.addTransfer);
  const updateTransfer = useLedgerStore((s) => s.updateTransfer);
  const deleteTransaction = useLedgerStore((s) => s.deleteTransaction);

  const balances = useMemo(
    () =>
      calculateBalances(
        data.accounts,
        data.transactions,
        data.settings.trackingStartDate
      ),
    [data.accounts, data.transactions, data.settings.trackingStartDate]
  );

  const defaultMainAccountId =
    data.accounts.find((a) => a.type === 'spending')?.id ?? data.accounts[0]?.id ?? '';
  const defaultSavingsAccountId =
    data.accounts.find((a) => a.type === 'savings')?.id ?? data.accounts[1]?.id ?? '';

  // Form state
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [mode, setMode] = useState<FormMode>('expense');
  const [amountInput, setAmountInput] = useState('');
  const [date, setDate] = useState('');
  const effectiveDate = date || data.settings.trackingStartDate;
  const [accountId, setAccountId] = useState(defaultMainAccountId);
  const [toAccountId, setToAccountId] = useState(defaultSavingsAccountId);
  const [categoryId, setCategoryId] = useState('cat-groceries');
  const [description, setDescription] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [source, setSource] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  // Filter state
  const [filterStart, setFilterStart] = useState('');
  const [filterEnd, setFilterEnd] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'income' | 'expense' | 'transfer'>('all');
  const [filterCategory, setFilterCategory] = useState('');
  const [filterAccount, setFilterAccount] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const activeCategories = useMemo(
    () => data.categories.filter((c) => c.isActive),
    [data.categories]
  );

  const modeCategories = useMemo(() => {
    if (mode === 'income') return activeCategories.filter((c) => c.type === 'income');
    if (mode === 'expense') return activeCategories.filter((c) => c.type === 'expense');
    return activeCategories.filter((c) => c.type === 'savings' || c.type === 'expense');
  }, [activeCategories, mode]);

  const filteredTransactions = useMemo(
    () =>
      filterTransactions(data.transactions, {
        startDate: filterStart || undefined,
        endDate: filterEnd || undefined,
        type: filterType,
        categoryId: filterCategory || undefined,
        accountId: filterAccount || undefined,
        search: searchQuery || undefined,
      }),
    [data.transactions, filterStart, filterEnd, filterType, filterCategory, filterAccount, searchQuery]
  );

  const filteredTotals = useMemo(
    () =>
      calculatePeriodTotals(
        filteredTransactions,
        data.accounts,
        filterStart || undefined,
        filterEnd || undefined
      ),
    [filteredTransactions, data.accounts, filterStart, filterEnd]
  );

  const accountById = useMemo(
    () => new Map(data.accounts.map((a) => [a.id, a])),
    [data.accounts]
  );
  const categoryById = useMemo(
    () => new Map(data.categories.map((c) => [c.id, c])),
    [data.categories]
  );
  const txById = useMemo(
    () => new Map(data.transactions.map((t) => [t.id, t])),
    [data.transactions]
  );

  const showStartDateWarning = isBeforeTrackingStartDate(
    effectiveDate,
    data.settings.trackingStartDate
  );

  function switchMode(nextMode: FormMode) {
    setMode(nextMode);
    setFormError(null);
    if (nextMode === 'income') {
      const firstIncome = activeCategories.find((c) => c.type === 'income');
      if (firstIncome) setCategoryId(firstIncome.id);
    } else if (nextMode === 'expense') {
      const firstExpense = activeCategories.find((c) => c.type === 'expense');
      if (firstExpense) setCategoryId(firstExpense.id);
    } else {
      setCategoryId('cat-savings');
    }
  }

  function resetForm() {
    setEditingTxId(null);
    setAmountInput('');
    setDate(getTodayIsoDate());
    setDescription('');
    setSource('');
    setFormError(null);
  }

  function startEdit(tx: Transaction) {
    setFormError(null);
    setEditingTxId(tx.id);
    setAmountInput(String(paiseToRupees(tx.amount)));
    setDate(tx.date);
    setDescription(tx.description);
    setPaymentMethod(tx.paymentMethod || 'UPI');
    setSource(tx.source || '');

    if (tx.linkedTransferId) {
      const partner = txById.get(tx.linkedTransferId);
      setMode('transfer');
      if (tx.type === 'transferOut') {
        setAccountId(tx.accountId);
        setToAccountId(partner?.accountId ?? defaultSavingsAccountId);
      } else {
        setAccountId(partner?.accountId ?? defaultMainAccountId);
        setToAccountId(tx.accountId);
      }
      setCategoryId(tx.categoryId || 'cat-savings');
    } else {
      setMode(tx.type === 'income' ? 'income' : 'expense');
      setAccountId(tx.accountId);
      setCategoryId(tx.categoryId);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);

    const parsed = parseRupeesInput(amountInput);
    if (!parsed.ok || parsed.paise <= 0) {
      setFormError(parsed.ok ? 'Amount must be greater than zero.' : parsed.error);
      return;
    }
    if (!effectiveDate) {
      setFormError('Date is required.');
      return;
    }

    if (mode === 'transfer') {
      if (!accountId || !toAccountId) {
        setFormError('Select both source and destination accounts.');
        return;
      }
      if (accountId === toAccountId) {
        setFormError('Source and destination accounts must be different.');
        return;
      }
      const ok = editingTxId
        ? updateTransfer(editingTxId, {
            fromAccountId: accountId,
            toAccountId,
            amount: parsed.paise,
            date: effectiveDate,
            description,
            paymentMethod,
            categoryId,
          })
        : addTransfer({
            fromAccountId: accountId,
            toAccountId,
            amount: parsed.paise,
            date: effectiveDate,
            description,
            paymentMethod,
            categoryId,
          });
      if (ok) resetForm();
      return;
    }

    if (!accountId || !categoryId) {
      setFormError('Select an account and category.');
      return;
    }

    const payload = {
      accountId,
      categoryId,
      type: mode,
      amount: parsed.paise,
      date: effectiveDate,
      description,
      paymentMethod,
      source: mode === 'income' ? source : '',
    } as const;

    const ok = editingTxId
      ? updateTransaction(editingTxId, payload)
      : addTransaction(payload);
    if (ok) resetForm();
  }

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Transactions</h2>
          <p className="text-sm text-slate-600 mt-1">
            Record income, expenses, and transfers. Balances update directly from your ledger.
          </p>
        </div>

        {/* Live Balances */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-medium text-slate-500 uppercase">Total Balance</p>
            <p
              className={`text-xl font-bold mt-1 ${
                balances.totalBalance < 0 ? 'text-red-600' : 'text-slate-900'
              }`}
            >
              {formatINR(balances.totalBalance)}
            </p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-medium text-slate-500 uppercase">Spendable Balance</p>
            <p
              className={`text-xl font-bold mt-1 ${
                balances.spendableBalance < 0 ? 'text-red-600' : 'text-emerald-700'
              }`}
            >
              {formatINR(balances.spendableBalance)}
            </p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-medium text-slate-500 uppercase">Savings Balance</p>
            <p
              className={`text-xl font-bold mt-1 ${
                balances.savingsBalance < 0 ? 'text-red-600' : 'text-blue-700'
              }`}
            >
              {formatINR(balances.savingsBalance)}
            </p>
          </div>
        </div>

        {/* Add / Edit Transaction Form */}
        <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-slate-900">
              {editingTxId ? 'Edit Entry' : 'Add Entry'}
            </h3>
            {!editingTxId && (
              <div className="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50">
                {(['expense', 'income', 'transfer'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => switchMode(m)}
                    className={`px-3 py-1 rounded-md text-xs font-medium capitalize transition-colors ${
                      mode === m
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            )}
          </div>

          {showStartDateWarning && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600 flex-shrink-0" />
              <span>
                This date ({effectiveDate}) is before your tracking start date (
                <span className="font-mono font-medium">{data.settings.trackingStartDate}</span>).
                Make sure it is not already included in your opening balance.
              </span>
            </div>
          )}

          {formError && (
            <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {formError}
            </div>
          )}

          <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Amount (₹)</label>
              <input
                type="text"
                placeholder="e.g. 500"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">Date</label>
              <input
                type="date"
                value={effectiveDate}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>

            {mode === 'transfer' ? (
              <>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">From Account</label>
                  <select
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white"
                  >
                    {data.accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} ({acc.type})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">To Account</label>
                  <select
                    value={toAccountId}
                    onChange={(e) => setToAccountId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white"
                  >
                    {data.accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} ({acc.type})
                      </option>
                    ))}
                  </select>
                </div>
              </>
            ) : (
              <>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Account</label>
                  <select
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white"
                  >
                    {data.accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name} ({acc.type})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-slate-500 mb-1">Category</label>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white"
                  >
                    {modeCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}

            <div className="sm:col-span-2">
              <label className="block text-xs text-slate-500 mb-1">Description</label>
              <input
                type="text"
                placeholder={mode === 'transfer' ? 'e.g. Monthly savings transfer' : 'e.g. Grocery run'}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">Payment Method</label>
              <input
                type="text"
                placeholder="UPI, Cash, Bank"
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>

            {mode === 'income' ? (
              <div>
                <label className="block text-xs text-slate-500 mb-1">Income Source</label>
                <input
                  type="text"
                  placeholder="e.g. Employer, Freelance"
                  value={source}
                  onChange={(e) => setSource(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
            ) : (
              <div className="hidden lg:block" />
            )}

            <div className="sm:col-span-2 lg:col-span-4 flex gap-2 pt-1">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700"
              >
                <Plus className="h-4 w-4" />
                {editingTxId ? 'Save Changes' : `Add ${mode}`}
              </button>
              {editingTxId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-sm text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
              )}
            </div>
          </form>
        </section>

        {/* Filters & Totals */}
        <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2">
            <div className="lg:col-span-2 relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Search description, source, method..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-1.5 text-sm"
              />
            </div>
            <select
              value={filterType}
              onChange={(e) =>
                setFilterType(e.target.value as 'all' | 'income' | 'expense' | 'transfer')
              }
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white"
            >
              <option value="all">All types</option>
              <option value="income">Income</option>
              <option value="expense">Expense</option>
              <option value="transfer">Transfers</option>
            </select>
            <select
              value={filterCategory}
              onChange={(e) => setFilterCategory(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white"
            >
              <option value="">All categories</option>
              {data.categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
            <input
              type="date"
              aria-label="Filter start date"
              value={filterStart}
              onChange={(e) => setFilterStart(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            />
            <input
              type="date"
              aria-label="Filter end date"
              value={filterEnd}
              onChange={(e) => setFilterEnd(e.target.value)}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs bg-slate-50 rounded-lg px-3 py-2 border border-slate-200">
            <div className="flex flex-wrap gap-4">
              <span>
                Showing <strong className="text-slate-900">{filteredTransactions.length}</strong>{' '}
                entries
              </span>
              <span>
                Income:{' '}
                <strong className="font-mono text-emerald-700">
                  {formatINR(filteredTotals.income)}
                </strong>
              </span>
              <span>
                Expenses:{' '}
                <strong className="font-mono text-rose-700">
                  {formatINR(filteredTotals.expenses)}
                </strong>
              </span>
              <span>
                Net:{' '}
                <strong
                  className={`font-mono ${
                    filteredTotals.net < 0 ? 'text-red-600' : 'text-slate-900'
                  }`}
                >
                  {formatINR(filteredTotals.net)}
                </strong>
              </span>
              <span>
                To Savings:{' '}
                <strong className="font-mono text-blue-700">
                  {formatINR(filteredTotals.savingsTransferredIn)}
                </strong>
              </span>
            </div>
            {(filterStart || filterEnd || filterType !== 'all' || filterCategory || filterAccount || searchQuery) && (
              <button
                type="button"
                onClick={() => {
                  setFilterStart('');
                  setFilterEnd('');
                  setFilterType('all');
                  setFilterCategory('');
                  setFilterAccount('');
                  setSearchQuery('');
                }}
                className="text-emerald-700 font-medium hover:underline"
              >
                Clear filters
              </button>
            )}
          </div>

          {/* Transaction List */}
          {filteredTransactions.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">
              No transactions match your current filters.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredTransactions.map((tx) => {
                const acc = accountById.get(tx.accountId);
                const cat = categoryById.get(tx.categoryId);
                const isTransfer = tx.type === 'transferIn' || tx.type === 'transferOut';
                const beforeStart = isBeforeTrackingStartDate(
                  tx.date,
                  data.settings.trackingStartDate
                );

                return (
                  <div
                    key={tx.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs text-slate-500">{tx.date}</span>
                        <span
                          className={`text-xs px-2 py-0.5 rounded-full font-medium ${
                            tx.type === 'income'
                              ? 'bg-emerald-50 text-emerald-700'
                              : tx.type === 'expense'
                                ? 'bg-rose-50 text-rose-700'
                                : 'bg-blue-50 text-blue-700'
                          }`}
                        >
                          {isTransfer && <ArrowLeftRight className="inline h-3 w-3 mr-1" />}
                          {tx.type}
                        </span>
                        <span className="text-sm font-medium text-slate-900">
                          {tx.description || cat?.name || tx.type}
                        </span>
                        {beforeStart && (
                          <span
                            title={`Before tracking start date (${data.settings.trackingStartDate})`}
                            className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-800"
                          >
                            Pre-start date
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500">
                        {cat?.name ?? 'Uncategorized'} · {acc?.name ?? 'Unknown account'}
                        {tx.paymentMethod ? ` · ${tx.paymentMethod}` : ''}
                        {tx.source ? ` · Source: ${tx.source}` : ''}
                      </p>
                    </div>

                    <div className="flex items-center gap-3 self-end sm:self-center">
                      <span
                        className={`font-mono text-sm font-semibold ${
                          tx.type === 'income'
                            ? 'text-emerald-700'
                            : tx.type === 'expense'
                              ? 'text-rose-700'
                              : 'text-blue-700'
                        }`}
                      >
                        {tx.type === 'income' || tx.type === 'transferIn' ? '+' : '-'}
                        {formatINR(tx.amount)}
                      </span>
                      <button
                        type="button"
                        onClick={() => startEdit(tx)}
                        className="p-1.5 rounded text-slate-500 hover:text-slate-900 hover:bg-slate-100"
                        title="Edit"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteTransaction(tx.id)}
                        className="p-1.5 rounded text-slate-500 hover:text-red-600 hover:bg-red-50"
                        title={isTransfer ? 'Delete both linked transfer records' : 'Delete'}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
