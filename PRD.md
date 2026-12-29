# MyMoney: Product Requirements and Build Plan

## 2. Technical decisions

- Next.js, React, TypeScript, Ant Design (v6, `@ant-design/icons`, `@ant-design/nextjs-registry`), Tailwind CSS (layout only), Zustand, Recharts (charts).
- Single theme via Ant Design `ConfigProvider` (one primary colour, consistent spacing, rounded corners).
- Use `Card` and `Statistic` for balances, `Progress` for budgets, `Table` for transactions (usable on phones), and Ant Design `Form`, `Input`, `Select`, `DatePicker`, `Modal`, `Alert`, and `Button` throughout.
- **No backend, no Supabase, no login** in version 1.
- Data is stored in `localStorage` through one repository interface (`schemaVersion` for migrations), with JSON backup export and validated import.
- Pure TypeScript calculation engine, separate from UI and storage.
- Currency is INR (₹), stored as integer paise.
