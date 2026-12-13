import "dotenv/config";
import { Prisma, Role, PaymentMethod, ExpenseCategory, OrderType } from "@prisma/client";
import bcrypt from "bcryptjs";
import { subDays, startOfDay } from "date-fns";
import { rootPrisma } from "../src/lib/prisma-root";
import { prisma } from "../src/lib/prisma";
import { runAsTenant } from "../src/lib/tenant";
import { branchSchema, createBranch } from "../src/lib/branches";

// The seed wipes every table. Refuse to run against production unless explicitly forced.
if (process.env.NODE_ENV === "production" && process.env.ALLOW_DESTRUCTIVE_SEED !== "true") {
  console.error("Refusing to seed: NODE_ENV=production. Set ALLOW_DESTRUCTIVE_SEED=true to override.");
  process.exit(1);
}

const round2 = (n: number) => Math.round(n * 100) / 100;

async function wipe() {
  const tables = Prisma.dmmf.datamodel.models.map((m) => `"${m.dbName ?? m.name}"`).join(", ");
  await rootPrisma.$executeRawUnsafe(`TRUNCATE TABLE ${tables} CASCADE`);
}

/** Creates an organization with one branch; the rest of the seed runs as that organization. */
async function createOrganization(slug: string, name: string) {
  const org = await rootPrisma.organization.create({
    data: { slug, name, plan: "STANDARD", status: "ACTIVE", installPaid: true },
  });
  const branch = await rootPrisma.branch.create({
    data: { organizationId: org.id, name: "Main branch", code: "MAIN", address: "12 Market Street", phone: "+1 555 0100" },
  });
  return { org, branch };
}

