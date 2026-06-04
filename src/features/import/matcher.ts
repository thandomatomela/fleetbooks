// Pair imported statement lines with existing transactions in the cashbook.
// Greedy 1-to-1 matching with a scored tolerance window so near-matches (e.g.
// the bank posts a day later than we captured) still pair up.

import type { TransactionRow } from "@/types/database";

import type { StatementLine } from "./parser";

/** Max daily offset still considered a match. */
const DATE_TOLERANCE_DAYS = 2;
/** Max rand offset still considered a match. */
const AMOUNT_TOLERANCE = 0.5;

export interface MatchedPair {
  statement: StatementLine;
  transaction: TransactionRow;
  score: number;
}

export interface MatchResult {
  matched: MatchedPair[];
  /** Statement lines with no partner in the app. User should consider creating a transaction for each. */
  missingInApp: StatementLine[];
  /** App transactions on this account with no partner on the statement. Usually cash or future-dated. */
  missingAtBank: TransactionRow[];
}

function daysBetween(a: string, b: string): number {
  const [ay, am, ad] = a.slice(0, 10).split("-").map(Number);
  const [by, bm, bd] = b.slice(0, 10).split("-").map(Number);
  if (!ay || !am || !ad || !by || !bm || !bd) return Number.POSITIVE_INFINITY;
  const ta = new Date(ay, am - 1, ad).getTime();
  const tb = new Date(by, bm - 1, bd).getTime();
  return Math.abs(ta - tb) / (1000 * 60 * 60 * 24);
}

/** Signed amount for a TransactionRow from the account's perspective: +ve = credit, -ve = debit. */
function signedAmountOf(tx: TransactionRow): number {
  return tx.type === "Income" ? Number(tx.amount) : -Number(tx.amount);
}

/** Returns a score in [0,1] (higher = better) or null if outside tolerance. */
function matchScore(line: StatementLine, tx: TransactionRow): number | null {
  const txSigned = signedAmountOf(tx);
  // Sign must agree: both credits or both debits.
  if (Math.sign(line.signedAmount) !== Math.sign(txSigned)) return null;
  const amountDiff = Math.abs(Math.abs(line.signedAmount) - Math.abs(txSigned));
  if (amountDiff > AMOUNT_TOLERANCE) return null;
  const dateDiff = daysBetween(line.date, tx.tx_date);
  if (dateDiff > DATE_TOLERANCE_DAYS) return null;

  // Weighted score: amount closeness matters more than date.
  const amountScore = 1 - amountDiff / AMOUNT_TOLERANCE; // 1.0 exact, 0.0 at boundary
  const dateScore = 1 - dateDiff / DATE_TOLERANCE_DAYS;
  return 0.7 * amountScore + 0.3 * dateScore;
}

export function matchStatement(
  lines: StatementLine[],
  transactions: TransactionRow[],
  accountId: string,
): MatchResult {
  // Scope to this account only; ignore reconciliation adjustments (they're
  // bookkeeping noise that will never appear on the bank statement).
  const pool = transactions.filter(
    (t) => t.account_id === accountId && t.category !== "Reconciliation",
  );

  // Build every candidate pair within tolerance and sort by score desc.
  type Candidate = { lineIdx: number; txIdx: number; score: number };
  const candidates: Candidate[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    for (let j = 0; j < pool.length; j += 1) {
      const line = lines[i];
      const tx = pool[j];
      if (!line || !tx) continue;
      const score = matchScore(line, tx);
      if (score != null) candidates.push({ lineIdx: i, txIdx: j, score });
    }
  }
  candidates.sort((a, b) => b.score - a.score);

  const lineUsed = new Set<number>();
  const txUsed = new Set<number>();
  const matched: MatchedPair[] = [];
  for (const c of candidates) {
    if (lineUsed.has(c.lineIdx) || txUsed.has(c.txIdx)) continue;
    const line = lines[c.lineIdx];
    const tx = pool[c.txIdx];
    if (!line || !tx) continue;
    matched.push({ statement: line, transaction: tx, score: c.score });
    lineUsed.add(c.lineIdx);
    txUsed.add(c.txIdx);
  }

  const missingInApp: StatementLine[] = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (!lineUsed.has(i)) {
      const line = lines[i];
      if (line) missingInApp.push(line);
    }
  }

  const missingAtBank: TransactionRow[] = [];
  for (let j = 0; j < pool.length; j += 1) {
    if (!txUsed.has(j)) {
      const tx = pool[j];
      if (tx) missingAtBank.push(tx);
    }
  }

  return { matched, missingInApp, missingAtBank };
}
