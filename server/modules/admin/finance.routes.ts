import { Router } from 'express';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../../src/db/index.ts';
import {
  accounts,
  apartments,
  buildingCategories,
  buildings,
  customerNotifications,
  customers,
  deliveryTasks,
  expenses,
  inventoryItems,
  invoices,
  journalEntries,
  journalEntryLines,
  loyaltyTransactions,
  orderItems,
  orderPhotos,
  orderStatusHistory,
  orders,
  payments,
  receipts,
  services,
  suppliers,
} from '../../../src/db/schema.ts';
import { requireAuth, requirePermission, type AuthRequest } from '../../middleware/auth.ts';
import { writeAuditLog } from '../../utils/audit.ts';
import { postDoubleEntryJournal } from '../../utils/accounting.ts';
import {
  calculateLoyaltyPointsEarned,
  computeDetailedAccountLedger,
  computeFinancialMetrics,
  computeIncomeStatementAndBalance,
  computePaymentSummary,
  hasPermission,
} from '../../../src/utils/domainRules.ts';

export const financeAdminRouter = Router();

financeAdminRouter.use(requireAuth);

financeAdminRouter.get('/overview', requirePermission('finance.read'), async (_req, res) => {
  try {
    const allInvoices = await db.select().from(invoices).orderBy(desc(invoices.issuedAt));
    const allPayments = await db.select().from(payments).orderBy(desc(payments.createdAt));
    const enrichedReceipts = await db
      .select({
        receipt: receipts,
        orderNumber: orders.orderNumber,
        orderTotalIqd: orders.totalIqd,
        orderPaidIqd: orders.paidIqd,
        orderRemainingIqd: orders.remainingIqd,
        customerName: customers.fullName,
        customerPhone: customers.primaryPhone,
        buildingCode: buildings.buildingCode,
        floorNumber: apartments.floorNumber,
        apartmentNumber: apartments.apartmentNumber,
      })
      .from(receipts)
      .innerJoin(orders, eq(receipts.orderId, orders.id))
      .innerJoin(customers, eq(receipts.customerId, customers.id))
      .leftJoin(apartments, eq(orders.apartmentId, apartments.id))
      .leftJoin(buildings, eq(apartments.buildingId, buildings.id))
      .orderBy(desc(receipts.issuedAt));

    const allExpenses = await db.select().from(expenses).orderBy(desc(expenses.createdAt));
    const allAccounts = await db.select().from(accounts);
    const allSuppliers = await db.select().from(suppliers).orderBy(desc(suppliers.createdAt));
    const allInventory = await db.select().from(inventoryItems).orderBy(desc(inventoryItems.id));
    const allJournals = await db.select().from(journalEntries).orderBy(desc(journalEntries.createdAt)).limit(80);
    const allJournalLines = await db.select().from(journalEntryLines);

    const invoicedSalesIqd = allInvoices
      .filter((inv) => inv.invoiceType === 'order_invoice' && inv.status !== 'void')
      .reduce((s, i) => s + i.totalIqd, 0);

    const collectedCashIqd = allPayments
      .filter((p) => p.status === 'Paid')
      .reduce((s, p) => s + p.amountIqd, 0);

    const cleaningSuppliesCostIqd = allExpenses
      .filter((e) => e.entryType === 'inventory_purchase')
      .reduce((s, e) => s + e.amountIqd, 0);

    const operatingOnlyExpensesIqd = allExpenses
      .filter((e) => e.entryType === 'operating_expense')
      .reduce((s, e) => s + e.amountIqd, 0);

    const operatingExpensesIqd = operatingOnlyExpensesIqd + cleaningSuppliesCostIqd;

    // Personal withdrawals are NEVER counted as operating expenses
    const personalWithdrawalsIqd = allExpenses
      .filter((e) => e.entryType === 'personal_withdrawal')
      .reduce((s, e) => s + e.amountIqd, 0);

    const metrics = computeFinancialMetrics({
      invoicedSalesIqd,
      collectedCashIqd,
      operatingExpensesIqd,
      personalWithdrawalsIqd,
    });

    const accountsPayableIqd = allSuppliers.reduce((s, sup) => s + sup.balanceDueIqd, 0);
    const incomeStatement = computeIncomeStatementAndBalance({
      revenueIqd: invoicedSalesIqd,
      cleaningSuppliesUsedOrPurchasedIqd: cleaningSuppliesCostIqd,
      operatingExpensesIqd: operatingOnlyExpensesIqd,
      personalWithdrawalsIqd,
      cashCollectedIqd: collectedCashIqd,
      accountsReceivableIqd: metrics.accountsReceivableIqd,
      accountsPayableIqd,
    });

    const detailedLedger = computeDetailedAccountLedger(
      allJournalLines.map((l) => ({
        accountCode: l.accountCode,
        accountNameAr: l.accountNameAr,
        debitIqd: l.debitIqd,
        creditIqd: l.creditIqd,
      })),
    );

    const journalsWithLines = allJournals.map((je) => ({
      ...je,
      lines: allJournalLines.filter((l) => l.journalEntryId === je.id),
    }));

    const gatewayStatus = {
      superqi: {
        configured: Boolean(process.env.SUPERQI_MERCHANT_ID && process.env.SUPERQI_API_SECRET),
        statusLabel:
          process.env.SUPERQI_MERCHANT_ID && process.env.SUPERQI_API_SECRET
            ? 'Configured'
            : 'Not Configured',
      },
      zaincash: {
        configured: Boolean(process.env.ZAINCASH_MERCHANT_ID && process.env.ZAINCASH_SECRET),
        statusLabel:
          process.env.ZAINCASH_MERCHANT_ID && process.env.ZAINCASH_SECRET
            ? 'Configured'
            : 'Not Configured',
      },
    };

    return res.json({
      metrics,
      incomeStatement,
      detailedLedger,
      journalEntries: journalsWithLines,
      accounts: allAccounts,
      invoices: allInvoices,
      payments: allPayments,
      receipts: enrichedReceipts.map((r) => ({
        ...r.receipt,
        orderNumber: r.orderNumber,
        orderTotalIqd: r.orderTotalIqd,
        orderPaidIqd: r.orderPaidIqd,
        orderRemainingIqd: r.orderRemainingIqd,
        customerName: r.customerName,
        customerPhone: r.customerPhone,
        buildingCode: r.buildingCode,
        floorNumber: r.floorNumber,
        apartmentNumber: r.apartmentNumber,
      })),
      expenses: allExpenses,
      suppliers: allSuppliers,
      inventory: allInventory,
      gatewayStatus,
    });
  } catch (err) {
    console.error('Finance overview failed:', err);
    return res.status(500).json({ error: 'تعذر تحميل البيانات المالية' });
  }
});