async function seedDemo(branchId: string, restaurantName: string, emailDomain: string) {
  const taxRate = 0.08;
  await prisma.setting.create({
    data: {
      restaurantName,
      address: "12 Market Street",
      phone: "+1 555 0100",
      currency: "USD",
      locale: "en-US",
      language: "en",
      timezone: process.env.APP_TIMEZONE || Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
      taxRate,
      receiptFooter: "Thank you for dining with us!",
    },
  });

  // One account per way of signing in: email, mobile number and username.
  const passwordHash = await bcrypt.hash("password123", 12);
  const [owner, manager, cashier] = await Promise.all(
    [
      { email: `owner@${emailDomain}`, username: "owner", name: "Alex Owner", role: Role.OWNER },
      { email: `manager@${emailDomain}`, phone: "01711000001", phoneKey: "1711000001", name: "Morgan Manager", role: Role.MANAGER },
      { email: `cashier@${emailDomain}`, username: "cashier", name: "Casey Cashier", role: Role.CASHIER },
    ].map((u) => prisma.user.create({ data: { ...u, passwordHash } })),
  );
  await prisma.userBranch.createMany({
    data: [manager, cashier].map((u) => ({ userId: u.id, branchId })),
  });

  const [freshCo, dairyDirect] = await Promise.all([
    prisma.supplier.create({
      data: { name: "FreshCo Produce", contactName: "Sam Rivera", phone: "+1 555 0142", email: "orders@freshco.example", notes: "Delivers Mon/Thu" },
    }),
    prisma.supplier.create({
      data: { name: "Dairy Direct", contactName: "Priya Nair", phone: "+1 555 0177", notes: "Net 14 payment terms" },
    }),
  ]);

  const stock = [
    { name: "Burger Buns", unit: "pcs", quantity: 120, unitCost: 0.35, reorderLevel: 40, supplierId: freshCo.id },
    { name: "Ground Beef", unit: "kg", quantity: 25, unitCost: 8.5, reorderLevel: 8, supplierId: freshCo.id },
    { name: "Cheese Slices", unit: "pcs", quantity: 200, unitCost: 0.2, reorderLevel: 50, supplierId: dairyDirect.id },
    { name: "Lettuce", unit: "kg", quantity: 6, unitCost: 2.4, reorderLevel: 3, supplierId: freshCo.id },
    { name: "Pizza Dough", unit: "pcs", quantity: 80, unitCost: 0.9, reorderLevel: 25, supplierId: null },
    { name: "Mozzarella", unit: "kg", quantity: 12, unitCost: 7.2, reorderLevel: 4, supplierId: dairyDirect.id },
    { name: "Tomato Sauce", unit: "L", quantity: 15, unitCost: 1.8, reorderLevel: 5, supplierId: null },
    { name: "Chicken Breast", unit: "kg", quantity: 18, unitCost: 6.5, reorderLevel: 6, supplierId: freshCo.id },
    { name: "Fries (frozen)", unit: "kg", quantity: 30, unitCost: 2.1, reorderLevel: 10, supplierId: null },
    { name: "Cola Syrup", unit: "L", quantity: 8, unitCost: 3.5, reorderLevel: 3, supplierId: null },
    { name: "Coffee Beans", unit: "kg", quantity: 1.5, unitCost: 12, reorderLevel: 2, supplierId: null },
  ];
  const inventory = await Promise.all(
    stock.map(({ quantity, unitCost, ...s }) =>
      prisma.inventoryItem
        .create({ data: { ...s, stock: { create: { branchId, quantity, unitCost } } } })
        .then((item) => ({ ...item, quantity, unitCost })),
    ),
  );
  const inv = Object.fromEntries(inventory.map((i) => [i.name, i]));
  await prisma.stockMovement.createMany({
    data: inventory.map((i) => ({
      branchId,
      inventoryItemId: i.id,
      type: "ADJUSTMENT" as const,
      quantity: i.quantity,
      unitCost: i.unitCost,
      note: "Opening stock",
      userId: owner.id,
      createdAt: subDays(new Date(), 15),
    })),
  });

  const [mains, sides, drinks] = await Promise.all([
    prisma.category.create({ data: { name: "Mains", sortOrder: 1 } }),
    prisma.category.create({ data: { name: "Sides", sortOrder: 2 } }),
    prisma.category.create({ data: { name: "Drinks", sortOrder: 3 } }),
  ]);

  const menuDefs = [
    { name: "Classic Burger", description: "Beef patty, cheese, lettuce", price: 12.99, categoryId: mains.id, recipe: [["Burger Buns", 1], ["Ground Beef", 0.15], ["Cheese Slices", 1], ["Lettuce", 0.03]] },
    { name: "Margherita Pizza", description: "Tomato, mozzarella, basil", price: 14.5, categoryId: mains.id, recipe: [["Pizza Dough", 1], ["Mozzarella", 0.18], ["Tomato Sauce", 0.12]] },
    { name: "Grilled Chicken", description: "Herb-marinated chicken breast", price: 13.75, categoryId: mains.id, recipe: [["Chicken Breast", 0.25]] },
    { name: "French Fries", description: "Crispy seasoned fries", price: 4.5, categoryId: sides.id, recipe: [["Fries (frozen)", 0.2]] },
    { name: "Side Salad", description: "Lettuce, house dressing", price: 5.25, categoryId: sides.id, cost: 1.2, recipe: [] },
    { name: "Cola", description: "Fountain cola", price: 2.75, categoryId: drinks.id, recipe: [["Cola Syrup", 0.05]] },
    { name: "House Coffee", description: "Freshly brewed", price: 3.25, categoryId: drinks.id, recipe: [["Coffee Beans", 0.02]] },
  ] as const;

  const menu = [];
  for (const m of menuDefs) {
    const item = await prisma.menuItem.create({
      data: {
        name: m.name,
        description: m.description,
        price: m.price,
        cost: "cost" in m ? m.cost : null,
        categoryId: m.categoryId,
        recipes: { create: m.recipe.map(([n, q]) => ({ inventoryItemId: inv[n].id, quantityUsed: q })) },
      },
    });
    const unitCogs = m.recipe.length
      ? m.recipe.reduce((s, [n, q]) => s + q * inv[n].unitCost, 0)
      : "cost" in m
        ? m.cost
        : 0;
    menu.push({ ...item, unitCogs });
  }

  let orderNumber = 1000;
  const methods = [PaymentMethod.CARD, PaymentMethod.CASH, PaymentMethod.MOBILE];
  const types = [OrderType.DINE_IN, OrderType.DINE_IN, OrderType.TAKEAWAY, OrderType.DELIVERY];

  for (let dayOffset = 14; dayOffset >= 0; dayOffset--) {
    const day = startOfDay(subDays(new Date(), dayOffset));
    const ordersToday = 4 + (dayOffset % 5);

    for (let o = 0; o < ordersToday; o++) {
      const itemCount = 1 + ((dayOffset + o) % 3);
      const lines = [];
      for (let i = 0; i < itemCount; i++) {
        const item = menu[(dayOffset * 3 + o + i) % menu.length];
        const quantity = 1 + ((o + i) % 2);
        const unitPrice = Number(item.price);
        lines.push({
          menuItemId: item.id,
          name: item.name,
          unitPrice,
          quantity,
          lineTotal: round2(unitPrice * quantity),
          cogs: round2(item.unitCogs * quantity),
        });
      }

      const subtotal = round2(lines.reduce((s, l) => s + l.lineTotal, 0));
      const discount = o === 2 ? round2(subtotal * 0.1) : 0;
      const tax = round2((subtotal - discount) * taxRate);
      const tip = o % 4 === 1 ? round2((subtotal - discount) * 0.15) : 0;
      const total = round2(subtotal - discount + tax + tip);
      const method = methods[(dayOffset + o) % methods.length];
      const type = types[(dayOffset + o) % types.length];
      const createdAt = new Date(day);
      createdAt.setHours(11 + (o % 10), (o * 17) % 60, 0, 0);
      if (createdAt > new Date()) createdAt.setTime(Date.now() - (o + 1) * 60_000);
      const voided = dayOffset === 3 && o === 0;

      await prisma.order.create({
        data: {
          branchId,
          orderNumber: ++orderNumber,
          orderType: type,
          tableNumber: type === OrderType.DINE_IN ? String(1 + ((o * 3) % 12)) : null,
          subtotal,
          discountType: discount ? "PERCENT" : null,
          discountValue: discount ? 10 : null,
          discount,
          tax,
          tip,
          total,
          amountTendered: method === PaymentMethod.CASH ? Math.ceil(total / 5) * 5 : null,
          changeDue: method === PaymentMethod.CASH ? round2(Math.ceil(total / 5) * 5 - total) : null,
          kitchenStatus: dayOffset === 0 && o >= ordersToday - 2 ? (o === ordersToday - 1 ? "NEW" : "PREPARING") : "SERVED",
          status: voided ? "VOIDED" : "COMPLETED",
          paidAt: voided ? null : createdAt,
          voidedAt: voided ? createdAt : null,
          voidedById: voided ? manager.id : null,
          voidReason: voided ? "Customer changed their mind" : null,
          createdById: o % 3 === 0 ? cashier.id : manager.id,
          createdAt,
          items: { create: lines },
          payments: { create: [{ method, amount: total, createdAt }] },
        },
      });
    }
  }
  await prisma.counter.create({ data: { id: `${branchId}:orderNumber`, value: orderNumber } });

  const purchase = await prisma.purchase.create({
    data: {
      branchId,
      supplierId: freshCo.id,
      reference: "FC-2201",
      total: 10 * 8.5 + 4 * 2.4,
      receivedAt: subDays(new Date(), 4),
      createdById: manager.id,
    },
  });
  await prisma.stockMovement.createMany({
    data: [
      { branchId, inventoryItemId: inv["Ground Beef"].id, type: "PURCHASE", quantity: 10, unitCost: 8.5, purchaseId: purchase.id, userId: manager.id, note: "Delivery FC-2201", createdAt: purchase.receivedAt },
      { branchId, inventoryItemId: inv["Lettuce"].id, type: "PURCHASE", quantity: 4, unitCost: 2.4, purchaseId: purchase.id, userId: manager.id, note: "Delivery FC-2201", createdAt: purchase.receivedAt },
      { branchId, inventoryItemId: inv["Lettuce"].id, type: "WASTE", quantity: -0.8, unitCost: 2.4, userId: manager.id, note: "Wilted", createdAt: subDays(new Date(), 2) },
    ],
  });

  const expenseSeed: { category: ExpenseCategory; amount: number; daysAgo: number; note: string }[] = [
    { category: ExpenseCategory.RENT, amount: 2500, daysAgo: 10, note: "Monthly rent" },
    { category: ExpenseCategory.UTILITIES, amount: 420, daysAgo: 8, note: "Electricity & water" },
    { category: ExpenseCategory.WAGES, amount: 3200, daysAgo: 5, note: "Staff payroll" },
    { category: ExpenseCategory.SUPPLIES, amount: 185, daysAgo: 3, note: "Cleaning supplies" },
    { category: ExpenseCategory.MISC, amount: 75, daysAgo: 1, note: "Marketing flyers" },
    { category: ExpenseCategory.UTILITIES, amount: 95, daysAgo: 2, note: "Gas" },
    { category: ExpenseCategory.SUPPLIES, amount: 240, daysAgo: 6, note: "To-go packaging" },
  ];
  await prisma.expense.createMany({
    data: expenseSeed.map((e) => ({
      branchId,
      category: e.category,
      amount: e.amount,
      date: new Date(`${subDays(new Date(), e.daysAgo).toISOString().slice(0, 10)}T00:00:00Z`),
      note: e.note,
      createdById: owner.id,
    })),
  });

  return [owner, manager, cashier];
}

