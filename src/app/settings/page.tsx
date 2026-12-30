'use client';

import { useState } from 'react';
import dayjs from 'dayjs';
import {
  Alert,
  App as AntdApp,
  Button,
  Card,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Modal,
  Select,
  Switch,
  Tag,
  Typography,
  Upload,
} from 'antd';
import {
  DownloadOutlined,
  EditOutlined,
  PlusOutlined,
  SaveOutlined,
  UploadOutlined,
} from '@ant-design/icons';
import { AppShell } from '@/components/AppShell';
import { formatINR, paiseToRupees, parseRupeesInput } from '@/lib/money';
import { exportBackupJson, parseAndValidateBackup } from '@/lib/storage/backup';
import { useLedgerStore } from '@/store/ledgerStore';
import type { Account, AccountType, CategoryType, LedgerData } from '@/types/models';

export default function SettingsPage() {
  const { message } = AntdApp.useApp();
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
  const [salaryInput, setSalaryInput] = useState(String(paiseToRupees(data.settings.salaryAmount)));
  const [salaryDayInput, setSalaryDayInput] = useState<number>(data.settings.salaryDay);
  const [salaryError, setSalaryError] = useState<string | null>(null);

  const [editingAccountId, setEditingAccountId] = useState<string | null>(null);
  const [editAccName, setEditAccName] = useState('');
  const [editAccType, setEditAccType] = useState<AccountType>('spending');
  const [editAccBalance, setEditAccBalance] = useState('');
  const [accountError, setAccountError] = useState<string | null>(null);

  const [newAccName, setNewAccName] = useState('');
  const [newAccType, setNewAccType] = useState<AccountType>('spending');
  const [newAccBalance, setNewAccBalance] = useState('0');

  const [newCatName, setNewCatName] = useState('');
  const [newCatType, setNewCatType] = useState<CategoryType>('expense');
  const [categoryError, setCategoryError] = useState<string | null>(null);

  const [pendingImport, setPendingImport] = useState<{
    data: LedgerData;
    exportedAt?: string;
    fileName: string;
  } | null>(null);
  const [importErrors, setImportErrors] = useState<string[] | null>(null);

  function handleSaveTrackingDate() {
    if (updateTrackingStartDate(trackingDateInput)) {
      message.success('Tracking start date saved.');
    }
  }

  function handleSaveSalarySettings() {
    setSalaryError(null);
    const parsedSalary = parseRupeesInput(salaryInput);
    if (!parsedSalary.ok || parsedSalary.paise < 0) {
      setSalaryError(parsedSalary.ok ? 'Salary cannot be negative.' : parsedSalary.error);
      return;
    }
    if (updateSalarySettings({ salaryAmount: parsedSalary.paise, salaryDay: salaryDayInput })) {
      message.success('Salary settings saved.');
    }
  }

  function startEditAccount(acc: Account) {
    setEditingAccountId(acc.id);
    setEditAccName(acc.name);
    setEditAccType(acc.type);
    setEditAccBalance(String(paiseToRupees(acc.openingBalance)));
    setAccountError(null);
  }

  function handleSaveAccount() {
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
    if (
      updateAccount(editingAccountId, {
        name: editAccName,
        type: editAccType,
        openingBalance: parsed.paise,
      })
    ) {
      setEditingAccountId(null);
      setAccountError(null);
      message.success('Account updated.');
    }
  }

  function handleAddAccount() {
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
    if (addAccount(newAccName, newAccType, parsed.paise)) {
      setNewAccName('');
      setNewAccType('spending');
      setNewAccBalance('0');
      message.success('Account added.');
    }
  }

  function handleAddCategory() {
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
    if (addCategory(trimmed, newCatType)) {
      setNewCatName('');
      message.success('Category added.');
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
    message.success('Backup JSON exported.');
  }

  async function handleFileBeforeUpload(file: File) {
    setImportErrors(null);
    setPendingImport(null);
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
    }
    return false;
  }

  function handleConfirmImport() {
    if (!pendingImport) return;
    if (importBackupData(pendingImport.data)) {
      message.success(`Restored backup from "${pendingImport.fileName}".`);
      setPendingImport(null);
    }
  }

  return (
    <AppShell>
      <div className="flex flex-col gap-6">
        <div>
          <Typography.Title level={3} className="!mb-0">
            Settings & Backup
          </Typography.Title>
          <Typography.Text type="secondary" className="text-sm">
            Manage tracking start date, salary cycle, accounts, categories, and JSON backups.
          </Typography.Text>
        </div>

        <Card size="small" title="Tracking Start Date">
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <Typography.Text type="secondary" className="text-xs block mb-1">
                Start Date
              </Typography.Text>
              <DatePicker
                size="large"
                allowClear={false}
                value={trackingDateInput ? dayjs(trackingDateInput) : null}
                onChange={(d) => setTrackingDateInput(d ? d.format('YYYY-MM-DD') : '')}
              />
            </div>
            <Button
              type="primary"
              size="large"
              icon={<SaveOutlined />}
              onClick={handleSaveTrackingDate}
              className="!min-h-[44px]"
            >
              Save Date
            </Button>
          </div>
        </Card>

        <Card size="small" title="Salary & Budget Cycle">
          {salaryError && <Alert type="error" showIcon title={salaryError} className="mb-3" />}
          <Form layout="vertical" onFinish={handleSaveSalarySettings}>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <Form.Item label="Monthly Salary (₹)" className="!mb-0">
                <Input
                  size="large"
                  inputMode="decimal"
                  value={salaryInput}
                  onChange={(e) => setSalaryInput(e.target.value)}
                  className="font-mono"
                />
              </Form.Item>
              <Form.Item label="Salary Day (1–31)" className="!mb-0">
                <InputNumber
                  size="large"
                  min={1}
                  max={31}
                  value={salaryDayInput}
                  onChange={(v) => setSalaryDayInput(Number(v ?? 1))}
                  className="w-full font-mono"
                />
              </Form.Item>
              <Button
                type="primary"
                htmlType="submit"
                size="large"
                icon={<SaveOutlined />}
                className="!min-h-[44px]"
              >
                Save Salary Settings
              </Button>
            </div>
          </Form>
        </Card>

        <Card size="small" title="Accounts & Opening Balances">
          {accountError && <Alert type="error" showIcon title={accountError} className="mb-3" />}
          <div className="divide-y divide-slate-100 mb-4">
            {data.accounts.map((acc) =>
              editingAccountId === acc.id ? (
                <div key={acc.id} className="py-3 grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
                  <Input
                    size="large"
                    value={editAccName}
                    onChange={(e) => setEditAccName(e.target.value)}
                  />
                  <Select
                    size="large"
                    value={editAccType}
                    onChange={setEditAccType}
                    options={[
                      { label: 'spending', value: 'spending' },
                      { label: 'savings', value: 'savings' },
                    ]}
                  />
                  <Input
                    size="large"
                    inputMode="decimal"
                    value={editAccBalance}
                    onChange={(e) => setEditAccBalance(e.target.value)}
                    className="font-mono"
                  />
                  <div className="flex gap-2">
                    <Button type="primary" size="large" onClick={handleSaveAccount}>
                      Save
                    </Button>
                    <Button size="large" onClick={() => setEditingAccountId(null)}>
                      Cancel
                    </Button>
                  </div>
                </div>
              ) : (
                <div key={acc.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <Typography.Text strong>{acc.name}</Typography.Text>
                    <Tag className="ml-2">{acc.type}</Tag>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono font-semibold">{formatINR(acc.openingBalance)}</span>
                    <Button
                      size="small"
                      icon={<EditOutlined />}
                      onClick={() => startEditAccount(acc)}
                    >
                      Edit
                    </Button>
                  </div>
                </div>
              )
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end pt-3 border-t border-slate-100">
            <Input
              size="large"
              placeholder="New account name"
              value={newAccName}
              onChange={(e) => setNewAccName(e.target.value)}
            />
            <Select
              size="large"
              value={newAccType}
              onChange={setNewAccType}
              options={[
                { label: 'spending', value: 'spending' },
                { label: 'savings', value: 'savings' },
              ]}
            />
            <Input
              size="large"
              inputMode="decimal"
              placeholder="Opening (₹)"
              value={newAccBalance}
              onChange={(e) => setNewAccBalance(e.target.value)}
              className="font-mono"
            />
            <Button
              type="primary"
              size="large"
              icon={<PlusOutlined />}
              onClick={handleAddAccount}
              className="!min-h-[44px]"
            >
              Add Account
            </Button>
          </div>
        </Card>

        <Card size="small" title="Categories">
          {categoryError && <Alert type="error" showIcon title={categoryError} className="mb-3" />}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 mb-4">
            {data.categories.map((cat) => (
              <div
                key={cat.id}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2"
              >
                <div className="min-w-0">
                  <Typography.Text strong className="block truncate">
                    {cat.name}
                  </Typography.Text>
                  <Typography.Text type="secondary" className="text-xs">
                    {cat.type} {cat.isDefault ? '· default' : '· custom'}
                  </Typography.Text>
                </div>
                <Switch
                  size="small"
                  checked={cat.isActive}
                  onChange={() => toggleCategoryActive(cat.id)}
                />
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 items-end pt-3 border-t border-slate-100">
            <Input
              size="large"
              placeholder="Custom category name"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
            />
            <Select
              size="large"
              value={newCatType}
              onChange={setNewCatType}
              options={[
                { label: 'expense', value: 'expense' },
                { label: 'income', value: 'income' },
                { label: 'savings', value: 'savings' },
              ]}
            />
            <Button
              type="primary"
              size="large"
              icon={<PlusOutlined />}
              onClick={handleAddCategory}
              className="!min-h-[44px]"
            >
              Add Category
            </Button>
          </div>
        </Card>

        <Card size="small" title="JSON Backup Export & Import">
          <div className="flex flex-wrap gap-3">
            <Button
              type="primary"
              size="large"
              icon={<DownloadOutlined />}
              onClick={handleExportBackup}
              className="!min-h-[44px]"
            >
              Export JSON Backup
            </Button>
            <Upload
              accept="application/json,.json"
              showUploadList={false}
              beforeUpload={handleFileBeforeUpload}
            >
              <Button size="large" icon={<UploadOutlined />} className="!min-h-[44px]">
                Import JSON Backup
              </Button>
            </Upload>
          </div>

          {importErrors && (
            <Alert
              type="error"
              showIcon
              className="mt-4"
              title="Backup validation failed — existing data was not changed"
              description={importErrors.slice(0, 5).join(' ')}
            />
          )}

          <Modal
            title={`Confirm Restore from "${pendingImport?.fileName ?? ''}"`}
            open={Boolean(pendingImport)}
            onOk={handleConfirmImport}
            onCancel={() => setPendingImport(null)}
            okText="Confirm Replace Data"
            okButtonProps={{ danger: true }}
          >
            {pendingImport && (
              <p className="text-sm text-slate-700">
                Schema v{pendingImport.data.schemaVersion} ·{' '}
                {pendingImport.data.accounts.length} accounts ·{' '}
                {pendingImport.data.transactions.length} transactions ·{' '}
                {pendingImport.data.familyCommitments.length} family commitments.
                <br />
                Replacing your current data cannot be undone unless you have exported a backup.
              </p>
            )}
          </Modal>
        </Card>
      </div>
    </AppShell>
  );
}
