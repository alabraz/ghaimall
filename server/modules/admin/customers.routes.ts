import { Router } from 'express';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../../src/db/index.ts';
import {
  apartments,
  buildingCategories,
  buildings,
  customerAddresses,
  customers,
  invoices,
  loyaltyTransactions,
  orders,
  payments,
  whatsappCustomerConsents,
  whatsappMessages,
} from '../../../src/db/schema.ts';
import { requireAuth, requirePermission, type AuthRequest } from '../../middleware/auth.ts';
import { writeAuditLog } from '../../utils/audit.ts';
import { getLoyaltyTierInfo, normalizePhoneDigits } from '../../../src/utils/domainRules.ts';

export const customersAdminRouter = Router();

customersAdminRouter.use(requireAuth);

customersAdminRouter.get('/', requirePermission('customers.read'), async (req, res) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const categoryCode = typeof req.query.category === 'string' ? req.query.category : '';
    const buildingCode = typeof req.query.building === 'string' ? req.query.building : '';

    const allCustomers = await db
      .select()
      .from(customers)
      .orderBy(desc(customers.createdAt));

    const allAddresses = await db
      .select({
        customerId: customerAddresses.customerId,
        residencyType: customerAddresses.residencyType,
        apartmentId: apartments.id,
        apartmentNumber: apartments.apartmentNumber,
        floorNumber: apartments.floorNumber,
        buildingCode: buildings.buildingCode,
        categoryCode: buildingCategories.categoryCode,
      })
      .from(customerAddresses)
      .innerJoin(apartments, eq(customerAddresses.apartmentId, apartments.id))
      .innerJoin(buildings, eq(apartments.buildingId, buildings.id))
      .innerJoin(buildingCategories, eq(buildings.categoryId, buildingCategories.id));

    const allOrders = await db.select().from(orders);

    const enriched = allCustomers
      .map((cust) => {
        const addrs = allAddresses.filter((a) => a.customerId === cust.id);
        const custOrders = allOrders.filter((o) => o.customerId === cust.id);
        const balanceDueIqd = custOrders.reduce((s, o) => s + o.remainingIqd, 0);
        const totalSpentIqd = custOrders.reduce((s, o) => s + o.totalIqd, 0);
        return {
          ...cust,
          addresses: addrs,
          ordersCount: custOrders.length,
          totalSpentIqd,
          balanceDueIqd,
          loyaltyTier: getLoyaltyTierInfo(cust.loyaltyPoints),
        };
      })
      .filter((c) => {
        if (categoryCode && !c.addresses.some((a) => a.categoryCode === categoryCode)) return false;
        if (buildingCode && !c.addresses.some((a) => a.buildingCode === buildingCode)) return false;
        if (q) {
          const matchesText =
            c.fullName.toLowerCase().includes(q) ||
            c.primaryPhone.toLowerCase().includes(q) ||
            c.customerCode.toLowerCase().includes(q) ||
            c.addresses.some(
              (a) =>
                a.apartmentNumber.toLowerCase().includes(q) ||
                a.buildingCode.toLowerCase().includes(q),
            );
          if (!matchesText) return false;
        }
        return true;
      });

    return res.json({ customers: enriched });
  } catch (err) {
    console.error('CRM list error:', err);
    return res.status(500).json({ error: 'تعذر تحميل قائمة العملاء' });
  }
});

customersAdminRouter.get('/:customerId', requirePermission('customers.read'), async (req, res) => {
  try {
    const [cust] = await db
      .select()
      .from(customers)
      .where(eq(customers.id, req.params.customerId));
    if (!cust) {
      return res.status(404).json({ error: 'العميل غير موجود' });
    }

    const addresses = await db
      .select({
        id: customerAddresses.id,
        residencyType: customerAddresses.residencyType,
        apartmentId: apartments.id,
        apartmentNumber: apartments.apartmentNumber,
        floorNumber: apartments.floorNumber,
        buildingCode: buildings.buildingCode,
        categoryCode: buildingCategories.categoryCode,
      })
      .from(customerAddresses)
      .innerJoin(apartments, eq(customerAddresses.apartmentId, apartments.id))
      .innerJoin(buildings, eq(apartments.buildingId, buildings.id))
      .innerJoin(buildingCategories, eq(buildings.categoryId, buildingCategories.id))
      .where(eq(customerAddresses.customerId, cust.id));

    const custOrders = await db
      .select()
      .from(orders)
      .where(eq(orders.customerId, cust.id))
      .orderBy(desc(orders.createdAt));

    const custInvoices = await db
      .select()
      .from(invoices)
      .where(eq(invoices.customerId, cust.id))
      .orderBy(desc(invoices.issuedAt));

    const custPayments = await db
      .select()
      .from(payments)
      .where(eq(payments.customerId, cust.id))
      .orderBy(desc(payments.createdAt));

    const custLoyalty = await db
      .select()
      .from(loyaltyTransactions)
      .where(eq(loyaltyTransactions.customerId, cust.id))
      .orderBy(desc(loyaltyTransactions.createdAt));

    const custMessages = await db
      .select()
      .from(whatsappMessages)
      .where(eq(whatsappMessages.customerId, cust.id))
      .orderBy(desc(whatsappMessages.createdAt))
      .limit(20);

    const normalizedPhone = normalizePhoneDigits(cust.primaryPhone);
    const [consent] = normalizedPhone
      ? await db
          .select()
          .from(whatsappCustomerConsents)
          .where(eq(whatsappCustomerConsents.phoneNumber, normalizedPhone))
          .limit(1)
      : [];

    const earnedTotal = custLoyalty
      .filter((l) => l.pointsDelta > 0)
      .reduce((s, l) => s + l.pointsDelta, 0);
    const redeemedTotal = custLoyalty
      .filter((l) => l.pointsDelta < 0)
      .reduce((s, l) => s + Math.abs(l.pointsDelta), 0);

    return res.json({
      customer: cust,
      addresses,
      orders: custOrders,
      invoices: custInvoices,
      payments: custPayments,
      loyaltyTransactions: custLoyalty,
      loyaltySummary: {
        balance: cust.loyaltyPoints,
        earnedTotal,
        redeemedTotal,
        tier: getLoyaltyTierInfo(cust.loyaltyPoints),
      },
      whatsappMessages: custMessages,
      whatsappConsent: consent ?? null,
    });
  } catch (err) {
    console.error('CRM detail error:', err);
    return res.status(500).json({ error: 'تعذر تحميل ملف العميل' });
  }
});