/**
 * A second branch with some stock of its own, a dish it doesn't sell and a different coffee price,
 * plus online ordering, so the branch switcher, reports' branch filter, transfers and the storefront
 * have something to show.
 */
async function seedSecondBranch(mainBranchId: string, manager: { id: string }) {
  const uptown = await prisma.$transaction((tx) =>
    createBranch(tx, branchSchema.parse({ name: "Uptown", code: "UPT", address: "88 Hill Road", phone: "+1 555 0200", sortOrder: 1 })),
  );
  await prisma.userBranch.create({ data: { userId: manager.id, branchId: uptown.id } });

  const opening: [string, number][] = [["Burger Buns", 40], ["Ground Beef", 6], ["Cheese Slices", 60], ["Lettuce", 2], ["Cola Syrup", 3], ["Coffee Beans", 1], ["Fries (frozen)", 10]];
  const items = await prisma.inventoryItem.findMany({ where: { name: { in: opening.map(([n]) => n) } }, include: { stock: { where: { branchId: mainBranchId } } } });
  for (const [name, quantity] of opening) {
    const item = items.find((i) => i.name === name)!;
    const unitCost = item.stock[0]?.unitCost ?? 0;
    await prisma.branchStock.update({ where: { branchId_inventoryItemId: { branchId: uptown.id, inventoryItemId: item.id } }, data: { quantity, unitCost } });
    await prisma.stockMovement.create({
      data: { branchId: uptown.id, inventoryItemId: item.id, type: "ADJUSTMENT", quantity, unitCost, userId: manager.id, note: "Opening stock", createdAt: subDays(new Date(), 6) },
    });
  }

  const dishes = await prisma.menuItem.findMany({ where: { name: { in: ["Margherita Pizza", "House Coffee"] } }, select: { id: true, name: true } });
  const id = (name: string) => dishes.find((d) => d.name === name)!.id;
  await prisma.branchMenuItem.createMany({
    data: [
      { branchId: uptown.id, menuItemId: id("Margherita Pizza"), available: false },
      { branchId: uptown.id, menuItemId: id("House Coffee"), available: true, price: 3.5 },
    ],
  });

  await prisma.setting.updateMany({
    data: { storefrontEnabled: true, storefrontPickup: true, storefrontDelivery: true, deliveryFee: 3, minOrder: 10, storefrontNotice: "Free fries with every order over $30" },
  });
}

