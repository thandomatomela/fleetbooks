// Year-end payroll summary PDF. Branded letterhead + per-employee totals
// table + grand totals. `jspdf` and `jspdf-autotable` are dynamic-imported
// to keep the download path out of the main bundle.

import { formatDate, money } from "@/lib/format";
import { BRAND_COLORS, COMPANY, LOGO } from "@/lib/branding";

import type { SaTaxYearRange, YearEndRow } from "./year-end";

type RGB = readonly [number, number, number];
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const setFill = (doc: any, c: RGB) => doc.setFillColor(c[0], c[1], c[2]);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const setText = (doc: any, c: RGB) => doc.setTextColor(c[0], c[1], c[2]);

export function yearEndFilename(range: SaTaxYearRange): string {
  return `payroll-year-end-${range.label.replace("/", "-")}.pdf`;
}

function sumRows(rows: YearEndRow[]): Pick<YearEndRow, "gross" | "paye" | "uif" | "other_deductions" | "total_deductions" | "net" | "payslip_count"> {
  return rows.reduce(
    (acc, r) => ({
      payslip_count:     acc.payslip_count     + r.payslip_count,
      gross:             acc.gross             + r.gross,
      paye:              acc.paye              + r.paye,
      uif:               acc.uif               + r.uif,
      other_deductions:  acc.other_deductions  + r.other_deductions,
      total_deductions:  acc.total_deductions  + r.total_deductions,
      net:               acc.net               + r.net,
    }),
    { payslip_count: 0, gross: 0, paye: 0, uif: 0, other_deductions: 0, total_deductions: 0, net: 0 },
  );
}

export async function generateYearEndPdf(rows: YearEndRow[], range: SaTaxYearRange): Promise<void> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);

  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "landscape" });
  const pageW = doc.internal.pageSize.getWidth();
  const margin = 15;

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
  doc.text("Year-End Payroll Summary", pageW - margin, margin + 6, { align: "right" });
  setText(doc, BRAND_COLORS.muted);
  doc.setFont("helvetica", "normal").setFontSize(9);
  doc.text(`Tax year: ${range.label}`, pageW - margin, margin + 11, { align: "right" });
  doc.text(`${formatDate(range.start)}  —  ${formatDate(range.end)}`, pageW - margin, margin + 15.5, { align: "right" });
  doc.text(`Issued: ${formatDate(new Date())}`, pageW - margin, margin + 20, { align: "right" });

  const totals = sumRows(rows);
  const body = rows.map((r) => [
    r.employee_code,
    r.employee_name,
    r.id_number ?? "—",
    r.role,
    String(r.payslip_count),
    money(r.gross),
    money(r.paye),
    money(r.uif),
    money(r.other_deductions),
    money(r.total_deductions),
    money(r.net),
  ]);

  autoTable(doc, {
    startY: margin + 32,
    margin: { left: margin, right: margin },
    head: [["Code", "Employee", "ID number", "Role", "# Slips", "Gross", "PAYE", "UIF", "Other", "Deductions", "Net"]],
    body: body.length > 0 ? body : [["—", "No payslips in this tax year", "—", "—", "0", money(0), money(0), money(0), money(0), money(0), money(0)]],
    foot: [[
      { content: "Totals", colSpan: 4, styles: { halign: "right", fontStyle: "bold" } },
      { content: String(totals.payslip_count), styles: { halign: "right", fontStyle: "bold" } },
      { content: money(totals.gross),            styles: { halign: "right", fontStyle: "bold" } },
      { content: money(totals.paye),             styles: { halign: "right", fontStyle: "bold" } },
      { content: money(totals.uif),              styles: { halign: "right", fontStyle: "bold" } },
      { content: money(totals.other_deductions), styles: { halign: "right", fontStyle: "bold" } },
      { content: money(totals.total_deductions), styles: { halign: "right", fontStyle: "bold" } },
      { content: money(totals.net),              styles: { halign: "right", fontStyle: "bold" } },
    ]],
    styles: { fontSize: 8.5, cellPadding: 2, lineColor: [...BRAND_COLORS.faint] as [number, number, number] },
    headStyles: { fillColor: [...BRAND_COLORS.primary] as [number, number, number], textColor: 255, fontStyle: "bold" },
    footStyles: { fillColor: [...BRAND_COLORS.faint] as [number, number, number], textColor: [...BRAND_COLORS.primary] as [number, number, number] },
    columnStyles: { 4: { halign: "right" }, 5: { halign: "right" }, 6: { halign: "right" }, 7: { halign: "right" }, 8: { halign: "right" }, 9: { halign: "right" }, 10: { halign: "right" } },
    theme: "grid",
  });

  const pageH = doc.internal.pageSize.getHeight();
  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    setText(doc, BRAND_COLORS.muted);
    doc.setFont("helvetica", "italic").setFontSize(8);
    doc.text(
      "For internal and SARS reconciliation use. Not a substitute for an IRP5 certificate.",
      margin,
      pageH - 10,
    );
    doc.setFont("helvetica", "normal").setFontSize(8);
    doc.text(`${COMPANY.name}  ·  ${COMPANY.website}  ·  ${COMPANY.email}`, margin, pageH - 6);
    doc.text(`Page ${i} of ${total}`, pageW - margin, pageH - 6, { align: "right" });
  }

  doc.save(yearEndFilename(range));
}

type LoadedLogo = { dataUrl: string; format: "PNG" | "JPEG" | "WEBP" };
const MIME_TO_FORMAT: Record<string, LoadedLogo["format"]> = {
  "image/png": "PNG", "image/jpeg": "JPEG", "image/jpg": "JPEG", "image/webp": "WEBP",
};
let logoCache: LoadedLogo | null | undefined;
async function tryLoadLogo(path: string): Promise<LoadedLogo | null> {
  if (logoCache !== undefined) return logoCache;
  try {
    const res = await fetch(path);
    const [rawMime = ""] = (res.headers.get("content-type") ?? "").split(";");
    const format = MIME_TO_FORMAT[rawMime.trim().toLowerCase()];
    if (!res.ok || !format) { logoCache = null; return null; }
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
