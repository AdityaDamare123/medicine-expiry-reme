import type { BatchStatus } from "@prisma/client";
import { HttpError } from "./errors.js";

export interface BatchCandidate {
  id: string;
  quantity: number;
  expiryDate: Date;
  status: BatchStatus;
}

export function eligibleBatches<T extends BatchCandidate>(batches: T[], now = new Date()): T[] {
  return batches
    .filter((batch) => batch.quantity > 0 && batch.status === "ACTIVE" && batch.expiryDate >= now)
    .sort((a, b) => a.expiryDate.getTime() - b.expiryDate.getTime());
}

export function expiryDateForPrintedMonth(value: string): Date {
  const match = /^(\d{4})-(\d{2})$/.exec(value);
  if (!match) throw new HttpError("Expiry must be a printed month in YYYY-MM format.");
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) throw new HttpError("Expiry month is invalid.");
  return new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));
}

export function taxInclusiveAmounts(grossPaise: number, gstRate: number) {
  const taxPaise = Math.round(grossPaise * gstRate / (100 + gstRate));
  return { netPaise: grossPaise - taxPaise, taxPaise };
}
