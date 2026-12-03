import { Router } from "express";
import { z } from "zod";
import { prisma } from "../index.js";
import { allowRoles, authenticate, type AuthRequest } from "../auth.js";
import { eligibleBatches, taxInclusiveAmounts } from "../domain.js";
import { HttpError } from "../errors.js";

export const salesRouter = Router();
salesRouter.use(authenticate);

salesRouter.post("/sales", allowRoles("OWNER", "PHARMACIST", "BILLING"), async (req: AuthRequest, res, next) => {
  try {
    const body = z.object({
      idempotencyKey: z.string().uuid(),
      customerName: z.string().optional(), customerPhone: z.string().optional(),
      paymentMethod: z.enum(["CASH", "UPI", "CARD", "OTHER"]),
      paid: z.number().min(0),
      discount: z.number().min(0).default(0),
      prescriptionReference: z.string().optional(),
      prescriptionVerified: z.boolean().default(false),
      items: z.array(z.object({ medicineId: z.string(), quantity: z.number().int().positive() })).min(1)
    }).parse(req.body);
    if (body.discount > 0 && !["OWNER", "PHARMACIST"].includes(req.user!.role)) return res.status(403).json({ error: "Only an owner or pharmacist can authorize a discount." });
    const previous = await prisma.sale.findUnique({ where: { idempotencyKey: body.idempotencyKey }, include: { items: { include: { medicine: true, batch: true } } } });
    if (previous) return res.json(previous);
    const invoiceNumber = `MS-${new Date().toISOString().slice(0, 10).replaceAll("-", "")}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const sale = await prisma.$transaction(async (tx) => {
      const allocations: Array<{ medicineId: string; batchId: string; quantity: number; unitPrice: number; unitCost: number; gstRate: number; discount: number; tax: number }> = [];
      let subtotal = 0;
      let totalDiscount = 0;
      let totalTax = 0;
      for (const line of body.items) {
        const medicine = await tx.medicine.findFirst({ where: { id: line.medicineId, branchId: req.user!.branchId, archivedAt: null } });
        if (!medicine) throw new HttpError("A selected medicine is unavailable.", 404);
        if (medicine.prescription !== "OTC" && (!body.prescriptionReference || !body.prescriptionVerified)) throw new HttpError(`Prescription verification is required for ${medicine.name}.`, 403);
        if (medicine.prescription === "X" && !["OWNER", "PHARMACIST"].includes(req.user!.role)) throw new HttpError("Schedule X medicines require an authorized pharmacist.", 403);
        const stockBatches = await tx.batch.findMany({ where: { branchId: req.user!.branchId, medicineId: medicine.id }, orderBy: { expiryDate: "asc" } });
        const batches = eligibleBatches(stockBatches);
        const available = batches.reduce((sum, batch) => sum + batch.quantity, 0);
        if (available < line.quantity) throw new HttpError(`Insufficient eligible stock for ${medicine.name} (available: ${available}).`, 409);
        let remaining = line.quantity;
        for (const batch of batches) {
          if (remaining === 0) break;
          const quantity = Math.min(remaining, batch.quantity);
          const lineGross = batch.mrpPaise * quantity;
          allocations.push({ medicineId: medicine.id, batchId: batch.id, quantity, unitPrice: batch.mrpPaise,
            unitCost: batch.purchaseCostPaise, gstRate: medicine.gstRate, discount: 0, tax: 0 });
          subtotal += lineGross;
          remaining -= quantity;
        }
      }
      totalDiscount = Math.min(Math.round(body.discount * 100), subtotal);
      let discountRemainder = totalDiscount;
      for (const [index, allocation] of allocations.entries()) {
        const gross = allocation.unitPrice * allocation.quantity;
        const discount = index === allocations.length - 1 || subtotal === 0
          ? discountRemainder
          : Math.min(Math.round(totalDiscount * gross / subtotal), discountRemainder);
        allocation.discount = discount;
        allocation.tax = taxInclusiveAmounts(gross - discount, allocation.gstRate).taxPaise;
        discountRemainder -= discount;
        totalTax += allocation.tax;
      }
      const total = subtotal - totalDiscount;
      if (body.paid > total) throw new HttpError("Payment cannot exceed the invoice total.");
      const created = await tx.sale.create({
        data: {
          idempotencyKey: body.idempotencyKey, invoiceNumber, branchId: req.user!.branchId, userId: req.user!.id,
          customerName: body.customerName, customerPhone: body.customerPhone, subtotalPaise: subtotal,
          discountPaise: totalDiscount, taxPaise: totalTax, totalPaise: total, paidPaise: Math.round(body.paid * 100),
          paymentMethod: body.paymentMethod,
          items: { create: allocations.map((item) => ({ medicineId: item.medicineId, batchId: item.batchId, quantity: item.quantity,
            unitPricePaise: item.unitPrice, unitCostPaise: item.unitCost, discountPaise: item.discount, taxPaise: item.tax })) }
        }, include: { items: { include: { medicine: true, batch: true } } }
      });
      for (const allocation of allocations) {
        const changed = await tx.batch.updateMany({
          where: { id: allocation.batchId, branchId: req.user!.branchId, status: "ACTIVE", expiryDate: { gte: new Date() }, quantity: { gte: allocation.quantity } },
          data: { quantity: { decrement: allocation.quantity } }
        });
        if (changed.count !== 1) throw new HttpError("Stock changed during checkout. Please review the cart and try again.", 409);
        await tx.stockMovement.create({ data: { branchId: req.user!.branchId, medicineId: allocation.medicineId, batchId: allocation.batchId,
          userId: req.user!.id, type: "SALE", quantity: -allocation.quantity, reason: invoiceNumber } });
      }
      await tx.auditLog.create({ data: { userId: req.user!.id, action: "CREATE_SALE", entity: "Sale", entityId: created.id,
        details: `Invoice ${invoiceNumber}; total ${total} paise` } });
      if (body.prescriptionReference) await tx.auditLog.create({ data: { userId: req.user!.id, action: "PRESCRIPTION_SALE", entity: "Sale", entityId: created.id,
        details: `Prescription reference recorded: ${body.prescriptionReference}; verified=${body.prescriptionVerified}` } });
      return created;
    }, { isolationLevel: "Serializable" });
    res.status(201).json(sale);
  } catch (error) { next(error); }
});

salesRouter.get("/sales", async (req: AuthRequest, res, next) => {
  try {
    const sales = await prisma.sale.findMany({ where: { branchId: req.user!.branchId },
      include: { items: { include: { medicine: { select: { name: true } }, batch: { select: { batchNumber: true } } } } },
      orderBy: { createdAt: "desc" }, take: 100 });
    res.json(sales);
  } catch (error) { next(error); }
});
