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
    firebaseUid: text('firebase_uid').notNull().unique(),
    fullName: text('full_name').notNull(),
    username: text('username').unique(),
    email: text('email'),
    passwordHash: text('password_hash'),
    phone: text('phone'),
    phoneVerified: boolean('phone_verified').notNull().default(false),
    phoneVerificationMethod: text('phone_verification_method').notNull().default('unverified'),
    accountType: text('account_type').notNull().default('CUSTOMER'), // CUSTOMER | EMPLOYEE | ADMIN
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
  priceIqd: integer('price_iqd').notNull(),
  costIqd: integer('cost_iqd').notNull().default(0),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
});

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
  paymentMethod: text('payment_method').notNull().default('cash_on_delivery'), // superqi | zaincash | cash_on_delivery | cash_at_store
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
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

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
    storageProvider: text('storage_provider').notNull().default('local'), // s3 | local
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
  method: text('method').notNull(), // superqi | zaincash | cash_on_delivery | cash_at_store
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
    customerId: uuid('customer_id').references(() => customers.id, { onDelete: 'set null' }),
    orderId: uuid('order_id').references(() => orders.id, { onDelete: 'set null' }),
    direction: text('direction').notNull().default('outbound'), // outbound | inbound
    eventType: text('event_type'),
    idempotencyKey: text('idempotency_key'),
    phoneNumber: text('phone_number').notNull(),
    messageType: text('message_type').notNull(), // template | text | document
    templateName: text('template_name'),
    payloadPreview: text('payload_preview').notNull(),
    providerMessageId: text('provider_message_id'),
    status: text('status').notNull().default('not_configured'), // not_configured | queued | sent | delivered | read | failed | received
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
  ],
);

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
    titleAr: text('title_ar').notNull(),
    titleEn: text('title_en').notNull(),
    bodyAr: text('body_ar').notNull(),
    bodyEn: text('body_en').notNull(),
    channel: text('channel').notNull().default('in_app'), // in_app | whatsapp | system
    deliveryStatus: text('delivery_status').notNull().default('sent'), // sent | failed
    isRead: boolean('is_read').notNull().default(false),
    readAt: timestamp('read_at', { withTimezone: true }),
    actionUrl: text('action_url'),
    createdByProfileId: uuid('created_by_profile_id').references(() => profiles.id),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('customer_notifications_event_key_unique_idx').on(table.eventKey),
    index('customer_notifications_customer_idx').on(table.customerId, table.isRead, table.createdAt),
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
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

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