const recordPaymentSchema = z.object({
  orderId: z.string().uuid(),
  method: z.enum(['cash_at_store', 'cash_on_delivery', 'superqi', 'zaincash']),
  amountIqd: z.number().int().positive(),
  externalTxRef: z.string().max(120).optional(),
  notes: z.string().max(400).optional(),
});

financeAdminRouter.post('/payments', async (req: AuthRequest, res) => {
  const actor = req.actor!;
  const canCollect =
    hasPermission(actor.roles, 'finance.collect') ||
    hasPermission(actor.roles, 'finance.collect_cod');

  if (!canCollect) {
    return res.status(403).json({ error: 'غير مصرح بتسجيل المدفوعات والتحصيل' });
  }

  const parsed = recordPaymentSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'بيانات الدفعة غير صالحة' });
  }

  const input = parsed.data;
  if (
    (input.method === 'superqi' &&
      !(process.env.SUPERQI_MERCHANT_ID && process.env.SUPERQI_API_SECRET)) ||
    (input.method === 'zaincash' &&
      !(process.env.ZAINCASH_MERCHANT_ID && process.env.ZAINCASH_SECRET))
  ) {
    if (!input.externalTxRef) {
      return res.status(400).json({
        error:
          'بوابة الدفع الإلكتروني غير مهيأة ببيانات الاعتماد الرسمية بعد؛ لا يمكن تأكيد عملية إلكترونية دون مرجع موثق.',
      });
    }
  }

  try {
    const result = await db.transaction(async (tx) => {
      const [order] = await tx.select().from(orders).where(eq(orders.id, input.orderId));
      if (!order) throw new Error('ORDER_NOT_FOUND');

      if (input.amountIqd > order.remainingIqd && order.remainingIqd > 0) {
        throw new Error('AMOUNT_EXCEEDS_REMAINING');
      }

      const accountCode =
        input.method === 'superqi'
          ? '1030'
          : input.method === 'zaincash'
            ? '1040'
            : '1010';
      const [acc] = await tx.select().from(accounts).where(eq(accounts.code, accountCode));

      const [inv] = await tx.select().from(invoices).where(eq(invoices.orderId, order.id));

      const [paymentRow] = await tx
        .insert(payments)
        .values({
          orderId: order.id,
          invoiceId: inv?.id ?? null,
          customerId: order.customerId,
          method: input.method,
          status: 'Paid',
          amountIqd: input.amountIqd,
          accountId: acc?.id ?? null,
          externalTxRef: input.externalTxRef ?? null,
          collectedByEmployeeId: actor.employeeId,
          collectedByName: actor.fullName,
          notes: input.notes ?? null,
        })
        .returning();

      const paidPayments = await tx
        .select({ amountIqd: payments.amountIqd })
        .from(payments)
        .where(eq(payments.orderId, order.id));

      const summary = computePaymentSummary(
        order.totalIqd,
        paidPayments.map((p) => p.amountIqd),
      );

      const receiptKind = summary.remainingIqd === 0 ? 'final_payment' : 'partial_payment';
      const receiptNumber = `RCP-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`;

      const [receiptRow] = await tx
        .insert(receipts)
        .values({
          receiptNumber,
          paymentId: paymentRow.id,
          orderId: order.id,
          customerId: order.customerId,
          receiptKind,
          amountIqd: input.amountIqd,
          issuedByName: actor.fullName,
        })
        .returning();

      await tx
        .update(orders)
        .set({
          paidIqd: summary.paidIqd,
          remainingIqd: summary.remainingIqd,
          paymentStatus: summary.paymentStatus,
          updatedAt: new Date(),
        })
        .where(eq(orders.id, order.id));

      // Post balanced Double-Entry Journal: Dr Cash/Wallet -> Cr Accounts Receivable (1100)
      const debitName =
        accountCode === '1030'
          ? 'محفظة SuperQi الإلكترونية'
          : accountCode === '1040'
            ? 'محفظة ZainCash الإلكترونية'
            : 'الصندوق النقدي الرئيسي';

      await postDoubleEntryJournal(tx, {
        sourceType: 'payment',
        sourceId: paymentRow.id,
        description: `تحصيل دفعة (${receiptNumber}) لطلب ${order.orderNumber}`,
        createdByProfileId: actor.profileId,
        lines: [
          {
            accountCode,
            accountNameAr: debitName,
            debitIqd: input.amountIqd,
            creditIqd: 0,
            memo: `وصل ${receiptNumber}`,
          },
          {
            accountCode: '1100',
            accountNameAr: 'الذمم المدينة (مستحقات العملاء)',
            debitIqd: 0,
            creditIqd: input.amountIqd,
            memo: `تسديد جزئي/كلي طلب ${order.orderNumber}`,
          },
        ],
      });

      const [cust] = await tx
        .select()
        .from(customers)
        .where(eq(customers.id, order.customerId));

      // Notify customer portal live about payment update
      if (cust) {
        await tx.insert(customerNotifications).values({
          customerId: cust.id,
          profileId: cust.profileId ?? null,
          orderId: order.id,
          titleAr: `تحديث دفعة وصل ${receiptNumber}`,
          titleEn: `Payment Receipt ${receiptNumber}`,
          bodyAr:
            summary.remainingIqd === 0
              ? `تم استلام دفعة بقيمة ${input.amountIqd.toLocaleString()} د.ع للطلب ${order.orderNumber} وتم سداد المبلغ بالكامل.`
              : `تم تسجيل دفعة واصلة بقيمة ${input.amountIqd.toLocaleString()} د.ع للطلب ${order.orderNumber}. المتبقي: ${summary.remainingIqd.toLocaleString()} د.ع.`,
          bodyEn: `Payment of ${input.amountIqd} IQD recorded for ${order.orderNumber}. Remaining: ${summary.remainingIqd} IQD.`,
          channel: 'in_app',
          createdByProfileId: actor.profileId,
        });
      }

      // Earn loyalty points on collected payment
      const earnedPoints = calculateLoyaltyPointsEarned(input.amountIqd, 1000);
      if (earnedPoints > 0 && cust) {
        await tx
          .update(customers)
          .set({ loyaltyPoints: cust.loyaltyPoints + earnedPoints, updatedAt: new Date() })
          .where(eq(customers.id, cust.id));

        await tx.insert(loyaltyTransactions).values({
          customerId: cust.id,
          orderId: order.id,
          pointsDelta: earnedPoints,
          txType: 'earn',
          note: `نقاط مكتسبة عن دفعة وصل ${receiptNumber}`,
          createdByProfileId: actor.profileId,
        });
      }

      return { payment: paymentRow, receipt: receiptRow, summary, earnedPoints };
    });

    await writeAuditLog({
      actorProfileId: actor.profileId,
      actorEmail: actor.email,
      actorRole: actor.roles.join(','),
      action: 'RECORD_PAYMENT_AND_RECEIPT',
      targetTable: 'payments',
      targetId: result.payment.id,
      metadata: {
        orderId: input.orderId,
        amountIqd: input.amountIqd,
        receiptNumber: result.receipt.receiptNumber,
      },
      ipAddress: req.ip,
    });

    return res.status(201).json(result);
  } catch (err: unknown) {
    if (err instanceof Error && err.message === 'ORDER_NOT_FOUND') {
      return res.status(404).json({ error: 'الطلب غير موجود' });
    }
    if (err instanceof Error && err.message === 'AMOUNT_EXCEEDS_REMAINING') {
      return res.status(400).json({ error: 'مبلغ الدفعة يتجاوز المتبقي على الطلب' });
    }
    console.error('Payment failed:', err);
    return res.status(500).json({ error: 'تعذر تسجيل الدفعة وإصدار الوصل' });
  }
});

