import { eq } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { accounts, journalEntries, journalEntryLines } from '../../src/db/schema.ts';
import { validateDoubleEntryLines, type DoubleEntryLineInput } from '../../src/utils/domainRules.ts';

type DbExecutor = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

const ACCOUNT_DEFAULTS: Record<string, { nameAr: string; accountType: string }> = {
  '1010': { nameAr: 'الصندوق النقدي الرئيسي', accountType: 'cash_register' },
  '1020': { nameAr: 'الحساب البنكي للمغسلة', accountType: 'bank' },
  '1030': { nameAr: 'محفظة SuperQi الإلكترونية', accountType: 'electronic_wallet' },
  '1040': { nameAr: 'محفظة ZainCash الإلكترونية', accountType: 'electronic_wallet' },
  '1100': { nameAr: 'الذمم المدينة (مستحقات العملاء)', accountType: 'receivable' },
  '1300': { nameAr: 'مخزون المنظفات ومواد التشغيل', accountType: 'asset' },
  '1500': { nameAr: 'الأصول والمعدات', accountType: 'asset' },
  '2100': { nameAr: 'الذمم الدائنة (الموردون)', accountType: 'payable' },
  '3200': { nameAr: 'المسحوبات الشخصية (لا تُحسب كمصروف)', accountType: 'equity_withdrawal' },
  '4000': { nameAr: 'إيرادات خدمات الغسيل', accountType: 'revenue' },
  '5000': { nameAr: 'المصروفات التشغيلية', accountType: 'expense' },
};

export async function ensureAccountByCode(tx: DbExecutor, code: string, fallbackNameAr?: string) {
  const [existing] = await tx.select().from(accounts).where(eq(accounts.code, code));
  if (existing) return existing;

  const meta = ACCOUNT_DEFAULTS[code] ?? {
    nameAr: fallbackNameAr || `حساب ${code}`,
    accountType: 'asset',
  };

  const [created] = await tx
    .insert(accounts)
    .values({
      code,
      nameAr: meta.nameAr,
      accountType: meta.accountType,
      balanceIqd: 0,
      isActive: true,
    })
    .returning();
  return created;
}

export async function postDoubleEntryJournal(
  tx: DbExecutor,
  params: {
    sourceType: 'invoice' | 'payment' | 'expense' | 'inventory_purchase' | 'withdrawal' | 'adjustment';
    sourceId?: string | null;
    description: string;
    entryDate?: string;
    createdByProfileId?: string | null;
    lines: DoubleEntryLineInput[];
  },
) {
  const { totalDebitIqd, totalCreditIqd } = validateDoubleEntryLines(params.lines);
  const entryDate = params.entryDate || new Date().toISOString().slice(0, 10);
  const entryNumber = `JE-${entryDate.replace(/-/g, '')}-${Math.floor(10000 + Math.random() * 89999)}`;

  const [entry] = await tx
    .insert(journalEntries)
    .values({
      entryNumber,
      entryDate,
      sourceType: params.sourceType,
      sourceId: params.sourceId ?? null,
      description: params.description,
      totalDebitIqd,
      totalCreditIqd,
      createdByProfileId: params.createdByProfileId ?? null,
    })
    .returning();

  for (const line of params.lines) {
    const acc = await ensureAccountByCode(tx, line.accountCode, line.accountNameAr);
    const dr = Math.max(0, Math.round(line.debitIqd));
    const cr = Math.max(0, Math.round(line.creditIqd));

    await tx.insert(journalEntryLines).values({
      journalEntryId: entry.id,
      accountId: acc.id,
      accountCode: acc.code,
      accountNameAr: acc.nameAr,
      debitIqd: dr,
      creditIqd: cr,
      memo: line.memo ?? null,
    });

    const isCreditNormal = acc.accountType === 'payable' || acc.accountType === 'revenue';
    const delta = isCreditNormal ? cr - dr : dr - cr;
    await tx
      .update(accounts)
      .set({ balanceIqd: acc.balanceIqd + delta })
      .where(eq(accounts.id, acc.id));
  }

  return entry;
}
