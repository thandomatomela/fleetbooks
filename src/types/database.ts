// Hand-written schema types matching supabase/migrations.
// Regenerate after schema changes with: `npm run supabase:types`.

export type VehicleType = "Car" | "Bike";
export type VehicleStatus = "Available" | "Assigned" | "Workshop" | "Retired";
export type DriverStatus = "Active" | "Pending" | "Suspended" | "Inactive";
export type DriverRating = "Good" | "Watch" | "High Risk";
export type TxType = "Income" | "Expense";
export type AccountKind = "Bank" | "Cash" | "Card";
export type MaintType = "Service" | "Repair" | "Inspection";
export type MaintStatus = "Pending" | "In Progress" | "Completed" | "Cancelled";
export type LoanStatus = "Open" | "Closed" | "Written Off";
export type IssueCategory = "Mechanical" | "Compliance" | "Safety" | "Admin" | "Other";
export type IssuePriority = "Low" | "Medium" | "High" | "Critical";
export type IssueStatus = "Open" | "In Progress" | "Resolved" | "Cancelled";
export type DriverType = "Rental" | "Salaried";
export type VehicleUseType = "Rental" | "Pool";
export type EmployeeRole =
  | "Owner"
  | "Driver"
  | "Receptionist"
  | "Accountant"
  | "Manager"
  | "Admin"
  | "Other";
export type PayFrequency = "Monthly" | "Fortnightly" | "Weekly";
export type EmploymentStatus = "Active" | "On Leave" | "Terminated";
export type PayslipStatus = "Draft" | "Issued" | "Paid";
export type ReminderStatus = "queued" | "sent" | "failed" | "cancelled";
export type AppRole = "Admin" | "Accountant" | "Worker" | "Driver";

type Timestamp = string;

