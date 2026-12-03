import { Router } from "express";
import { z } from "zod";
import { prisma } from "../index.js";
import { allowRoles, authenticate, type AuthRequest } from "../auth.js";

export const suppliersRouter = Router();
suppliersRouter.use(authenticate);
suppliersRouter.get("/suppliers", async (_req, res, next) => {
  try { res.json(await prisma.supplier.findMany({ include: { _count: { select: { purchases: true, batches: true } } }, orderBy: { name: "asc" } })); }
  catch (error) { next(error); }
});
suppliersRouter.post("/suppliers", allowRoles("OWNER", "PHARMACIST", "INVENTORY"), async (req: AuthRequest, res, next) => {
  try {
    const data = z.object({ name: z.string().trim().min(1), companyName: z.string().optional(), contactPerson: z.string().optional(),
      phone: z.string().optional(), email: z.string().email().optional().or(z.literal("")), address: z.string().optional(),
      gstin: z.string().optional(), drugLicense: z.string().optional(), paymentTerms: z.string().optional() }).parse(req.body);
    res.status(201).json(await prisma.supplier.create({ data }));
  } catch (error) { next(error); }
});
