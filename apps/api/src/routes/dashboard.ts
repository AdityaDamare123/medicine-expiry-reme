import { Router } from "express";
import { prisma } from "../index.js";
import { authenticate, type AuthRequest } from "../auth.js";

export const dashboardRouter = Router();
dashboardRouter.use(authenticate);
dashboardRouter.get("/dashboard", async (req: AuthRequest, res, next) => {
  try {
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const soon = new Date(now.getTime() + 90 * 86_400_000);
    const [medicines, batches, todaySales, sales, weeklySales, suppliers, recentLogs, recentSales] = await Promise.all([
      prisma.medicine.findMany({ where: { branchId: req.user!.branchId, archivedAt: null }, include: { batches: true } }),
      prisma.batch.findMany({ where: { branchId: req.user!.branchId }, include: { medicine: { select: { name: true, reorderLevel: true } }, supplier: { select: { name: true } } } }),
      prisma.sale.findMany({ where: { branchId: req.user!.branchId, createdAt: { gte: today } }, include: { items: true } }),
      prisma.sale.findMany({ where: { branchId: req.user!.branchId, createdAt: { gte: new Date(now.getFullYear(), now.getMonth() - 5, 1) } }, include: { items: { include: { medicine: { select: { name: true } } } } }, orderBy: { createdAt: "asc" } }),
      prisma.sale.findMany({ where: { branchId: req.user!.branchId, createdAt: { gte: new Date(today.getTime() - 6 * 86_400_000) } }, orderBy: { createdAt: "asc" } }),
      prisma.supplier.count(),
      prisma.auditLog.findMany({ where: { user: { branchId: req.user!.branchId } }, orderBy: { createdAt: "desc" }, take: 8 }),
      prisma.sale.findMany({ where: { branchId: req.user!.branchId }, orderBy: { createdAt: "desc" }, take: 5 })
    ]);
    const stock = batches.filter((b) => b.status === "ACTIVE" && b.expiryDate >= now).reduce((sum, b) => sum + b.quantity, 0);
    const lowStock = medicines.filter((m) => {
      const available = m.batches.filter((b) => b.status === "ACTIVE" && b.expiryDate >= now).reduce((n, b) => n + b.quantity, 0);
      return available <= m.reorderLevel;
    });
    const expiring = batches.filter((b) => b.status === "ACTIVE" && b.quantity > 0 && b.expiryDate >= now && b.expiryDate <= soon);
    const expired = batches.filter((b) => b.quantity > 0 && b.expiryDate < now);
    const salesByDay = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(today.getTime() - (6 - index) * 86_400_000);
      const next = new Date(date.getTime() + 86_400_000);
      const amount = weeklySales.filter((s) => s.createdAt >= date && s.createdAt < next).reduce((sum, s) => sum + s.totalPaise, 0);
      return { date: date.toISOString().slice(5, 10), sales: amount / 100 };
    });
    const salesByMonth = Array.from({ length: 6 }, (_, index) => {
      const date = new Date(now.getFullYear(), now.getMonth() - 5 + index, 1);
      const next = new Date(date.getFullYear(), date.getMonth() + 1, 1);
      const amount = sales.filter((s) => s.createdAt >= date && s.createdAt < next).reduce((sum, s) => sum + s.totalPaise, 0);
      return { month: date.toLocaleDateString("en-IN", { month: "short" }), sales: amount / 100 };
    });
    const top = new Map<string, number>();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    for (const sale of sales.filter((row) => row.createdAt >= monthStart)) for (const item of sale.items) top.set(item.medicine.name, (top.get(item.medicine.name) ?? 0) + item.quantity);
    const profitPaise = todaySales.reduce((sum, sale) => sum + sale.items.reduce((n, item) => n + item.quantity * (item.unitPricePaise - item.unitCostPaise) - item.discountPaise, 0), 0);
    for (const medicine of lowStock) await prisma.notification.upsert({
      where: { key: `${req.user!.branchId}:low-stock:${medicine.id}` },
      create: { key: `${req.user!.branchId}:low-stock:${medicine.id}`, branchId: req.user!.branchId, type: "LOW_STOCK",
        title: "Low stock", message: `${medicine.name} is at or below its reorder level.` },
      update: { title: "Low stock", message: `${medicine.name} is at or below its reorder level.` }
    });
    for (const batch of expiring) await prisma.notification.upsert({
      where: { key: `${req.user!.branchId}:expiring:${batch.id}` },
      create: { key: `${req.user!.branchId}:expiring:${batch.id}`, branchId: req.user!.branchId, type: "EXPIRING_BATCH",
        title: "Batch expiring soon", message: `${batch.medicine.name}, batch ${batch.batchNumber}, expires ${batch.expiryDate.toLocaleDateString()}.` },
      update: { title: "Batch expiring soon", message: `${batch.medicine.name}, batch ${batch.batchNumber}, expires ${batch.expiryDate.toLocaleDateString()}.` }
    });
    for (const batch of expired) await prisma.notification.upsert({
      where: { key: `${req.user!.branchId}:expired:${batch.id}` },
      create: { key: `${req.user!.branchId}:expired:${batch.id}`, branchId: req.user!.branchId, type: "EXPIRED_BATCH",
        title: "Expired stock quarantined", message: `${batch.medicine.name}, batch ${batch.batchNumber}, is expired and excluded from sales.` },
      update: { title: "Expired stock quarantined", message: `${batch.medicine.name}, batch ${batch.batchNumber}, is expired and excluded from sales.` }
    });
    for (const batch of expired.filter((candidate) => candidate.status === "ACTIVE")) {
      await prisma.$transaction(async (tx) => {
        const changed = await tx.batch.updateMany({
          where: { id: batch.id, branchId: req.user!.branchId, status: "ACTIVE", expiryDate: { lt: now } },
          data: { status: "QUARANTINED" }
        });
        if (changed.count) {
          await tx.stockMovement.create({ data: { branchId: req.user!.branchId, medicineId: batch.medicineId, batchId: batch.id,
            userId: req.user!.id, type: "QUARANTINE", quantity: -batch.quantity, reason: "Batch expiry" } });
          await tx.auditLog.create({ data: { userId: req.user!.id, action: "QUARANTINE_EXPIRED_STOCK", entity: "Batch", entityId: batch.id,
            details: `Quarantined ${batch.quantity} units of ${batch.medicine.name}, batch ${batch.batchNumber}` } });
        }
      });
    }
    const unread = await prisma.notification.count({ where: { branchId: req.user!.branchId, readAt: null } });
    res.json({
      totalMedicines: medicines.length, totalStock: stock,
      stockValuePaise: batches.filter((b) => b.status === "ACTIVE" && b.expiryDate >= now).reduce((sum, b) => sum + b.quantity * b.purchaseCostPaise, 0),
      todaySalesPaise: todaySales.reduce((sum, sale) => sum + sale.totalPaise, 0), todayProfitPaise: profitPaise,
      invoicesToday: todaySales.length, lowStockCount: lowStock.length, expiringCount: expiring.length,
      expiredCount: expired.length, pendingSupplierPaymentsPaise: 0, supplierCount: suppliers, unreadNotifications: unread,
      salesByDay, salesByMonth,
      recentSales: recentSales.map((sale) => ({ id: sale.id, invoiceNumber: sale.invoiceNumber, customerName: sale.customerName,
        totalPaise: sale.totalPaise, paymentMethod: sale.paymentMethod, createdAt: sale.createdAt })),
      topMedicines: [...top].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([name, quantity]) => ({ name, quantity })),
      expiryAlerts: expiring.slice(0, 6).map((b) => ({ medicine: b.medicine.name, batch: b.batchNumber, quantity: b.quantity,
        expiry: b.expiryDate, supplier: b.supplier?.name ?? "—" })),
      lowStock: lowStock.slice(0, 6).map((m) => ({ id: m.id, name: m.name, stock: m.batches.filter((b) => b.status === "ACTIVE" && b.expiryDate >= now).reduce((n, b) => n + b.quantity, 0), reorderLevel: m.reorderLevel })),
      recentActivity: recentLogs
    });
  } catch (error) { next(error); }
});
dashboardRouter.get("/notifications", async (req: AuthRequest, res, next) => {
  try {
    const rows = await prisma.notification.findMany({ where: { branchId: req.user!.branchId }, orderBy: { createdAt: "desc" }, take: 50 });
    res.json(rows);
  } catch (error) { next(error); }
});
dashboardRouter.patch("/notifications/:id/read", async (req: AuthRequest, res, next) => {
  try {
    const result = await prisma.notification.updateMany({ where: { id: String(req.params.id), branchId: req.user!.branchId }, data: { readAt: new Date() } });
    if (!result.count) return res.status(404).json({ error: "Notification not found." });
    res.status(204).end();
  } catch (error) { next(error); }
});
