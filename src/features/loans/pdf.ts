// Driver loan statement PDF. jspdf + jspdf-autotable are dynamic-imported
// so they only land in the main bundle when the user actually clicks the
// download button.

import { formatDate, money } from "@/lib/format";
import { BANK_DETAILS, BRAND_COLORS, COMPANY, LOGO } from "@/lib/branding";
import type { DriverRow, LoanRow } from "@/types/database";

type RGB = readonly [number, number, number];
const setFill = (doc: any, c: RGB) => doc.setFillColor(c[0], c[1], c[2]);
const setText = (doc: any, c: RGB) => doc.setTextColor(c[0], c[1], c[2]);
const setDraw = (doc: any, c: RGB) => doc.setDrawColor(c[0], c[1], c[2]);

export async function generateDriverLoanStatement(
  driver: DriverRow,
  loans: LoanRow[],
): Promise<void> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);

  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 15;

  // -------- Header: logo + company block + document title
  const logo = await tryLoadLogo(LOGO.imagePath);
  if (logo) {
    doc.addImage(logo.dataUrl, logo.format, margin, margin, 16, 16);
  } else {
    setFill(doc, LOGO.bgColor);
    doc.roundedRect(margin, margin, 16, 16, 2, 2, "F");
    setText(doc, LOGO.fgColor);
    doc.setFont("helvetica", "bold").setFontSize(11);
    doc.text(LOGO.monogram, margin + 8, margin + 10.5, { align: "center" });
  }

  setText(doc, BRAND_COLORS.primary);
  doc.setFont("helvetica", "bold").setFontSize(14);
  doc.text(COMPANY.name, margin + 20, margin + 6);
  setText(doc, BRAND_COLORS.muted);
  doc.setFont("helvetica", "normal").setFontSize(9);
  doc.text(COMPANY.tagline, margin + 20, margin + 11);
  doc.text(
    [...COMPANY.address, `${COMPANY.phone}  ·  ${COMPANY.email}`].join("\n"),
    margin + 20,
    margin + 15,
  );

  setText(doc, BRAND_COLORS.primary);
  doc.setFont("helvetica", "bold").setFontSize(18);
  doc.text("Loan Statement", pageW - margin, margin + 6, { align: "right" });
  setText(doc, BRAND_COLORS.muted);
  doc.setFont("helvetica", "normal").setFontSize(9);
  doc.text(`Issued: ${formatDate(new Date())}`, pageW - margin, margin + 11, { align: "right" });
  doc.text(`Statement ref: ${driver.code}-${new Date().toISOString().slice(0, 10)}`,
    pageW - margin, margin + 15.5, { align: "right" });

  setDraw(doc, BRAND_COLORS.faint);


  // -------- Driver block
  let y = margin + 32;
  setText(doc, BRAND_COLORS.muted);
  doc.setFont("helvetica", "bold").setFontSize(9);
  doc.text("DRIVER", margin, y);
  setText(doc, BRAND_COLORS.primary);
  doc.setFont("helvetica", "bold").setFontSize(12);
  doc.text(driver.full_name, margin, y + 5);
  doc.setFont("helvetica", "normal").setFontSize(9);
  setText(doc, BRAND_COLORS.muted);
  const contact = [
    `Code: ${driver.code}`,
    driver.phone ? `Phone: ${driver.phone}` : null,
    driver.email ? `Email: ${driver.email}` : null,
    `Joined: ${formatDate(driver.join_date)}`,
  ].filter(Boolean).join("    ·    ");
  doc.text(contact, margin, y + 10);

  // -------- Summary box
  const sorted = [...loans].sort((a, b) => b.issue_date.localeCompare(a.issue_date));
  const totals = sorted.reduce(
    (acc, l) => {
      acc.lent += Number(l.amount);
      acc.repaid += Number(l.repaid);
      acc.outstanding += Math.max(0, Number(l.amount) - Number(l.repaid));
      if (l.status === "Open") acc.open += 1;
      return acc;
    },
    { lent: 0, repaid: 0, outstanding: 0, open: 0 },
  );

  y += 18;
  setFill(doc, BRAND_COLORS.faint);
  doc.roundedRect(margin, y, pageW - margin * 2, 22, 2, 2, "F");
  const cellW = (pageW - margin * 2) / 4;
  const boxes: [string, string][] = [
    ["Total lent", money(totals.lent)],
    ["Total repaid", money(totals.repaid)],
    ["Outstanding", money(totals.outstanding)],
    ["Open loans", `${totals.open} of ${sorted.length}`],
  ];
  boxes.forEach(([label, value], i) => {
    const cx = margin + cellW * i + cellW / 2;
    setText(doc, BRAND_COLORS.muted);
    doc.setFont("helvetica", "normal").setFontSize(8);
    doc.text(label.toUpperCase(), cx, y + 7, { align: "center" });
    setText(doc, BRAND_COLORS.primary);
    doc.setFont("helvetica", "bold").setFontSize(12);
    doc.text(value, cx, y + 15, { align: "center" });
  });

  // -------- Loans table
  y += 28;
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [["Loan", "Issue date", "Reason", "Amount", "Repaid", "Balance", "Status"]],
    body: sorted.map((l) => [
      l.code,
      formatDate(l.issue_date),
      l.reason ?? "—",
      money(l.amount),
      money(l.repaid),
      money(Math.max(0, Number(l.amount) - Number(l.repaid))),
      l.status,
    ]),
    foot: [[
      { content: "Totals", colSpan: 3, styles: { halign: "right", fontStyle: "bold" } },
      { content: money(totals.lent), styles: { fontStyle: "bold" } },
      { content: money(totals.repaid), styles: { fontStyle: "bold" } },
      { content: money(totals.outstanding), styles: { fontStyle: "bold" } },
      { content: "", styles: {} },
    ]],
    styles: { fontSize: 9, cellPadding: 2.2, lineColor: [...BRAND_COLORS.faint] as [number, number, number] },
    headStyles: { fillColor: [...BRAND_COLORS.primary] as [number, number, number], textColor: 255, fontStyle: "bold" },
    footStyles: { fillColor: [...BRAND_COLORS.faint] as [number, number, number], textColor: [...BRAND_COLORS.primary] as [number, number, number] },
    alternateRowStyles: { fillColor: [249, 250, 251] },
    columnStyles: {
      3: { halign: "right" },
      4: { halign: "right" },
      5: { halign: "right" },
    },
    theme: "grid",
  });

  drawFooterSections(doc, driver, margin, pageW);
  paginate(doc, margin, pageW);

  doc.save(filenameFor(driver));
}

