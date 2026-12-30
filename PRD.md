# MyMoney — Complete Product Requirements & Architecture Specification

> A clean, self-contained specification of **MyMoney** as currently built, designed so the entire application can be replicated from this document.

---

## 1. Overview & Core Principles

**MyMoney** is a single-user, local-first personal finance web application in **INR (₹)**.

- **Principle:** Plan money before spending it, track every transaction, and adapt when life changes.
- **No backend, no database server, no login** in Version 1. All data lives in browser `localStorage` behind a repository interface (`LedgerRepository`) so a remote backend (e.g., Supabase) can replace it later without changing UI or calculation logic.
- **Three integrated modes sharing one ledger and one pure TypeScript calculation engine:**
  1. **Manual Expense Tracker** (`/transactions`)
  2. **Budget Planner & Adjustment Engine** (`/budget`, `/adjustments`, `/months`)
  3. **Browser-Only PDF Analyzer** (`/pdf`)

---

## 2. System Architecture & Diagrams

### 2.1 High-Level Architecture

```mermaid
flowchart TD
    UI["Next.js App Router Pages & Ant Design UI"] -->|"reads state & dispatches actions"| Store["Zustand Store (useLedgerStore)"]
    UI -->|"calls pure functions"| Engine["Pure TypeScript Calculation Engine"]
    Store -->|"validates & persists JSON"| Repo["LedgerRepository Interface"]
    Repo -->|"implements"| LS["LocalStorageRepository (mymoney:ledger:v1)"]
    Backup["JSON Backup Export / Import"] -->|"validates & migrates schemaVersion"| Store
    PDF["Browser PDF Reader (pdf.js / pdf.worker.min.mjs)"] -->|"extracts text lines in-memory"| PDFEngine["PDF Heuristic Analyzer"]
    PDFEngine -->|"user confirms & edits"| Store
```

### 2.2 Data Model (Entity-Relationship Diagram)

```mermaid
erDiagram
    LEDGER_DATA ||--|| SETTINGS : contains
    LEDGER_DATA ||--o{ ACCOUNT : has
    LEDGER_DATA ||--o{ CATEGORY : has
    LEDGER_DATA ||--o{ TRANSACTION : records
    LEDGER_DATA ||--o{ BUDGET : defines
    LEDGER_DATA ||--o{ ALLOCATION : stores
    LEDGER_DATA ||--o{ PROPOSAL : tracks
    LEDGER_DATA ||--o{ CHANGE_LOG : audits

    ACCOUNT ||--o{ TRANSACTION : "accountId"
    CATEGORY ||--o{ TRANSACTION : "categoryId"
    BUDGET ||--o{ ALLOCATION : "budgetId"
    CATEGORY ||--o{ ALLOCATION : "categoryId"
    BUDGET ||--o{ PROPOSAL : "budgetId"
    TRANSACTION ||--o| TRANSACTION : "linkedTransferId"

    SETTINGS {
        int salaryAmount "paise"
        int salaryDay "1..31"
        string trackingStartDate "YYYY-MM-DD"
        string currency "INR"
        string lastBackupExportAt "ISO timestamp"
    }
    ACCOUNT {
        string id
        string name
        string type "spending | savings"
        int openingBalance "paise"
    }
    CATEGORY {
        string id
        string name
        string type "income | expense | savings"
        boolean isDefault
        boolean isActive
    }
    TRANSACTION {
        string id
        string accountId
        string categoryId
        string type "income | expense | transferIn | transferOut"
        int amount "paise"
        string date "YYYY-MM-DD"
        string description
        string paymentMethod
        string source
        string linkedTransferId
    }
    BUDGET {
        string id
        string periodStart "YYYY-MM-DD"
        string periodEnd "YYYY-MM-DD"
        string status "draft | active | closed"
        string method "percentage | fixed"
    }
    ALLOCATION {
        string budgetId
        string categoryId
        int amount "paise"
        number percent
        boolean locked
        int priority
        int minimum "paise"
        boolean weekly
    }
    PROPOSAL {
        string id
        string budgetId
        string reason
        string status "pending | approved | rejected"
        string approvedAt
    }
    CHANGE_LOG {
        string id
        string entity
        string entityId
        string action "create | update | delete | approve | reject | import"
        string date
    }
```

### 2.3 Navigation & Mobile-First Layout Flow

```mermaid
flowchart LR
    Shell["AppShell (AntdRegistry + ConfigProvider)"] -->|"Desktop >= 768px"| Sider["Left Sider Menu"]
    Shell -->|"Phone < 768px"| BottomBar["Fixed Bottom Bar (44px+ targets)"]
    Shell -->|"Always visible"| FAB["Floating + Add Expense Button"]

    FAB -->|"opens"| QuickDrawer["Bottom Drawer: Quick Add Expense"]

    BottomBar -->|"Tab 1"| Dash["/ Dashboard"]
    BottomBar -->|"Tab 2"| Tx["/transactions Transactions"]
    BottomBar -->|"Tab 3"| Bud["/budget Budget"]
    BottomBar -->|"Tab 4"| More["More Bottom Drawer"]

    More --> Adj["/adjustments Adjustments"]
    More --> Mon["/months Months"]
    More --> Pdf["/pdf PDF Analyzer"]
    More --> Set["/settings Settings & Backup"]

    Sider --> Dash
    Sider --> Tx
    Sider --> Bud
    Sider --> Adj
    Sider --> Mon
    Sider --> Pdf
    Sider --> Set
```

