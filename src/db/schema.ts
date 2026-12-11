import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

// ============================================================================
// 1. USERS, PROFILES & RBAC
// ============================================================================

export const profiles = pgTable(
  'profiles',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    supabaseUserId: uuid('supabase_user_id').unique(),
    fullName: text('full_name').notNull(),
    username: text('username').unique(),
    email: text('email'),
    passwordHash: text('password_hash'),
    phone: text('phone'),
    phoneVerified: boolean('phone_verified').notNull().default(false),
    phoneVerificationMethod: text('phone_verification_method').notNull().default('unverified'),
    accountType: text('account_type').notNull().default('CUSTOMER'), // CUSTOMER | EMPLOYEE | ADMIN
    role: text('role').notNull().default('customer'), // customer | staff | admin | super_admin
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('profiles_email_unique_idx').on(table.email)],
);

export const roles = pgTable('roles', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  nameAr: text('name_ar').notNull(),
  nameEn: text('name_en').notNull(),
  description: text('description'),
  isSystem: boolean('is_system').notNull().default(true),
});

export const permissions = pgTable('permissions', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  module: text('module').notNull(),
  descriptionAr: text('description_ar').notNull(),
});

export const rolePermissions = pgTable(
  'role_permissions',
  {
    id: serial('id').primaryKey(),
    roleId: integer('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    permissionId: integer('permission_id')
      .notNull()
      .references(() => permissions.id, { onDelete: 'cascade' }),
  },
  (table) => [uniqueIndex('role_permissions_unique_idx').on(table.roleId, table.permissionId)],
);

export const userRoles = pgTable(
  'user_roles',
  {
    id: serial('id').primaryKey(),
    profileId: uuid('profile_id')
      .notNull()
      .references(() => profiles.id, { onDelete: 'cascade' }),
    roleId: integer('role_id')
      .notNull()
      .references(() => roles.id, { onDelete: 'cascade' }),
    assignedByProfileId: uuid('assigned_by_profile_id').references(() => profiles.id),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('user_roles_unique_idx').on(table.profileId, table.roleId)],
);

export const employees = pgTable('employees', {
  id: uuid('id').defaultRandom().primaryKey(),
  profileId: uuid('profile_id')
    .notNull()
    .unique()
    .references(() => profiles.id, { onDelete: 'cascade' }),
  employeeCode: text('employee_code').notNull().unique(),
  jobTitle: text('job_title').notNull(),
  department: text('department').notNull(),
  branch: text('branch').notNull().default('دار السلام - بغداد'),
  canCreateEmployees: boolean('can_create_employees').notNull().default(false),
  canCreateCustomers: boolean('can_create_customers').notNull().default(true),
  financialAccessScope: text('financial_access_scope').notNull().default('none'), // none | collection | full
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const customers = pgTable('customers', {
  id: uuid('id').defaultRandom().primaryKey(),
  profileId: uuid('profile_id')
    .unique()
    .references(() => profiles.id, { onDelete: 'set null' }),
  customerCode: text('customer_code').notNull().unique(),
  fullName: text('full_name').notNull(),
  email: text('email'),
  primaryPhone: text('primary_phone').notNull(),
  secondaryPhone: text('secondary_phone'),
  notes: text('notes'),
  loyaltyPoints: integer('loyalty_points').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// ============================================================================
// 2. DAR AL-SALAM RESIDENTIAL COMPLEX (5 Categories, 36 Buildings, 3,224 Apts)
// ============================================================================

export const residentialComplexes = pgTable('residential_complexes', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  nameAr: text('name_ar').notNull(),
  nameEn: text('name_en').notNull(),
  location: text('location').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const buildingCategories = pgTable('building_categories', {
  id: serial('id').primaryKey(),
  complexId: integer('complex_id')
    .notNull()
    .references(() => residentialComplexes.id, { onDelete: 'cascade' }),
  categoryCode: text('category_code').notNull().unique(), // A | B | C | D | E
  nameAr: text('name_ar').notNull(),
  apartmentsPerFloor: integer('apartments_per_floor').notNull(),
  expectedBuildingsCount: integer('expected_buildings_count').notNull(),
  expectedApartmentsCount: integer('expected_apartments_count').notNull(),
});

export const buildings = pgTable(
  'buildings',
  {
    id: serial('id').primaryKey(),
    complexId: integer('complex_id')
      .notNull()
      .references(() => residentialComplexes.id, { onDelete: 'cascade' }),
    categoryId: integer('category_id')
      .notNull()
      .references(() => buildingCategories.id, { onDelete: 'restrict' }),
    buildingCode: text('building_code').notNull(),
    totalFloors: integer('total_floors').notNull(),
    apartmentsPerFloor: integer('apartments_per_floor').notNull(),
    totalApartments: integer('total_apartments').notNull(),
    isActive: boolean('is_active').notNull().default(true),
  },
  (table) => [uniqueIndex('buildings_complex_code_idx').on(table.complexId, table.buildingCode)],
);

export const buildingFloors = pgTable(
  'building_floors',
  {
    id: serial('id').primaryKey(),
    buildingId: integer('building_id')
      .notNull()
      .references(() => buildings.id, { onDelete: 'cascade' }),
    floorNumber: integer('floor_number').notNull(), // >= 1 (never 0)
  },
  (table) => [uniqueIndex('building_floors_unique_idx').on(table.buildingId, table.floorNumber)],
);

export const apartments = pgTable(
  'apartments',
  {
    id: serial('id').primaryKey(),
    buildingId: integer('building_id')
      .notNull()
      .references(() => buildings.id, { onDelete: 'cascade' }),
    floorId: integer('floor_id')
      .notNull()
      .references(() => buildingFloors.id, { onDelete: 'cascade' }),
    floorNumber: integer('floor_number').notNull(),
    unitSequence: integer('unit_sequence').notNull(),
    apartmentNumber: text('apartment_number').notNull(),
    occupancyStatus: text('occupancy_status').notNull().default('unregistered'), // unregistered | occupied
  },
  (table) => [
    uniqueIndex('apartments_building_number_idx').on(table.buildingId, table.apartmentNumber),
    uniqueIndex('apartments_floor_seq_idx').on(table.floorId, table.unitSequence),
  ],
);

export const customerAddresses = pgTable(
  'customer_addresses',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    customerId: uuid('customer_id')
      .notNull()
      .references(() => customers.id, { onDelete: 'cascade' }),
    apartmentId: integer('apartment_id')
      .notNull()
      .references(() => apartments.id, { onDelete: 'restrict' }),
    residencyType: text('residency_type').notNull().default('tenant'), // owner | tenant
    isPrimary: boolean('is_primary').notNull().default(true),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('customer_addresses_unique_idx').on(table.customerId, table.apartmentId)],
);

// ============================================================================
// 3. SERVICES, GARMENTS & PRICING
// ============================================================================

export const services = pgTable('services', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  nameAr: text('name_ar').notNull(),
  nameEn: text('name_en').notNull(),
  descriptionAr: text('description_ar').notNull(),
  descriptionEn: text('description_en').notNull(),
  imageUrl: text('image_url'),
  pricingMethod: text('pricing_method').notNull().default('per_piece'), // per_piece | per_kg | per_sqm | flat
  basePriceIqd: integer('base_price_iqd').notNull(),
  estimatedHours: integer('estimated_hours').notNull().default(24),
  termsAr: text('terms_ar'),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const serviceItems = pgTable('service_items', {
  id: serial('id').primaryKey(),
  serviceId: integer('service_id')
    .notNull()
    .references(() => services.id, { onDelete: 'cascade' }),
  nameAr: text('name_ar').notNull(),
  nameEn: text('name_en').notNull(),
  descriptionAr: text('description_ar'),
  descriptionEn: text('description_en'),
  unitLabelAr: text('unit_label_ar').notNull().default('قطعة'),
  imageUrl: text('image_url'),
  pricingMethod: text('pricing_method').notNull().default('per_piece'), // per_piece | per_pair | per_kg | per_sqm | per_linear_m | flat | inspection
  requiresFabric: boolean('requires_fabric').notNull().default(false),
  requiresDimensions: boolean('requires_dimensions').notNull().default(false),
  requiresWeight: boolean('requires_weight').notNull().default(false),
  priceIqd: integer('price_iqd').notNull(),
  costIqd: integer('cost_iqd').notNull().default(0),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
});

export const fabrics = pgTable('fabrics', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  nameAr: text('name_ar').notNull(),
  nameEn: text('name_en').notNull(),
  category: text('category').notNull().default('natural'), // natural | synthetic | blended_special
  careNotesAr: text('care_notes_ar'),
  careNotesEn: text('care_notes_en'),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const itemFabrics = pgTable(
  'item_fabrics',
  {
    id: serial('id').primaryKey(),
    serviceItemId: integer('service_item_id')
      .notNull()
      .references(() => serviceItems.id, { onDelete: 'cascade' }),
    fabricId: integer('fabric_id')
      .notNull()
      .references(() => fabrics.id, { onDelete: 'cascade' }),
    isRequired: boolean('is_required').notNull().default(false),
    priceDeltaIqd: integer('price_delta_iqd').notNull().default(0),
    isActive: boolean('is_active').notNull().default(true),
  },
  (table) => [uniqueIndex('item_fabrics_unique_idx').on(table.serviceItemId, table.fabricId)],
);

export const serviceOptions = pgTable('service_options', {
  id: serial('id').primaryKey(),
  serviceId: integer('service_id')
    .notNull()
    .references(() => services.id, { onDelete: 'cascade' }),
  serviceItemId: integer('service_item_id').references(() => serviceItems.id, { onDelete: 'cascade' }),
  code: text('code').notNull().unique(),
  nameAr: text('name_ar').notNull(),
  nameEn: text('name_en').notNull(),
  optionType: text('option_type').notNull().default('care'), // material | care | addon
  priceDeltaIqd: integer('price_delta_iqd').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
});

export const serviceAvailability = pgTable(
  'service_availability',
  {
    id: serial('id').primaryKey(),
    entityType: text('entity_type').notNull(), // service | item
    entityId: integer('entity_id').notNull(),
    status: text('status').notNull().default('available'), // available | unavailable | paused | restricted
    acceptOrders: boolean('accept_orders').notNull().default(true),
    isVisible: boolean('is_visible').notNull().default(true),
    pauseReasonAr: text('pause_reason_ar'),
    customerMessageAr: text('customer_message_ar'),
    pausedFrom: timestamp('paused_from', { withTimezone: true }),
    resumeAt: timestamp('resume_at', { withTimezone: true }),
    maxQtyPerOrder: integer('max_qty_per_order'),
    updatedByProfileId: uuid('updated_by_profile_id').references(() => profiles.id, { onDelete: 'set null' }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex('service_availability_entity_idx').on(table.entityType, table.entityId)],
);

export const pricingRules = pgTable('pricing_rules', {
  id: serial('id').primaryKey(),
  titleAr: text('title_ar').notNull(),
  ruleType: text('rule_type').notNull(), // delivery_fee | discount_percent | discount_fixed | express_surcharge
  value: integer('value').notNull(),
  minOrderIqd: integer('min_order_iqd').notNull().default(0),
  categoryCode: text('category_code'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// ============================================================================
// 4. ORDERS, LIFECYCLE HISTORY, PHOTOS & DELIVERY
// ============================================================================

export const orders = pgTable('orders', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderNumber: text('order_number').notNull().unique(),
  customerId: uuid('customer_id')
    .notNull()
    .references(() => customers.id, { onDelete: 'restrict' }),
  apartmentId: integer('apartment_id').references(() => apartments.id, { onDelete: 'set null' }),
  serviceMode: text('service_mode').notNull().default('pickup_delivery'), // pickup_delivery | direct_dropoff
  urgencyTier: text('urgency_tier').notNull().default('standard_48h'), // standard_48h | express_24h
  status: text('status').notNull().default('New'),
  paymentStatus: text('payment_status').notNull().default('Unpaid'),
  paymentMethod: text('payment_method').notNull().default('cash_on_delivery'), // cash_on_delivery | cash_at_store (legacy rows may contain historical methods)
  subtotalIqd: integer('subtotal_iqd').notNull().default(0),
  discountIqd: integer('discount_iqd').notNull().default(0),
  deliveryFeeIqd: integer('delivery_fee_iqd').notNull().default(0),
  urgencyFeeIqd: integer('urgency_fee_iqd').notNull().default(0),
  totalIqd: integer('total_iqd').notNull().default(0),
  paidIqd: integer('paid_iqd').notNull().default(0),
  remainingIqd: integer('remaining_iqd').notNull().default(0),
  pickupScheduledAt: timestamp('pickup_scheduled_at', { withTimezone: true }),
  deliveryScheduledAt: timestamp('delivery_scheduled_at', { withTimezone: true }),
  expectedReadyAt: timestamp('expected_ready_at', { withTimezone: true }),
  assignedEmployeeId: uuid('assigned_employee_id').references(() => employees.id),
  assignedCourierId: uuid('assigned_courier_id').references(() => employees.id),
  customerLat: text('customer_lat'),
  customerLng: text('customer_lng'),
  locationAccuracyM: integer('location_accuracy_m'),
  locationVerified: boolean('location_verified').notNull().default(false),
  pickupCourierStatus: text('pickup_courier_status').notNull().default('awaiting_dispatch'), // awaiting_dispatch | en_route | picked_up | handed_to_ghayma
  pickupConfirmedByName: text('pickup_confirmed_by_name'),
  pickupConfirmedAt: timestamp('pickup_confirmed_at', { withTimezone: true }),
  notes: text('notes'),
  qrToken: text('qr_token').notNull().unique(),
  source: text('source').notNull().default('web_booking'),
  deliveredAt: timestamp('delivered_at', { withTimezone: true }),
  deliveredByProfileId: uuid('delivered_by_profile_id').references(() => profiles.id, {
    onDelete: 'set null',
  }),
  deliveredByName: text('delivered_by_name'),
  mediaDeleteScheduledAt: timestamp('media_delete_scheduled_at', { withTimezone: true }),
  mediaDeletedAt: timestamp('media_deleted_at', { withTimezone: true }),
  mediaDeletionStatus: text('media_deletion_status').notNull().default('none'), // none | scheduled | cancelled | deleted | failed
  clientIdempotencyKey: text('client_idempotency_key'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
},
  (table) => [uniqueIndex('orders_client_idempotency_idx').on(table.clientIdempotencyKey)],
);

export const orderItems = pgTable('order_items', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderId: uuid('order_id')
    .notNull()
    .references(() => orders.id, { onDelete: 'cascade' }),
  serviceId: integer('service_id')
    .notNull()
    .references(() => services.id, { onDelete: 'restrict' }),
  serviceItemId: integer('service_item_id').references(() => serviceItems.id, {
    onDelete: 'set null',
  }),
  fabricId: integer('fabric_id').references(() => fabrics.id, { onDelete: 'set null' }),
  fabricNameAr: text('fabric_name_ar'),
  pricingMethod: text('pricing_method').default('per_piece'),
  attributesJson: jsonb('attributes_json').$type<Record<string, unknown>>(),
  dimensionsJson: jsonb('dimensions_json').$type<Record<string, unknown>>(),
  optionsJson: jsonb('options_json').$type<Array<Record<string, unknown>>>(),
  itemNameAr: text('item_name_ar').notNull(),
  quantity: integer('quantity').notNull().default(1),
  unitPriceIqd: integer('unit_price_iqd').notNull(),
  lineTotalIqd: integer('line_total_iqd').notNull(),
  notes: text('notes'),
});

export const orderStatusHistory = pgTable('order_status_history', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderId: uuid('order_id')
    .notNull()
    .references(() => orders.id, { onDelete: 'cascade' }),
  previousStatus: text('previous_status'),
  newStatus: text('new_status').notNull(),
  changedByProfileId: uuid('changed_by_profile_id').references(() => profiles.id),
  changedByName: text('changed_by_name').notNull(),
  note: text('note'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const orderPhotos = pgTable(
  'order_photos',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    orderItemId: uuid('order_item_id').references(() => orderItems.id, { onDelete: 'set null' }),
    stage: text('stage').notNull(), // Customer Booking | Before Pickup | Direct Reception | During Processing | Quality Inspection | Before Delivery | Customer Complaint
    storagePath: text('storage_path').notNull(),
    storageProvider: text('storage_provider').notNull().default('supabase'), // supabase | local
    bucketName: text('bucket_name'),
    objectKey: text('object_key'),
    sha256Hash: text('sha256_hash'),
    mimeType: text('mime_type').notNull(),
    sizeBytes: integer('size_bytes').notNull(),
    damageNotes: text('damage_notes'),
    isCustomerVisible: boolean('is_customer_visible').notNull().default(true),
    deleteScheduledAt: timestamp('delete_scheduled_at', { withTimezone: true }),
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    deletionStatus: text('deletion_status').notNull().default('active'), // active | scheduled | cancelled | deleted | failed
    deletionError: text('deletion_error'),
    uploadedByProfileId: uuid('uploaded_by_profile_id').references(() => profiles.id),
    uploadedByName: text('uploaded_by_name').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('order_photos_order_idx').on(table.orderId),
    index('order_photos_deletion_idx').on(table.deletionStatus, table.deleteScheduledAt),
    index('order_photos_object_key_idx').on(table.objectKey),
  ],
);

export const mediaDeletionJobs = pgTable(
  'media_deletion_jobs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    orderId: uuid('order_id')
      .notNull()
      .unique()
      .references(() => orders.id, { onDelete: 'cascade' }),
    scheduledFor: timestamp('scheduled_for', { withTimezone: true }).notNull(),
    status: text('status').notNull().default('pending'), // pending | processing | completed | cancelled | failed
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(5),
    lastError: text('last_error'),
    lockedAt: timestamp('locked_at', { withTimezone: true }),
    completedAt: timestamp('completed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('media_deletion_jobs_due_idx').on(table.status, table.scheduledFor)],
);

export const mediaDeletionLogs = pgTable(
  'media_deletion_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    jobId: uuid('job_id').references(() => mediaDeletionJobs.id, { onDelete: 'set null' }),
    orderId: uuid('order_id').references(() => orders.id, { onDelete: 'set null' }),
    orderPhotoId: uuid('order_photo_id').references(() => orderPhotos.id, { onDelete: 'set null' }),
    objectKey: text('object_key').notNull(),
    storageProvider: text('storage_provider').notNull(),
    freedBytes: integer('freed_bytes').notNull().default(0),
    status: text('status').notNull(), // deleted | skipped | failed | cancelled
    errorMessage: text('error_message'),
    executedBy: text('executed_by').notNull().default('system_scheduler'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('media_deletion_logs_order_idx').on(table.orderId, table.createdAt)],
);

export const deliveryTasks = pgTable('delivery_tasks', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderId: uuid('order_id')
    .notNull()
    .references(() => orders.id, { onDelete: 'cascade' }),
  taskType: text('task_type').notNull(), // pickup | delivery
  courierEmployeeId: uuid('courier_employee_id').references(() => employees.id),
  apartmentId: integer('apartment_id').references(() => apartments.id),
  scheduledAt: timestamp('scheduled_at', { withTimezone: true }),
  status: text('status').notNull().default('Pending'), // Pending | Assigned | En Route | Completed | Failed
  confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
  courierNotes: text('courier_notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// ============================================================================
// 5. FINANCE, PAYMENTS, INVOICES, RECEIPTS & ACCOUNTING
// ============================================================================

export const accounts = pgTable('accounts', {
  id: serial('id').primaryKey(),
  code: text('code').notNull().unique(),
  nameAr: text('name_ar').notNull(),
  accountType: text('account_type').notNull(), // cash_register | bank | electronic_wallet | receivable | payable | revenue | expense | equity_withdrawal | asset
  balanceIqd: integer('balance_iqd').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
});

export const invoices = pgTable('invoices', {
  id: uuid('id').defaultRandom().primaryKey(),
  invoiceNumber: text('invoice_number').notNull().unique(),
  orderId: uuid('order_id')
    .notNull()
    .references(() => orders.id, { onDelete: 'restrict' }),
  customerId: uuid('customer_id')
    .notNull()
    .references(() => customers.id, { onDelete: 'restrict' }),
  invoiceType: text('invoice_type').notNull().default('order_invoice'), // order_invoice | quote
  subtotalIqd: integer('subtotal_iqd').notNull(),
  discountIqd: integer('discount_iqd').notNull().default(0),
  deliveryFeeIqd: integer('delivery_fee_iqd').notNull().default(0),
  urgencyFeeIqd: integer('urgency_fee_iqd').notNull().default(0),
  totalIqd: integer('total_iqd').notNull(),
  status: text('status').notNull().default('issued'), // draft | issued | void
  issuedByProfileId: uuid('issued_by_profile_id').references(() => profiles.id),
  issuedAt: timestamp('issued_at', { withTimezone: true }).defaultNow().notNull(),
});

export const payments = pgTable('payments', {
  id: uuid('id').defaultRandom().primaryKey(),
  orderId: uuid('order_id')
    .notNull()
    .references(() => orders.id, { onDelete: 'restrict' }),
  invoiceId: uuid('invoice_id').references(() => invoices.id),
  customerId: uuid('customer_id')
    .notNull()
    .references(() => customers.id, { onDelete: 'restrict' }),
  method: text('method').notNull(), // cash_on_delivery | cash_at_store (legacy historical rows tolerated)
  status: text('status').notNull().default('Pending'), // Pending | Paid | Failed | Refunded | Cancelled
  amountIqd: integer('amount_iqd').notNull(),
  accountId: integer('account_id').references(() => accounts.id),
  externalTxRef: text('external_tx_ref'),
  collectedByEmployeeId: uuid('collected_by_employee_id').references(() => employees.id),
  collectedByName: text('collected_by_name'),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const receipts = pgTable('receipts', {
  id: uuid('id').defaultRandom().primaryKey(),
  receiptNumber: text('receipt_number').notNull().unique(),
  paymentId: uuid('payment_id')
    .notNull()
    .unique()
    .references(() => payments.id, { onDelete: 'restrict' }),
  orderId: uuid('order_id')
    .notNull()
    .references(() => orders.id, { onDelete: 'restrict' }),
  customerId: uuid('customer_id')
    .notNull()
    .references(() => customers.id, { onDelete: 'restrict' }),
  receiptKind: text('receipt_kind').notNull().default('collection_voucher'), // intake_receipt | partial_payment | final_payment | collection_voucher
  amountIqd: integer('amount_iqd').notNull(),
  issuedByName: text('issued_by_name').notNull(),
  issuedAt: timestamp('issued_at', { withTimezone: true }).defaultNow().notNull(),
});

export const suppliers = pgTable('suppliers', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  phone: text('phone'),
  category: text('category').notNull(),
  suppliedMaterials: text('supplied_materials'),
  balanceDueIqd: integer('balance_due_iqd').notNull().default(0),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const inventoryItems = pgTable('inventory_items', {
  id: serial('id').primaryKey(),
  sku: text('sku').notNull().unique(),
  nameAr: text('name_ar').notNull(),
  unitAr: text('unit_ar').notNull(),
  quantityOnHand: integer('quantity_on_hand').notNull().default(0),
  unitCostIqd: integer('unit_cost_iqd').notNull().default(0),
  reorderLevel: integer('reorder_level').notNull().default(5),
  supplierId: integer('supplier_id').references(() => suppliers.id),
});

export const expenses = pgTable('expenses', {
  id: uuid('id').defaultRandom().primaryKey(),
  entryType: text('entry_type').notNull(), // operating_expense | personal_withdrawal | asset_purchase | inventory_purchase
  categoryAr: text('category_ar').notNull(),
  description: text('description').notNull(),
  amountIqd: integer('amount_iqd').notNull(),
  accountId: integer('account_id').references(() => accounts.id),
  supplierId: integer('supplier_id').references(() => suppliers.id),
  recordedByProfileId: uuid('recorded_by_profile_id').references(() => profiles.id),
  expenseDate: text('expense_date').notNull(), // YYYY-MM-DD
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

// ============================================================================
// 6. WHATSAPP, LOYALTY, AUDIT LOGS & SETTINGS
// ============================================================================

export const whatsappMessages = pgTable(
  'whatsapp_messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    conversationId: uuid('conversation_id').references(() => whatsappConversations.id, {
      onDelete: 'set null',
    }),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    orderId: uuid('order_id').references(() => orders.id, { onDelete: 'set null' }),
    direction: text('direction').notNull().default('outbound'), // outbound | inbound
    recipientRole: text('recipient_role').notNull().default('customer'), // customer | business
    senderType: text('sender_type').notNull().default('system'), // system | staff | customer | auto
    staffName: text('staff_name'),
    eventType: text('event_type'),
    idempotencyKey: text('idempotency_key'),
    phoneNumber: text('phone_number').notNull(),
    messageType: text('message_type').notNull(), // template | text | document
    templateName: text('template_name'),
    payloadPreview: text('payload_preview').notNull(),
    mediaUrl: text('media_url'),
    mediaMime: text('media_mime'),
    windowType: text('window_type').notNull().default('template'), // service_window | template | click_to_chat | internal_note
    isInternalNote: boolean('is_internal_note').notNull().default(false),
    providerMessageId: text('provider_message_id'),
    status: text('status').notNull().default('PENDING'), // PENDING | SENT | DELIVERED | READ | FAILED | RETRYING | click_to_chat | pending_manual | not_configured | queued | sent | delivered | read | failed | received
    attempts: integer('attempts').notNull().default(0),
    nextRetryAt: timestamp('next_retry_at', { withTimezone: true }),
    errorCode: text('error_code'),
    errorMessage: text('error_message'),
    sentAt: timestamp('sent_at', { withTimezone: true }),
    deliveredAt: timestamp('delivered_at', { withTimezone: true }),
    readAt: timestamp('read_at', { withTimezone: true }),
    createdByProfileId: uuid('created_by_profile_id').references(() => profiles.id),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('whatsapp_messages_idempotency_unique_idx').on(table.idempotencyKey),
    index('whatsapp_messages_order_idx').on(table.orderId, table.createdAt),
    index('whatsapp_messages_conv_created_idx').on(table.conversationId, table.createdAt),
  ],
);

export const pwaSettings = pgTable('pwa_settings', {
  id: uuid('id').defaultRandom().primaryKey(),
  settingKey: text('setting_key').notNull().unique().default('default'),
  appName: text('app_name').notNull().default('Ghaima Laundry'),
  shortName: text('short_name').notNull().default('Ghaima'),
  descriptionAr: text('description_ar')
    .notNull()
    .default('نظام غيمة لوندري الذكي للعناية بالملابس والمفروشات في مجمع دار السلام السكني ببغداد.'),
  descriptionEn: text('description_en')
    .notNull()
    .default('Smart laundry care and photo-verified doorstep pickup for Dar Al-Salam Complex residents.'),
  iconUrl: text('icon_url').notNull().default('/pwa-512x512.png'),
  splashImageUrl: text('splash_image_url').notNull().default('/pwa-512x512.png'),
  splashBgColor: text('splash_bg_color').notNull().default('#F8FAFC'),
  themeColor: text('theme_color').notNull().default('#0057D9'),
  backgroundColor: text('background_color').notNull().default('#F8FAFC'),
  installBannerTextAr: text('install_banner_text_ar')
    .notNull()
    .default('ثبّت تطبيق غيمة لوندري على هاتفك للوصول الفوري وتتبع الطلبات بدون متجر.'),
  installBannerTextEn: text('install_banner_text_en')
    .notNull()
    .default('Install Ghayma Laundry on your phone for instant access and live order tracking.'),
  showInstallButton: boolean('show_install_button').notNull().default(true),
  iosInstructionsAr: text('ios_instructions_ar')
    .notNull()
    .default('اضغط على زر المشاركة (Share) في Safari ثم اختر إضافة إلى الشاشة الرئيسية.'),
  iosInstructionsEn: text('ios_instructions_en')
    .notNull()
    .default('Tap Share in Safari toolbar, then select Add to Home Screen.'),
  enableOfflinePage: boolean('enable_offline_page').notNull().default(true),
  enablePushNotifications: boolean('enable_push_notifications').notNull().default(true),
  updatedByProfileId: uuid('updated_by_profile_id').references(() => profiles.id, {
    onDelete: 'set null',
  }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const whatsappConnections = pgTable('whatsapp_connections', {
  id: uuid('id').defaultRandom().primaryKey(),
  connectionKey: text('connection_key').notNull().unique().default('default'),
  status: text('status').notNull().default('disconnected'),
  businessPhoneLocal: text('business_phone_local').notNull().default('07887771110'),
  businessPhoneIntl: text('business_phone_intl').notNull().default('9647887771110'),
  businessAccountName: text('business_account_name').notNull().default('غيمة لوندري — Ghayma Laundry'),
  wabaId: text('waba_id'),
  phoneNumberId: text('phone_number_id'),
  coexistenceEligible: boolean('coexistence_eligible').notNull().default(false),
  coexistenceMode: text('coexistence_mode').notNull().default('not_checked'),
  coexistenceReasonAr: text('coexistence_reason_ar'),
  webhookVerified: boolean('webhook_verified').notNull().default(false),
  tokenStatus: text('token_status').notNull().default('missing'),
  lastConnectedAt: timestamp('last_connected_at', { withTimezone: true }),
  lastSuccessAt: timestamp('last_success_at', { withTimezone: true }),
  lastError: text('last_error'),
  connectedByProfileId: uuid('connected_by_profile_id').references(() => profiles.id, {
    onDelete: 'set null',
  }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const whatsappConversations = pgTable(
  'whatsapp_conversations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    orderId: uuid('order_id').references(() => orders.id, { onDelete: 'set null' }),
    phoneNumber: text('phone_number').notNull(),
    customerName: text('customer_name'),
    status: text('status').notNull().default('new'), // new | open | closed
    unreadCount: integer('unread_count').notNull().default(0),
    lastCustomerMessageAt: timestamp('last_customer_message_at', { withTimezone: true }),
    lastMessagePreview: text('last_message_preview'),
    lastMessageDirection: text('last_message_direction'),
    lastMessageAt: timestamp('last_message_at', { withTimezone: true }),
    assignedProfileId: uuid('assigned_profile_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('whatsapp_conversations_phone_unique_idx').on(table.phoneNumber),
    index('whatsapp_conversations_status_idx').on(table.status, table.lastMessageAt),
  ],
);

export const whatsappMessageTemplates = pgTable('whatsapp_message_templates', {
  id: uuid('id').defaultRandom().primaryKey(),
  key: text('key').notNull().unique(),
  metaTemplateName: text('meta_template_name').notNull(),
  category: text('category').notNull().default('UTILITY'),
  language: text('language').notNull().default('ar'),
  titleAr: text('title_ar').notNull(),
  bodyAr: text('body_ar').notNull(),
  variablesJson: jsonb('variables_json').$type<string[]>().notNull().default([]),
  metaStatus: text('meta_status').notNull().default('LOCAL_DRAFT'),
  isDefault: boolean('is_default').notNull().default(true),
  isActive: boolean('is_active').notNull().default(true),
  updatedByProfileId: uuid('updated_by_profile_id').references(() => profiles.id, {
    onDelete: 'set null',
  }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const whatsappOutbox = pgTable(
  'whatsapp_outbox',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    conversationId: uuid('conversation_id').references(() => whatsappConversations.id, {
      onDelete: 'set null',
    }),
    messageId: uuid('message_id').references(() => whatsappMessages.id, {
      onDelete: 'set null',
    }),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    orderId: uuid('order_id').references(() => orders.id, { onDelete: 'set null' }),
    recipientPhone: text('recipient_phone').notNull(),
    eventType: text('event_type').notNull(),
    payloadJson: jsonb('payload_json').$type<Record<string, unknown>>().notNull().default({}),
    status: text('status').notNull().default('queued'),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(5),
    nextRetryAt: timestamp('next_retry_at', { withTimezone: true }),
    lastError: text('last_error'),
    idempotencyKey: text('idempotency_key').unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('whatsapp_outbox_due_idx').on(table.status, table.nextRetryAt)],
);

export const whatsappCustomerConsents = pgTable('whatsapp_customer_consents', {
  id: uuid('id').defaultRandom().primaryKey(),
  customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'cascade' }),
  phoneNumber: text('phone_number').notNull().unique(),
  utilityOptIn: boolean('utility_opt_in').notNull().default(true),
  marketingOptIn: boolean('marketing_opt_in').notNull().default(false),
  source: text('source').notNull().default('admin'),
  updatedByProfileId: uuid('updated_by_profile_id').references(() => profiles.id, {
    onDelete: 'set null',
  }),
  consentedAt: timestamp('consented_at', { withTimezone: true }),
  revokedAt: timestamp('revoked_at', { withTimezone: true }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const whatsappSettings = pgTable('whatsapp_settings', {
  id: uuid('id').defaultRandom().primaryKey(),
  settingKey: text('setting_key').notNull().unique().default('default'),
  autoSendOnReady: boolean('auto_send_on_ready').notNull().default(true),
  autoSendEvents: jsonb('auto_send_events')
    .$type<Record<string, boolean>>()
    .notNull()
    .default({
      order_ready: true,
      order_created: false,
      clothes_received: false,
      order_delivered: false,
    }),
  selectedTemplateKey: text('selected_template_key').notNull().default('order_ready'),
  customReadyMessageAr: text('custom_ready_message_ar'),
  mediaRetentionHours: integer('media_retention_hours').notNull().default(48),
  autoDeleteMediaEnabled: boolean('auto_delete_media_enabled').notNull().default(true),
  updatedByProfileId: uuid('updated_by_profile_id').references(() => profiles.id, {
    onDelete: 'set null',
  }),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const whatsappWebhookEvents = pgTable('whatsapp_webhook_events', {
  id: uuid('id').defaultRandom().primaryKey(),
  providerEventId: text('provider_event_id').notNull().unique(),
  eventType: text('event_type').notNull(),
  rawPayload: jsonb('raw_payload').notNull(),
  processedAt: timestamp('processed_at', { withTimezone: true }).defaultNow().notNull(),
});

export const loyaltyTransactions = pgTable('loyalty_transactions', {
  id: uuid('id').defaultRandom().primaryKey(),
  customerId: uuid('customer_id')
    .notNull()
    .references(() => customers.id, { onDelete: 'cascade' }),
  orderId: uuid('order_id').references(() => orders.id, { onDelete: 'set null' }),
  pointsDelta: integer('points_delta').notNull(),
  txType: text('tx_type').notNull(), // earn | redeem | adjust
  note: text('note'),
  createdByProfileId: uuid('created_by_profile_id').references(() => profiles.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  actorProfileId: uuid('actor_profile_id').references(() => profiles.id),
  actorEmail: text('actor_email'),
  actorRole: text('actor_role'),
  action: text('action').notNull(),
  targetTable: text('target_table').notNull(),
  targetId: text('target_id'),
  metadata: jsonb('metadata'),
  ipAddress: text('ip_address'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedByProfileId: uuid('updated_by_profile_id').references(() => profiles.id),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

// ============================================================================
// 7. VISITOR CONSENTS, NOTIFICATIONS & DOUBLE-ENTRY JOURNAL ACCOUNTING
// ============================================================================

export const visitorConsents = pgTable('visitor_consents', {
  id: uuid('id').defaultRandom().primaryKey(),
  visitorKey: text('visitor_key').notNull().unique(),
  profileId: uuid('profile_id').references(() => profiles.id, { onDelete: 'set null' }),
  customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
  cookiesAccepted: boolean('cookies_accepted').notNull().default(false),
  notificationsEnabled: boolean('notifications_enabled').notNull().default(false),
  locationEnabled: boolean('location_enabled').notNull().default(false),
  latitude: text('latitude'),
  longitude: text('longitude'),
  accuracyMeters: integer('accuracy_meters'),
  lastPath: text('last_path'),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const customerNotifications = pgTable(
  'customer_notifications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'cascade' }),
    profileId: uuid('profile_id').references(() => profiles.id, { onDelete: 'cascade' }),
    visitorKey: text('visitor_key'),
    orderId: uuid('order_id').references(() => orders.id, { onDelete: 'set null' }),
    eventKey: text('event_key'),
    notificationType: text('notification_type').notNull().default('ORDER_UPDATE'), // ORDER_UPDATE | ORDER_READY | PICKUP | DELIVERY | REMINDER | BILLING | PROMO | ADMIN_NOTICE
    priority: text('priority').notNull().default('normal'), // normal | high | urgent
    status: text('status').notNull().default('UNREAD'), // UNREAD | READ | ARCHIVED
    titleAr: text('title_ar').notNull(),
    titleEn: text('title_en').notNull(),
    bodyAr: text('body_ar').notNull(),
    bodyEn: text('body_en').notNull(),
    channel: text('channel').notNull().default('in_app'), // in_app | web_push | whatsapp | system
    deliveryStatus: text('delivery_status').notNull().default('sent'), // scheduled | sent | delivered | read | failed | cancelled
    scheduledFor: timestamp('scheduled_for', { withTimezone: true }),
    dispatchedAt: timestamp('dispatched_at', { withTimezone: true }),
    attempts: integer('attempts').notNull().default(0),
    lastError: text('last_error'),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    broadcastGroupId: text('broadcast_group_id'),
    isRead: boolean('is_read').notNull().default(false),
    readAt: timestamp('read_at', { withTimezone: true }),
    archivedAt: timestamp('archived_at', { withTimezone: true }),
    actionUrl: text('action_url'),
    metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>(),
    createdByProfileId: uuid('created_by_profile_id').references(() => profiles.id),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('customer_notifications_event_key_unique_idx').on(table.eventKey),
    index('customer_notifications_customer_idx').on(table.customerId, table.isRead, table.createdAt),
    index('customer_notifications_sched_idx').on(table.deliveryStatus, table.scheduledFor),
  ],
);

export const notificationPreferences = pgTable('notification_preferences', {
  id: uuid('id').defaultRandom().primaryKey(),
  customerId: uuid('customer_id')
    .notNull()
    .unique()
    .references(() => customers.id, { onDelete: 'cascade' }),
  inAppEnabled: boolean('in_app_enabled').notNull().default(true),
  whatsappOptIn: boolean('whatsapp_opt_in').notNull().default(true),
  webPushEnabled: boolean('web_push_enabled').notNull().default(false),
  emailEnabled: boolean('email_enabled').notNull().default(false),
  marketingOptIn: boolean('marketing_opt_in').notNull().default(true),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const pushSubscriptions = pgTable(
  'push_subscriptions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    profileId: uuid('profile_id').references(() => profiles.id, { onDelete: 'cascade' }),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'cascade' }),
    visitorKey: text('visitor_key'),
    endpoint: text('endpoint').notNull().unique(),
    p256dh: text('p256dh').notNull(),
    auth: text('auth').notNull(),
    userAgent: text('user_agent'),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('push_subscriptions_customer_idx').on(table.customerId, table.isActive)],
);

export const customerReminders = pgTable(
  'customer_reminders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'cascade' }),
    profileId: uuid('profile_id').references(() => profiles.id, { onDelete: 'set null' }),
    orderId: uuid('order_id').references(() => orders.id, { onDelete: 'set null' }),
    phoneNumber: text('phone_number'),
    email: text('email'),
    reminderType: text('reminder_type').notNull().default('appointment_reminder'),
    titleAr: text('title_ar').notNull(),
    titleEn: text('title_en').notNull(),
    bodyAr: text('body_ar').notNull(),
    bodyEn: text('body_en').notNull(),
    channelsJson: jsonb('channels_json').$type<string[]>().notNull(),
    scheduledFor: timestamp('scheduled_for', { withTimezone: true }).notNull(),
    recurrenceRule: text('recurrence_rule').notNull().default('none'), // none | weekly | biweekly | monthly
    recurrenceUntil: timestamp('recurrence_until', { withTimezone: true }),
    status: text('status').notNull().default('scheduled'), // scheduled | paused | processing | sent | partial | failed | cancelled | skipped
    idempotencyKey: text('idempotency_key').notNull().unique(),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(3),
    lastError: text('last_error'),
    skipReason: text('skip_reason'),
    lastDispatchedAt: timestamp('last_dispatched_at', { withTimezone: true }),
    nextRunAt: timestamp('next_run_at', { withTimezone: true }),
    cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
    createdByProfileId: uuid('created_by_profile_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('customer_reminders_due_idx').on(table.status, table.scheduledFor),
    index('customer_reminders_order_idx').on(table.orderId, table.status),
  ],
);

export const reminderDispatchLogs = pgTable(
  'reminder_dispatch_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    reminderId: uuid('reminder_id')
      .notNull()
      .references(() => customerReminders.id, { onDelete: 'cascade' }),
    channel: text('channel').notNull(), // in_site | web_push | whatsapp | email
    status: text('status').notNull(), // sent | failed | skipped | not_configured
    providerRef: text('provider_ref'),
    errorMessage: text('error_message'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('reminder_dispatch_logs_rem_idx').on(table.reminderId, table.createdAt)],
);

export const catalogMediaAssets = pgTable(
  'catalog_media_assets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    serviceId: integer('service_id')
      .notNull()
      .references(() => services.id, { onDelete: 'cascade' }),
    serviceItemId: integer('service_item_id').references(() => serviceItems.id, {
      onDelete: 'cascade',
    }),
    fabricId: integer('fabric_id').references(() => fabrics.id, { onDelete: 'set null' }),
    titleAr: text('title_ar').notNull(),
    titleEn: text('title_en').notNull(),
    altAr: text('alt_ar'),
    altEn: text('alt_en'),
    promptUsed: text('prompt_used'),
    sourceType: text('source_type').notNull().default('upload'), // generated_pack | nano_banana | upload | seed
    storageProvider: text('storage_provider').notNull().default('local'), // supabase | local | public_asset
    bucketName: text('bucket_name'),
    objectKey: text('object_key'),
    publicUrl: text('public_url').notNull(),
    mimeType: text('mime_type').notNull().default('image/jpeg'),
    width: integer('width'),
    height: integer('height'),
    sizeBytes: integer('size_bytes'),
    isDefault: boolean('is_default').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    createdByProfileId: uuid('created_by_profile_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('catalog_media_assets_lookup_idx').on(
      table.serviceItemId,
      table.fabricId,
      table.isActive,
    ),
  ],
);

export const journalEntries = pgTable('journal_entries', {
  id: uuid('id').defaultRandom().primaryKey(),
  entryNumber: text('entry_number').notNull().unique(),
  entryDate: text('entry_date').notNull(), // YYYY-MM-DD
  sourceType: text('source_type').notNull(), // invoice | payment | expense | inventory_purchase | withdrawal | adjustment
  sourceId: text('source_id'),
  description: text('description').notNull(),
  totalDebitIqd: integer('total_debit_iqd').notNull(),
  totalCreditIqd: integer('total_credit_iqd').notNull(),
  createdByProfileId: uuid('created_by_profile_id').references(() => profiles.id),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const journalEntryLines = pgTable('journal_entry_lines', {
  id: uuid('id').defaultRandom().primaryKey(),
  journalEntryId: uuid('journal_entry_id')
    .notNull()
    .references(() => journalEntries.id, { onDelete: 'cascade' }),
  accountId: integer('account_id')
    .notNull()
    .references(() => accounts.id, { onDelete: 'restrict' }),
  accountCode: text('account_code').notNull(),
  accountNameAr: text('account_name_ar').notNull(),
  debitIqd: integer('debit_iqd').notNull().default(0),
  creditIqd: integer('credit_iqd').notNull().default(0),
  memo: text('memo'),
});

// ============================================================================
// RELATIONS
// ============================================================================

export const profilesRelations = relations(profiles, ({ many, one }) => ({
  userRoles: many(userRoles),
  employee: one(employees, { fields: [profiles.id], references: [employees.profileId] }),
  customer: one(customers, { fields: [profiles.id], references: [customers.profileId] }),
}));

export const buildingsRelations = relations(buildings, ({ one, many }) => ({
  complex: one(residentialComplexes, {
    fields: [buildings.complexId],
    references: [residentialComplexes.id],
  }),
  category: one(buildingCategories, {
    fields: [buildings.categoryId],
    references: [buildingCategories.id],
  }),
  floors: many(buildingFloors),
  apartments: many(apartments),
}));

export const apartmentsRelations = relations(apartments, ({ one, many }) => ({
  building: one(buildings, {
    fields: [apartments.buildingId],
    references: [buildings.id],
  }),
  floor: one(buildingFloors, {
    fields: [apartments.floorId],
    references: [buildingFloors.id],
  }),
  residentLinks: many(customerAddresses),
}));

export const ordersRelations = relations(orders, ({ one, many }) => ({
  customer: one(customers, { fields: [orders.customerId], references: [customers.id] }),
  apartment: one(apartments, { fields: [orders.apartmentId], references: [apartments.id] }),
  items: many(orderItems),
  history: many(orderStatusHistory),
  photos: many(orderPhotos),
  payments: many(payments),
  invoices: many(invoices),
}));