function drawFooterSections(doc: any, driver: DriverRow, margin: number, pageW: number): void {
  const pageH = doc.internal.pageSize.getHeight();
  const last = (doc as any).lastAutoTable;
  let y = (last?.finalY ?? margin + 60) + 10;

  // If the bank/signature block wouldn't fit, push it to a fresh page so it
  // never gets split awkwardly across pages.
  const needed = 70;
  if (y + needed > pageH - margin) {
    doc.addPage();
    y = margin;
  }

  // -------- Bank details
  setText(doc, BRAND_COLORS.muted);
  doc.setFont("helvetica", "bold").setFontSize(9);
  doc.text("REPAYMENT DETAILS", margin, y);
  setText(doc, BRAND_COLORS.primary);
  doc.setFont("helvetica", "normal").setFontSize(10);
  const lines = [
    `Bank:            ${BANK_DETAILS.bankName}`,
    `Account name:    ${BANK_DETAILS.accountHolder}`,
    `Account number:  ${BANK_DETAILS.accountNumber}`,
    `Branch code:     ${BANK_DETAILS.branchCode}`,
    `Account type:    ${BANK_DETAILS.accountType}`,
  ];
  lines.forEach((line, i) => doc.text(line, margin, y + 6 + i * 5));
  setText(doc, BRAND_COLORS.muted);
  doc.setFont("helvetica", "italic").setFontSize(9);
  doc.text(BANK_DETAILS.referenceHint, margin, y + 6 + lines.length * 5 + 2);

  // -------- Signature lines
  const sigY = y + 45;
  const colW = (pageW - margin * 2 - 10) / 2;
  setDraw(doc, BRAND_COLORS.primary);
  doc.setLineWidth(0.4);
  doc.line(margin, sigY, margin + colW, sigY);
  doc.line(margin + colW + 10, sigY, pageW - margin, sigY);

  setText(doc, BRAND_COLORS.muted);
  doc.setFont("helvetica", "normal").setFontSize(9);
  doc.text("Driver signature", margin, sigY + 5);
  doc.text(`Name: ${driver.full_name}`, margin, sigY + 10);
  doc.text("Date: _____________________", margin, sigY + 15);

  doc.text(`Authorised by (${COMPANY.name})`, margin + colW + 10, sigY + 5);
  doc.text("Name: _____________________", margin + colW + 10, sigY + 10);
  doc.text("Date: _____________________", margin + colW + 10, sigY + 15);
}

function paginate(doc: any, margin: number, pageW: number): void {
  const pageH = doc.internal.pageSize.getHeight();
  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    setText(doc, BRAND_COLORS.muted);
    doc.setFont("helvetica", "normal").setFontSize(8);
    doc.text(
      `${COMPANY.name}  ·  ${COMPANY.website}  ·  ${COMPANY.email}`,
      margin,
      pageH - 8,
    );
    doc.text(`Page ${i} of ${total}`, pageW - margin, pageH - 8, { align: "right" });
    doc.text(
      "This statement is issued for informational purposes and reflects data on record at the time of generation.",
      pageW / 2,
      pageH - 4,
      { align: "center" },
    );
  }
}

// Fetches the logo file from the Vite `public/` folder once and caches the
// result for the session. Rejects anything that isn't a real PNG/JPEG/WEBP
// — in SPA mode a missing /logo.png falls through to index.html, so without
// this MIME check jsPDF would blow up with "wrong PNG signature". Returns
// null on miss so the caller falls back to the monogram mark.
type LoadedLogo = { dataUrl: string; format: "PNG" | "JPEG" | "WEBP" };
const MIME_TO_FORMAT: Record<string, LoadedLogo["format"]> = {
  "image/png": "PNG",
  "image/jpeg": "JPEG",
  "image/jpg": "JPEG",
  "image/webp": "WEBP",
};
let logoCache: LoadedLogo | null | undefined;
async function tryLoadLogo(path: string): Promise<LoadedLogo | null> {
  if (logoCache !== undefined) return logoCache;
  try {
    const res = await fetch(path);
    const [rawMime = ""] = (res.headers.get("content-type") ?? "").split(";");
    const format = MIME_TO_FORMAT[rawMime.trim().toLowerCase()];
    if (!res.ok || !format) {
      logoCache = null;
      return null;
    }
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
    logoCache = { dataUrl, format };
    return logoCache;
  } catch {
    logoCache = null;
    return null;
  }
}

function filenameFor(driver: DriverRow): string {
  const slug = driver.full_name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
  const today = new Date().toISOString().slice(0, 10);
  return `loan-statement-${slug || driver.code.toLowerCase()}-${today}.pdf`;
}
