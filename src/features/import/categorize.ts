// Rule-based categorization for imported statement lines. User-authored rules
// (stored in the `categorization_rules` table) are checked first so corrections
// persist across imports; the built-in regex rules act as a fallback.

import type { CategorizationRuleRow, TxType } from "@/types/database";

export interface CategorySuggestion {
  /** Category name matching INCOME_CATEGORIES / EXPENSE_CATEGORIES. */
  category: string;
  /** Rough confidence in [0,1] for later ranking. */
  confidence: number;
  /** Human-readable rule name so the UI can explain the pick. */
  rule: string;
  /** The user-rule id if a learned rule matched, otherwise null. */
  userRuleId: string | null;
}

interface Rule {
  name: string;
  /** If matched, apply this category. */
  category: string;
  /** Only apply when the line's type matches; omit to allow either. */
  appliesTo?: TxType;
  patterns: RegExp[];
  confidence: number;
}

// Rules are evaluated in order; first matching rule wins.
const RULES: Rule[] = [
  // --- bank / card fees ---
  {
    name: "Bank charges",
    category: "Other",
    appliesTo: "Expense",
    confidence: 0.95,
    patterns: [
      /bank\s*charges?/i,
      /monthly\s*(service|account|admin)\s*fee/i,
      /\bfee\b.*\b(admin|service|monthly)\b/i,
      /transaction\s*fee/i,
      /card\s*fee/i,
      /\bvat\b/i,
    ],
  },
  // --- fuel ---
  {
    name: "Fuel station",
    category: "Fuel",
    appliesTo: "Expense",
    confidence: 0.95,
    patterns: [
      /\b(bp|shell|engen|caltex|sasol|astron|total|puma)\b/i,
      /fuel/i,
      /petrol/i,
      /garage/i,
    ],
  },
  // --- insurance ---
  {
    name: "Insurance premium",
    category: "Insurance",
    appliesTo: "Expense",
    confidence: 0.9,
    patterns: [
      /\binsurance\b/i,
      /\bmiway\b/i,
      /\bdialdirect\b/i,
      /\bdial\s*direct\b/i,
      /\bsantam\b/i,
      /\bking\s*price\b/i,
      /\boutsurance\b/i,
      /\bdiscovery\s*insure\b/i,
      /\bhollard\b/i,
    ],
  },
  // --- tracker ---
  {
    name: "Tracker subscription",
    category: "Tracker",
    appliesTo: "Expense",
    confidence: 0.95,
    patterns: [/\btracker\b/i, /\bcartrack\b/i, /\bnetstar\b/i, /\bbeame\b/i],
  },
  // --- fines ---
  {
    name: "Traffic fine",
    category: "Fine",
    appliesTo: "Expense",
    confidence: 0.9,
    patterns: [/\bfine\b/i, /\btraffic\b/i, /\bviolation\b/i, /\baarto\b/i],
  },
  // --- license disc ---
  {
    name: "License disc",
    category: "License Disc",
    appliesTo: "Expense",
    confidence: 0.9,
    patterns: [/license\s*disc/i, /licence\s*disc/i, /\bnatis\b/i, /vehicle\s*licen[cs]e/i],
  },
  // --- parts / workshop ---
  {
    name: "Parts / workshop",
    category: "Parts",
    appliesTo: "Expense",
    confidence: 0.7,
    patterns: [
      /\bmidas\b/i,
      /\bauto\s*zone\b/i,
      /\bspares?\b/i,
      /\btyres?\b/i,
      /\btire\b/i,
      /\bbatter(y|ies)\b/i,
    ],
  },
  // --- service / repair ---
  {
    name: "Service / repair shop",
    category: "Service",
    appliesTo: "Expense",
    confidence: 0.6,
    patterns: [/\bservice\b/i, /\bworkshop\b/i, /\brepair\b/i, /\bmechanic\b/i],
  },
  // --- income side ---
  {
    name: "Rental / cash deposit",
    category: "Rental Payment",
    appliesTo: "Income",
    confidence: 0.6,
    patterns: [
      /\brental\b/i,
      /\brent\b/i,
      /\bweekly\b/i,
      /\bcash\s*deposit\b/i,
      /\bebucks?\b/i,
    ],
  },
  {
    name: "Refund",
    category: "Refund",
    appliesTo: "Income",
    confidence: 0.8,
    patterns: [/\brefund\b/i, /\breversal\b/i, /\bcredit\s*adjustment\b/i],
  },
];

export function suggestCategory(
  description: string,
  type: TxType,
  userRules: CategorizationRuleRow[] = [],
): CategorySuggestion {
  const haystack = (description || "").toLowerCase();

  // Learned rules first. Pattern is a case-insensitive substring (not regex) —
  // keeps user-authored rules safe and predictable. Longer patterns win to
  // avoid a broad "fuel" rule overriding a more specific "engen garage" rule.
  const scoped = userRules
    .filter((r) => !r.tx_type || r.tx_type === type)
    .filter((r) => haystack.includes(r.pattern.toLowerCase()))
    .sort((a, b) => b.pattern.length - a.pattern.length);
  const hit = scoped[0];
  if (hit) {
    return {
      category: hit.category,
      confidence: 0.99,
      rule: `Learned: "${hit.pattern}"`,
      userRuleId: hit.id,
    };
  }

  for (const rule of RULES) {
    if (rule.appliesTo && rule.appliesTo !== type) continue;
    if (rule.patterns.some((p) => p.test(description || ""))) {
      return {
        category: rule.category,
        confidence: rule.confidence,
        rule: rule.name,
        userRuleId: null,
      };
    }
  }
  return { category: "Other", confidence: 0.2, rule: "Fallback", userRuleId: null };
}
