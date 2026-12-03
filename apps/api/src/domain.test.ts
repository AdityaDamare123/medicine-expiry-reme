import assert from "node:assert/strict";
import test from "node:test";
import { eligibleBatches, expiryDateForPrintedMonth, taxInclusiveAmounts } from "./domain.js";

test("FEFO excludes expired and blocked batches", () => {
  const now = new Date("2026-03-01T00:00:00Z");
  const batches = [
    { id: "late", quantity: 3, expiryDate: new Date("2027-01-31"), status: "ACTIVE" as const },
    { id: "expired", quantity: 9, expiryDate: new Date("2026-02-28"), status: "ACTIVE" as const },
    { id: "blocked", quantity: 4, expiryDate: new Date("2026-04-30"), status: "BLOCKED" as const },
    { id: "early", quantity: 2, expiryDate: new Date("2026-04-30"), status: "ACTIVE" as const }
  ];
  assert.deepEqual(eligibleBatches(batches, now).map((batch) => batch.id), ["early", "late"]);
});

test("printed expiry months remain valid through their final day", () => {
  assert.equal(expiryDateForPrintedMonth("2028-02").toISOString(), "2028-02-29T23:59:59.999Z");
  assert.throws(() => expiryDateForPrintedMonth("2028-13"));
});

test("GST is extracted from tax-inclusive prices", () => {
  assert.deepEqual(taxInclusiveAmounts(10500, 5), { netPaise: 10000, taxPaise: 500 });
});
