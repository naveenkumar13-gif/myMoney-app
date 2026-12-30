'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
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
  Progress,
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
  SaveOutlined,
} from '@ant-design/icons';
import { AppShell } from '@/components/AppShell';
import { getBudgetPeriodForDate } from '@/lib/engine/budget';
import { calculateFamilySummary } from '@/lib/engine/family';
import { summarizeBudgetPeriod } from '@/lib/engine/periods';
import { formatINR, paiseToRupees, parseRupeesInput } from '@/lib/money';
import { useLedgerStore } from '@/store/ledgerStore';
import type { Transaction } from '@/types/models';

export default function FamilyPage() {
  const { message } = AntdApp.useApp();
  const data = useLedgerStore((s) => s.data);
  const saveFamilyCommitment = useLedgerStore((s) => s.saveFamilyCommitment);
  const releaseFamilyCommitment = useLedgerStore((s) => s.releaseFamilyCommitment);
  const recordFamilyPayment = useLedgerStore((s) => s.recordFamilyPayment);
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

  const personalBudgetCapacity =
    periodSummary.availableWithCarryForward - familySummary.plannedAmount;

  const [plannedInput, setPlannedInput] = useState(() =>
    currentCommitment ? String(paiseToRupees(currentCommitment.plannedAmount)) : '0'
  );
  const [notesInput, setNotesInput] = useState(currentCommitment?.notes ?? '');
  const [planError, setPlanError] = useState<string | null>(null);
  const [proposalBanner, setProposalBanner] = useState(false);

  // Payment Drawer state
  const defaultMainAccountId =
    data.accounts.find((a) => a.type === 'spending')?.id ?? data.accounts[0]?.id ?? '';
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payDate, setPayDate] = useState('');
  const effectivePayDate = payDate || data.settings.trackingStartDate;
  const [payAccountId, setPayAccountId] = useState(defaultMainAccountId);
  const [payMethod, setPayMethod] = useState('UPI');
  const [payDesc, setPayDesc] = useState('Family contribution');
  const [payError, setPayError] = useState<string | null>(null);

  const accountById = useMemo(
    () => new Map(data.accounts.map((a) => [a.id, a])),
    [data.accounts]
  );

  function handleSaveCommitment() {
    setPlanError(null);
    setProposalBanner(false);
    const parsed = parseRupeesInput(plannedInput);
    if (!parsed.ok || parsed.paise < 0) {
      setPlanError(parsed.ok ? 'Commitment cannot be negative.' : parsed.error);
      return;
    }
    const res = saveFamilyCommitment({
      periodStart: period.periodStart,
      periodEnd: period.periodEnd,
      plannedAmount: parsed.paise,
      notes: notesInput,
    });
    if (res.ok) {
      message.success('Planned family commitment saved (actual balance unchanged).');
      if (res.proposalCreated) {
        setProposalBanner(true);
      }
    }
  }

  function openPaymentDrawer() {
    setEditingTxId(null);
    setPayAmount(
      familySummary.remainingCommitment > 0
        ? String(paiseToRupees(familySummary.remainingCommitment))
        : ''
    );
    setPayDate('');
    setPayAccountId(defaultMainAccountId);
    setPayMethod('UPI');
    setPayDesc('Family support payment');
    setPayError(null);
    setDrawerOpen(true);
  }

  function startEditPayment(tx: Transaction) {
    setEditingTxId(tx.id);
    setPayAmount(String(paiseToRupees(tx.amount)));
    setPayDate(tx.date);
    setPayAccountId(tx.accountId);
    setPayMethod(tx.paymentMethod || 'UPI');
    setPayDesc(tx.description);
    setPayError(null);
    setDrawerOpen(true);
  }

  function handleSavePayment() {
    setPayError(null);
    const parsed = parseRupeesInput(payAmount);
    if (!parsed.ok || parsed.paise <= 0) {
      setPayError(parsed.ok ? 'Payment must be greater than zero.' : parsed.error);
      return;
    }

    if (editingTxId) {
      const ok = updateTransaction(editingTxId, {
        accountId: payAccountId,
        categoryId: 'cat-family',
        type: 'expense',
        amount: parsed.paise,
        date: effectivePayDate,
        description: payDesc,
        paymentMethod: payMethod,
        source: '',
      });
      if (ok) {
        message.success('Family payment updated.');
        setDrawerOpen(false);
      }
      return;
    }

    let commitmentId = currentCommitment?.id;
    if (!commitmentId) {
      const created = saveFamilyCommitment({
        periodStart: period.periodStart,
        periodEnd: period.periodEnd,
        plannedAmount: 0,
        notes: '',
      });
      if (!created.ok) return;
      commitmentId = useLedgerStore
        .getState()
        .data.familyCommitments.find(
          (c) => c.periodStart === period.periodStart && c.periodEnd === period.periodEnd
        )?.id;
    }
    if (!commitmentId) return;

    const ok = recordFamilyPayment({
      commitmentId,
      accountId: payAccountId,
      amount: parsed.paise,
      date: effectivePayDate,
      description: payDesc,
      paymentMethod: payMethod,
    });
    if (ok) {
      message.success('Family payment recorded as an actual expense.');
      setDrawerOpen(false);
    }
  }

  const paidPercent =
    familySummary.plannedAmount > 0
      ? Math.min(100, Math.round((familySummary.paidAmount / familySummary.plannedAmount) * 100))
      : familySummary.paidAmount > 0
        ? 100
        : 0;

  const columns: ColumnsType<Transaction> = [
    {
      title: 'Date',
      dataIndex: 'date',
      key: 'date',
      width: 115,
      render: (val: string) => <span className="font-mono text-xs">{val}</span>,
    },
    {
      title: 'Description',
      key: 'description',
      render: (_, tx) => (
        <div>
          <span className="font-medium block">{tx.description || 'Family payment'}</span>
          <Typography.Text type="secondary" className="text-xs">
            {accountById.get(tx.accountId)?.name ?? 'Main'}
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
        <span className="font-mono font-semibold text-rose-700">
          -{formatINR(tx.amount)}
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
            onClick={() => startEditPayment(tx)}
            aria-label="Edit payment"
          />
          <Popconfirm
            title="Delete this family payment?"
            onConfirm={() => {
              if (deleteTransaction(tx.id)) message.success('Payment deleted.');
            }}
            okText="Delete"
            okButtonProps={{ danger: true }}
          >
            <Button size="small" danger icon={<DeleteOutlined />} aria-label="Delete payment" />
          </Popconfirm>
        </div>
      ),
    },
  ];

  return (
    <AppShell>
      <div className="flex flex-col gap-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Typography.Title level={3} className="!mb-0">
              Family Commitments
            </Typography.Title>
            <Typography.Text type="secondary" className="text-sm">
              Plan your family contribution separately from actual payments. Period:{' '}
              <span className="font-mono font-medium">
                {period.periodStart} → {period.periodEnd}
              </span>
            </Typography.Text>
          </div>
          <Button
            type="primary"
            size="large"
            icon={<PlusOutlined />}
            onClick={openPaymentDrawer}
            className="!min-h-[44px]"
          >
            Record Payment
          </Button>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <Card size="small">
            <Statistic
              title="Planned Commitment"
              value={formatINR(familySummary.plannedAmount)}
              styles={{ content: { fontWeight: 700 } }}
            />
          </Card>
          <Card size="small">
            <Statistic
              title="Actual Paid"
              value={formatINR(familySummary.paidAmount)}
              styles={{ content: { color: '#059669', fontWeight: 700 } }}
            />
          </Card>
          <Card size="small">
            <Statistic
              title="Remaining Commitment"
              value={formatINR(familySummary.remainingCommitment)}
              styles={{
                content: {
                  color: familySummary.remainingCommitment > 0 ? '#d97706' : '#059669',
                  fontWeight: 700,
                },
              }}
            />
          </Card>
          <Card size="small">
            <Statistic
              title="Personal Budget Capacity"
              value={formatINR(personalBudgetCapacity)}
              styles={{
                content: {
                  color: personalBudgetCapacity < 0 ? '#dc2626' : '#1d4ed8',
                  fontWeight: 700,
                },
              }}
            />
          </Card>
        </div>

        {proposalBanner && (
          <Alert
            type="info"
            showIcon
            title="Budget rebalancing proposal generated"
            description="Your updated family commitment reduced your personal budget capacity below your active budget. Review and approve the proposal before it takes effect."
            action={
              <Link href="/adjustments">
                <Button size="small" type="primary">
                  Review Proposal
                </Button>
              </Link>
            }
          />
        )}

        {/* Planned Commitment Form */}
        <Card
          size="small"
          title="Planned Family Contribution"
          extra={
            currentCommitment &&
            familySummary.remainingCommitment > 0 &&
            !familySummary.isReleased && (
              <Popconfirm
                title="Release unpaid commitment for this period?"
                description="This releases the remaining unpaid commitment without creating any expense."
                onConfirm={() => {
                  if (releaseFamilyCommitment(currentCommitment.id)) {
                    message.info('Remaining commitment released.');
                  }
                }}
              >
                <Button size="small">Release Unpaid</Button>
              </Popconfirm>
            )
          }
        >
          {planError && <Alert type="error" showIcon title={planError} className="mb-3" />}
          <Form layout="vertical" onFinish={handleSaveCommitment}>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <Form.Item label="Planned Amount (₹)" className="!mb-0">
                <Input
                  size="large"
                  inputMode="decimal"
                  value={plannedInput}
                  onChange={(e) => setPlannedInput(e.target.value)}
                  className="font-mono"
                />
              </Form.Item>
              <Form.Item label="Notes" className="!mb-0">
                <Input
                  size="large"
                  value={notesInput}
                  onChange={(e) => setNotesInput(e.target.value)}
                  placeholder="e.g. Monthly support for parents"
                />
              </Form.Item>
              <Button
                type="primary"
                htmlType="submit"
                size="large"
                icon={<SaveOutlined />}
                className="!min-h-[44px]"
              >
                Save Commitment
              </Button>
            </div>
          </Form>

          <div className="mt-4">
            <div className="flex justify-between text-xs text-slate-600 mb-1">
              <span>Payment progress</span>
              <span className="font-mono">
                {formatINR(familySummary.paidAmount)} / {formatINR(familySummary.plannedAmount)}
              </span>
            </div>
            <Progress
              percent={paidPercent}
              strokeColor={familySummary.remainingCommitment === 0 ? '#059669' : '#0284c7'}
              size="small"
            />
          </div>
        </Card>

        {/* Mobile Payment Cards */}
        <div className="md:hidden flex flex-col gap-3">
          {familySummary.paymentTransactions.length === 0 ? (
            <Card size="small">
              <Empty description="No family payments recorded this period." />
            </Card>
          ) : (
            familySummary.paymentTransactions.map((tx) => (
              <Card key={tx.id} size="small">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5">
                      <Tag color="blue">Family Support</Tag>
                      <span className="font-mono text-xs text-slate-500">{tx.date}</span>
                    </div>
                    <Typography.Text strong className="block">
                      {tx.description || 'Family payment'}
                    </Typography.Text>
                    <Typography.Text type="secondary" className="text-xs">
                      {accountById.get(tx.accountId)?.name ?? 'Main'}
                      {tx.paymentMethod ? ` · ${tx.paymentMethod}` : ''}
                    </Typography.Text>
                  </div>
                  <span className="font-mono font-bold text-rose-700">
                    -{formatINR(tx.amount)}
                  </span>
                </div>
                <div className="mt-3 pt-2 border-t border-slate-100 flex justify-end gap-2">
                  <Button
                    icon={<EditOutlined />}
                    onClick={() => startEditPayment(tx)}
                    className="!min-h-[44px]"
                  >
                    Edit
                  </Button>
                  <Popconfirm
                    title="Delete this payment?"
                    onConfirm={() => {
                      if (deleteTransaction(tx.id)) message.success('Payment deleted.');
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

        {/* Desktop Payment Table */}
        <Card size="small" title="Family Payment History" className="hidden md:block">
          <Table
            rowKey="id"
            columns={columns}
            dataSource={familySummary.paymentTransactions}
            size="small"
            pagination={{ pageSize: 10, hideOnSinglePage: true }}
            locale={{ emptyText: 'No family payments recorded this period.' }}
          />
        </Card>

        {/* Record / Edit Family Payment Drawer */}
        <Drawer
          title={editingTxId ? 'Edit Family Payment' : 'Record Family Payment'}
          placement="bottom"
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          size="large"
        >
          <div className="max-w-xl mx-auto space-y-4">
            {payError && <Alert type="error" showIcon title={payError} />}
            <Form layout="vertical" onFinish={handleSavePayment}>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Form.Item label="Payment Amount (₹)" required>
                  <Input
                    size="large"
                    inputMode="decimal"
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    placeholder="e.g. 5000"
                    className="font-mono"
                  />
                </Form.Item>
                <Form.Item label="Date" required>
                  <DatePicker
                    size="large"
                    className="w-full"
                    allowClear={false}
                    value={effectivePayDate ? dayjs(effectivePayDate) : null}
                    onChange={(d) => setPayDate(d ? d.format('YYYY-MM-DD') : '')}
                  />
                </Form.Item>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Form.Item label="Account" required>
                  <Select
                    size="large"
                    value={payAccountId}
                    onChange={setPayAccountId}
                    options={data.accounts.map((a) => ({
                      label: `${a.name} (${a.type})`,
                      value: a.id,
                    }))}
                  />
                </Form.Item>
                <Form.Item label="Payment Method">
                  <Input
                    size="large"
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value)}
                    placeholder="UPI, Bank"
                  />
                </Form.Item>
              </div>
              <Form.Item label="Description">
                <Input
                  size="large"
                  value={payDesc}
                  onChange={(e) => setPayDesc(e.target.value)}
                  placeholder="First payment"
                />
              </Form.Item>
              <Button
                type="primary"
                htmlType="submit"
                size="large"
                block
                className="!min-h-[44px]"
              >
                {editingTxId ? 'Save Payment Changes' : 'Record Payment'}
              </Button>
            </Form>
          </div>
        </Drawer>
      </div>
    </AppShell>
  );
}