const expenseSchema = z.object({
  entryType: z.enum([
    'operating_expense',
    'personal_withdrawal',
    'asset_purchase',
    'inventory_purchase',
  ]),
  categoryAr: z.string().trim().min(2).max(100),
  description: z.string().trim().min(2).max(300),
  amountIqd: z.number().int().positive(),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  supplierId: z.number().int().positive().optional(),
});

financeAdminRouter.post('/expenses', requirePermission('finance.expense'), async (req: AuthRequest, res) => {
  const parsed = expenseSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'بيانات القيد المالي غير صالحة' });
  }

  const created = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(expenses)
      .values({
        ...parsed.data,
        recordedByProfileId: req.actor!.profileId,
      })
      .returning();

    const debitCode =
      parsed.data.entryType === 'personal_withdrawal'
        ? '3200'
        : parsed.data.entryType === 'asset_purchase'
          ? '1500'
          : parsed.data.entryType === 'inventory_purchase'
            ? '1300'
            : '5000';
    const debitName =
      parsed.data.entryType === 'personal_withdrawal'
        ? 'المسحوبات الشخصية (لا تُحسب كمصروف)'
        : parsed.data.entryType === 'asset_purchase'
          ? 'الأصول والمعدات'
          : parsed.data.entryType === 'inventory_purchase'
            ? 'مخزون المنظفات ومواد التشغيل'
            : 'المصروفات التشغيلية';

    await postDoubleEntryJournal(tx, {
      sourceType:
        parsed.data.entryType === 'personal_withdrawal'
          ? 'withdrawal'
          : parsed.data.entryType === 'inventory_purchase'
            ? 'inventory_purchase'
            : 'expense',
      sourceId: row.id,
      description: `${parsed.data.categoryAr}: ${parsed.data.description}`,
      entryDate: parsed.data.expenseDate,
      createdByProfileId: req.actor!.profileId,
      lines: [
        {
          accountCode: debitCode,
          accountNameAr: debitName,
          debitIqd: parsed.data.amountIqd,
          creditIqd: 0,
          memo: parsed.data.description,
        },
        {
          accountCode: '1010',
          accountNameAr: 'الصندوق النقدي الرئيسي',
          debitIqd: 0,
          creditIqd: parsed.data.amountIqd,
          memo: parsed.data.categoryAr,
        },
      ],
    });

    return row;
  });

  await writeAuditLog({
    actorProfileId: req.actor!.profileId,
    actorEmail: req.actor!.email,
    actorRole: req.actor!.roles.join(','),
    action: 'RECORD_FINANCIAL_ENTRY',
    targetTable: 'expenses',
    targetId: created.id,
    metadata: parsed.data,
    ipAddress: req.ip,
  });

  return res.status(201).json({ expense: created });
});

