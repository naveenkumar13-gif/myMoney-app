'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Alert,
  App as AntdApp,
  Button,
  Card,
  Checkbox,
  Empty,
  Form,
  Input,
  Popconfirm,
  Select,
  Table,
  Tag,
  Typography,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  CheckOutlined,
  CloseOutlined,
  EditOutlined,
  SaveOutlined,
} from '@ant-design/icons';
import { AppShell } from '@/components/AppShell';
import { generateAdjustmentProposal } from '@/lib/engine/adjustment';
import { getBudgetPeriodForDate } from '@/lib/engine/budget';
import { summarizeBudgetPeriod } from '@/lib/engine/periods';
import { formatINR, paiseToRupees, parseRupeesInput } from '@/lib/money';
import { useLedgerStore } from '@/store/ledgerStore';
import type { Proposal, ProposalItem } from '@/types/models';

export default function AdjustmentsPage() {
  const { message } = AntdApp.useApp();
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

  const [targetCategoryId, setTargetCategoryId] = useState('cat-rent');
  const [increaseInput, setIncreaseInput] = useState('');
  const [reason, setReason] = useState('');
  const [useCarryForward, setUseCarryForward] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [shortfallNote, setShortfallNote] = useState<string | null>(null);

  const [editingProposalId, setEditingProposalId] = useState<string | null>(null);
  const [editedAmounts, setEditedAmounts] = useState<Record<string, string>>({});

  function handleGenerateProposal() {
    setFormError(null);
    setShortfallNote(null);

    if (!activeBudget || budgetAllocations.length === 0) {
      setFormError('Save a budget first on the Budget Planner page.');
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
      reason:
        reason.trim() ||
        `Increase ${categoryById.get(targetCategoryId)?.name ?? targetCategoryId}`,
      items: result.items,
    });

    if (ok) {
      message.success('Adjustment proposal generated.');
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
      message.success('Proposal updated.');
    }
  }

  const proposalsReversed = useMemo(() => [...data.proposals].reverse(), [data.proposals]);

  return (
    <AppShell>
      <div className="flex flex-col gap-6">
        <div>
          <Typography.Title level={3} className="!mb-0">
            Budget Adjustments
          </Typography.Title>
          <Typography.Text type="secondary" className="text-sm">
            Review allocation proposals when income or family commitments change. Changes apply only after approval.
          </Typography.Text>
        </div>

        {!activeBudget && (
          <Alert
            type="warning"
            showIcon
            title="No saved budget found yet."
            action={
              <Link href="/budget">
                <Button size="small" type="primary">
                  Open Budget Planner
                </Button>
              </Link>
            }
          />
        )}

        <Card size="small" title="New Adjustment Proposal">
          {formError && <Alert type="error" showIcon title={formError} className="mb-3" />}
          {shortfallNote && <Alert type="warning" showIcon title={shortfallNote} className="mb-3" />}

          <Form layout="vertical" onFinish={handleGenerateProposal}>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Form.Item label="Category Increasing">
                <Select
                  size="large"
                  value={targetCategoryId}
                  onChange={setTargetCategoryId}
                  options={data.categories
                    .filter(
                      (c) =>
                        c.isActive &&
                        c.id !== 'cat-family' &&
                        (c.type === 'expense' || c.type === 'savings')
                    )
                    .map((c) => ({ label: c.name, value: c.id }))}
                />
              </Form.Item>
              <Form.Item label="Additional Amount (₹)">
                <Input
                  size="large"
                  inputMode="decimal"
                  placeholder="e.g. 2000"
                  value={increaseInput}
                  onChange={(e) => setIncreaseInput(e.target.value)}
                  className="font-mono"
                />
              </Form.Item>
              <Form.Item label="Reason">
                <Input
                  size="large"
                  placeholder="e.g. Rent increase"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </Form.Item>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <Checkbox
                checked={useCarryForward}
                onChange={(e) => setUseCarryForward(e.target.checked)}
              >
                Allow using spendable carry-forward (
                <span className="font-mono font-medium">
                  {formatINR(Math.max(0, periodSummary.spendableOpeningBalance))}
                </span>
                ) if needed
              </Checkbox>
              <Button
                type="primary"
                htmlType="submit"
                size="large"
                className="!min-h-[44px]"
              >
                Generate Proposal
              </Button>
            </div>
          </Form>
        </Card>

        {proposalsReversed.length === 0 ? (
          <Card size="small">
            <Empty description="No adjustment proposals yet." />
          </Card>
        ) : (
          <div className="flex flex-col gap-4">
            {proposalsReversed.map((proposal) => {
              const isEditing = editingProposalId === proposal.id;
              const totalOld = proposal.items.reduce((s, i) => s + i.oldAmount, 0);
              const totalNew = proposal.items.reduce((s, i) => s + i.newAmount, 0);

              const cols: ColumnsType<ProposalItem> = [
                {
                  title: 'Category',
                  key: 'category',
                  render: (_, item) => (
                    <span className="font-medium">
                      {categoryById.get(item.categoryId)?.name ?? item.categoryId}
                    </span>
                  ),
                },
                {
                  title: 'Original',
                  key: 'oldAmount',
                  align: 'right',
                  render: (_, item) => (
                    <span className="font-mono text-xs">{formatINR(item.oldAmount)}</span>
                  ),
                },
                {
                  title: 'Proposed',
                  key: 'newAmount',
                  align: 'right',
                  render: (_, item) =>
                    isEditing ? (
                      <Input
                        size="small"
                        inputMode="decimal"
                        value={editedAmounts[item.categoryId] ?? ''}
                        onChange={(e) =>
                          setEditedAmounts((prev) => ({
                            ...prev,
                            [item.categoryId]: e.target.value,
                          }))
                        }
                        className="w-24 text-right font-mono"
                      />
                    ) : (
                      <span className="font-mono text-xs">{formatINR(item.newAmount)}</span>
                    ),
                },
                {
                  title: 'Difference',
                  key: 'difference',
                  align: 'right',
                  render: (_, item) => (
                    <span
                      className={`font-mono text-xs font-medium ${
                        item.difference > 0
                          ? 'text-emerald-700'
                          : item.difference < 0
                            ? 'text-rose-700'
                            : 'text-slate-400'
                      }`}
                    >
                      {item.difference > 0 ? '+' : ''}
                      {formatINR(item.difference)}
                    </span>
                  ),
                },
              ];

              return (
                <Card
                  key={proposal.id}
                  size="small"
                  title={
                    <div className="flex flex-wrap items-center gap-2">
                      <span>{proposal.reason}</span>
                      <Tag
                        color={
                          proposal.status === 'approved'
                            ? 'green'
                            : proposal.status === 'rejected'
                              ? 'default'
                              : 'orange'
                        }
                      >
                        {proposal.status}
                      </Tag>
                    </div>
                  }
                  extra={
                    proposal.status === 'pending' &&
                    (isEditing ? (
                      <div className="flex gap-2">
                        <Button
                          size="small"
                          type="primary"
                          icon={<SaveOutlined />}
                          onClick={() => saveEditedProposal(proposal)}
                        >
                          Save
                        </Button>
                        <Button size="small" onClick={() => setEditingProposalId(null)}>
                          Cancel
                        </Button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        <Button
                          size="small"
                          icon={<EditOutlined />}
                          onClick={() => startEditProposal(proposal)}
                        >
                          Edit
                        </Button>
                        <Popconfirm
                          title="Approve and apply this budget?"
                          onConfirm={() => {
                            if (approveProposal(proposal.id)) {
                              message.success('Proposal approved and applied.');
                            }
                          }}
                        >
                          <Button size="small" type="primary" icon={<CheckOutlined />}>
                            Approve
                          </Button>
                        </Popconfirm>
                        <Popconfirm
                          title="Reject this proposal?"
                          onConfirm={() => {
                            if (rejectProposal(proposal.id)) {
                              message.info('Proposal rejected.');
                            }
                          }}
                        >
                          <Button size="small" danger icon={<CloseOutlined />}>
                            Reject
                          </Button>
                        </Popconfirm>
                      </div>
                    ))
                  }
                >
                  <Table
                    rowKey="categoryId"
                    columns={cols}
                    dataSource={proposal.items}
                    pagination={false}
                    size="small"
                    scroll={{ x: 'max-content' }}
                    summary={() => (
                      <Table.Summary.Row className="font-semibold">
                        <Table.Summary.Cell index={0}>Total</Table.Summary.Cell>
                        <Table.Summary.Cell index={1} align="right">
                          <span className="font-mono text-xs">{formatINR(totalOld)}</span>
                        </Table.Summary.Cell>
                        <Table.Summary.Cell index={2} align="right">
                          <span className="font-mono text-xs">{formatINR(totalNew)}</span>
                        </Table.Summary.Cell>
                        <Table.Summary.Cell index={3} align="right">
                          <span className="font-mono text-xs">
                            {formatINR(totalNew - totalOld)}
                          </span>
                        </Table.Summary.Cell>
                      </Table.Summary.Row>
                    )}
                  />
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
