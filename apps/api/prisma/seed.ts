import dotenv from "dotenv";
import path from "node:path";
dotenv.config({ path: path.resolve(process.cwd(), "..", "..", ".env") });
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
async function main() {
  const branch = await prisma.branch.upsert({ where: { id: "medismart-main" }, update: {}, create: { id: "medismart-main", name: "MediSmart Main Store" } });
  const email = "admin@medismart.local";
  const password = process.env.DEMO_ADMIN_PASSWORD;
  if (!password) throw new Error("Set DEMO_ADMIN_PASSWORD before seeding.");
  await prisma.user.upsert({
    where: { email }, update: {}, create: { name: "Store Owner", email, passwordHash: await bcrypt.hash(password, 12), role: "OWNER", branchId: branch.id }
  });
  const supplier = await prisma.supplier.upsert({ where: { id: "demo-supplier" }, update: {}, create: {
    id: "demo-supplier", name: "Northstar Pharma Distributors", companyName: "Northstar Pharma", phone: "+91 98765 43210", paymentTerms: "30 days"
  } });
  const demo = [
    { name: "Paracetamol 500 mg", genericName: "Paracetamol", category: "Analgesic", manufacturer: "Carewell Labs", mrpPaise: 2500, gstRate: 5, reorderLevel: 20, barcode: "8901000000011" },
    { name: "Cetirizine 10 mg", genericName: "Cetirizine", category: "Antihistamine", manufacturer: "WellSpring Pharma", mrpPaise: 1800, gstRate: 5, reorderLevel: 12, barcode: "8901000000028" },
    { name: "Vitamin C 500 mg", genericName: "Ascorbic acid", category: "Vitamins", manufacturer: "Carewell Labs", mrpPaise: 3200, gstRate: 12, reorderLevel: 15, barcode: "8901000000035" },
    { name: "ORS sachet", genericName: "Oral rehydration salts", category: "Rehydration", manufacturer: "WellSpring Pharma", mrpPaise: 2200, gstRate: 5, reorderLevel: 10, barcode: "8901000000042" }
  ];
  for (const [index, medicineInput] of demo.entries()) {
    const medicine = await prisma.medicine.upsert({
      where: { branchId_barcode: { branchId: branch.id, barcode: medicineInput.barcode } },
      update: {}, create: { ...medicineInput, branchId: branch.id, unit: "strip", prescription: "OTC" }
    });
    if (!(await prisma.batch.findFirst({ where: { branchId: branch.id, medicineId: medicine.id } }))) {
      const expiry = new Date(Date.UTC(new Date().getUTCFullYear() + 1, index + 3, 0, 23, 59, 59));
      await prisma.batch.create({ data: { branchId: branch.id, medicineId: medicine.id, supplierId: supplier.id,
        batchNumber: `DEMO-${index + 1}`, expiryDate: expiry, quantity: [52, 8, 41, 28][index]!,
        purchaseCostPaise: Math.round(medicineInput.mrpPaise * 0.62), mrpPaise: medicineInput.mrpPaise } });
    }
  }
  console.log(`Seeded demo branch and admin ${email}.`);
}
main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
