'use client';

import { Card, Progress, Tag, Typography } from 'antd';
import {
  CarOutlined,
  PlayCircleOutlined,
  ShoppingCartOutlined,
  WalletOutlined,
} from '@ant-design/icons';
import type { WeeklyWidgetItem } from '@/lib/engine/dashboard';
import { formatINR } from '@/lib/money';

function getCategoryIcon(categoryName: string) {
  const lower = categoryName.toLowerCase();
  if (lower.includes('grocer') || lower.includes('food')) {
    return <ShoppingCartOutlined className="text-emerald-600" />;
  }
  if (lower.includes('transport')) {
    return <CarOutlined className="text-emerald-600" />;
  }
  if (lower.includes('entertainment')) {
    return <PlayCircleOutlined className="text-emerald-600" />;
  }
  return <WalletOutlined className="text-emerald-600" />;
}

function getWeeklyStatus(limit: number, spent: number): {
  label: string;
  tagColor: 'green' | 'orange' | 'red';
  strokeColor: string;
  progressStatus: 'normal' | 'active' | 'exception';
  percent: number;
} {
  const rawPct = limit > 0 ? Math.round((spent / limit) * 100) : spent > 0 ? 101 : 0;
  const clampedPct = Math.min(100, rawPct);

  if (spent > limit) {
    return {
      label: 'Exceeded',
      tagColor: 'red',
      strokeColor: '#dc2626',
      progressStatus: 'exception',
      percent: 100,
    };
  }
  if (limit > 0 && spent * 100 >= limit * 80) {
    return {
      label: 'Approaching limit',
      tagColor: 'orange',
      strokeColor: '#d97706',
      progressStatus: 'active',
      percent: clampedPct,
    };
  }
  return {
    label: 'Within budget',
    tagColor: 'green',
    strokeColor: '#059669',
    progressStatus: 'normal',
    percent: clampedPct,
  };
}

export function WeeklyLimitsSection({
  items,
  title = 'Weekly Limits',
  extra,
}: {
  items: WeeklyWidgetItem[];
  title?: string;
  extra?: React.ReactNode;
}) {
  if (items.length === 0) return null;

  return (
    <Card title={title} size="small" extra={extra}>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {items.map((item) => {
          const { currentWeek, daysLeftInWeek, categoryName, categoryId } = item;
          const status = getWeeklyStatus(currentWeek.limit, currentWeek.spent);

          return (
            <Card key={categoryId} size="small" type="inner">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-base flex-shrink-0">
                    {getCategoryIcon(categoryName)}
                  </span>
                  <Typography.Text strong className="truncate">
                    {categoryName}
                  </Typography.Text>
                </div>
                <Tag color={status.tagColor}>{status.label}</Tag>
              </div>

              <div className="mb-2">
                <div
                  className={`text-2xl font-bold font-mono ${
                    currentWeek.remaining < 0 ? 'text-red-600' : 'text-slate-900'
                  }`}
                >
                  {formatINR(currentWeek.remaining)}
                </div>
                <Typography.Text type="secondary" className="text-xs">
                  {formatINR(currentWeek.spent)} spent of {formatINR(currentWeek.limit)}
                </Typography.Text>
              </div>

              <Progress
                percent={status.percent}
                status={status.progressStatus}
                strokeColor={status.strokeColor}
                size="small"
                showInfo={false}
              />

              <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
                <span>Week {currentWeek.weekIndex}</span>
                <span>
                  {daysLeftInWeek} day{daysLeftInWeek === 1 ? '' : 's'} left
                </span>
              </div>
            </Card>
          );
        })}
      </div>
    </Card>
  );
}
