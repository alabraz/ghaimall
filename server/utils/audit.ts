import { db } from '../../src/db/index.ts';
import { auditLogs } from '../../src/db/schema.ts';

export interface AuditEntryInput {
  actorProfileId?: string | null;
  actorEmail?: string | null;
  actorRole?: string | null;
  action: string;
  targetTable: string;
  targetId?: string | null;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
}

export async function writeAuditLog(entry: AuditEntryInput): Promise<void> {
  try {
    await db.insert(auditLogs).values({
      actorProfileId: entry.actorProfileId ?? null,
      actorEmail: entry.actorEmail ?? null,
      actorRole: entry.actorRole ?? null,
      action: entry.action,
      targetTable: entry.targetTable,
      targetId: entry.targetId ?? null,
      metadata: entry.metadata ?? {},
      ipAddress: entry.ipAddress ?? null,
    });
  } catch (err) {
    console.error('Audit log insert failed:', err);
  }
}