financeAdminRouter.post('/suppliers', requirePermission('finance.expense'), async (req: AuthRequest, res) => {
  const schema = z.object({
    name: z.string().min(2).max(120),
    phone: z.string().max(30).optional(),
    category: z.string().min(2).max(80),
    suppliedMaterials: z.string().max(240).optional(),
    notes: z.string().max(300).optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'بيانات المورد غير صالحة' });

  const [supplier] = await db.insert(suppliers).values(parsed.data).returning();
  return res.status(201).json({ supplier });
});

const cleaningSupplySchema = z.object({
  itemNameAr: z.string().trim().min(2).max(140),
  unitAr: z.string().trim().min(1).max(40).default('عبوة'),
  quantity: z.number().int().min(1).max(10000).default(1),
  unitCostIqd: z.number().int().positive(),
  supplierName: z.string().trim().min(2).max(120),
  supplierPhone: z.string().trim().min(6).max(30),
  suppliedMaterials: z.string().trim().min(2).max(240),
  paymentType: z.enum(['cash', 'credit']).default('cash'),
  notes: z.string().max(300).optional(),
});

financeAdminRouter.post(
  '/cleaning-supplies',
  requirePermission('finance.expense'),
  async (req: AuthRequest, res) => {
    const parsed = cleaningSupplySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'يرجى التحقق من بيانات مادة التنظيف والمورد والسعر' });
    }

    const input = parsed.data;
    const totalCostIqd = input.quantity * input.unitCostIqd;
    const today = new Date().toISOString().slice(0, 10);

    try {
      const result = await db.transaction(async (tx) => {
        const existingSuppliers = await tx
          .select()
          .from(suppliers)
          .where(eq(suppliers.name, input.supplierName));

        let supplierRow = existingSuppliers[0];
        if (!supplierRow) {
          const [createdSup] = await tx
            .insert(suppliers)
            .values({
              name: input.supplierName,
              phone: input.supplierPhone,
              category: 'منظفات ومواد غسيل',
              suppliedMaterials: input.suppliedMaterials,
              balanceDueIqd: input.paymentType === 'credit' ? totalCostIqd : 0,
              notes: input.notes ?? null,
            })
            .returning();
          supplierRow = createdSup;
        } else {
          const [updatedSup] = await tx
            .update(suppliers)
            .set({
              phone: input.supplierPhone,
              suppliedMaterials: input.suppliedMaterials,
              balanceDueIqd:
                supplierRow.balanceDueIqd + (input.paymentType === 'credit' ? totalCostIqd : 0),
            })
            .where(eq(suppliers.id, supplierRow.id))
            .returning();
          supplierRow = updatedSup;
        }

        const sku = `CLN-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`;
        const [invItem] = await tx
          .insert(inventoryItems)
          .values({
            sku,
            nameAr: input.itemNameAr,
            unitAr: input.unitAr,
            quantityOnHand: input.quantity,
            unitCostIqd: input.unitCostIqd,
            reorderLevel: 3,
            supplierId: supplierRow.id,
          })
          .returning();

        const [expRow] = await tx
          .insert(expenses)
          .values({
            entryType: 'inventory_purchase',
            categoryAr: 'مواد تنظيف وتشغيل',
            description: `${input.itemNameAr} (${input.quantity} ${input.unitAr}) — المورد: ${input.supplierName} (${input.suppliedMaterials})`,
            amountIqd: totalCostIqd,
            supplierId: supplierRow.id,
            recordedByProfileId: req.actor!.profileId,
            expenseDate: today,
          })
          .returning();

        await postDoubleEntryJournal(tx, {
          sourceType: 'inventory_purchase',
          sourceId: expRow.id,
          description: `شراء مواد تنظيف: ${input.itemNameAr} من ${input.supplierName}`,
          entryDate: today,
          createdByProfileId: req.actor!.profileId,
          lines: [
            {
              accountCode: '1300',
              accountNameAr: 'مخزون المنظفات ومواد التشغيل',
              debitIqd: totalCostIqd,
              creditIqd: 0,
              memo: `${input.itemNameAr} × ${input.quantity}`,
            },
            {
              accountCode: input.paymentType === 'credit' ? '2100' : '1010',
              accountNameAr:
                input.paymentType === 'credit'
                  ? 'الذمم الدائنة (الموردون)'
                  : 'الصندوق النقدي الرئيسي',
              debitIqd: 0,
              creditIqd: totalCostIqd,
              memo: `المورد: ${input.supplierName}`,
            },
          ],
        });

        return { supplier: supplierRow, inventoryItem: invItem, expense: expRow, totalCostIqd };
      });

      await writeAuditLog({
        actorProfileId: req.actor!.profileId,
        actorEmail: req.actor!.email,
        actorRole: req.actor!.roles.join(','),
        action: 'ADD_CLEANING_SUPPLY_WITH_SUPPLIER',
        targetTable: 'inventory_items',
        targetId: String(result.inventoryItem.id),
        metadata: input,
        ipAddress: req.ip,
      });

      return res.status(201).json(result);
    } catch (err) {
      console.error('Add cleaning supply failed:', err);
      return res.status(500).json({ error: 'تعذر إضافة مادة التنظيف وربطها بالمالية' });
    }
  },
);