export interface ProfileRow {
  id: string;
  email: string;
  full_name: string | null;
  role: AppRole;
  driver_id: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface AppSettingsRow {
  id: boolean;
  company_name: string | null;
  company_tagline: string | null;
  company_address: string[] | null;
  company_phone: string | null;
  company_email: string | null;
  company_website: string | null;
  custom_income_categories: string[];
  custom_expense_categories: string[];
  updated_at: Timestamp;
  updated_by: string | null;
}

export interface DriverRow {
  id: string;
  code: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  id_number: string | null;
  status: DriverStatus;
  type: DriverType;
  employee_id: string | null;
  deposit_balance: number;
  loan_balance: number;
  join_date: string;
  rating: DriverRating;
  /** Rental drivers only. Null for salaried drivers. */
  payment_frequency: PayFrequency | null;
  /** 1-7 (Mon=1) for Weekly/Fortnightly; 1-31 for Monthly. Null when no schedule set. */
  payment_day: number | null;
  /** Expected rent per period. Optional — enables underpayment detection. */
  payment_amount: number | null;
  /** Hours after due date before flagging overdue. Defaults to 12. */
  grace_hours: number;
  notes: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface NotificationDismissalRow {
  id: string;
  notification_key: string;
  dismissed_at: Timestamp;
}

export interface DriverReminderRow {
  id: string;
  driver_id: string;
  kind: string;
  due_at: Timestamp;
  status: ReminderStatus;
  phone: string | null;
  template_name: string | null;
  payload: Record<string, unknown>;
  provider: string | null;
  provider_msg_id: string | null;
  sent_at: Timestamp | null;
  error: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface VehicleRow {
  id: string;
  code: string;
  type: VehicleType;
  use_type: VehicleUseType;
  make: string;
  model: string;
  registration: string;
  odometer_km: number;
  next_service_km: number;
  status: VehicleStatus;
  assigned_driver_id: string | null;
  /** Expected gross revenue per 7-day week. 0 disables the loss meter. */
  weekly_target: number;
  /** ISO timestamp of the most recent transition into 'Workshop'. Null when
   *  the vehicle isn't currently in Workshop. Maintained by a DB trigger. */
  workshop_since: Timestamp | null;
  insurance_due: string | null;
  license_due: string | null;
  notes: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface AccountRow {
  id: string;
  code: string;
  name: string;
  kind: AccountKind;
  opening_balance: number;
  opening_date: string;
  currency: string;
  is_active: boolean;
  notes: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface TransactionRow {
  id: string;
  code: string;
  tx_date: string;
  type: TxType;
  category: string;
  amount: number;
  account_id: string;
  vehicle_id: string | null;
  driver_id: string | null;
  note: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface MaintenanceRow {
  id: string;
  code: string;
  vehicle_id: string;
  service_date: string;
  type: MaintType;
  cost: number;
  provider: string | null;
  odometer_km: number;
  next_service_km: number;
  status: MaintStatus;
  notes: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface LoanRow {
  id: string;
  code: string;
  driver_id: string;
  issue_date: string;
  amount: number;
  repaid: number;
  balance: number;
  status: LoanStatus;
  reason: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface PartRow {
  id: string;
  code: string;
  purchase_date: string;
  vehicle_id: string | null;
  maintenance_id: string | null;
  part_name: string;
  supplier: string | null;
  qty: number;
  unit_cost: number;
  total_cost: number;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface ReconciliationRow {
  id: string;
  account_id: string;
  statement_date: string;
  actual_balance: number;
  expected_balance: number;
  delta: number;
  adjustment_tx_id: string | null;
  notes: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface CategorizationRuleRow {
  id: string;
  pattern: string;
  category: string;
  tx_type: TxType | null;
  match_count: number;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface VehicleIssueRow {
  id: string;
  code: string;
  vehicle_id: string;
  title: string;
  description: string | null;
  category: IssueCategory;
  subcategory: string | null;
  priority: IssuePriority;
  status: IssueStatus;
  reported_date: string;
  due_date: string | null;
  resolved_date: string | null;
  resolution_note: string | null;
  linked_maintenance_id: string | null;
  linked_transaction_id: string | null;
  reported_by_driver_id: string | null;
  cost_estimate: number | null;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface IssueCommentRow {
  id: string;
  issue_id: string;
  body: string;
  author: string | null;
  created_at: Timestamp;
}

export interface IssueAttachmentRow {
  id: string;
  issue_id: string;
  storage_path: string;
  file_name: string;
  content_type: string | null;
  size_bytes: number | null;
  created_at: Timestamp;
}

export interface EmployeeRow {
  id: string;
  code: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  id_number: string | null;
  role: EmployeeRole;
  pay_frequency: PayFrequency;
  pay_day: number | null;
  bank_name: string | null;
  bank_account_number: string | null;
  bank_branch_code: string | null;
  employment_start_date: string;
  status: EmploymentStatus;
  notes: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
}

/** Free-form payslip line. Same shape for earnings and deductions. */
export interface PayslipLine {
  label: string;
  amount: number;
  /** True for lines the app auto-calculates (PAYE, UIF). Cosmetic only. */
  auto?: boolean;
}

export interface PayslipRow {
  id: string;
  code: string;
  employee_id: string;
  period_start: string;
  period_end: string;
  pay_date: string;
  earnings: PayslipLine[];
  deductions: PayslipLine[];
  gross: number;
  total_deductions: number;
  net: number;
  apply_paye: boolean;
  apply_uif: boolean;
  status: PayslipStatus;
  account_id: string | null;
  transaction_id: string | null;
  notes: string | null;
  created_at: Timestamp;
  updated_at: Timestamp;
}

export interface VehicleProfitabilityRow {
  vehicle_id: string;
  vehicle_code: string;
  vehicle_name: string;
  income: number;
  expenses: number;
  net: number;
}

export interface CashflowByCategoryRow {
  category: string;
  value: number;
}

export interface VehicleAlertRow {
  vehicle_id: string;
  code: string;
  vehicle_name: string;
  registration: string;
  alert_type: "service" | "insurance" | "license";
  message: string;
  severity_key: string;
}

type InsertOf<T> = Omit<T, "id" | "created_at" | "updated_at">;
type UpdateOf<T> = Partial<InsertOf<T>>;

export type Database = {
  __InternalSupabase: {
    PostgrestVersion: "12";
  };
  public: {
    Tables: {
      drivers: {
        Row: DriverRow;
        Insert: Partial<Pick<DriverRow, "id" | "created_at" | "updated_at">> & InsertOf<DriverRow>;
        Update: UpdateOf<DriverRow>;
        Relationships: [];
      };
      vehicles: {
        Row: VehicleRow;
        Insert: Partial<Pick<VehicleRow, "id" | "created_at" | "updated_at">> & InsertOf<VehicleRow>;
        Update: UpdateOf<VehicleRow>;
        Relationships: [];
      };
      transactions: {
        Row: TransactionRow;
        Insert: Partial<Pick<TransactionRow, "id" | "created_at" | "updated_at">> & InsertOf<TransactionRow>;
        Update: UpdateOf<TransactionRow>;
        Relationships: [];
      };
      accounts: {
        Row: AccountRow;
        Insert: Partial<Pick<AccountRow, "id" | "created_at" | "updated_at">> & InsertOf<AccountRow>;
        Update: UpdateOf<AccountRow>;
        Relationships: [];
      };
      maintenance: {
        Row: MaintenanceRow;
        Insert: Partial<Pick<MaintenanceRow, "id" | "created_at" | "updated_at">> & InsertOf<MaintenanceRow>;
        Update: UpdateOf<MaintenanceRow>;
        Relationships: [];
      };
      loans: {
        Row: LoanRow;
        Insert: Partial<Pick<LoanRow, "id" | "created_at" | "updated_at" | "balance">> &
          Omit<InsertOf<LoanRow>, "balance">;
        Update: UpdateOf<Omit<LoanRow, "balance">>;
        Relationships: [];
      };
      parts: {
        Row: PartRow;
        Insert: Partial<Pick<PartRow, "id" | "created_at" | "updated_at" | "total_cost">> &
          Omit<InsertOf<PartRow>, "total_cost">;
        Update: UpdateOf<Omit<PartRow, "total_cost">>;
        Relationships: [];
      };
      reconciliations: {
        Row: ReconciliationRow;
        Insert: Partial<Pick<ReconciliationRow, "id" | "created_at" | "updated_at" | "delta">> &
          Omit<InsertOf<ReconciliationRow>, "delta">;
        Update: UpdateOf<Omit<ReconciliationRow, "delta">>;
        Relationships: [];
      };
      categorization_rules: {
        Row: CategorizationRuleRow;
        Insert: Partial<Pick<CategorizationRuleRow, "id" | "created_at" | "updated_at" | "match_count">> &
          InsertOf<CategorizationRuleRow>;
        Update: UpdateOf<CategorizationRuleRow>;
        Relationships: [];
      };
      vehicle_issues: {
        Row: VehicleIssueRow;
        Insert: Partial<Pick<VehicleIssueRow, "id" | "created_at" | "updated_at">> &
          InsertOf<VehicleIssueRow>;
        Update: UpdateOf<VehicleIssueRow>;
        Relationships: [];
      };
      issue_comments: {
        Row: IssueCommentRow;
        Insert: Partial<Pick<IssueCommentRow, "id" | "created_at">> &
          Omit<IssueCommentRow, "id" | "created_at">;
        Update: Partial<Omit<IssueCommentRow, "id" | "created_at">>;
        Relationships: [];
      };
      issue_attachments: {
        Row: IssueAttachmentRow;
        Insert: Partial<Pick<IssueAttachmentRow, "id" | "created_at">> &
          Omit<IssueAttachmentRow, "id" | "created_at">;
        Update: Partial<Omit<IssueAttachmentRow, "id" | "created_at">>;
        Relationships: [];
      };
      employees: {
        Row: EmployeeRow;
        Insert: Partial<Pick<EmployeeRow, "id" | "created_at" | "updated_at">> & InsertOf<EmployeeRow>;
        Update: UpdateOf<EmployeeRow>;
        Relationships: [];
      };
      payslips: {
        Row: PayslipRow;
        Insert: Partial<Pick<PayslipRow, "id" | "created_at" | "updated_at">> & InsertOf<PayslipRow>;
        Update: UpdateOf<PayslipRow>;
        Relationships: [];
      };
    };
    Views: {
      vehicle_profitability: { Row: VehicleProfitabilityRow; Relationships: [] };
      cashflow_by_category:  { Row: CashflowByCategoryRow;   Relationships: [] };
      expense_breakdown:     { Row: CashflowByCategoryRow;   Relationships: [] };
      vehicle_alerts:        { Row: VehicleAlertRow;         Relationships: [] };
    };
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
