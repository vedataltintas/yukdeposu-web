import { relations } from 'drizzle-orm';
import {
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  role: text('role').notNull().default('musteri'), // 'musteri' | 'tasiyici' | 'surucu' | 'admin'
  department: text('department'), // 'mudur' | 'muhasebe' | 'yazilim' | 'pazarlama' | 'satis' | custom
  fullName: text('full_name'),
  phone: text('phone'),
  companyName: text('company_name'),
  taxNo: text('tax_no'),
  taxOffice: text('tax_office'),
  address: text('address'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const loadRequests = pgTable('load_requests', {
  id: uuid('id').defaultRandom().primaryKey(),
  customerId: integer('customer_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  assignedCarrierId: integer('assigned_carrier_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  assignedVehicleId: uuid('assigned_vehicle_id'),
  assignedVehiclePlate: text('assigned_vehicle_plate'),
  assignedVehicleBrandModel: text('assigned_vehicle_brand_model'),
  assignedDriverId: uuid('assigned_driver_id'),
  assignedDriverUserId: integer('assigned_driver_user_id'),
  assignedDriverEmail: text('assigned_driver_email'),
  assignedDriverName: text('assigned_driver_name'),
  title: text('title').notNull(),
  description: text('description'),
  vehicleType: text('vehicle_type').notNull(),
  pickupAddress: text('pickup_address').notNull(),
  deliveryAddress: text('delivery_address').notNull(),
  pickupLat: doublePrecision('pickup_lat'),
  pickupLng: doublePrecision('pickup_lng'),
  deliveryLat: doublePrecision('delivery_lat'),
  deliveryLng: doublePrecision('delivery_lng'),
  weightKg: doublePrecision('weight_kg'),
  lengthCm: doublePrecision('length_cm'),
  widthCm: doublePrecision('width_cm'),
  heightCm: doublePrecision('height_cm'),
  status: text('status').notNull().default('open'), // 'open' | 'assigned' | 'in_transit' | 'completed' | 'cancelled'
  recipientName: text('recipient_name'),
  recipientPhone: text('recipient_phone'),
  recipientRole: text('recipient_role'),
  driverAcceptedAt: timestamp('driver_accepted_at'),
  deliveredAt: timestamp('delivered_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const offers = pgTable('offers', {
  id: uuid('id').defaultRandom().primaryKey(),
  requestId: uuid('request_id')
    .references(() => loadRequests.id, { onDelete: 'cascade' })
    .notNull(),
  carrierId: integer('carrier_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  vehicleId: uuid('vehicle_id'),
  vehiclePlate: text('vehicle_plate'),
  vehicleBrandModel: text('vehicle_brand_model'),
  price: doublePrecision('price').notNull(),
  counterPrice: doublePrecision('counter_price'),
  counterBy: integer('counter_by').references(() => users.id, { onDelete: 'set null' }),
  message: text('message'),
  status: text('status').notNull().default('pending'), // 'pending' | 'accepted' | 'rejected' | 'withdrawn'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const contracts = pgTable('contracts', {
  id: uuid('id').defaultRandom().primaryKey(),
  requestId: uuid('request_id')
    .references(() => loadRequests.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  offerId: uuid('offer_id')
    .references(() => offers.id, { onDelete: 'cascade' })
    .notNull(),
  customerId: integer('customer_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  carrierId: integer('carrier_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  price: doublePrecision('price').notNull(),
  content: text('content').notNull(),
  customerApprovedAt: timestamp('customer_approved_at'),
  carrierApprovedAt: timestamp('carrier_approved_at'),
  fullySignedAt: timestamp('fully_signed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const vehicles = pgTable('vehicles', {
  id: uuid('id').defaultRandom().primaryKey(),
  carrierId: integer('carrier_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  plate: text('plate').notNull(),
  brandModel: text('brand_model'),
  loadCapacityKg: doublePrecision('load_capacity_kg'),
  loadLengthCm: doublePrecision('load_length_cm'),
  loadWidthCm: doublePrecision('load_width_cm'),
  loadHeightCm: doublePrecision('load_height_cm'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const drivers = pgTable('drivers', {
  id: uuid('id').defaultRandom().primaryKey(),
  carrierId: integer('carrier_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  vehicleId: uuid('vehicle_id').references(() => vehicles.id, {
    onDelete: 'set null',
  }),
  driverUserId: integer('driver_user_id'),
  driverEmail: text('driver_email'),
  fullName: text('full_name').notNull(),
  phone: text('phone'),
  licenseNo: text('license_no'),
  licensePhotoUrl: text('license_photo_url'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const assignments = pgTable('assignments', {
  id: uuid('id').defaultRandom().primaryKey(),
  requestId: uuid('request_id')
    .references(() => loadRequests.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  carrierId: integer('carrier_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  vehicleId: uuid('vehicle_id').references(() => vehicles.id, {
    onDelete: 'set null',
  }),
  driverId: uuid('driver_id').references(() => drivers.id, {
    onDelete: 'set null',
  }),
  driverUserId: integer('driver_user_id'),
  driverEmail: text('driver_email'),
  status: text('status').notNull().default('pending_driver'), // 'auto_assigned' | 'pending_driver' | 'accepted' | 'in_transit' | 'completed' | 'rejected'
  autoAssigned: integer('auto_assigned').notNull().default(0),
  acceptedAt: timestamp('accepted_at'),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const liveLocations = pgTable('live_locations', {
  carrierId: integer('carrier_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .primaryKey(),
  driverUserId: integer('driver_user_id'),
  driverName: text('driver_name'),
  vehiclePlate: text('vehicle_plate'),
  activeRequestId: uuid('active_request_id'),
  latitude: doublePrecision('latitude').notNull(),
  longitude: doublePrecision('longitude').notNull(),
  speedKmh: doublePrecision('speed_kmh'),
  heading: doublePrecision('heading'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const invoices = pgTable('invoices', {
  id: uuid('id').defaultRandom().primaryKey(),
  requestId: uuid('request_id').references(() => loadRequests.id, {
    onDelete: 'set null',
  }),
  carrierId: integer('carrier_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  customerId: integer('customer_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  amount: doublePrecision('amount').notNull(),
  source: text('source').notNull().default('manual'),
  notes: text('notes'),
  issuedAt: timestamp('issued_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const adminLedger = pgTable('admin_ledger', {
  id: uuid('id').defaultRandom().primaryKey(),
  requestId: uuid('request_id').references(() => loadRequests.id, {
    onDelete: 'set null',
  }),
  invoiceId: uuid('invoice_id').references(() => invoices.id, {
    onDelete: 'set null',
  }),
  carrierId: integer('carrier_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  amount: doublePrecision('amount').notNull(),
  description: text('description'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const roleAuditLog = pgTable('role_audit_log', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  action: text('action').notNull(),
  role: text('role').notNull(),
  department: text('department'),
  changedBy: integer('changed_by').references(() => users.id, {
    onDelete: 'set null',
  }),
  changedAt: timestamp('changed_at').defaultNow().notNull(),
});

export const leads = pgTable('leads', {
  id: uuid('id').defaultRandom().primaryKey(),
  fullName: text('full_name').notNull(),
  phone: text('phone'),
  email: text('email'),
  message: text('message'),
  source: text('source').default('landing'),
  status: text('status').notNull().default('new'), // 'new' | 'contacted' | 'qualified' | 'closed'
  notes: text('notes'),
  assignedTo: integer('assigned_to').references(() => users.id, {
    onDelete: 'set null',
  }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const jobMessages = pgTable('job_messages', {
  id: uuid('id').defaultRandom().primaryKey(),
  requestId: uuid('request_id')
    .references(() => loadRequests.id, { onDelete: 'cascade' })
    .notNull(),
  senderId: integer('sender_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  kind: text('kind').notNull().default('message'),
  content: text('content').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const customDepartments = pgTable('custom_departments', {
  key: text('key').primaryKey(),
  label: text('label').notNull(),
  sections: text('sections').array().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  link: text('link').default('/panel'),
  isRead: integer('is_read').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Relations
export const usersRelations = relations(users, ({ many }) => ({
  customerRequests: many(loadRequests, { relationName: 'customerRequests' }),
  carrierOffers: many(offers),
  vehicles: many(vehicles),
  drivers: many(drivers),
}));

export const loadRequestsRelations = relations(loadRequests, ({ one, many }) => ({
  customer: one(users, {
    fields: [loadRequests.customerId],
    references: [users.id],
    relationName: 'customerRequests',
  }),
  assignedCarrier: one(users, {
    fields: [loadRequests.assignedCarrierId],
    references: [users.id],
  }),
  offers: many(offers),
  messages: many(jobMessages),
}));

export const offersRelations = relations(offers, ({ one }) => ({
  request: one(loadRequests, {
    fields: [offers.requestId],
    references: [loadRequests.id],
  }),
  carrier: one(users, {
    fields: [offers.carrierId],
    references: [users.id],
  }),
}));

export const vehiclesRelations = relations(vehicles, ({ one, many }) => ({
  carrier: one(users, {
    fields: [vehicles.carrierId],
    references: [users.id],
  }),
  drivers: many(drivers),
}));

export const driversRelations = relations(drivers, ({ one }) => ({
  carrier: one(users, {
    fields: [drivers.carrierId],
    references: [users.id],
  }),
  vehicle: one(vehicles, {
    fields: [drivers.vehicleId],
    references: [vehicles.id],
  }),
}));
