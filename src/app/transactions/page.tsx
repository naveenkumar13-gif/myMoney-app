'use client';

import { useMemo, useState } from 'react';
import dayjs from 'dayjs';
import {
  Alert,
  App as AntdApp,
  Button,
  Card,
  DatePicker,
  Drawer,
  Empty,
  Form,
  Input,
  Popconfirm,
  Radio,
  Select,
  Statistic,
  Table,
  Tag,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  DeleteOutlined,
  EditOutlined,
  PlusOutlined,
  SearchOutlined,
  SwapOutlined,
} from '@ant-design/icons';
import { AppShell } from '@/components/AppShell';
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
  const { message } = AntdApp.useApp();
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

  // Drawer & Form state
  const [drawerOpen, setDrawerOpen] = useState(false);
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
        search: searchQuery || undefined,
      }),
    [data.transactions, filterStart, filterEnd, filterType, filterCategory, searchQuery]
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
    setDate('');
    setDescription('');
    setSource('');
    setFormError(null);
  }

  function openNewDrawer() {
    resetForm();
    switchMode('expense');
    setAccountId(defaultMainAccountId);
    setToAccountId(defaultSavingsAccountId);
    setDrawerOpen(true);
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
    setDrawerOpen(true);
  }

  function handleSubmit() {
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
      if (ok) {
        message.success(editingTxId ? 'Transfer updated.' : 'Transfer recorded.');
        resetForm();
        setDrawerOpen(false);
      }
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
    if (ok) {
      message.success(editingTxId ? 'Transaction updated.' : 'Transaction added.');
      resetForm();
      setDrawerOpen(false);
    }
  }

  function handleDelete(tx: Transaction) {
    if (deleteTransaction(tx.id)) {
      message.success(
        tx.linkedTransferId ? 'Both linked transfer records deleted.' : 'Transaction deleted.'
      );
    }
  }

  const columns: ColumnsType<Transaction> = [
    {
      title: 'Date',
      dataIndex: 'date',
      key: 'date',
      width: 115,
      render: (val: string) => <span className="font-mono text-xs">{val}</span>,
    },
    {
      title: 'Type',
      dataIndex: 'type',
      key: 'type',
      width: 115,
      render: (type: Transaction['type']) => (
        <Tag
          color={
            type === 'income' ? 'green' : type === 'expense' ? 'red' : 'blue'
          }
          icon={type === 'transferIn' || type === 'transferOut' ? <SwapOutlined /> : undefined}
        >
          {type}
        </Tag>
      ),
    },
    {
      title: 'Details',
      key: 'details',
      render: (_, tx) => {
        const acc = accountById.get(tx.accountId);
        const cat = categoryById.get(tx.categoryId);
        const beforeStart = isBeforeTrackingStartDate(
          tx.date,
          data.settings.trackingStartDate
        );
        return (
          <div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-medium">{tx.description || cat?.name || tx.type}</span>
              {beforeStart && <Tag color="orange">Pre-start</Tag>}
            </div>
            <Typography.Text type="secondary" className="text-xs">
              {cat?.name ?? 'Uncategorized'} · {acc?.name ?? 'Unknown'}
              {tx.paymentMethod ? ` · ${tx.paymentMethod}` : ''}
              {tx.source ? ` · ${tx.source}` : ''}
            </Typography.Text>
          </div>
        );
      },
    },
    {
      title: 'Amount',
      key: 'amount',
      align: 'right',
      render: (_, tx) => {
        const sign = tx.type === 'income' || tx.type === 'transferIn' ? '+' : '-';
        const color =
          tx.type === 'income'
            ? 'text-emerald-700'
            : tx.type === 'expense'
              ? 'text-rose-700'
              : 'text-blue-700';
        return (
          <span className={`font-mono font-semibold ${color}`}>
            {sign}
            {formatINR(tx.amount)}
          </span>
        );
      },
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 110,
      render: (_, tx) => (
        <div className="flex items-center gap-1">
          <Button
            size="small"
            icon={<EditOutlined />}
            onClick={() => startEdit(tx)}
            aria-label="Edit transaction"
          />
          <Popconfirm
            title={
              tx.linkedTransferId
                ? 'Delete both linked transfer records?'
                : 'Delete this transaction?'
            }
            onConfirm={() => handleDelete(tx)}
            okText="Delete"
            okButtonProps={{ danger: true }}
          >
            <Button
              size="small"
              danger
              icon={<DeleteOutlined />}
              aria-label="Delete transaction"
            />
          </Popconfirm>
        </div>
      ),
    },
  ];

  const hasActiveFilters = Boolean(
    filterStart || filterEnd || filterType !== 'all' || filterCategory || searchQuery
  );

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Typography.Title level={3} className="!mb-0">
              Transactions
            </Typography.Title>
            <Typography.Text type="secondary" className="text-sm">
              Record income, expenses, and transfers. Balances update from your ledger.
            </Typography.Text>
          </div>
          <Button
            type="primary"
            size="large"
            icon={<PlusOutlined />}
            onClick={openNewDrawer}
            className="!min-h-[44px]"
          >
            Add Entry
          </Button>
        </div>

        {/* Live Balances */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
          <Card size="small">
            <Statistic
              title="Total Balance"
              value={formatINR(balances.totalBalance)}
              styles={{
                content: {
                  color: balances.totalBalance < 0 ? '#dc2626' : '#0f172a',
                  fontWeight: 700,
                },
              }}
            />
          </Card>
          <Card size="small">
            <Statistic
              title="Spendable Balance"
              value={formatINR(balances.spendableBalance)}
              styles={{
                content: {
                  color: balances.spendableBalance < 0 ? '#dc2626' : '#059669',
                  fontWeight: 700,
                },
              }}
            />
          </Card>
          <Card size="small">
            <Statistic
              title="Savings Balance"
              value={formatINR(balances.savingsBalance)}
              styles={{ content: { color: '#1d4ed8', fontWeight: 700 } }}
            />
          </Card>
        </div>

        {/* Filters */}
        <Card size="small" title="Filter & Search">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <Input
              size="large"
              allowClear
              prefix={<SearchOutlined />}
              placeholder="Search description, source..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            <Select
              size="large"
              value={filterType}
              onChange={(val) => setFilterType(val)}
              options={[
                { label: 'All types', value: 'all' },
                { label: 'Income', value: 'income' },
                { label: 'Expense', value: 'expense' },
                { label: 'Transfers', value: 'transfer' },
              ]}
            />
            <Select
              size="large"
              value={filterCategory}
              onChange={(val) => setFilterCategory(val)}
              options={[
                { label: 'All categories', value: '' },
                ...data.categories.map((c) => ({ label: c.name, value: c.id })),
              ]}
            />
            <DatePicker
              size="large"
              className="w-full"
              placeholder="From date"
              value={filterStart ? dayjs(filterStart) : null}
              onChange={(d) => setFilterStart(d ? d.format('YYYY-MM-DD') : '')}
            />
            <DatePicker
              size="large"
              className="w-full"
              placeholder="To date"
              value={filterEnd ? dayjs(filterEnd) : null}
              onChange={(d) => setFilterEnd(d ? d.format('YYYY-MM-DD') : '')}
            />
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs bg-slate-50 rounded-lg p-3 border border-slate-200">
            <div className="flex flex-wrap gap-3">
              <span>
                Entries: <strong>{filteredTransactions.length}</strong>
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
            {hasActiveFilters && (
              <Button
                size="small"
                type="link"
                onClick={() => {
                  setFilterStart('');
                  setFilterEnd('');
                  setFilterType('all');
                  setFilterCategory('');
                  setSearchQuery('');
                }}
              >
                Clear filters
              </Button>
            )}
          </div>
        </Card>

        {/* Mobile List of Cards (< 768px) */}
        <div className="md:hidden space-y-3">
          {filteredTransactions.length === 0 ? (
            <Card size="small">
              <Empty description="No transactions match your filters." />
            </Card>
          ) : (
            filteredTransactions.map((tx) => {
              const acc = accountById.get(tx.accountId);
              const cat = categoryById.get(tx.categoryId);
              const beforeStart = isBeforeTrackingStartDate(
                tx.date,
                data.settings.trackingStartDate
              );
              const sign = tx.type === 'income' || tx.type === 'transferIn' ? '+' : '-';
              const amountColor =
                tx.type === 'income'
                  ? 'text-emerald-700'
                  : tx.type === 'expense'
                    ? 'text-rose-700'
                    : 'text-blue-700';

              return (
                <Card key={tx.id} size="small">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Tag
                          color={
                            tx.type === 'income'
                              ? 'green'
                              : tx.type === 'expense'
                                ? 'red'
                                : 'blue'
                          }
                        >
                          {tx.type}
                        </Tag>
                        <span className="font-mono text-xs text-slate-500">{tx.date}</span>
                        {beforeStart && <Tag color="orange">Pre-start</Tag>}
                      </div>
                      <Typography.Text strong className="block break-words">
                        {tx.description || cat?.name || tx.type}
                      </Typography.Text>
                      <Typography.Text type="secondary" className="text-xs block">
                        {cat?.name ?? 'Uncategorized'} · {acc?.name ?? 'Unknown'}
                        {tx.paymentMethod ? ` · ${tx.paymentMethod}` : ''}
                        {tx.source ? ` · ${tx.source}` : ''}
                      </Typography.Text>
                    </div>
                    <span className={`font-mono font-bold text-base flex-shrink-0 ${amountColor}`}>
                      {sign}
                      {formatINR(tx.amount)}
                    </span>
                  </div>

                  <div className="mt-3 pt-2 border-t border-slate-100 flex justify-end gap-2">
                    <Button
                      size="middle"
                      icon={<EditOutlined />}
                      onClick={() => startEdit(tx)}
                      className="!min-h-[44px]"
                    >
                      Edit
                    </Button>
                    <Popconfirm
                      title={
                        tx.linkedTransferId
                          ? 'Delete both linked transfer records?'
                          : 'Delete this transaction?'
                      }
                      onConfirm={() => handleDelete(tx)}
                      okText="Delete"
                      okButtonProps={{ danger: true }}
                    >
                      <Button
                        size="middle"
                        danger
                        icon={<DeleteOutlined />}
                        className="!min-h-[44px]"
                      >
                        Delete
                      </Button>
                    </Popconfirm>
                  </div>
                </Card>
              );
            })
          )}
        </div>

        {/* Tablet & Desktop Table (>= 768px) */}
        <Card size="small" className="hidden md:block">
          <Table
            rowKey="id"
            columns={columns}
            dataSource={filteredTransactions}
            size="small"
            pagination={{ pageSize: 20, hideOnSinglePage: true }}
            locale={{ emptyText: 'No transactions match your filters.' }}
          />
        </Card>

        {/* Bottom Drawer for Add / Edit Transaction */}
        <Drawer
          title={editingTxId ? 'Edit Entry' : 'Add Entry'}
          placement="bottom"
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          size="large"
        >
          <div className="max-w-xl mx-auto space-y-4">
            {!editingTxId && (
              <Radio.Group
                block
                value={mode}
                onChange={(e) => switchMode(e.target.value as FormMode)}
                optionType="button"
                buttonStyle="solid"
                size="large"
                options={[
                  { label: 'Expense', value: 'expense' },
                  { label: 'Income', value: 'income' },
                  { label: 'Transfer', value: 'transfer' },
                ]}
              />
            )}

            {showStartDateWarning && (
              <Alert
                type="warning"
                showIcon
                title={`Date (${effectiveDate}) is before tracking start date (${data.settings.trackingStartDate}).`}
              />
            )}

            {formError && <Alert type="error" showIcon title={formError} />}

            <Form layout="vertical" onFinish={handleSubmit}>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Form.Item label="Amount (₹)" required>
                  <Input
                    size="large"
                    inputMode="decimal"
                    placeholder="e.g. 500"
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    className="font-mono"
                  />
                </Form.Item>
                <Form.Item label="Date" required>
                  <DatePicker
                    size="large"
                    className="w-full"
                    allowClear={false}
                    value={effectiveDate ? dayjs(effectiveDate) : null}
                    onChange={(d) => setDate(d ? d.format('YYYY-MM-DD') : '')}
                  />
                </Form.Item>
              </div>

              {mode === 'transfer' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Form.Item label="From Account" required>
                    <Select
                      size="large"
                      value={accountId}
                      onChange={setAccountId}
                      options={data.accounts.map((a) => ({
                        label: `${a.name} (${a.type})`,
                        value: a.id,
                      }))}
                    />
                  </Form.Item>
                  <Form.Item label="To Account" required>
                    <Select
                      size="large"
                      value={toAccountId}
                      onChange={setToAccountId}
                      options={data.accounts.map((a) => ({
                        label: `${a.name} (${a.type})`,
                        value: a.id,
                      }))}
                    />
                  </Form.Item>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Form.Item label="Account" required>
                    <Select
                      size="large"
                      value={accountId}
                      onChange={setAccountId}
                      options={data.accounts.map((a) => ({
                        label: `${a.name} (${a.type})`,
                        value: a.id,
                      }))}
                    />
                  </Form.Item>
                  <Form.Item label="Category" required>
                    <Select
                      size="large"
                      value={categoryId}
                      onChange={setCategoryId}
                      options={modeCategories.map((c) => ({
                        label: c.name,
                        value: c.id,
                      }))}
                    />
                  </Form.Item>
                </div>
              )}

              <Form.Item label="Description">
                <Input
                  size="large"
                  placeholder={
                    mode === 'transfer' ? 'e.g. Monthly savings transfer' : 'e.g. Grocery run'
                  }
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </Form.Item>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Form.Item label="Payment Method">
                  <Input
                    size="large"
                    placeholder="UPI, Cash, Bank"
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                  />
                </Form.Item>
                {mode === 'income' && (
                  <Form.Item label="Income Source">
                    <Input
                      size="large"
                      placeholder="e.g. Employer, Freelance"
                      value={source}
                      onChange={(e) => setSource(e.target.value)}
                    />
                  </Form.Item>
                )}
              </div>

              <div className="flex gap-2">
                <Button
                  type="primary"
                  htmlType="submit"
                  size="large"
                  block
                  className="!min-h-[44px]"
                >
                  {editingTxId ? 'Save Changes' : `Save ${mode}`}
                </Button>
                <Button
                  size="large"
                  onClick={() => setDrawerOpen(false)}
                  className="!min-h-[44px]"
                >
                  Cancel
                </Button>
              </div>
            </Form>
          </div>
        </Drawer>
      </div>
    </AppShell>
  );
}