const resetConfirmSchema = z.object({
  confirmText: z.literal('RESET'),
});

financeAdminRouter.post('/reset-orders', async (req: AuthRequest, res) => {
  const actor = req.actor!;
  if (!actor.roles.includes('SUPER_ADMIN') && !actor.roles.includes('ADMIN')) {
    return res.status(403).json({ error: 'تصفير لوحة الطلبات متاح فقط لمدير النظام الأعلى' });
  }
  const parsed = resetConfirmSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'اكتب كلمة RESET لتأكيد تصفير لوحة الطلبات' });
  }

  try {
    await db.transaction(async (tx) => {
      await tx.delete(receipts);
      await tx.delete(payments);
      await tx.delete(invoices);
      await tx.delete(orderPhotos);
      await tx.delete(orderStatusHistory);
      await tx.delete(orderItems);
      await tx.delete(deliveryTasks);
      await tx.delete(loyaltyTransactions);
      await tx.delete(customerNotifications);
      await tx.delete(orders);
      await tx.delete(journalEntryLines);
      await tx.delete(journalEntries);
      await tx.update(accounts).set({ balanceIqd: 0 });
    });

    await writeAuditLog({
      actorProfileId: actor.profileId,
      actorEmail: actor.email,
      actorRole: actor.roles.join(','),
      action: 'RESET_ORDERS_BOARD',
      targetTable: 'orders',
      targetId: 'ALL',
      metadata: { reason: 'Admin requested full orders board reset' },
      ipAddress: req.ip,
    });

    return res.json({ reset: true, message: 'تم تصفير لوحة الطلبات بنجاح' });
  } catch (err) {
    console.error('Reset orders board failed:', err);
    return res.status(500).json({ error: 'تعذر تصفير لوحة الطلبات' });
  }
});