/** Default platform prices and a console sign-in for admin.localhost:3000. */
async function seedPlatform() {
  await rootPrisma.platformSetting.create({ data: { id: "default" } });
  await rootPrisma.platformUser.create({
    data: { email: "admin@clutchkitchenbd.com", name: "Platform Admin", passwordHash: await bcrypt.hash("password123", 12) },
  });
}

async function main() {
  await wipe();
  await seedPlatform();

  // "main" matches the organization the migration creates, and TENANT_FALLBACK_SLUG=main serves it on localhost.
  // "other" exists to check by hand that one restaurant never sees another's data.
  const demos = [
    { slug: "main", name: "Clutch Kitchen", emailDomain: "restaurant.com" },
    { slug: "other", name: "Other Restaurant", emailDomain: "other.example" },
  ];
  for (const d of demos) {
    const { org, branch } = await createOrganization(d.slug, d.name);
    const users = await runAsTenant({ orgId: org.id }, async () => {
      const made = await seedDemo(branch.id, d.name, d.emailDomain);
      if (d.slug === "main") await seedSecondBranch(branch.id, made[1]);
      return made;
    });
    console.log(`\n${d.name}: http://${d.slug}.localhost:3000 (password: password123)`);
    for (const u of users) console.log(`  ${u.role.padEnd(8)} ${[u.email, u.phone, u.username && `@${u.username}`].filter(Boolean).join("  ")}`);
  }
  console.log("\nPlatform console: http://admin.localhost:3000  admin@clutchkitchenbd.com / password123");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await rootPrisma.$disconnect();
  });
