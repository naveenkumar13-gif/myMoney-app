'use client';

import { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Pencil,
  Plus,
  Upload,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { formatINR, paiseToRupees, parseRupeesInput } from '@/lib/money';
import { exportBackupJson, parseAndValidateBackup } from '@/lib/storage/backup';
import { useLedgerStore } from '@/store/ledgerStore';
import type { Account, AccountType, CategoryType, LedgerData } from '@/types/models';

export default function SettingsPage() {
  const data = useLedgerStore((s) => s.data);
  const updateTrackingStartDate = useLedgerStore((s) => s.updateTrackingStartDate);
  const markBackupExported = useLedgerStore((s) => s.markBackupExported);
  const updateSalarySettings = useLedgerStore((s) => s.updateSalarySettings);
  const addAccount = useLedgerStore((s) => s.addAccount);
  const updateAccount = useLedgerStore((s) => s.updateAccount);
  const addCategory = useLedgerStore((s) => s.addCategory);
  const toggleCategoryActive = useLedgerStore((s) => s.toggleCategoryActive);
  const importBackupData = useLedgerStore((s) => s.importBackupData);

  const [trackingDateInput, setTrackingDateInput] = useState(data.settings.trackingStartDate);
  const [trackingSaved, setTrackingSaved] = useState(false);

  const [salaryInput, setSalaryInput] = useState(String(paiseToRupees(data.settings.salaryAmount)));
  const [salaryDayInput, setSalaryDayInput] = useState(String(data.settings.salaryDay));
  const [salaryError, setSalaryError] = useState<string | null>(null);
  const [salarySaved, setSalarySaved] = useState(false);

  // Account edit / add state
  const [editingAccountId, setEditingAccountId] = useState<string | null>(null);
  const [editAccName, setEditAccName] = useState('');
  const [editAccType, setEditAccType] = useState<AccountType>('spending');
  const [editAccBalance, setEditAccBalance] = useState('');
  const [accountError, setAccountError] = useState<string | null>(null);

  const [newAccName, setNewAccName] = useState('');
  const [newAccType, setNewAccType] = useState<AccountType>('spending');
  const [newAccBalance, setNewAccBalance] = useState('0');

  // Category add state
  const [newCatName, setNewCatName] = useState('');
  const [newCatType, setNewCatType] = useState<CategoryType>('expense');
  const [categoryError, setCategoryError] = useState<string | null>(null);

  // Backup import state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingImport, setPendingImport] = useState<{
    data: LedgerData;
    exportedAt?: string;
    fileName: string;
  } | null>(null);
  const [importErrors, setImportErrors] = useState<string[] | null>(null);
  const [importSuccess, setImportSuccess] = useState<string | null>(null);

  function startEditAccount(acc: Account) {
    setEditingAccountId(acc.id);
    setEditAccName(acc.name);
    setEditAccType(acc.type);
    setEditAccBalance(String(paiseToRupees(acc.openingBalance)));
    setAccountError(null);
  }

  function handleSaveAccount(e: React.FormEvent) {
    e.preventDefault();
    if (!editingAccountId) return;
    const parsed = parseRupeesInput(editAccBalance);
    if (!parsed.ok) {
      setAccountError(parsed.error);
      return;
    }
    if (!editAccName.trim()) {
      setAccountError('Account name is required.');
      return;
    }
    const ok = updateAccount(editingAccountId, {
      name: editAccName,
      type: editAccType,
      openingBalance: parsed.paise,
    });
    if (ok) {
      setEditingAccountId(null);
      setAccountError(null);
    }
  }

  function handleAddAccount(e: React.FormEvent) {
    e.preventDefault();
    setAccountError(null);
    if (!newAccName.trim()) {
      setAccountError('Account name is required.');
      return;
    }
    const parsed = parseRupeesInput(newAccBalance);
    if (!parsed.ok) {
      setAccountError(parsed.error);
      return;
    }
    const ok = addAccount(newAccName, newAccType, parsed.paise);
    if (ok) {
      setNewAccName('');
      setNewAccType('spending');
      setNewAccBalance('0');
    }
  }

  function handleAddCategory(e: React.FormEvent) {
    e.preventDefault();
    setCategoryError(null);
    const trimmed = newCatName.trim();
    if (!trimmed) {
      setCategoryError('Category name is required.');
      return;
    }
    const duplicate = data.categories.some(
      (c) => c.name.toLowerCase() === trimmed.toLowerCase() && c.type === newCatType
    );
    if (duplicate) {
      setCategoryError('A category with this name and type already exists.');
      return;
    }
    const ok = addCategory(trimmed, newCatType);
    if (ok) {
      setNewCatName('');
    }
  }

  function handleExportBackup() {
    const json = exportBackupJson(data);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const dateStr = new Date().toISOString().slice(0, 10);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mymoney-backup-${dateStr}.json`;
    a.click();
    URL.revokeObjectURL(url);
    markBackupExported();
  }

  async function handleSelectBackupFile(e: React.ChangeEvent<HTMLInputElement>) {
    setImportErrors(null);
    setImportSuccess(null);
    setPendingImport(null);

    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const text = await file.text();
      const result = parseAndValidateBackup(text);
      if (!result.ok) {
        setImportErrors(result.errors);
      } else {
        setPendingImport({
          data: result.data,
          exportedAt: result.exportedAt,
          fileName: file.name,
        });
      }
    } catch {
      setImportErrors(['Could not read the selected file.']);
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  }

  function handleConfirmImport() {
    if (!pendingImport) return;
    const ok = importBackupData(pendingImport.data);
    if (ok) {
      setImportSuccess(`Restored backup from "${pendingImport.fileName}".`);
      setPendingImport(null);
    }
  }

  function handleSaveTrackingDate(e: React.FormEvent) {
    e.preventDefault();
    if (updateTrackingStartDate(trackingDateInput)) {
      setTrackingSaved(true);
      setTimeout(() => setTrackingSaved(false), 2500);
    }
  }

  function handleSaveSalarySettings(e: React.FormEvent) {
    e.preventDefault();
    setSalaryError(null);
    const parsedSalary = parseRupeesInput(salaryInput);
    if (!parsedSalary.ok || parsedSalary.paise < 0) {
      setSalaryError(parsedSalary.ok ? 'Salary cannot be negative.' : parsedSalary.error);
      return;
    }
    const day = Number(salaryDayInput);
    if (!Number.isInteger(day) || day < 1 || day > 31) {
      setSalaryError('Salary day must be between 1 and 31.');
      return;
    }
    if (updateSalarySettings({ salaryAmount: parsedSalary.paise, salaryDay: day })) {
      setSalarySaved(true);
      setTimeout(() => setSalarySaved(false), 2500);
    }
  }

  return (
    <AppShell>
      <div className="space-y-8">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Settings & Backup</h2>
          <p className="text-sm text-slate-600 mt-1">
            Manage tracking start date, accounts, opening balances, categories, and JSON backups.
          </p>
        </div>

        {/* Tracking Start Date */}
        <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">Tracking Start Date</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Opening balances reflect your money on this date. Transactions dated before it will show a warning.
            </p>
          </div>
          <form onSubmit={handleSaveTrackingDate} className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Start Date</label>
              <input
                type="date"
                value={trackingDateInput}
                onChange={(e) => setTrackingDateInput(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
            >
              Save Date
            </button>
            {trackingSaved && (
              <span className="text-xs font-medium text-emerald-700">Saved!</span>
            )}
          </form>
        </section>

        {/* Salary & Budget Cycle */}
        <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">Salary & Budget Cycle</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Each budget month runs from your salary day to the day before the next salary day.
            </p>
          </div>
          {salaryError && (
            <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {salaryError}
            </div>
          )}
          <form onSubmit={handleSaveSalarySettings} className="flex flex-wrap items-end gap-3">
            <div>
              <label className="block text-xs text-slate-500 mb-1">Monthly Salary (₹)</label>
              <input
                type="text"
                value={salaryInput}
                onChange={(e) => setSalaryInput(e.target.value)}
                className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Salary Day (1–31)</label>
              <input
                type="number"
                min={1}
                max={31}
                value={salaryDayInput}
                onChange={(e) => setSalaryDayInput(e.target.value)}
                className="w-28 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
            >
              Save Salary Settings
            </button>
            {salarySaved && (
              <span className="text-xs font-medium text-emerald-700">Saved!</span>
            )}
          </form>
        </section>

        {/* Accounts & Opening Balances */}
        <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">Accounts & Opening Balances</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Spending accounts contribute to spendable balance; transfers into savings accounts count toward Savings.
            </p>
          </div>

          {accountError && (
            <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {accountError}
            </div>
          )}

          <div className="divide-y divide-slate-100">
            {data.accounts.map((acc) =>
              editingAccountId === acc.id ? (
                <form
                  key={acc.id}
                  onSubmit={handleSaveAccount}
                  className="py-3 grid grid-cols-1 sm:grid-cols-4 gap-2 items-end"
                >
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Name</label>
                    <input
                      type="text"
                      value={editAccName}
                      onChange={(e) => setEditAccName(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Type</label>
                    <select
                      value={editAccType}
                      onChange={(e) => setEditAccType(e.target.value as AccountType)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white"
                    >
                      <option value="spending">spending</option>
                      <option value="savings">savings</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-500 mb-1">Opening Balance (₹)</label>
                    <input
                      type="text"
                      value={editAccBalance}
                      onChange={(e) => setEditAccBalance(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono"
                    />
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingAccountId(null)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm text-slate-700 hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <div key={acc.id} className="py-3 flex items-center justify-between gap-4">
                  <div>
                    <span className="font-medium text-sm text-slate-900">{acc.name}</span>
                    <span className="ml-2 text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                      {acc.type}
                    </span>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="font-mono text-sm font-medium text-slate-900">
                      {formatINR(acc.openingBalance)}
                    </span>
                    <button
                      type="button"
                      onClick={() => startEditAccount(acc)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                      Edit
                    </button>
                  </div>
                </div>
              )
            )}
          </div>

          <form
            onSubmit={handleAddAccount}
            className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-4 gap-2 items-end"
          >
            <div>
              <label className="block text-xs text-slate-500 mb-1">New Account Name</label>
              <input
                type="text"
                placeholder="e.g. Cash"
                value={newAccName}
                onChange={(e) => setNewAccName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Type</label>
              <select
                value={newAccType}
                onChange={(e) => setNewAccType(e.target.value as AccountType)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white"
              >
                <option value="spending">spending</option>
                <option value="savings">savings</option>
              </select>
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Opening Balance (₹)</label>
              <input
                type="text"
                value={newAccBalance}
                onChange={(e) => setNewAccBalance(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono"
              />
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" />
              Add Account
            </button>
          </form>
        </section>

        {/* Categories */}
        <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">Categories</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Default and custom categories for expenses, savings, and income.
            </p>
          </div>

          {categoryError && (
            <div className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {categoryError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {data.categories.map((cat) => (
              <div
                key={cat.id}
                className={`flex items-center justify-between rounded-lg border px-3 py-2 text-sm ${
                  cat.isActive
                    ? 'border-slate-200 bg-white'
                    : 'border-slate-200 bg-slate-50 text-slate-400'
                }`}
              >
                <div className="min-w-0">
                  <span className="font-medium truncate block">{cat.name}</span>
                  <span className="text-xs text-slate-500">
                    {cat.type}
                    {cat.isDefault ? ' · default' : ' · custom'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => toggleCategoryActive(cat.id)}
                  className="text-xs font-medium px-2 py-1 rounded border border-slate-200 hover:bg-slate-100 text-slate-700"
                >
                  {cat.isActive ? 'Disable' : 'Enable'}
                </button>
              </div>
            ))}
          </div>

          <form
            onSubmit={handleAddCategory}
            className="pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-2 items-end"
          >
            <div>
              <label className="block text-xs text-slate-500 mb-1">Custom Category Name</label>
              <input
                type="text"
                placeholder="e.g. Subscriptions"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs text-slate-500 mb-1">Type</label>
              <select
                value={newCatType}
                onChange={(e) => setNewCatType(e.target.value as CategoryType)}
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm bg-white"
              >
                <option value="expense">expense</option>
                <option value="income">income</option>
                <option value="savings">savings</option>
              </select>
            </div>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
            >
              <Plus className="h-4 w-4" />
              Add Category
            </button>
          </form>
        </section>

        {/* JSON Backup Export & Import */}
        <section className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">JSON Backup Export & Import</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              All data is stored in browser localStorage. Backups are validated before replacing your current data.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={handleExportBackup}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700"
            >
              <Download className="h-4 w-4" />
              Export JSON Backup
            </button>

            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-sm font-medium hover:bg-slate-50 cursor-pointer">
              <Upload className="h-4 w-4" />
              <span>Import JSON Backup</span>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                onChange={handleSelectBackupFile}
                className="hidden"
              />
            </label>
          </div>

          {importErrors && (
            <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800 space-y-1">
              <div className="flex items-center gap-2 font-semibold">
                <AlertCircle className="h-4 w-4 text-red-600" />
                <span>Backup validation failed — existing data was not changed</span>
              </div>
              <ul className="list-disc pl-5 text-xs space-y-0.5">
                {importErrors.slice(0, 5).map((err, i) => (
                  <li key={i}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          {pendingImport && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 space-y-3">
              <p className="font-semibold">
                Confirm Restore from &ldquo;{pendingImport.fileName}&rdquo;
              </p>
              <p className="text-xs text-amber-900">
                Schema v{pendingImport.data.schemaVersion}
                {pendingImport.exportedAt ? ` · Exported ${pendingImport.exportedAt}` : ''} ·{' '}
                {pendingImport.data.accounts.length} accounts ·{' '}
                {pendingImport.data.categories.length} categories ·{' '}
                {pendingImport.data.transactions.length} transactions ·{' '}
                {pendingImport.data.budgets.length} budgets.
                <br />
                Replacing your current data cannot be undone unless you have exported a backup.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleConfirmImport}
                  className="px-3 py-1.5 rounded-lg bg-amber-700 text-white text-sm font-medium hover:bg-amber-800"
                >
                  Confirm Replace Data
                </button>
                <button
                  type="button"
                  onClick={() => setPendingImport(null)}
                  className="px-3 py-1.5 rounded-lg border border-amber-300 bg-white text-sm text-amber-900 hover:bg-amber-100"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {importSuccess && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800 flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              <span>{importSuccess}</span>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
