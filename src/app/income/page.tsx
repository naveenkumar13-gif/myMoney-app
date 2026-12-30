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
} from '@ant-design/icons';
import { AppShell } from '@/components/AppShell';
import { getBudgetPeriodForDate } from '@/lib/engine/budget';
import { isBeforeTrackingStartDate } from '@/lib/engine/ledger';
import { summarizeBudgetPeriod } from '@/lib/engine/periods';
import { formatINR, paiseToRupees, parseRupeesInput } from '@/lib/money';
import { useLedgerStore } from '@/store/ledgerStore';
import type { Transaction } from '@/types/models';

export default function IncomePage() {
  const { message } = AntdApp.useApp();
  const data = useLedgerStore((s) => s.data);
  const addTransaction = useLedgerStore((s) => s.addTransaction);
  const updateTransaction = useLedgerStore((s) => s.updateTransaction);
  const deleteTransaction = useLedgerStore((s) => s.deleteTransaction);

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

  const incomeCategories = useMemo(
    () => data.categories.filter((c) => c.isActive && c.type === 'income'),
    [data.categories]
  );

  const incomeTransactions = useMemo(
    () =>
      data.transactions
        .filter((t) => t.type === 'income')
        .sort((a, b) => b.date.localeCompare(a.date)),
    [data.transactions]
  );

  const defaultMainAccountId =
    data.accounts.find((a) => a.type === 'spending')?.id ?? data.accounts[0]?.id ?? '';

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [amountInput, setAmountInput] = useState('');
  const [date, setDate] = useState('');
  const effectiveDate = date || data.settings.trackingStartDate;
  const [accountId, setAccountId] = useState(defaultMainAccountId);
  const [categoryId, setCategoryId] = useState('cat-salary');
  const [description, setDescription] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Bank');
  const [source, setSource] = useState('Employer');
  const [formError, setFormError] = useState<string | null>(null);

  const accountById = useMemo(
    () => new Map(data.accounts.map((a) => [a.id, a])),
    [data.accounts]
  );
  const categoryById = useMemo(
    () => new Map(data.categories.map((c) => [c.id, c])),
    [data.categories]
  );

  function openNewDrawer() {
    setEditingTxId(null);
    setAmountInput(String(paiseToRupees(data.settings.salaryAmount)));
    setDate('');
    setAccountId(defaultMainAccountId);
    setCategoryId('cat-salary');
    setDescription('Monthly salary');
    setPaymentMethod('Bank');
    setSource('Employer');
    setFormError(null);
    setDrawerOpen(true);
  }

  function startEdit(tx: Transaction) {
    setEditingTxId(tx.id);
    setAmountInput(String(paiseToRupees(tx.amount)));
    setDate(tx.date);
    setAccountId(tx.accountId);
    setCategoryId(tx.categoryId);
    setDescription(tx.description);
    setPaymentMethod(tx.paymentMethod || 'Bank');
    setSource(tx.source || '');
    setFormError(null);
    setDrawerOpen(true);
  }

  function handleSubmit() {
    setFormError(null);
    const parsed = parseRupeesInput(amountInput);
    if (!parsed.ok || parsed.paise <= 0) {
      setFormError(parsed.ok ? 'Amount must be greater than zero.' : parsed.error);
      return;
    }

    const payload = {
      accountId,
      categoryId,
      type: 'income' as const,
      amount: parsed.paise,
      date: effectiveDate,
      description,
      paymentMethod,
      source,
    };

    const ok = editingTxId
      ? updateTransaction(editingTxId, payload)
      : addTransaction(payload);

    if (ok) {
      message.success(editingTxId ? 'Income updated (logged in audit trail).' : 'Income recorded.');
      setDrawerOpen(false);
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
      title: 'Category',
      key: 'category',
      render: (_, tx) => (
        <Tag color="green">{categoryById.get(tx.categoryId)?.name ?? 'Income'}</Tag>
      ),
    },
    {
      title: 'Details',
      key: 'details',
      render: (_, tx) => (
        <div>
          <span className="font-medium block">{tx.description || 'Income'}</span>
          <Typography.Text type="secondary" className="text-xs">
            {accountById.get(tx.accountId)?.name ?? 'Main'}
            {tx.source ? ` · Source: ${tx.source}` : ''}
            {tx.paymentMethod ? ` · ${tx.paymentMethod}` : ''}
          </Typography.Text>
        </div>
      ),
    },
    {
      title: 'Amount',
      key: 'amount',
      align: 'right',
      render: (_, tx) => (
        <span className="font-mono font-semibold text-emerald-700">
          +{formatINR(tx.amount)}
        </span>
      ),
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
            aria-label="Edit income"
          />
          <Popconfirm
            title="Delete this income record?"
            onConfirm={() => {
              if (deleteTransaction(tx.id)) message.success('Income deleted.');
            }}
            okText="Delete"
            okButtonProps={{ danger: true }}
          >
            <Button size="small" danger icon={<DeleteOutlined />} aria-label="Delete income" />
          </Popconfirm>
        </div>
      ),
    },
  ];

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Typography.Title level={3} className="!mb-0">
              Monthly Income
            </Typography.Title>
            <Typography.Text type="secondary" className="text-sm">
              Period:{' '}
              <span className="font-mono font-medium">
                {period.periodStart} → {period.periodEnd}
              </span>
            </Typography.Text>
          </div>
          <Button
            type="primary"
            size="large"
            icon={<PlusOutlined />}
            onClick={openNewDrawer}
            className="!min-h-[44px]"
          >
            Record Income
          </Button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-4">
          <Card size="small">
            <Statistic
              title="Recorded Income (This Period)"
              value={formatINR(periodSummary.income)}
              styles={{ content: { color: '#059669', fontWeight: 700 } }}
            />
          </Card>
          <Card size="small">
            <Statistic
              title="Planned Salary"
              value={formatINR(data.settings.salaryAmount)}
              styles={{ content: { fontWeight: 700 } }}
            />
          </Card>
          <Card size="small">
            <Statistic
              title="Available Funds (With Opening)"
              value={formatINR(periodSummary.availableWithCarryForward)}
              styles={{ content: { color: '#0f172a', fontWeight: 700 } }}
            />
          </Card>
        </div>

        {/* Mobile Card List */}
        <div className="md:hidden space-y-3">
          {incomeTransactions.length === 0 ? (
            <Card size="small">
              <Empty description="No income recorded yet." />
            </Card>
          ) : (
            incomeTransactions.map((tx) => (
              <Card key={tx.id} size="small">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Tag color="green">
                        {categoryById.get(tx.categoryId)?.name ?? 'Income'}
                      </Tag>
                      <span className="font-mono text-xs text-slate-500">{tx.date}</span>
                    </div>
                    <Typography.Text strong className="block">
                      {tx.description || 'Income'}
                    </Typography.Text>
                    <Typography.Text type="secondary" className="text-xs block">
                      {accountById.get(tx.accountId)?.name ?? 'Main'}
                      {tx.source ? ` · ${tx.source}` : ''}
                    </Typography.Text>
                  </div>
                  <span className="font-mono font-bold text-emerald-700">
                    +{formatINR(tx.amount)}
                  </span>
                </div>
                <div className="mt-3 pt-2 border-t border-slate-100 flex justify-end gap-2">
                  <Button
                    icon={<EditOutlined />}
                    onClick={() => startEdit(tx)}
                    className="!min-h-[44px]"
                  >
                    Edit
                  </Button>
                  <Popconfirm
                    title="Delete this income record?"
                    onConfirm={() => {
                      if (deleteTransaction(tx.id)) message.success('Income deleted.');
                    }}
                    okText="Delete"
                    okButtonProps={{ danger: true }}
                  >
                    <Button danger icon={<DeleteOutlined />} className="!min-h-[44px]">
                      Delete
                    </Button>
                  </Popconfirm>
                </div>
              </Card>
            ))
          )}
        </div>

        {/* Desktop Table */}
        <Card size="small" title="Income History" className="hidden md:block">
          <Table
            rowKey="id"
            columns={columns}
            dataSource={incomeTransactions}
            size="small"
            pagination={{ pageSize: 15, hideOnSinglePage: true }}
            locale={{ emptyText: 'No income recorded yet.' }}
          />
        </Card>

        <Drawer
          title={editingTxId ? 'Edit Income' : 'Record Income'}
          placement="bottom"
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          size="large"
        >
          <div className="max-w-xl mx-auto space-y-4">
            {isBeforeTrackingStartDate(effectiveDate, data.settings.trackingStartDate) && (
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
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    placeholder="e.g. 20000"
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Form.Item label="Category" required>
                  <Select
                    size="large"
                    value={categoryId}
                    onChange={setCategoryId}
                    options={incomeCategories.map((c) => ({
                      label: c.name,
                      value: c.id,
                    }))}
                  />
                </Form.Item>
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
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Form.Item label="Income Source">
                  <Input
                    size="large"
                    value={source}
                    onChange={(e) => setSource(e.target.value)}
                    placeholder="Employer, Freelance"
                  />
                </Form.Item>
                <Form.Item label="Payment Method">
                  <Input
                    size="large"
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    placeholder="Bank, UPI"
                  />
                </Form.Item>
              </div>
              <Form.Item label="Description">
                <Input
                  size="large"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Monthly salary"
                />
              </Form.Item>
              <Button
                type="primary"
                htmlType="submit"
                size="large"
                block
                className="!min-h-[44px]"
              >
                {editingTxId ? 'Save Income Correction' : 'Save Income'}
              </Button>
            </Form>
          </div>
        </Drawer>
      </div>
    </AppShell>
  );
}
