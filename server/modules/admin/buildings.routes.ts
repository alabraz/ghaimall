import { Router } from 'express';
import { asc, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../../src/db/index.ts';
import {
  apartments,
  buildingCategories,
  buildingFloors,
  buildings,
  customerAddresses,
  customers,
  profiles,
  residentialComplexes,
  roles,
  userRoles,
} from '../../../src/db/schema.ts';
import { adminAuth } from '../../../src/lib/firebase-admin.ts';
import { requireAuth, requirePermission, type AuthRequest } from '../../middleware/auth.ts';
import { writeAuditLog } from '../../utils/audit.ts';
import { hashPassword } from '../../utils/passwordAuth.ts';

export const buildingsAdminRouter = Router();

buildingsAdminRouter.use(requireAuth);

buildingsAdminRouter.get('/explorer', requirePermission('buildings.read'), async (req, res) => {
  try {
    const categoryFilter = typeof req.query.category === 'string' ? req.query.category : undefined;
    const searchQuery = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    const [complex] = await db.select().from(residentialComplexes).limit(1);
    const categories = await db
      .select()
      .from(buildingCategories)
      .orderBy(asc(buildingCategories.categoryCode));

    const allBuildings = await db
      .select({
        id: buildings.id,
        complexId: buildings.complexId,
        categoryId: buildings.categoryId,
        categoryCode: buildingCategories.categoryCode,
        buildingCode: buildings.buildingCode,
        totalFloors: buildings.totalFloors,
        apartmentsPerFloor: buildings.apartmentsPerFloor,
        totalApartments: buildings.totalApartments,
        isActive: buildings.isActive,
      })
      .from(buildings)
      .innerJoin(buildingCategories, eq(buildings.categoryId, buildingCategories.id))
      .orderBy(asc(buildings.id));

    const filteredBuildings = allBuildings.filter((b) => {
      if (categoryFilter && b.categoryCode !== categoryFilter) return false;
      if (searchQuery && !b.buildingCode.toLowerCase().includes(searchQuery)) return false;
      return true;
    });

    const occupiedCountRows = await db
      .select({ id: apartments.id })
      .from(apartments)
      .where(eq(apartments.occupancyStatus, 'occupied'));

    return res.json({
      complex,
      categories,
      buildings: filteredBuildings,
      stats: {
        totalCategories: categories.length,
        totalBuildings: allBuildings.length,
        totalApartments: allBuildings.reduce((acc, b) => acc + b.totalApartments, 0),
        occupiedApartments: occupiedCountRows.length,
      },
    });
  } catch (err) {
    console.error('Building explorer failed:', err);
    return res.status(500).json({ error: 'تعذر تحميل مستكشف الأبنية' });
  }
});

buildingsAdminRouter.get('/:buildingId/details', requirePermission('buildings.read'), async (req, res) => {
  const buildingId = Number(req.params.buildingId);
  if (!Number.isInteger(buildingId) || buildingId <= 0) {
    return res.status(400).json({ error: 'معرف البناية غير صالح' });
  }

  try {
    const [building] = await db.select().from(buildings).where(eq(buildings.id, buildingId));
    if (!building) {
      return res.status(404).json({ error: 'البناية غير موجودة' });
    }

    // Top-to-bottom floors ordering
    const floors = await db
      .select()
      .from(buildingFloors)
      .where(eq(buildingFloors.buildingId, buildingId))
      .orderBy(desc(buildingFloors.floorNumber));

    const apts = await db
      .select()
      .from(apartments)
      .where(eq(apartments.buildingId, buildingId))
      .orderBy(desc(apartments.floorNumber), asc(apartments.unitSequence));

    const residentLinks = await db
      .select({
        addressId: customerAddresses.id,
        apartmentId: customerAddresses.apartmentId,
        residencyType: customerAddresses.residencyType,
        isPrimary: customerAddresses.isPrimary,
        customerId: customers.id,
        profileId: customers.profileId,
        customerCode: customers.customerCode,
        fullName: customers.fullName,
        email: customers.email,
        primaryPhone: customers.primaryPhone,
        loyaltyPoints: customers.loyaltyPoints,
      })
      .from(customerAddresses)
      .innerJoin(customers, eq(customerAddresses.customerId, customers.id))
      .innerJoin(apartments, eq(customerAddresses.apartmentId, apartments.id))
      .where(eq(apartments.buildingId, buildingId));

    return res.json({ building, floors, apartments: apts, residentLinks });
  } catch (err) {
    console.error('Building details error:', err);
    return res.status(500).json({ error: 'تعذر تحميل تفاصيل البناية والشقق' });
  }
});

const linkResidentSchema = z.object({
  customerId: z.string().uuid(),
  apartmentId: z.number().int().positive(),
  residencyType: z.enum(['owner', 'tenant']),
});

buildingsAdminRouter.post('/link-resident', requirePermission('customers.write'), async (req: AuthRequest, res) => {
  const parsed = linkResidentSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'بيانات الربط غير صالحة' });
  }

  try {
    await db.transaction(async (tx) => {
      await tx
        .insert(customerAddresses)
        .values({
          customerId: parsed.data.customerId,
          apartmentId: parsed.data.apartmentId,
          residencyType: parsed.data.residencyType,
          isPrimary: true,
        })
        .onConflictDoUpdate({
          target: [customerAddresses.customerId, customerAddresses.apartmentId],
          set: { residencyType: parsed.data.residencyType },
        });

      await tx
        .update(apartments)
        .set({ occupancyStatus: 'occupied' })
        .where(eq(apartments.id, parsed.data.apartmentId));
    });

    await writeAuditLog({
      actorProfileId: req.actor!.profileId,
      actorEmail: req.actor!.email,
      actorRole: req.actor!.roles.join(','),
      action: 'LINK_CUSTOMER_APARTMENT',
      targetTable: 'customer_addresses',
      targetId: `${parsed.data.customerId}:${parsed.data.apartmentId}`,
      metadata: parsed.data,
      ipAddress: req.ip,
    });

    return res.json({ linked: true });
  } catch (err) {
    console.error('Link resident error:', err);
    return res.status(500).json({ error: 'تعذر ربط العميل بالشقة' });
  }
});