financeAdminRouter.post('/reset-dashboard', async (req: AuthRequest, res) => {
  const actor = req.actor!;
  if (!actor.roles.includes('SUPER_ADMIN') && !actor.roles.includes('ADMIN')) {
    return res.status(403).json({ error: 'تصفير لوحة المؤشرات متاح فقط لمدير النظام الأعلى' });
  }
  const parsed = resetConfirmSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'اكتب كلمة RESET لتأكيد تصفير لوحة المؤشرات المالية' });
  }

  try {
    await db.transaction(async (tx) => {
      await tx.delete(receipts);
      await tx.delete(payments);
      await tx.delete(expenses);
      await tx.delete(journalEntryLines);
      await tx.delete(journalEntries);
      await tx.update(accounts).set({ balanceIqd: 0 });
      await tx.update(suppliers).set({ balanceDueIqd: 0 });
      await tx.update(orders).set({
        paidIqd: 0,
        paymentStatus: 'Unpaid',
        remainingIqd: orders.totalIqd,
      });
    });

    await writeAuditLog({
      actorProfileId: actor.profileId,
      actorEmail: actor.email,
      actorRole: actor.roles.join(','),
      action: 'RESET_FINANCE_DASHBOARD',
      targetTable: 'journal_entries',
      targetId: 'ALL',
      metadata: { reason: 'Admin requested financial dashboard reset to zero' },
      ipAddress: req.ip,
    });

    return res.json({ reset: true, message: 'تم تصفير لوحة المؤشرات المالية بنجاح' });
  } catch (err) {
    console.error('Reset financial dashboard failed:', err);
    return res.status(500).json({ error: 'تعذر تصفير لوحة المؤشرات المالية' });
  }
});

