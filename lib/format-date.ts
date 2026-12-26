/**
 * Deterministic, cross-page date and timestamp formatting helpers.
 *
 * Uses explicit month names in UTC by default for date-only fields (preventing
 * hydration mismatches and off-by-one-day timezone shifts on ISO midnight dates),
 * while respecting optional user preferences stored in cookies/localStorage
 * (`vb_date_format`: "MMM D, YYYY" | "DD MMM YYYY" | "YYYY-MM-DD").
 */

export type DateFormatPreference = "MMM D, YYYY" | "DD MMM YYYY" | "YYYY-MM-DD";

const MONTHS_SHORT = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export function readDateFormatPreference(): DateFormatPreference {
  if (typeof document !== "undefined") {
    const match = document.cookie.match(/(?:^|;\s*)vb_date_format=([^;]+)/);
    if (match?.[1]) {
      const decoded = decodeURIComponent(match[1]);
      if (
        decoded === "MMM D, YYYY" ||
        decoded === "DD MMM YYYY" ||
        decoded === "YYYY-MM-DD"
      ) {
        return decoded;
      }
    }
  }
  return "MMM D, YYYY";
}

export function formatAppDate(
  value: Date | string | number | null | undefined,
  opts?: { format?: DateFormatPreference; includeYear?: boolean }
): string {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";

  const fmt = opts?.format ?? "MMM D, YYYY";
  const includeYear = opts?.includeYear ?? true;
  const year = d.getUTCFullYear();
  const monthIdx = d.getUTCMonth();
  const day = d.getUTCDate();
  const monthName = MONTHS_SHORT[monthIdx] ?? "Jan";

  if (fmt === "YYYY-MM-DD") {
    const mm = String(monthIdx + 1).padStart(2, "0");
    const dd = String(day).padStart(2, "0");
    return includeYear ? `${year}-${mm}-${dd}` : `${mm}-${dd}`;
  }

  if (fmt === "DD MMM YYYY") {
    return includeYear ? `${day} ${monthName} ${year}` : `${day} ${monthName}`;
  }

  return includeYear ? `${monthName} ${day}, ${year}` : `${monthName} ${day}`;
}

export function formatAppDateTime(
  value: Date | string | number | null | undefined
): string {
  if (!value) return "";
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return "";

  const datePart = formatAppDate(d);
  const hours = d.getUTCHours();
  const minutes = String(d.getUTCMinutes()).padStart(2, "0");
  const period = hours >= 12 ? "PM" : "AM";
  const hour12 = hours % 12 === 0 ? 12 : hours % 12;
  return `${datePart} · ${hour12}:${minutes} ${period} UTC`;
}
