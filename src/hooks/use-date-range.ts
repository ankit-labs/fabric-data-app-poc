import { createContext, useContext, useMemo, type ReactNode } from "react";

export type DatePreset = "1M" | "3M" | "6M" | "YTD" | "1Y" | "ALL";

export interface DateRange {
  preset: DatePreset;
  from: Date | null;
  to: Date | null;
}

interface DateRangeContextValue {
  range: DateRange;
  setPreset: (preset: DatePreset) => void;
}

export const DateRangeContext = createContext<DateRangeContextValue | null>(null);

export function useDateRange(): DateRangeContextValue {
  const ctx = useContext(DateRangeContext);
  if (!ctx) throw new Error("useDateRange must be used within DateRangeProvider");
  return ctx;
}

export function getDateRange(preset: DatePreset): { from: Date | null; to: Date | null } {
  const now = new Date();
  const to = now;

  switch (preset) {
    case "1M": {
      const from = new Date(now.getFullYear(), now.getMonth() - 1, now.getDate());
      return { from, to };
    }
    case "3M": {
      const from = new Date(now.getFullYear(), now.getMonth() - 3, now.getDate());
      return { from, to };
    }
    case "6M": {
      const from = new Date(now.getFullYear(), now.getMonth() - 6, now.getDate());
      return { from, to };
    }
    case "YTD": {
      const from = new Date(now.getFullYear(), 0, 1);
      return { from, to };
    }
    case "1Y": {
      const from = new Date(now.getFullYear() - 1, now.getMonth(), now.getDate());
      return { from, to };
    }
    case "ALL":
    default:
      return { from: null, to: null };
  }
}

export function daxFormatDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}