const createApartmentAccountSchema = z.object({
  apartmentId: z.number().int().positive(),
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  password: z.string().min(6).max(128),
  phone: z.string().trim().min(8).max(20),
  residencyType: z.enum(['owner', 'tenant']).default('tenant'),
});

buildingsAdminRouter.post('/apartment-account', requirePermission('customers.write'), async (req: AuthRequest, res) => {
  const actor = req.actor!;
  const parsed = createApartmentAccountSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: 'يرجى إدخال الاسم، الإيميل الرسمي، كلمة المرور (6 أحرف على الأقل)، ورقم الهاتف بشكل صحيح',
    });
  }

  const input = parsed.data;
  const normalizedEmail = input.email.toLowerCase();

  try {
    const existingEmail = await db
      .select({ id: profiles.id })
      .from(profiles)
      .where(sql`lower(${profiles.email}) = ${normalizedEmail}`)
      .limit(1);

    if (existingEmail.length > 0) {
      return res.status(409).json({ error: 'هذا البريد الرسمي مستخدم لحساب آخر بالفعل' });
    }

    const passwordHash = hashPassword(input.password);
    let firebaseUid = `local:${Date.now()}:${Math.random().toString(36).slice(2, 8)}`;

    try {
      const fbUser = await adminAuth.createUser({
        email: normalizedEmail,
        password: input.password,
        displayName: input.fullName,
      });
      firebaseUid = fbUser.uid;
    } catch {
      // Safe fallback to local scrypt-verified Cloud SQL profile
    }

    const result = await db.transaction(async (tx) => {
      const [apt] = await tx
        .select()
        .from(apartments)
        .where(eq(apartments.id, input.apartmentId));
      if (!apt) throw new Error('APARTMENT_NOT_FOUND');

      const [profile] = await tx
        .insert(profiles)
        .values({
          firebaseUid,
          fullName: input.fullName,
          email: normalizedEmail,
          passwordHash,
          phone: input.phone,
          phoneVerified: false,
          phoneVerificationMethod: 'admin_provisioned',
          accountType: 'CUSTOMER',
          isActive: true,
        })
        .returning({
          id: profiles.id,
          fullName: profiles.fullName,
          email: profiles.email,
          phone: profiles.phone,
        });

      const [roleRow] = await tx.select().from(roles).where(eq(roles.code, 'CUSTOMER'));
      if (roleRow) {
        await tx.insert(userRoles).values({
          profileId: profile.id,
          roleId: roleRow.id,
          assignedByProfileId: actor.profileId,
        });
      }

      const [cust] = await tx
        .insert(customers)
        .values({
          profileId: profile.id,
          customerCode: `GHM-C-${Math.floor(10000 + Math.random() * 89999)}`,
          fullName: input.fullName,
          email: normalizedEmail,
          primaryPhone: input.phone,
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

      return { profile, customer: cust };
    });

    await writeAuditLog({
      actorProfileId: actor.profileId,
      actorEmail: actor.email,
      actorRole: actor.roles.join(','),
      action: 'CREATE_APARTMENT_ACCOUNT',
      targetTable: 'profiles',
      targetId: result.profile.id,
      metadata: {
        email: normalizedEmail,
        phone: input.phone,
        apartmentId: input.apartmentId,
        residencyType: input.residencyType,
      },
      ipAddress: req.ip,
    });

    return res.status(201).json(result);
  } catch (err: unknown) {
    if (err instanceof Error && err.message === 'APARTMENT_NOT_FOUND') {
      return res.status(404).json({ error: 'الشقة غير موجودة' });
    }
    console.error('Create apartment account failed:', err);
    return res.status(500).json({ error: 'تعذر إنشاء حساب الشقة' });
  }
});

const editApartmentAccountSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  phone: z.string().trim().min(8).max(20),
  residencyType: z.enum(['owner', 'tenant']),
  apartmentId: z.number().int().positive(),
  newPassword: z.string().min(6).max(128).optional().or(z.literal('')),
});

buildingsAdminRouter.patch(
  '/apartment-account/:profileId',
  requirePermission('customers.write'),
  async (req: AuthRequest, res) => {
    const actor = req.actor!;
    const parsed = editApartmentAccountSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'بيانات تعديل حساب الشقة غير صالحة' });
    }

    const input = parsed.data;
    const normalizedEmail = input.email.toLowerCase();

    try {
      const [profileRow] = await db
        .select()
        .from(profiles)
        .where(eq(profiles.id, req.params.profileId));
      if (!profileRow) {
        return res.status(404).json({ error: 'حساب المقيم غير موجود' });
      }

      if ((profileRow.email || '').toLowerCase() !== normalizedEmail) {
        const conflict = await db
          .select({ id: profiles.id })
          .from(profiles)
          .where(sql`lower(${profiles.email}) = ${normalizedEmail}`)
          .limit(1);
        if (conflict.length > 0 && conflict[0].id !== profileRow.id) {
          return res.status(409).json({ error: 'البريد الرسمي الجديد مستخدم لحساب آخر بالفعل' });
        }
      }

      const nextPasswordHash =
        input.newPassword && input.newPassword.length >= 6
          ? hashPassword(input.newPassword)
          : profileRow.passwordHash;

      if (input.newPassword && input.newPassword.length >= 6 && profileRow.firebaseUid && !profileRow.firebaseUid.startsWith('local:')) {
        try {
          await adminAuth.updateUser(profileRow.firebaseUid, {
            email: normalizedEmail,
            password: input.newPassword,
            displayName: input.fullName,
          });
        } catch {
          // Local Cloud SQL password hash stays authoritative
        }
      }

      const updated = await db.transaction(async (tx) => {
        const [updatedProfile] = await tx
          .update(profiles)
          .set({
            fullName: input.fullName,
            email: normalizedEmail,
            phone: input.phone,
            passwordHash: nextPasswordHash,
            updatedAt: new Date(),
          })
          .where(eq(profiles.id, profileRow.id))
          .returning({
            id: profiles.id,
            fullName: profiles.fullName,
            email: profiles.email,
            phone: profiles.phone,
          });

        const [cust] = await tx
          .update(customers)
          .set({
            fullName: input.fullName,
            email: normalizedEmail,
            primaryPhone: input.phone,
            updatedAt: new Date(),
          })
          .where(eq(customers.profileId, profileRow.id))
          .returning();

        if (cust) {
          await tx
            .update(customerAddresses)
            .set({ residencyType: input.residencyType })
            .where(eq(customerAddresses.customerId, cust.id));
        }

        return { profile: updatedProfile, customer: cust };
      });

      await writeAuditLog({
        actorProfileId: actor.profileId,
        actorEmail: actor.email,
        actorRole: actor.roles.join(','),
        action: 'UPDATE_APARTMENT_ACCOUNT',
        targetTable: 'profiles',
        targetId: profileRow.id,
        metadata: {
          email: normalizedEmail,
          phone: input.phone,
          residencyType: input.residencyType,
          passwordReset: Boolean(input.newPassword && input.newPassword.length >= 6),
        },
        ipAddress: req.ip,
      });

      return res.json(updated);
    } catch (err) {
      console.error('Update apartment account failed:', err);
      return res.status(500).json({ error: 'تعذر تحديث بيانات حساب الشقة' });
    }
  },
);
