// Bank-statement parser. CSV via PapaParse, PDF via pdfjs-dist.
// Both shapes are normalised into StatementLine so the matcher / UI don't care
// about the source format.

import Papa from "papaparse";

/** Normalised statement row used by the matcher & UI. */
export interface StatementLine {
  /** ISO date (YYYY-MM-DD). */
  date: string;
  /** Absolute amount, always positive. */
  amount: number;
  /** Signed amount: credit (money in) positive, debit (money out) negative. */
  signedAmount: number;
  description: string;
  /** Running balance if the statement provided it. */
  balance: number | null;
  /** Original line text — useful for debugging and categorization rules. */
  rawText: string;
}

export interface ParseResult {
  lines: StatementLine[];
  /** Non-fatal warnings (unparsed rows, ambiguous columns, etc.). */
  warnings: string[];
  /** Detected source format label, e.g. "CSV (Date, Description, Amount)". */
  format: string;
}

// ---------------------------------------------------------------- shared utils

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

/** Parse a loose South African / bank-statement date into YYYY-MM-DD, or null. */
export function parseDate(input: string, defaultYear?: number): string | null {
  const s = input.trim();
  if (!s) return null;

  // ISO already.
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

  // DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY  (Standard Bank default)
  const dmy = /^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{2,4})/.exec(s);
  if (dmy) {
    const d = Number(dmy[1]);
    const m = Number(dmy[2]);
    let y = Number(dmy[3]);
    if (y < 100) y += 2000;
    if (d >= 1 && d <= 31 && m >= 1 && m <= 12) {
      return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }

  // 15 Apr 2026 or 15-Apr-2026 or 15 Apr (no year)
  const dMonY = /^(\d{1,2})[\s\-\/]+([a-zA-Z]{3,})[\s\-\/]*(\d{2,4})?/.exec(s);
  if (dMonY && dMonY[1] && dMonY[2]) {
    const d = Number(dMonY[1]);
    const mon = dMonY[2].slice(0, 3).toLowerCase();
    const m = MONTHS[mon];
    let y = dMonY[3] ? Number(dMonY[3]) : defaultYear;
    if (m && d >= 1 && d <= 31 && y) {
      if (y < 100) y += 2000;
      return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }

  return null;
}

/** "1,234.56" / "1 234.56" / "(1,234.56)" / "-1234.56" → number. */
export function parseAmount(input: string): number | null {
  if (!input) return null;
  let s = input.trim();
  if (!s) return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) {
    negative = true;
    s = s.slice(1, -1);
  }
  if (s.startsWith("-")) {
    negative = true;
    s = s.slice(1);
  }
  s = s.replace(/[Rr]/g, "").replace(/\s|,/g, "").replace(/^\+/, "");
  if (s === "" || s === "." || !/^-?\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return negative ? -n : n;
}

function normalizeColumnName(name: string): string {
  return name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

// ----------------------------------------------------------------- CSV parser

interface CsvColumns {
  date: string;
  description: string;
  amount?: string;
  debit?: string;
  credit?: string;
  balance?: string;
}

function detectColumns(headers: string[]): CsvColumns | null {
  const norm = headers.map(normalizeColumnName);
  const findFirst = (candidates: string[]) => {
    for (const c of candidates) {
      const idx = norm.indexOf(c);
      if (idx >= 0) return headers[idx];
    }
    return undefined;
  };
  const date = findFirst(["date", "transaction_date", "posting_date", "value_date"]);
  const description = findFirst([
    "description", "narrative", "details", "transaction", "reference", "memo",
  ]);
  if (!date || !description) return null;

  const amount = findFirst(["amount", "transaction_amount", "value"]);
  const debit = findFirst(["debit", "debit_amount", "withdrawal", "money_out", "out"]);
  const credit = findFirst(["credit", "credit_amount", "deposit", "money_in", "in"]);
  const balance = findFirst(["balance", "running_balance", "closing_balance"]);

  if (!amount && !(debit && credit)) return null;

  return { date, description, amount, debit, credit, balance };
}


export async function parseCsv(file: File): Promise<ParseResult> {
  const text = await file.text();
  const parsed = Papa.parse<Record<string, string>>(text, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim(),
  });

  const warnings: string[] = [];
  const headers = (parsed.meta.fields ?? []).filter(Boolean);
  const cols = detectColumns(headers);
  if (!cols) {
    throw new Error(
      `Couldn't find required columns in CSV. Looked for Date + Description + (Amount or Debit/Credit). Headers seen: ${headers.join(", ")}`,
    );
  }

  const lines: StatementLine[] = [];
  for (const row of parsed.data) {
    const dateRaw = row[cols.date] ?? "";
    const date = parseDate(dateRaw);
    if (!date) {
      if (dateRaw.trim()) warnings.push(`Skipped row with unparsable date: "${dateRaw}"`);
      continue;
    }

    let signed: number | null = null;
    if (cols.amount) {
      signed = parseAmount(row[cols.amount] ?? "");
    } else if (cols.debit || cols.credit) {
      const debit = cols.debit ? parseAmount(row[cols.debit] ?? "") : null;
      const credit = cols.credit ? parseAmount(row[cols.credit] ?? "") : null;
      if (credit && credit !== 0) signed = Math.abs(credit);
      else if (debit && debit !== 0) signed = -Math.abs(debit);
    }
    if (signed == null || signed === 0) continue;

    const description = (row[cols.description] ?? "").trim();
    const balance = cols.balance ? parseAmount(row[cols.balance] ?? "") : null;

    lines.push({
      date,
      amount: Math.abs(signed),
      signedAmount: signed,
      description,
      balance,
      rawText: Object.values(row).join(" | "),
    });
  }

  const shape = cols.amount ? "Amount" : "Debit/Credit";
  return {
    lines,
    warnings,
    format: `CSV (Date, Description, ${shape}${cols.balance ? ", Balance" : ""})`,
  };
}

// ----------------------------------------------------------------- PDF parser

interface PdfTextItem {
  str: string;
  x: number;
  y: number;
}

async function extractPdfLines(file: File): Promise<string[]> {
  // Dynamic import keeps the large pdfjs bundle out of the main chunk.
  const pdfjs = await import("pdfjs-dist");
  const workerUrl = (await import("pdfjs-dist/build/pdf.worker.mjs?url")).default;
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

  const buf = await file.arrayBuffer();
  const doc = await pdfjs.getDocument({ data: buf }).promise;
  const lines: string[] = [];
  const Y_BAND = 3;

  for (let p = 1; p <= doc.numPages; p += 1) {
    const page = await doc.getPage(p);
    const content = await page.getTextContent();
    const items: PdfTextItem[] = [];
    for (const i of content.items) {
      if (!("str" in i) || !("transform" in i)) continue;
      const tf = (i as { transform: number[] }).transform;
      const x = tf[4];
      const y = tf[5];
      if (typeof x !== "number" || typeof y !== "number") continue;
      items.push({ str: (i as { str: string }).str, x, y });
    }

    items.sort((a, b) => b.y - a.y || a.x - b.x);
    let current: PdfTextItem[] = [];
    let currentY: number | null = null;
    for (const it of items) {
      if (currentY == null || Math.abs(currentY - it.y) <= Y_BAND) {
        current.push(it);
        currentY = currentY ?? it.y;
      } else {
        if (current.length) lines.push(current.map((c) => c.str).join(" ").trim());
        current = [it];
        currentY = it.y;
      }
    }
    if (current.length) lines.push(current.map((c) => c.str).join(" ").trim());
  }
  return lines.filter((l) => l.length > 0);
}


// Leading date token: matches ISO, DD/MM/YYYY, "DD Mon" (with or without year).
const LEADING_DATE = /^(\d{4}-\d{2}-\d{2}|\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4}|\d{1,2}[\s\-\/]+[A-Za-z]{3,}(?:[\s\-\/]+\d{2,4})?)\b/;
// Amount token anywhere on the line: optional sign / parens, digits with
// thousands separators, decimal. Minimum two digits to avoid picking up order
// numbers. Accepts a trailing DR/CR marker used by Standard Bank.
const AMOUNT_TOKEN = /(\(?\-?\s*R?\s*\d{1,3}(?:[ ,]\d{3})*\.\d{2}\)?)(\s*(DR|CR))?/gi;

