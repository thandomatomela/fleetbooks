const zarFormatter = new Intl.NumberFormat("en-ZA", {
  style: "currency",
  currency: "ZAR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const kmFormatter = new Intl.NumberFormat("en-ZA");

export function money(value: number | null | undefined): string {
  return zarFormatter.format(value ?? 0);
}

export function km(value: number | null | undefined): string {
  return `${kmFormatter.format(value ?? 0)} km`;
}

export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-ZA", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  });
}