### 2.4 Budget Adjustment & PDF Proposal Workflow

```mermaid
flowchart TD
    Trigger["Commitment Increases or PDF Extracted"] --> Gen["Generate Proposal (Locked & Minimums Respected)"]
    Gen --> Pending["Proposal Status: pending"]
    Pending -->|"User Edits Amounts"| Pending
    Pending -->|"User Rejects"| Rejected["Status: rejected (No budget or transaction changes)"]
    Pending -->|"User Approves"| Approved["Status: approved (Updates Allocations only; creates 0 transactions)"]
```

---

## 3. Tech Stack & UI Design System

| Layer | Technology |
|---|---|
| Framework | Next.js 16 (App Router), React 19, TypeScript |
| UI Component Library | Ant Design v6 (`antd`), `@ant-design/icons`, `@ant-design/nextjs-registry`, `dayjs` |
| Theme | Single `ConfigProvider` (`colorPrimary: '#059669'`, `borderRadius: 10`, `controlHeight: 40`, `controlHeightLG: 44`) |
| Layout CSS | Tailwind CSS v4 (layout, responsive grids, spacing only) |
| State Management | Zustand (`useLedgerStore`) |
| Charts | Recharts (`BarChart`, `ResponsiveContainer`) |
| PDF Parsing | `pdfjs-dist` running 100% in-browser with local `/pdf.worker.min.mjs` |
| Testing | Vitest (`vitest run`) |

### Responsive & Mobile-First Rules
- **360px-first design**, scaling cleanly to 390px, 768px (tablet), and desktop.
- **No horizontal scrolling** (`overflow-x: hidden` on `html, body`, `min-w-0` on grid/chart containers).
- **Touch targets:** minimum `44px` height on mobile buttons, links, and nav items.
- **Input text:** minimum `16px` font size below `768px` to prevent mobile browser auto-zoom.
- **Forms:** open in bottom `Drawer`s (`placement="bottom"`) with full-width inputs and `inputMode="decimal"` numeric keypad for amounts.
- **Transactions list:** renders as a vertical list of Ant Design `Card`s on phones (`< 768px`) and an Ant Design `Table` on tablet/desktop (`>= 768px`).

---

## 4. Money Rules & Pure Calculation Engine

All money is stored as **integer paise** (`1 INR = 100 paise`) and formatted in Indian Rupees (`₹`) using `en-IN` grouping.

### 4.1 Balances & Transfers (`src/lib/engine/ledger.ts`)
- **Account Balance:** `openingBalance + income - expenses + transferIn - transferOut` (ignoring transactions dated before `settings.trackingStartDate`).
- **Total Balance:** `sum(accountOpeningBalances) + totalIncome - totalExpenses` (transfers net to zero and are never income or expense).
- **Savings Balance:** sum of balances of all accounts with `type === 'savings'`.
- **Spendable Balance:** `totalBalance - savingsBalance`.
- **Linked Transfers:** creating a transfer creates two linked transactions (`transferOut` + `transferIn`) with `linkedTransferId` pointing to each other. Editing or deleting either side updates or deletes both.
- **Pre-start-date transactions:** transactions dated before `trackingStartDate` appear in transaction history with a warning badge (`Pre-start`), but are excluded from balance calculations so opening balances remain accurate.

### 4.2 Budget Periods & Allocations (`src/lib/engine/budget.ts`)
- **Budget Month:** runs from `salaryDay` to the day before the next `salaryDay`. If `salaryDay` does not exist in a month (e.g., 31st in February), it clamps to the last day of that month.
- **Percentage Allocation:** uses the **Largest Remainder Method** so integer paise are never lost or created when splitting a salary across categories.
- **Savings Progress:** transfers (`transferIn`) into `savings` accounts count as progress toward the `Savings` budget category.
- **Status Thresholds:**
  - `Within budget` (green): `< 80%` used
  - `Approaching limit` (orange): `>= 80%` and `<= 100%` used
  - `Exceeded` (red): `> 100%` used
- **Available Funds Cap:** total allocated budget cannot exceed available funds.

### 4.3 Weekly Limits (`src/lib/engine/budget.ts` & `src/components/WeeklyLimitsSection.tsx`)
- Applies to categories with `weekly: true` (e.g., `Food and groceries`, `Transportation`, `Entertainment`).
- Weeks are **7-day blocks** starting at `periodStart` (the final block may be shorter).
- **Formula at the start of each week:**
  $$\text{Weekly Limit} = \text{round}\left(\frac{\text{Remaining Category Amount at Week Start} \times \text{Days in This Week}}{\text{Days Left in the Month}}\right)$$
