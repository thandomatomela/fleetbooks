import { describe, expect, it } from "vitest";

import { buildBankCsv } from "./bank-csv";

describe("buildBankCsv", () => {
  it("emits a header-only file when there are no entries", () => {
    expect(buildBankCsv([])).toBe(
      "Reference,Beneficiary,Bank,Account Number,Branch Code,Amount\r\n",
    );
  });

  it("writes one row per entry with 2dp amounts and CRLF line endings", () => {
    const out = buildBankCsv([
      {
        reference: "PS0001",
        beneficiary: "Jane Doe",
        bank: "FNB",
        account_number: "62123456",
        branch_code: "250655",
        amount: 15933.5,
      },
      {
        reference: "PS0002",
        beneficiary: "John Smith",
        bank: "Standard Bank",
        account_number: "01234567",
        branch_code: "051001",
        amount: 12000,
      },
    ]);
    const lines = out.split("\r\n");
    expect(lines[0]).toBe("Reference,Beneficiary,Bank,Account Number,Branch Code,Amount");
    expect(lines[1]).toBe("PS0001,Jane Doe,FNB,62123456,250655,15933.50");
    expect(lines[2]).toBe("PS0002,John Smith,Standard Bank,01234567,051001,12000.00");
    expect(lines[3]).toBe(""); // trailing CRLF
  });

  it("quotes and escapes fields that contain commas, quotes, or newlines", () => {
    const out = buildBankCsv([
      {
        reference: "PS0003",
        beneficiary: 'Smith, "Boss" Jr.',
        bank: "Bank\nWith Newline",
        account_number: "1",
        branch_code: "1",
        amount: 1,
      },
    ]);
    const row = out.split("\r\n")[1];
    expect(row).toBe('PS0003,"Smith, ""Boss"" Jr.","Bank\nWith Newline",1,1,1.00');
  });

  it("leaves null/undefined bank fields as empty cells", () => {
    const out = buildBankCsv([
      {
        reference: "PS0004",
        beneficiary: "No-Bank Person",
        bank: null,
        account_number: null,
        branch_code: null,
        amount: 500,
      },
    ]);
    expect(out.split("\r\n")[1]).toBe("PS0004,No-Bank Person,,,,500.00");
  });

  it("rounds amounts to 2 decimal places (half-up)", () => {
    const out = buildBankCsv([
      { reference: "A", beneficiary: "x", bank: null, account_number: null, branch_code: null, amount: 99.995 },
      { reference: "B", beneficiary: "y", bank: null, account_number: null, branch_code: null, amount: 10.004 },
    ]);
    const rows = out.split("\r\n");
    expect(rows[1]).toContain(",100.00");
    expect(rows[2]).toContain(",10.00");
  });
});
