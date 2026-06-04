// Bank payment CSV export. The file is intentionally in a generic, bank-
// agnostic shape that every major SA bank's "bulk capture" flow can ingest
// with field mapping. Columns: reference, beneficiary, bank, account, branch,
// amount. If a specific bank template (ABSA CSV, FNB InContact, Nedbank bulk
// pay) is needed later, build it on top of `buildBankCsv` rather than
// replacing it.

export interface BankCsvEntry {
  reference: string;
  beneficiary: string;
  bank: string | null;
  account_number: string | null;
  branch_code: string | null;
  /** Net amount to pay, in rands (2dp). */
  amount: number;
}

const HEADERS = ["Reference", "Beneficiary", "Bank", "Account Number", "Branch Code", "Amount"];

function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  const s = String(value);
  // Quote if the value contains any CSV-special character; double embedded quotes.
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function formatAmount(n: number): string {
  // Banks reject thousands separators; force `.` decimal and 2dp.
  return (Math.round(n * 100) / 100).toFixed(2);
}

export function buildBankCsv(entries: BankCsvEntry[]): string {
  const rows = [HEADERS.map(csvCell).join(",")];
  for (const e of entries) {
    rows.push([
      csvCell(e.reference),
      csvCell(e.beneficiary),
      csvCell(e.bank),
      csvCell(e.account_number),
      csvCell(e.branch_code),
      csvCell(formatAmount(e.amount)),
    ].join(","));
  }
  return rows.join("\r\n") + "\r\n";
}

export function downloadBankCsv(filename: string, csv: string): void {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
