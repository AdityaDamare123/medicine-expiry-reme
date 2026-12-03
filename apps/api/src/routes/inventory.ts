import { Router } from "express";
import { z } from "zod";
import { prisma } from "../index.js";
import { allowRoles, authenticate, type AuthRequest } from "../auth.js";
import { expiryDateForPrintedMonth } from "../domain.js";
import { HttpError } from "../errors.js";

export const inventoryRouter = Router();
const medicineInput = z.object({
  name: z.string().trim().min(1), genericName: z.string().optional(), brand: z.string().optional(),
  composition: z.string().optional(), category: z.string().optional(), manufacturer: z.string().optional(),
  medicineType: z.string().optional(), strength: z.string().optional(), unit: z.string().default("strip"),
  packSize: z.string().optional(), barcode: z.string().optional(), hsnCode: z.string().optional(),
  gstRate: z.number().min(0).max(100).default(0), mrp: z.number().min(0), reorderLevel: z.number().int().min(0).default(0),
  minStock: z.number().int().min(0).default(0), maxStock: z.number().int().min(0).default(0),
  prescription: z.string().default("OTC"), storage: z.string().optional(), description: z.string().optional()
});

inventoryRouter.use(authenticate);
inventoryRouter.get("/medicines", async (req: AuthRequest, res, next) => {
  try {
    const q = String(req.query.q ?? "");
    const medicines = await prisma.medicine.findMany({
      where: { branchId: req.user!.branchId, archivedAt: null, ...(q ? { OR: [{ name: { contains: q } }, { barcode: { contains: q } }, { genericName: { contains: q } }] } : {}) },
      include: { batches: { where: { status: "ACTIVE" }, select: { quantity: true, expiryDate: true, purchaseCostPaise: true } } },
      orderBy: { name: "asc" }
    });
    res.json(medicines.map((m) => ({
      ...m, mrp: m.mrpPaise / 100,
      stock: m.batches.reduce((n, b) => n + (b.expiryDate >= new Date() ? b.quantity : 0), 0),
      stockValuePaise: m.batches.reduce((n, b) => n + (b.expiryDate >= new Date() ? b.quantity * b.purchaseCostPaise : 0), 0)
    })));
  } catch (error) { next(error); }
});
inventoryRouter.post("/medicines", allowRoles("OWNER", "PHARMACIST", "INVENTORY"), async (req: AuthRequest, res, next) => {
  try {
    const input = medicineInput.parse(req.body);
    const { mrp, ...medicineData } = input;
    const medicine = await prisma.medicine.create({ data: {
      ...medicineData, branchId: req.user!.branchId, mrpPaise: Math.round(mrp * 100)
    } });
    await prisma.auditLog.create({ data: { userId: req.user!.id, action: "CREATE", entity: "Medicine", entityId: medicine.id, details: `Created ${medicine.name}` } });
    res.status(201).json(medicine);
  } catch (error) { next(error); }
});
inventoryRouter.patch("/medicines/:id/archive", allowRoles("OWNER", "PHARMACIST", "INVENTORY"), async (req: AuthRequest, res, next) => {
  try {
    const medicine = await prisma.medicine.findFirst({ where: { id: String(req.params.id), branchId: req.user!.branchId, archivedAt: null } });
    if (!medicine) return res.status(404).json({ error: "Medicine not found." });
    const batches = await prisma.batch.findMany({ where: { medicineId: medicine.id } });
    if (batches.some((batch) => batch.quantity > 0)) return res.status(409).json({ error: "Medicine has stock; adjust or return stock before archiving." });
    await prisma.medicine.update({ where: { id: medicine.id }, data: { archivedAt: new Date() } });
    res.status(204).end();
  } catch (error) { next(error); }
});
inventoryRouter.post("/stock/receive", allowRoles("OWNER", "PHARMACIST", "INVENTORY"), async (req: AuthRequest, res, next) => {
  try {
    const input = z.object({
      medicineId: z.string(), supplierId: z.string().optional(), batchNumber: z.string().trim().min(1),
      expiryMonth: z.string(), manufactureDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(), quantity: z.number().int().positive(),
      freeQuantity: z.number().int().min(0).default(0), purchaseCost: z.number().min(0), mrp: z.number().min(0),
      reason: z.string().trim().min(1).default("Purchase stock receipt"), invoiceNumber: z.string().trim().min(1).optional()
    }).parse(req.body);
    const expiryDate = expiryDateForPrintedMonth(input.expiryMonth);
    if (expiryDate < new Date()) return res.status(400).json({ error: "Cannot receive an already expired batch." });
    if (input.manufactureDate && new Date(input.manufactureDate) > expiryDate) return res.status(400).json({ error: "Manufacturing date cannot be after expiry." });
    const result = await prisma.$transaction(async (tx) => {
      const medicine = await tx.medicine.findFirst({ where: { id: input.medicineId, branchId: req.user!.branchId, archivedAt: null } });
      if (!medicine) throw new HttpError("Medicine not found in this branch.", 404);
      const batch = await tx.batch.upsert({
        where: { branchId_medicineId_batchNumber: { branchId: req.user!.branchId, medicineId: medicine.id, batchNumber: input.batchNumber } },
        create: {
          branchId: req.user!.branchId, medicineId: medicine.id, supplierId: input.supplierId,
          batchNumber: input.batchNumber, expiryDate, manufactureDate: input.manufactureDate ? new Date(input.manufactureDate) : null,
          quantity: input.quantity + input.freeQuantity, purchaseCostPaise: Math.round(input.purchaseCost * 100), mrpPaise: Math.round(input.mrp * 100)
        },
        update: { quantity: { increment: input.quantity + input.freeQuantity }, expiryDate, supplierId: input.supplierId }
      });
      const purchase = input.invoiceNumber && input.supplierId ? await tx.purchase.create({
        data: { branchId: req.user!.branchId, supplierId: input.supplierId, invoiceNumber: input.invoiceNumber,
          subtotalPaise: input.quantity * Math.round(input.purchaseCost * 100), taxPaise: 0,
          totalPaise: input.quantity * Math.round(input.purchaseCost * 100),
          items: { create: { medicineId: medicine.id, batchId: batch.id, quantity: input.quantity, freeQuantity: input.freeQuantity,
            unitCostPaise: Math.round(input.purchaseCost * 100), totalCostPaise: input.quantity * Math.round(input.purchaseCost * 100) } } }
      }) : null;
      await tx.stockMovement.create({ data: { branchId: req.user!.branchId, medicineId: medicine.id, batchId: batch.id,
        userId: req.user!.id, type: "RECEIPT", quantity: input.quantity + input.freeQuantity, reason: input.reason } });
      await tx.auditLog.create({ data: { userId: req.user!.id, action: "RECEIVE_STOCK", entity: "Batch", entityId: batch.id,
        details: `Received ${input.quantity + input.freeQuantity} units of ${medicine.name}, batch ${batch.batchNumber}` } });
      return { batch, purchase };
    });
    res.status(201).json(result);
  } catch (error) { next(error); }
});
inventoryRouter.post("/stock/adjust", allowRoles("OWNER", "PHARMACIST", "INVENTORY"), async (req: AuthRequest, res, next) => {
  try {
    const input = z.object({ batchId: z.string(), delta: z.number().int().refine((n) => n !== 0), reason: z.string().trim().min(5) }).parse(req.body);
    const batch = await prisma.$transaction(async (tx) => {
      const current = await tx.batch.findFirst({ where: { id: input.batchId, branchId: req.user!.branchId } });
      if (!current) throw new HttpError("Batch not found in this branch.", 404);
      if (current.quantity + input.delta < 0) throw new HttpError("Adjustment cannot make stock negative.", 409);
      const updated = await tx.batch.update({ where: { id: current.id }, data: { quantity: { increment: input.delta } } });
      await tx.stockMovement.create({ data: { branchId: req.user!.branchId, medicineId: current.medicineId, batchId: current.id,
        userId: req.user!.id, type: "ADJUSTMENT", quantity: input.delta, reason: input.reason } });
      await tx.auditLog.create({ data: { userId: req.user!.id, action: "STOCK_ADJUSTMENT", entity: "Batch", entityId: current.id,
        details: `${input.delta} units: ${input.reason}` } });
      return updated;
    });
    res.json(batch);
  } catch (error) { next(error); }
});
inventoryRouter.get("/batches", async (req: AuthRequest, res, next) => {
  try {
    const batches = await prisma.batch.findMany({ where: { branchId: req.user!.branchId },
      include: { medicine: { select: { name: true, unit: true } }, supplier: { select: { name: true } } },
      orderBy: { expiryDate: "asc" } });
    res.json(batches);
  } catch (error) { next(error); }
});