const loyaltyAdjustSchema = z.object({
  pointsDelta: z.number().int().refine((v) => v !== 0 && Math.abs(v) <= 50000, {
    message: 'قيمة تعديل النقاط غير صالحة',
  }),
  note: z.string().trim().min(2).max(300),
});

customersAdminRouter.post(
  '/:customerId/loyalty',
  requirePermission('customers.write'),
  async (req: AuthRequest, res) => {
    const parsed = loyaltyAdjustSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'بيانات تعديل النقاط غير صالحة' });
    }

    try {
      const result = await db.transaction(async (tx) => {
        const [cust] = await tx
          .select()
          .from(customers)
          .where(eq(customers.id, req.params.customerId));
        if (!cust) throw new Error('CUSTOMER_NOT_FOUND');

        const nextBalance = Math.max(0, cust.loyaltyPoints + parsed.data.pointsDelta);
        const appliedDelta = nextBalance - cust.loyaltyPoints;

        await tx
          .update(customers)
          .set({ loyaltyPoints: nextBalance, updatedAt: new Date() })
          .where(eq(customers.id, cust.id));

        const [txRow] = await tx
          .insert(loyaltyTransactions)
          .values({
            customerId: cust.id,
            pointsDelta: appliedDelta,
            txType: 'adjust',
            note: parsed.data.note,
            createdByProfileId: req.actor!.profileId,
          })
          .returning();

        return { newBalance: nextBalance, transaction: txRow };
      });

      await writeAuditLog({
        actorProfileId: req.actor!.profileId,
        actorEmail: req.actor!.email,
        actorRole: req.actor!.roles.join(','),
        action: 'ADJUST_LOYALTY_POINTS',
        targetTable: 'loyalty_transactions',
        targetId: result.transaction.id,
        metadata: {
          customerId: req.params.customerId,
          pointsDelta: result.transaction.pointsDelta,
          note: parsed.data.note,
        },
        ipAddress: req.ip,
      });

      return res.status(201).json(result);
    } catch (err) {
      if (err instanceof Error && err.message === 'CUSTOMER_NOT_FOUND') {
        return res.status(404).json({ error: 'العميل غير موجود' });
      }
      console.error('Loyalty adjust error:', err);
      return res.status(500).json({ error: 'تعذر تعديل نقاط الولاء' });
    }
  },
);

const createCustomerSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().email().optional().or(z.literal('')),
  primaryPhone: z.string().trim().min(8).max(20),
  secondaryPhone: z.string().max(20).optional(),
  apartmentId: z.number().int().positive(),
  residencyType: z.enum(['owner', 'tenant']).default('tenant'),
  notes: z.string().max(500).optional(),
});

customersAdminRouter.post('/', requirePermission('customers.write'), async (req: AuthRequest, res) => {
  const parsed = createCustomerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'بيانات العميل غير صالحة', details: parsed.error.flatten() });
  }

  const input = parsed.data;
  try {
    const created = await db.transaction(async (tx) => {
      const [apt] = await tx
        .select()
        .from(apartments)
        .where(eq(apartments.id, input.apartmentId));
      if (!apt) throw new Error('APARTMENT_NOT_FOUND');

      const customerCode = `GHM-C-${Math.floor(10000 + Math.random() * 89999)}`;
      const [cust] = await tx
        .insert(customers)
        .values({
          customerCode,
          fullName: input.fullName,
          email: input.email || null,
          primaryPhone: input.primaryPhone,
          secondaryPhone: input.secondaryPhone || null,
          notes: input.notes || null,
        })
        .returning();

      await tx.insert(customerAddresses).values({
        customerId: cust.id,
        apartmentId: apt.id,
        residencyType: input.residencyType,
        isPrimary: true,
      });

      await tx
        .update(apartments)
        .set({ occupancyStatus: 'occupied' })
        .where(eq(apartments.id, apt.id));

      return cust;
    });

    await writeAuditLog({
      actorProfileId: req.actor!.profileId,
      actorEmail: req.actor!.email,
      actorRole: req.actor!.roles.join(','),
      action: 'CREATE_CUSTOMER',
      targetTable: 'customers',
      targetId: created.id,
      metadata: { customerCode: created.customerCode, apartmentId: input.apartmentId },
      ipAddress: req.ip,
    });

    return res.status(201).json({ customer: created });
  } catch (err: unknown) {
    if (err instanceof Error && err.message === 'APARTMENT_NOT_FOUND') {
      return res.status(400).json({ error: 'الشقة غير موجودة' });
    }
    console.error('Create customer error:', err);
    return res.status(500).json({ error: 'تعذر إنشاء ملف العميل' });
  }
});