function inferYearFromText(text: string): number | undefined {
  const m = /\b(20\d{2})\b/.exec(text);
  return m ? Number(m[1]) : undefined;
}

export async function parsePdf(file: File): Promise<ParseResult> {
  const rawLines = await extractPdfLines(file);
  const defaultYear = inferYearFromText(rawLines.slice(0, 30).join(" "));

  const warnings: string[] = [];
  const lines: StatementLine[] = [];

  for (const raw of rawLines) {
    const dateMatch = LEADING_DATE.exec(raw);
    if (!dateMatch || !dateMatch[1]) continue;
    const date = parseDate(dateMatch[1], defaultYear);
    if (!date) continue;

    const rest = raw.slice(dateMatch[0].length).trim();

    // Collect all amount-like tokens; last two are typically `amount` + `balance`.
    const tokens: { value: number; marker: string | null; end: number; raw: string }[] = [];
    AMOUNT_TOKEN.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = AMOUNT_TOKEN.exec(rest)) !== null) {
      if (!m[1]) continue;
      const parsed = parseAmount(m[1]);
      if (parsed == null) continue;
      tokens.push({
        value: parsed,
        marker: (m[3] ?? "").toUpperCase() || null,
        end: m.index + m[0].length,
        raw: m[0],
      });
    }
    if (tokens.length === 0) continue;

    // If there are ≥2 amounts, assume the last is running balance and the one
    // before it is the transaction amount. Otherwise take the only token.
    const amountTok = tokens.length >= 2 ? tokens[tokens.length - 2] : tokens[tokens.length - 1];
    const balanceTok = tokens.length >= 2 ? tokens[tokens.length - 1] : null;
    if (!amountTok) continue;

    let signed = amountTok.value;
    if (amountTok.marker === "CR") signed = Math.abs(signed);
    else if (amountTok.marker === "DR") signed = -Math.abs(signed);
    // If no explicit DR/CR: negative already = expense, positive = treat as expense
    // unless running balance increased (which we don't know without prior row).
    // Safer default for Standard Bank PDFs is "debit unless marked CR".
    else if (signed > 0) signed = -signed;

    if (signed === 0) continue;

    const description = rest.slice(0, amountTok.end - amountTok.raw.length).trim();
    if (!description) continue;

    lines.push({
      date,
      amount: Math.abs(signed),
      signedAmount: signed,
      description,
      balance: balanceTok ? balanceTok.value : null,
      rawText: raw,
    });
  }

  if (lines.length === 0) {
    warnings.push(
      "No statement rows detected. PDF layouts vary — if your statement has columns, try exporting it as CSV from the Standard Bank app instead.",
    );
  }

  return { lines, warnings, format: "PDF (heuristic layout)" };
}

export async function parseStatement(file: File): Promise<ParseResult> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv")) return parseCsv(file);
  if (name.endsWith(".pdf")) return parsePdf(file);
  if (file.type === "application/pdf") return parsePdf(file);
  if (file.type === "text/csv") return parseCsv(file);
  throw new Error(`Unsupported file type: ${file.name}. Upload a .csv or .pdf.`);
}