financeAdminRouter.get('/reports/summary', requirePermission('reports.read'), async (_req, res) => {
  try {
    const allOrders = await db
      .select({
        id: orders.id,
        status: orders.status,
        totalIqd: orders.totalIqd,
        paidIqd: orders.paidIqd,
        remainingIqd: orders.remainingIqd,
        createdAt: orders.createdAt,
        buildingCode: buildings.buildingCode,
        categoryCode: buildingCategories.categoryCode,
        floorNumber: apartments.floorNumber,
      })
      .from(orders)
      .leftJoin(apartments, eq(orders.apartmentId, apartments.id))
      .leftJoin(buildings, eq(apartments.buildingId, buildings.id))
      .leftJoin(buildingCategories, eq(buildings.categoryId, buildingCategories.id));

    const allOrderItems = await db
      .select({
        serviceId: orderItems.serviceId,
        serviceNameAr: services.nameAr,
        quantity: orderItems.quantity,
        lineTotalIqd: orderItems.lineTotalIqd,
      })
      .from(orderItems)
      .innerJoin(services, eq(orderItems.serviceId, services.id));

    const allExpenses = await db.select().from(expenses);
    const allInvoices = await db.select().from(invoices);
    const allPayments = await db.select().from(payments);

    const totalOrders = allOrders.length;
    const inProgressCount = allOrders.filter((o) =>
      ['New', 'Pickup Scheduled', 'Received', 'Sorting', 'In Progress', 'Quality Inspection', 'Out for Delivery'].includes(o.status),
    ).length;
    const readyCount = allOrders.filter((o) => o.status === 'Ready').length;
    const deliveredCount = allOrders.filter((o) => o.status === 'Delivered').length;
    const returnedOrReprocessingCount = allOrders.filter((o) =>
      ['Returned', 'Reprocessing'].includes(o.status),
    ).length;

    const completionRatePct =
      totalOrders > 0 ? Number(((deliveredCount / totalOrders) * 100).toFixed(1)) : 0;
    const returnRatePct =
      totalOrders > 0 ? Number(((returnedOrReprocessingCount / totalOrders) * 100).toFixed(1)) : 0;

    const invoicedSalesIqd = allInvoices
      .filter((i) => i.invoiceType === 'order_invoice' && i.status !== 'void')
      .reduce((s, i) => s + i.totalIqd, 0);
    const collectedCashIqd = allPayments
      .filter((p) => p.status === 'Paid')
      .reduce((s, p) => s + p.amountIqd, 0);
    const operatingExpensesIqd = allExpenses
      .filter((e) => e.entryType === 'operating_expense' || e.entryType === 'inventory_purchase')
      .reduce((s, e) => s + e.amountIqd, 0);
    const personalWithdrawalsIqd = allExpenses
      .filter((e) => e.entryType === 'personal_withdrawal')
      .reduce((s, e) => s + e.amountIqd, 0);

    const financial = computeFinancialMetrics({
      invoicedSalesIqd,
      collectedCashIqd,
      operatingExpensesIqd,
      personalWithdrawalsIqd,
    });

    const avgOrderValueIqd = totalOrders > 0 ? Math.round(invoicedSalesIqd / totalOrders) : 0;

    const byCategory = new Map<string, { categoryCode: string; orders: number; salesIqd: number }>();
    const byBuilding = new Map<string, { buildingCode: string; orders: number; salesIqd: number }>();

    for (const o of allOrders) {
      if (o.categoryCode) {
        const cur = byCategory.get(o.categoryCode) ?? { categoryCode: o.categoryCode, orders: 0, salesIqd: 0 };
        cur.orders += 1;
        cur.salesIqd += o.totalIqd;
        byCategory.set(o.categoryCode, cur);
      }
      if (o.buildingCode) {
        const cur = byBuilding.get(o.buildingCode) ?? { buildingCode: o.buildingCode, orders: 0, salesIqd: 0 };
        cur.orders += 1;
        cur.salesIqd += o.totalIqd;
        byBuilding.set(o.buildingCode, cur);
      }
    }

    const topServicesMap = new Map<string, { nameAr: string; quantity: number; revenueIqd: number }>();
    for (const item of allOrderItems) {
      const cur = topServicesMap.get(item.serviceNameAr) ?? {
        nameAr: item.serviceNameAr,
        quantity: 0,
        revenueIqd: 0,
      };
      cur.quantity += item.quantity;
      cur.revenueIqd += item.lineTotalIqd;
      topServicesMap.set(item.serviceNameAr, cur);
    }

    return res.json({
      kpis: {
        totalOrders,
        inProgressCount,
        readyCount,
        deliveredCount,
        completionRatePct,
        returnRatePct,
        avgOrderValueIqd,
      },
      financial,
      byCategory: Array.from(byCategory.values()),
      byBuilding: Array.from(byBuilding.values()).sort((a, b) => b.orders - a.orders).slice(0, 12),
      topServices: Array.from(topServicesMap.values()).sort((a, b) => b.revenueIqd - a.revenueIqd),
    });
  } catch (err) {
    console.error('Reports failed:', err);
    return res.status(500).json({ error: 'تعذر احتساب التقارير' });
  }
});
