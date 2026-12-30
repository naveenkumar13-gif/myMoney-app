'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import dayjs from 'dayjs';
import {
  Alert,
  App as AntdApp,
  Button,
  DatePicker,
  Drawer,
  Form,
  Input,
  Layout,
  Menu,
  Select,
  Spin,
  Typography,
} from 'antd';
import {
  BankOutlined,
  CalendarOutlined,
  DashboardOutlined,
  EllipsisOutlined,
  HeartOutlined,
  PieChartOutlined,
  PlusOutlined,
  SettingOutlined,
  SlidersOutlined,
  SwapOutlined,
  WalletOutlined,
} from '@ant-design/icons';
import { isBeforeTrackingStartDate } from '@/lib/engine/ledger';
import { isBackupReminderDue } from '@/lib/engine/dashboard';
import { parseRupeesInput } from '@/lib/money';
import { useLedgerStore } from '@/store/ledgerStore';

const { Sider, Content, Header } = Layout;

// Persists across client-side route transitions/re-renders, resets on full browser reload.
let backupReminderDismissedInMemory = false;

const DESKTOP_NAV_ITEMS = [
  { key: '/', label: 'Dashboard', icon: <DashboardOutlined /> },
  { key: '/income', label: 'Monthly Income', icon: <BankOutlined /> },
  { key: '/family', label: 'Family Commitments', icon: <HeartOutlined /> },
  { key: '/budget', label: 'Budget Planner', icon: <PieChartOutlined /> },
  { key: '/transactions', label: 'Expense Tracker', icon: <SwapOutlined /> },
  { key: '/adjustments', label: 'Budget Adjustments', icon: <SlidersOutlined /> },
  { key: '/months', label: 'Monthly History', icon: <CalendarOutlined /> },
  { key: '/settings', label: 'Settings', icon: <SettingOutlined /> },
];