- **Example verified by tests:** 30-day month, ₹3,000 groceries budget → Week 1 limit = **₹700**; after spending ₹900 in Week 1, Week 2 limit = **₹639.13**.
- **UI Card:** 3 cards per row on desktop, 1 on phones; shows category icon, remaining amount in large text, `"spent of limit"`, `Progress` bar, days left, and status `Tag` (green / orange / red).

### 4.4 Carry-Forward & Effective Salary (`src/lib/engine/periods.ts`)
- Each period's opening, income, expenses, savings transfers, and closing balances are computed directly from transactions.
- **Closing balance of period $N$ = Opening balance of period $N+1$.** Editing any old transaction automatically updates all subsequent periods.
- **Effective Salary:** if actual `Salary` (`cat-salary`) income transactions are recorded in the period, plans use the actual received amount; otherwise they fall back to `settings.salaryAmount`.

### 4.5 Budget Adjustment (`src/lib/engine/adjustment.ts`)
When a category commitment increases:
1. Never reduce `locked` categories.
2. Increase the target category by the requested amount.
3. Reduce other unlocked categories in ascending `priority` order (default: `Entertainment`, `Food and groceries`, `Transportation`, `Savings`, `Buffer`), never below each category's `minimum`.
4. Keep carry-forward funds separate unless the user explicitly opts in (`useCarryForward`).
5. Report any unabsorbed remainder as `shortfall`.
6. Apply changes **only after user approval**; approval updates `allocations` and never creates transactions. Rejecting changes nothing.

---

## 5. Data Storage & Backup (`schemaVersion: 2`)

- **Storage key:** `mymoney:ledger:v1` via `LocalStorageRepository`.
- **Corruption protection:** if `localStorage` contains invalid JSON or fails schema validation, `load()` returns an error (`PARSE_ERROR` / `VALIDATION_ERROR`) and **never overwrites** existing data with empty/default data.
- **Schema Migration:** `v1` data (missing `settings.trackingStartDate`) is automatically migrated to `v2` on load or backup import.
- **Backup Reminder:** `AppShell` displays a warning `Alert` if `settings.lastBackupExportAt` is missing or ≥ 7 days old.
- **Default Accounts:** `Main` (`spending`), `Savings` (`savings`).
- **Default Categories:**
  - *Expense:* `Rent`, `Food and groceries`, `Transportation`, `Mobile and internet`, `Family`, `Entertainment`, `Shopping`, `Healthcare`, `Education`, `Buffer`, `Other`
  - *Savings:* `Savings`
  - *Income:* `Salary`, `Other income`
- **Default ₹20,000 Template:** `Rent` (25% / ₹5,000, locked), `Food and groceries` (15% / ₹3,000, weekly), `Family` (20% / ₹4,000), `Savings` (15% / ₹3,000), `Transportation` (10% / ₹2,000, weekly), `Entertainment` (5% / ₹1,000, weekly), `Buffer` (10% / ₹2,000).

---

## 6. Screens & Current Implementation Status

| Route | Screen | Core Features | UI Status |
|---|---|---|---|
| `/` | **Dashboard** | 6 `Statistic` balance cards, `Alert`s, `WeeklyLimitsSection`, Recharts charts (Monthly Income vs Expense, Category Breakdown, Budget Use), history links | Ant Design + Mobile-First |
| `/transactions` | **Transactions** | Add/edit/delete `income`, `expense`, linked `transfer`; bottom `Drawer` form; filters & search; mobile `Card` list + desktop `Table` | Ant Design + Mobile-First |
| `/budget` | **Budget** | Percentage/fixed `Table` editor, `InputNumber`, `Switch` (locked/weekly), template load/save, `Progress` bars, `WeeklyLimitsSection` | Ant Design (needs mobile card polish) |
| `/adjustments` | **Adjustments** | Generate commitment-increase proposals, edit/approve/reject, shortfall & carry-forward opt-in | Functional (pending Ant Design mobile-first pass) |
| `/months` | **Months** | Period-by-period opening, income, expenses, savings, closing, and available carry-forward | Functional (pending Ant Design mobile-first pass) |
| `/pdf` | **PDF Analyzer** | Browser-only `pdf.js` extraction (≤10 MB, ≤20 pages), scanned/password detection, editable items with source lines, proposal generation | Functional (pending Ant Design mobile-first pass) |
| `/settings` | **Settings & Backup** | Tracking start date, salary & salary day, accounts & opening balances, categories, JSON backup export/import with confirmation | Functional (pending Ant Design mobile-first pass) |

---

## 7. Version 1 Exclusions

Not included in Version 1: Login/authentication, Supabase/cloud sync, credit cards, scanned PDF OCR, bank/UPI auto-import, recurring transactions, multiple currencies, native mobile app.
