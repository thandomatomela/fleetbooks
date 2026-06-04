// Single place to edit the company identity that appears on generated
// documents (PDF loan statements, future invoices/receipts). Swap any of
// these values for the real thing when you have them — no other file needs
// to change.

export const COMPANY = {
  name: "Lamila Transport and Logistics",
  tagline: "Fleet bookkeeping & driver management",
  address: ["123 Fleet Street", "Johannesburg, 2000", "South Africa"],
  phone: "0784232464",
  email: "admin@lamila.co.za",
  website: "lamila.co.za",
  // VAT / registration info. Blank strings render as nothing.
  regNo: "",
  vatNo: "",
} as const;

// Bank-account details shown on loan statements so drivers know where to
// send repayments. Update before handing a statement to a real driver.
export const BANK_DETAILS = {
  bankName: "Standard Bank",
  accountHolder: "Lamila Transport and Logistics",
  accountNumber: "10 22 360 8201",
  branchCode: "051001",
  accountType: "Business cheque",
  referenceHint: "Please use your driver code as the payment reference.",
} as const;

// Brand colours used on the PDF. Keep in sync with the app's Tailwind theme
// so printed docs feel like the same product. RGB tuples (0-255).
export const BRAND_COLORS = {
  primary: [15, 23, 42] as const, // slate-900
  accent: [16, 185, 129] as const, // emerald-500
  muted: [100, 116, 139] as const, // slate-500
  faint: [226, 232, 240] as const, // slate-200
} as const;

// Logo mark. If `imagePath` points to a real image file (PNG / JPEG / WEBP)
// served from the Vite `public/` folder, it's used on generated PDFs.
// Otherwise the two-letter monogram is drawn as a rounded square. Drop
// `public/logo.png` into the repo and it'll be picked up automatically —
// no other changes needed. The image format is auto-detected from the
// response MIME type, so renaming a .jpg to .png will still work.
export const LOGO = {
  imagePath: "/logo.png",
  monogram: "LT",
  bgColor: BRAND_COLORS.primary,
  fgColor: [255, 255, 255] as const,
} as const;
