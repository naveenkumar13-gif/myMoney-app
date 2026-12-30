'use client';

import { useMemo } from 'react';
import { Card, Statistic, Tag, Typography } from 'antd';
import { CalendarOutlined } from '@ant-design/icons';
import { AppShell } from '@/components/AppShell';
import { calculateFamilySummary } from '@/lib/engine/family';
import { listBudgetPeriods, summarizeBudgetPeriod } from '@/lib/engine/periods';
import { formatINR } from '@/lib/money';
import { useLedgerStore } from '@/store/ledgerStore';

export default function MonthsPage() {
  const data = useLedgerStore((s) => s.data);

  const summaries = useMemo(() => {
    const start = data.settings.trackingStartDate;
    let maxDate = start;
    for (const tx of data.transactions) {
      if (tx.date >= start && tx.date > maxDate) {
        maxDate = tx.date;
      }
    }
    const periods = listBudgetPeriods(start, maxDate, data.settings.salaryDay);
    return periods
      .map((p) => {
        const s = summarizeBudgetPeriod(
          p.periodStart,
          p.periodEnd,
          data.accounts,
          data.transactions,
          data.settings.salaryAmount,
          data.settings.trackingStartDate
        );
        const commitment = data.familyCommitments.find(
          (c) => c.periodStart === p.periodStart && c.periodEnd === p.periodEnd
        );
        const family = calculateFamilySummary(
          commitment,
          data.familyPayments,
          data.transactions,
          p.periodStart,
          p.periodEnd,
          data.settings.trackingStartDate
        );
        return { summary: s, family };
      })
      .reverse();
  }, [
    data.settings.trackingStartDate,
    data.settings.salaryDay,
    data.settings.salaryAmount,
    data.accounts,
    data.transactions,
    data.familyCommitments,
    data.familyPayments,
  ]);

  return (
    <AppShell>
      <div className="flex flex-col gap-6">
        <div>
          <Typography.Title level={3} className="!mb-0">
            Monthly History
          </Typography.Title>
          <Typography.Text type="secondary" className="text-sm">
            Closing balances carry forward automatically from actual transactions.
          </Typography.Text>
        </div>

        <div className="flex flex-col gap-4">
          {summaries.map(({ summary: s, family }) => (
            <Card
              key={`${s.periodStart}-${s.periodEnd}`}
              size="small"
              title={
                <span className="font-mono text-sm flex items-center gap-2">
                  <CalendarOutlined className="text-emerald-600" />
                  {s.periodStart} → {s.periodEnd}
                </span>
              }
              extra={
                <Tag color={s.hasReceivedSalary ? 'green' : 'default'}>
                  {s.hasReceivedSalary
                    ? `Salary: ${formatINR(s.actualSalaryReceived)}`
                    : `Planned: ${formatINR(s.effectiveSalary)}`}
                </Tag>
              }
            >
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <Statistic
                  title="Opening"
                  value={formatINR(s.openingBalance)}
                  styles={{ content: { fontSize: 16, fontWeight: 600 } }}
                />
                <Statistic
                  title="Income"
                  value={formatINR(s.income)}
                  styles={{ content: { fontSize: 16, color: '#059669', fontWeight: 600 } }}
                />
                <Statistic
                  title="Expenses"
                  value={formatINR(s.expenses)}
                  styles={{ content: { fontSize: 16, color: '#be123c', fontWeight: 600 } }}
                />
                <Statistic
                  title="Family Paid"
                  value={formatINR(family.paidAmount)}
                  styles={{ content: { fontSize: 16, color: '#1d4ed8', fontWeight: 600 } }}
                />
                <Statistic
                  title="Unpaid Family"
                  value={formatINR(family.remainingCommitment)}
                  styles={{
                    content: {
                      fontSize: 16,
                      color: family.remainingCommitment > 0 ? '#d97706' : '#059669',
                      fontWeight: 600,
                    },
                  }}
                />
                <Statistic
                  title="Closing"
                  value={formatINR(s.closingBalance)}
                  styles={{
                    content: {
                      fontSize: 16,
                      color: s.closingBalance < 0 ? '#dc2626' : '#0f172a',
                      fontWeight: 700,
                    },
                  }}
                />
              </div>
            </Card>
          ))}
        </div>
      </div>
    </AppShell>
  );
}
