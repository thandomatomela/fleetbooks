// Payslip PDF. Mirrors the layout of the driver loan statement so printed
// company docs feel consistent. `jspdf` and `jspdf-autotable` are dynamic-
// imported so they only ship in the main bundle when the user actually
// requests a download.

import { formatDate, money } from "@/lib/format";
import { BRAND_COLORS, COMPANY, LOGO } from "@/lib/branding";
import { TAX_YEAR } from "@/lib/sa-tax";
import type { EmployeeRow, PayslipRow } from "@/types/database";

type RGB = readonly [number, number, number];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const setFill = (doc: any, c: RGB) => doc.setFillColor(c[0], c[1], c[2]);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const setText = (doc: any, c: RGB) => doc.setTextColor(c[0], c[1], c[2]);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const setDraw = (doc: any, c: RGB) => doc.setDrawColor(c[0], c[1], c[2]);

export function payslipFilename(payslip: PayslipRow, employee: EmployeeRow): string {
  const slug = employee.full_name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
  const base = slug || employee.code.toLowerCase();
  return `payslip-${base}-${payslip.pay_date}-${payslip.code.toLowerCase()}.pdf`;
}

export async function generatePayslipPdf(payslip: PayslipRow, employee: EmployeeRow): Promise<void> {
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
  doc.text("Payslip", pageW - margin, margin + 6, { align: "right" });
  setText(doc, BRAND_COLORS.muted);
  doc.setFont("helvetica", "normal").setFontSize(9);
  doc.text(`Issued: ${formatDate(new Date())}`, pageW - margin, margin + 11, { align: "right" });
  doc.text(`Ref: ${payslip.code}`, pageW - margin, margin + 15.5, { align: "right" });

  // -------- Employee block
  let y = margin + 32;
  setText(doc, BRAND_COLORS.muted);
  doc.setFont("helvetica", "bold").setFontSize(9);
  doc.text("EMPLOYEE", margin, y);
  setText(doc, BRAND_COLORS.primary);
  doc.setFont("helvetica", "bold").setFontSize(12);
  doc.text(employee.full_name, margin, y + 5);
  setText(doc, BRAND_COLORS.muted);
  doc.setFont("helvetica", "normal").setFontSize(9);
  const emp = [
    `Code: ${employee.code}`,
    employee.id_number ? `ID: ${employee.id_number}` : null,
    `Role: ${employee.role}`,
    `Frequency: ${employee.pay_frequency}`,
  ].filter(Boolean).join("    ·    ");
  doc.text(emp, margin, y + 10);
  const bank = [
    employee.bank_name ? `Bank: ${employee.bank_name}` : null,
    employee.bank_account_number ? `Acc: ${employee.bank_account_number}` : null,
    employee.bank_branch_code ? `Branch: ${employee.bank_branch_code}` : null,
  ].filter(Boolean).join("    ·    ");
  if (bank) doc.text(bank, margin, y + 15);

  // -------- Period box
  y += bank ? 22 : 18;
  setFill(doc, BRAND_COLORS.faint);
  doc.roundedRect(margin, y, pageW - margin * 2, 18, 2, 2, "F");
  const cellW = (pageW - margin * 2) / 3;
  const periodBoxes: [string, string][] = [
    ["Period start", formatDate(payslip.period_start)],
    ["Period end",   formatDate(payslip.period_end)],
    ["Pay date",     formatDate(payslip.pay_date)],
  ];
  periodBoxes.forEach(([label, value], i) => {
    const cx = margin + cellW * i + cellW / 2;
    setText(doc, BRAND_COLORS.muted);
    doc.setFont("helvetica", "normal").setFontSize(8);
    doc.text(label.toUpperCase(), cx, y + 6, { align: "center" });
    setText(doc, BRAND_COLORS.primary);
    doc.setFont("helvetica", "bold").setFontSize(11);
    doc.text(value, cx, y + 13, { align: "center" });
  });
  y += 24;

  // -------- Earnings table
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [["Earnings", "Amount"]],
    body: payslip.earnings.map((l) => [l.label, money(l.amount)]),
    foot: [[
      { content: "Gross", styles: { halign: "right", fontStyle: "bold" } },
      { content: money(Number(payslip.gross)), styles: { halign: "right", fontStyle: "bold" } },
    ]],
    styles: { fontSize: 9, cellPadding: 2.2, lineColor: [...BRAND_COLORS.faint] as [number, number, number] },
    headStyles: { fillColor: [...BRAND_COLORS.primary] as [number, number, number], textColor: 255, fontStyle: "bold" },
    footStyles: { fillColor: [...BRAND_COLORS.faint] as [number, number, number], textColor: [...BRAND_COLORS.primary] as [number, number, number] },
    columnStyles: { 1: { halign: "right" } },
    theme: "grid",
  });

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  y = ((doc as any).lastAutoTable?.finalY ?? y) + 6;

  // -------- Deductions table (always rendered so the reader sees "none")
  const deductionRows = payslip.deductions.length > 0
    ? payslip.deductions.map((l) => [
        l.auto ? `${l.label} (auto)` : l.label,
        money(l.amount),
      ])
    : [["—", money(0)]];

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    head: [["Deductions", "Amount"]],
    body: deductionRows,
    foot: [[
      { content: "Total deductions", styles: { halign: "right", fontStyle: "bold" } },
      { content: money(Number(payslip.total_deductions)), styles: { halign: "right", fontStyle: "bold" } },
    ]],
    styles: { fontSize: 9, cellPadding: 2.2, lineColor: [...BRAND_COLORS.faint] as [number, number, number] },
    headStyles: { fillColor: [...BRAND_COLORS.primary] as [number, number, number], textColor: 255, fontStyle: "bold" },
    footStyles: { fillColor: [...BRAND_COLORS.faint] as [number, number, number], textColor: [...BRAND_COLORS.primary] as [number, number, number] },
    columnStyles: { 1: { halign: "right" } },
    theme: "grid",
  });

  drawFooterSections(doc, payslip, employee, margin, pageW);
  paginate(doc, margin, pageW);

  doc.save(payslipFilename(payslip, employee));
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function drawFooterSections(doc: any, payslip: PayslipRow, employee: EmployeeRow, margin: number, pageW: number): void {
  const pageH = doc.internal.pageSize.getHeight();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const last = (doc as any).lastAutoTable;
  let y = (last?.finalY ?? margin + 60) + 8;

  // Push the summary + signatures to a fresh page if they wouldn't fit.
  const needed = 62;
  if (y + needed > pageH - margin) {
    doc.addPage();
    y = margin;
  }

  // -------- Net pay banner
  setFill(doc, BRAND_COLORS.primary);
  doc.roundedRect(margin, y, pageW - margin * 2, 18, 2, 2, "F");
  setText(doc, [255, 255, 255]);
  doc.setFont("helvetica", "normal").setFontSize(9);
  doc.text("NET PAY", margin + 6, y + 8);
  doc.setFont("helvetica", "bold").setFontSize(16);
  doc.text(money(Number(payslip.net)), pageW - margin - 6, y + 12, { align: "right" });

  y += 24;

  // -------- Tax note + payslip notes
  setText(doc, BRAND_COLORS.muted);
  doc.setFont("helvetica", "italic").setFontSize(8);
  const flags: string[] = [];
  if (payslip.apply_paye) flags.push(`PAYE calculated per SARS ${TAX_YEAR} brackets & rebates`);
  if (payslip.apply_uif)  flags.push("UIF at 1% capped at R177.12/month");
  if (flags.length > 0) {
    doc.text(flags.join(".   "), margin, y);
    y += 5;
  }
  if (payslip.notes) {
    doc.setFont("helvetica", "normal").setFontSize(9);
    setText(doc, BRAND_COLORS.primary);
    doc.text("Notes", margin, y + 2);
    setText(doc, BRAND_COLORS.muted);
    doc.setFont("helvetica", "normal").setFontSize(9);
    const wrapped = doc.splitTextToSize(payslip.notes, pageW - margin * 2) as string[];
    wrapped.forEach((line: string, i: number) => doc.text(line, margin, y + 7 + i * 4.5));
    y += 7 + wrapped.length * 4.5;
  }

  // -------- Signature lines
  const sigY = Math.min(y + 14, pageH - margin - 22);
  const colW = (pageW - margin * 2 - 10) / 2;
  setDraw(doc, BRAND_COLORS.primary);
  doc.setLineWidth(0.4);
  doc.line(margin, sigY, margin + colW, sigY);
  doc.line(margin + colW + 10, sigY, pageW - margin, sigY);

  setText(doc, BRAND_COLORS.muted);
  doc.setFont("helvetica", "normal").setFontSize(9);
  doc.text("Employee signature", margin, sigY + 5);
  doc.text(`Name: ${employee.full_name}`, margin, sigY + 10);
  doc.text("Date: _____________________", margin, sigY + 15);

  doc.text(`Authorised by (${COMPANY.name})`, margin + colW + 10, sigY + 5);
  doc.text("Name: _____________________", margin + colW + 10, sigY + 10);
  doc.text("Date: _____________________", margin + colW + 10, sigY + 15);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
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
      "Confidential — this payslip is issued by the employer and reflects the pay run detailed above.",
      pageW / 2,
      pageH - 4,
      { align: "center" },
    );
  }
}

// Same logo loader as the loan statement; a separate cache here keeps the two
// PDF modules independently importable without either needing the other.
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