const MORE_NAV_ITEMS = [
  { key: '/income', label: 'Monthly Income', icon: <BankOutlined /> },
  { key: '/family', label: 'Family Commitments', icon: <HeartOutlined /> },
  { key: '/adjustments', label: 'Budget Adjustments', icon: <SlidersOutlined /> },
  { key: '/months', label: 'Monthly History', icon: <CalendarOutlined /> },
  { key: '/settings', label: 'Settings', icon: <SettingOutlined /> },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { message } = AntdApp.useApp();
  const hydrate = useLedgerStore((s) => s.hydrate);
  const isHydrated = useLedgerStore((s) => s.isHydrated);
  const storageError = useLedgerStore((s) => s.storageError);
  const clearStorageError = useLedgerStore((s) => s.clearStorageError);
  const data = useLedgerStore((s) => s.data);
  const addTransaction = useLedgerStore((s) => s.addTransaction);
  const lastBackupExportAt = data.settings.lastBackupExportAt;

  const [nowMs, setNowMs] = useState<number | null>(null);
  const [reminderDismissed, setReminderDismissed] = useState(
    () => backupReminderDismissedInMemory
  );
  const [navigatingTo, setNavigatingTo] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAmount, setQuickAmount] = useState('');
  const [quickDate, setQuickDate] = useState('');
  const [quickAccountId, setQuickAccountId] = useState('');
  const [quickCategoryId, setQuickCategoryId] = useState('cat-groceries');
  const [quickDescription, setQuickDescription] = useState('');
  const [quickMethod, setQuickMethod] = useState('UPI');
  const [quickError, setQuickError] = useState<string | null>(null);

  useEffect(() => {
    hydrate();
    const timer = setTimeout(() => setNowMs(Date.now()), 0);
    return () => clearTimeout(timer);
  }, [hydrate]);

  const isNavigating = navigatingTo !== null && navigatingTo !== pathname;

  function handleNavigate(targetPath: string) {
    if (targetPath !== pathname) {
      setNavigatingTo(targetPath);
    }
  }

  function handleDismissReminder() {
    backupReminderDismissedInMemory = true;
    setReminderDismissed(true);
  }

  const showBackupReminder =
    isHydrated &&
    !reminderDismissed &&
    nowMs !== null &&
    isBackupReminderDue(lastBackupExportAt, nowMs);

  const effectiveQuickDate = quickDate || data.settings.trackingStartDate;
  const effectiveQuickAccount =
    quickAccountId ||
    data.accounts.find((a) => a.type === 'spending')?.id ||
    data.accounts[0]?.id ||
    '';

  const expenseCategories = data.categories.filter(
    (c) => c.isActive && c.type === 'expense'
  );

  function handleQuickAddSubmit() {
    setQuickError(null);
    const parsed = parseRupeesInput(quickAmount);
    if (!parsed.ok || parsed.paise <= 0) {
      setQuickError(parsed.ok ? 'Amount must be greater than zero.' : parsed.error);
      return;
    }
    if (!effectiveQuickAccount || !quickCategoryId) {
      setQuickError('Select an account and category.');
      return;
    }
    const ok = addTransaction({
      accountId: effectiveQuickAccount,
      categoryId: quickCategoryId,
      type: 'expense',
      amount: parsed.paise,
      date: effectiveQuickDate,
      description: quickDescription,
      paymentMethod: quickMethod,
      source: '',
    });
    if (ok) {
      message.success('Expense added.');
      setQuickAmount('');
      setQuickDescription('');
      setQuickAddOpen(false);
    }
  }

  const desktopMenuItems = DESKTOP_NAV_ITEMS.map((item) => ({
    key: item.key,
    icon: item.icon,
    label: (
      <Link href={item.key} onClick={() => handleNavigate(item.key)}>
        {item.label}
      </Link>
    ),
  }));

  const isMoreActive = MORE_NAV_ITEMS.some((m) => m.key === pathname);

  return (
    <Layout className="min-h-screen overflow-x-hidden">
      {isNavigating && (
        <div
          aria-label="Navigating"
          className="fixed top-0 inset-x-0 h-1 bg-emerald-500 animate-pulse z-50"
        />
      )}
      {/* Desktop Sidebar */}
      <Sider
        width={240}
        theme="light"
        className="hidden md:block border-r border-slate-200"
      >
        <div className="px-4 py-4 border-b border-slate-200 flex items-center gap-2.5">
          <div className="h-9 w-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center text-lg">
            <WalletOutlined />
          </div>
          <div>
            <Typography.Text strong className="block leading-tight text-base">
              MyMoney
            </Typography.Text>
            <Typography.Text type="secondary" className="text-xs">
              INR (₹) Ledger
            </Typography.Text>
          </div>
        </div>
        <Menu
          mode="inline"
          selectedKeys={[pathname]}
          items={desktopMenuItems}
          className="border-r-0 p-2"
        />
        <div className="px-4 py-3 text-xs text-slate-500 border-t border-slate-100 mt-4">
          Stored locally in this browser. Export a JSON backup regularly.
        </div>
      </Sider>

      <Layout className="min-w-0">
        {/* Mobile Header */}
        <Header className="md:hidden bg-white border-b border-slate-200 px-4 flex items-center justify-between h-14 leading-none">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center">
              <WalletOutlined />
            </div>
            <Typography.Text strong className="text-base">
              MyMoney
            </Typography.Text>
          </div>
          <Typography.Text type="secondary" className="text-xs">
            INR (₹)
          </Typography.Text>
        </Header>

        <Content className="p-4 sm:p-6 md:p-8 pb-24 md:pb-10 max-w-5xl w-full mx-auto flex flex-col gap-6 min-w-0">
          {storageError && (
            <Alert
              type="error"
              showIcon
              closable
              title="Storage Error"
              description={storageError}
              onClose={clearStorageError}
            />
          )}

          {showBackupReminder && (
            <Alert
              type="warning"
              showIcon
              closable
              onClose={handleDismissReminder}
              title={
                lastBackupExportAt
                  ? 'It has been over 7 days since your last JSON backup.'
                  : 'Export a JSON backup — browser data can be cleared at any time.'
              }
              action={
                <Link href="/settings" onClick={() => handleNavigate('/settings')}>
                  <Button size="small" type="primary">
                    Backup
                  </Button>
                </Link>
              }
            />
          )}

          {!isHydrated ? (
            <div className="py-20 flex justify-center">
              <Spin size="large" description="Loading ledger from local storage..." />
            </div>
          ) : (
            children
          )}
        </Content>
      </Layout>

      {/* Floating Quick Add Expense Button */}
      <Button
        type="primary"
        shape="circle"
        size="large"
        icon={<PlusOutlined />}
        onClick={() => setQuickAddOpen(true)}
        aria-label="Quick add expense"
        className="!fixed right-4 bottom-20 md:bottom-6 z-30 !h-12 !w-12 shadow-lg"
      />

      {/* Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-20 bg-white border-t border-slate-200 grid grid-cols-4 h-16"
      >
        <Link
          href="/"
          onClick={() => handleNavigate('/')}
          className={`flex flex-col items-center justify-center min-h-[44px] text-[11px] gap-0.5 ${
            pathname === '/' ? 'text-emerald-600 font-semibold' : 'text-slate-600'
          }`}
        >
          <DashboardOutlined className="text-lg" />
          <span>Dashboard</span>
        </Link>
        <Link
          href="/transactions"
          onClick={() => handleNavigate('/transactions')}
          className={`flex flex-col items-center justify-center min-h-[44px] text-[11px] gap-0.5 ${
            pathname === '/transactions' ? 'text-emerald-600 font-semibold' : 'text-slate-600'
          }`}
        >
          <SwapOutlined className="text-lg" />
          <span>Transactions</span>
        </Link>
        <Link
          href="/budget"
          onClick={() => handleNavigate('/budget')}
          className={`flex flex-col items-center justify-center min-h-[44px] text-[11px] gap-0.5 ${
            pathname === '/budget' ? 'text-emerald-600 font-semibold' : 'text-slate-600'
          }`}
        >
          <PieChartOutlined className="text-lg" />
          <span>Budget</span>
        </Link>
        <Button
          type="text"
          onClick={() => setMoreOpen(true)}
          className={`!h-full !rounded-none flex flex-col items-center justify-center min-h-[44px] text-[11px] gap-0.5 ${
            isMoreActive ? '!text-emerald-600 font-semibold' : '!text-slate-600'
          }`}
        >
          <EllipsisOutlined className="text-lg" />
          <span>More</span>
        </Button>
      </nav>

      {/* Mobile "More" Bottom Drawer */}
      <Drawer
        title="More Screens"
        placement="bottom"
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        size="default"
        styles={{ body: { padding: 12 } }}
      >
        <div className="grid grid-cols-1 gap-2">
          {MORE_NAV_ITEMS.map((item) => (
            <Link
              key={item.key}
              href={item.key}
              onClick={() => {
                setMoreOpen(false);
                handleNavigate(item.key);
              }}
            >
              <Button
                block
                size="large"
                type={pathname === item.key ? 'primary' : 'default'}
                icon={item.icon}
                className="!justify-start !min-h-[44px]"
              >
                {item.label}
              </Button>
            </Link>
          ))}
        </div>
      </Drawer>

      {/* Quick Add Expense Bottom Drawer */}
      <Drawer
        title="Quick Add Expense"
        placement="bottom"
        open={quickAddOpen}
        onClose={() => setQuickAddOpen(false)}
        size="large"
      >
        <div className="max-w-lg mx-auto space-y-3">
          {isBeforeTrackingStartDate(effectiveQuickDate, data.settings.trackingStartDate) && (
            <Alert
              type="warning"
              showIcon
              title={`Date is before tracking start date (${data.settings.trackingStartDate}).`}
            />
          )}
          {quickError && <Alert type="error" showIcon title={quickError} />}

          <Form layout="vertical" onFinish={handleQuickAddSubmit}>
            <Form.Item label="Amount (₹)" required>
              <Input
                size="large"
                inputMode="decimal"
                placeholder="e.g. 250"
                value={quickAmount}
                onChange={(e) => setQuickAmount(e.target.value)}
                className="font-mono"
              />
            </Form.Item>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Form.Item label="Category" required>
                <Select
                  size="large"
                  value={quickCategoryId}
                  onChange={setQuickCategoryId}
                  options={expenseCategories.map((c) => ({
                    label: c.name,
                    value: c.id,
                  }))}
                />
              </Form.Item>
              <Form.Item label="Account" required>
                <Select
                  size="large"
                  value={effectiveQuickAccount}
                  onChange={setQuickAccountId}
                  options={data.accounts.map((a) => ({
                    label: `${a.name} (${a.type})`,
                    value: a.id,
                  }))}
                />
              </Form.Item>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Form.Item label="Date" required>
                <DatePicker
                  size="large"
                  className="w-full"
                  allowClear={false}
                  value={effectiveQuickDate ? dayjs(effectiveQuickDate) : null}
                  onChange={(d) => setQuickDate(d ? d.format('YYYY-MM-DD') : '')}
                />
              </Form.Item>
              <Form.Item label="Payment Method">
                <Input
                  size="large"
                  value={quickMethod}
                  onChange={(e) => setQuickMethod(e.target.value)}
                  placeholder="UPI, Cash, Card"
                />
              </Form.Item>
            </div>
            <Form.Item label="Description">
              <Input
                size="large"
                value={quickDescription}
                onChange={(e) => setQuickDescription(e.target.value)}
                placeholder="e.g. Vegetables"
              />
            </Form.Item>
            <Button
              type="primary"
              htmlType="submit"
              size="large"
              block
              className="!min-h-[44px]"
            >
              Save Expense
            </Button>
          </Form>
        </div>
      </Drawer>
    </Layout>
  );
}
