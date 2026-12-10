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
  role: text('role').notNull().default('musteri'), // 'admin' | 'customer' | 'company' | 'driver' | 'surucu' | 'tasiyici' | 'musteri'
  companyId: text('company_id'),
  rating: doublePrecision('rating').default(4.8),
  department: text('department'), // 'mudur' | 'muhasebe' | 'yazilim' | 'pazarlama' | 'satis' | custom
  fullName: text('full_name'),
  phone: text('phone'),
  phoneNormalized: text('phone_normalized'),
  fcmToken: text('fcm_token'),
  driverCode: text('driver_code'),
  linkedDriverId: uuid('linked_driver_id'),
  pairedDeviceId: text('paired_device_id'),
  companyName: text('company_name'),
  taxNo: text('tax_no'),
  taxOffice: text('tax_office'),
  address: text('address'),
  documentsVerified: integer('documents_verified').notNull().default(0),
  srcApproved: integer('src_approved').notNull().default(0),
  psikoteknikApproved: integer('psikoteknik_approved').notNull().default(0),
  ruhsatK1K2Approved: integer('ruhsat_k1_k2_approved').notNull().default(0),
  documentsVerifiedAt: timestamp('documents_verified_at'),
  documentsVerifiedBy: integer('documents_verified_by'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const loadRequests = pgTable('load_requests', {
  id: uuid('id').defaultRandom().primaryKey(),
  requestCode: text('request_code'),
  tripCode: text('trip_code'),
  customerId: integer('customer_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  assignedCarrierId: integer('assigned_carrier_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  assignedVehicleId: uuid('assigned_vehicle_id'),
  assignedVehicleCode: text('assigned_vehicle_code'),
  assignedVehiclePlate: text('assigned_vehicle_plate'),
  assignedVehicleBrandModel: text('assigned_vehicle_brand_model'),
  assignedDriverId: uuid('assigned_driver_id'),
  assignedDriverCode: text('assigned_driver_code'),
  assignedDriverUserId: integer('assigned_driver_user_id'),
  assignedDriverEmail: text('assigned_driver_email'),
  assignedDriverPhoneNormalized: text('assigned_driver_phone_normalized'),
  assignedDriverName: text('assigned_driver_name'),
  title: text('title').notNull(),
  cargoType: text('cargo_type'),
  targetDate: text('target_date'),
  acceptedBidId: uuid('accepted_bid_id'),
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
  status: text('status').notNull().default('open'), // 'open' | 'assigned' | 'in_transit' | 'delivered' | 'completed' | 'cancelled'
  auctionDurationMinutes: integer('auction_duration_minutes').default(30),
  auctionEndsAt: timestamp('auction_ends_at'),
  auctionExtendedCount: integer('auction_extended_count').notNull().default(0),
  lastExtensionAt: timestamp('last_extension_at'),
  finalPrice: doublePrecision('final_price'),
  pickupPin: text('pickup_pin'),
  deliveryPin: text('delivery_pin'),
  pickupVerifiedAt: timestamp('pickup_verified_at'),
  pickupVerifiedLat: doublePrecision('pickup_verified_lat'),
  pickupVerifiedLng: doublePrecision('pickup_verified_lng'),
  deliveredLat: doublePrecision('delivered_lat'),
  deliveredLng: doublePrecision('delivered_lng'),
  deliveryDistanceMeters: doublePrecision('delivery_distance_meters'),
  deliveryProximityWarning: integer('delivery_proximity_warning').notNull().default(0),
  podPhotoUrl: text('pod_photo_url'),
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
  bidderRole: text('bidder_role'), // 'company' | 'driver'
  bidderRating: doublePrecision('bidder_rating'),
  estimatedDelivery: text('estimated_delivery'),
  price: doublePrecision('price').notNull(),
  counterPrice: doublePrecision('counter_price'),
  counterBy: integer('counter_by').references(() => users.id, { onDelete: 'set null' }),
  message: text('message'),
  status: text('status').notNull().default('pending'), // 'pending' | 'accepted' | 'rejected' | 'withdrawn'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const contractTemplates = pgTable('contract_templates', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  contentHtml: text('content_html').notNull(),
  version: integer('version').notNull().default(1),
  updatedBy: integer('updated_by').references(() => users.id, { onDelete: 'set null' }),
  updatedByName: text('updated_by_name'),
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
  templateVersion: integer('template_version').default(1).notNull(),
  content: text('content').notNull(),
  contentHtml: text('content_html'),
  status: text('status').notNull().default('pending'), // 'pending' | 'waiting_counterparty' | 'finalized'
  customerApprovedAt: timestamp('customer_approved_at'),
  customerApprovedBy: text('customer_approved_by'),
  customerApprovedIp: text('customer_approved_ip'),
  carrierApprovedAt: timestamp('carrier_approved_at'),
  carrierApprovedBy: text('carrier_approved_by'),
  carrierApprovedIp: text('carrier_approved_ip'),
  fullySignedAt: timestamp('fully_signed_at'),
  documentHash: text('document_hash'),
  pdfFileName: text('pdf_file_name'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const tenderFiles = pgTable('tender_files', {
  id: uuid('id').defaultRandom().primaryKey(),
  requestId: uuid('request_id')
    .references(() => loadRequests.id, { onDelete: 'cascade' })
    .notNull(),
  contractId: uuid('contract_id').references(() => contracts.id, { onDelete: 'cascade' }),
  documentType: text('document_type').notNull().default('hizmet_sozlesmesi_pdf'),
  title: text('title').notNull(),
  fileName: text('file_name').notNull(),
  documentHash: text('document_hash').notNull(),
  templateVersion: integer('template_version').default(1).notNull(),
  finalizedAt: timestamp('finalized_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const vehicles = pgTable('vehicles', {
  id: uuid('id').defaultRandom().primaryKey(),
  carrierId: integer('carrier_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  vehicleCode: text('vehicle_id'),
  plate: text('plate').notNull(),
  brandModel: text('brand_model'),
  vehicleType: text('vehicle_type'),
  assignedDriverId: uuid('assigned_driver_id'),
  status: text('status').notNull().default('boşta'), // 'boşta' | 'seferde'
  chassisNo: text('chassis_no'),
  trackerDeviceNo: text('tracker_device_no'),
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
  driverCode: text('driver_id'),
  vehicleId: uuid('vehicle_id').references(() => vehicles.id, {
    onDelete: 'set null',
  }),
  driverUserId: integer('driver_user_id'),
  driverEmail: text('driver_email'),
  fullName: text('full_name').notNull(),
  phone: text('phone'),
  phoneNormalized: text('phone_normalized'),
  pairedDeviceId: text('paired_device_id'),
  pairedAt: timestamp('paired_at'),
  licenseNo: text('license_no'),
  licensePhotoUrl: text('license_photo_url'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const assignments = pgTable('assignments', {
  id: uuid('id').defaultRandom().primaryKey(),
  assignmentCode: text('assignment_code'),
  tripCode: text('trip_code'),
  requestCode: text('request_code'),
  requestId: uuid('request_id')
    .references(() => loadRequests.id, { onDelete: 'cascade' })
    .unique(),
  carrierId: integer('carrier_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  vehicleId: uuid('vehicle_id').references(() => vehicles.id, {
    onDelete: 'set null',
  }),
  vehicleCode: text('vehicle_code'),
  driverId: uuid('driver_id').references(() => drivers.id, {
    onDelete: 'set null',
  }),
  driverCode: text('driver_code'),
  driverUserId: integer('driver_user_id'),
  driverEmail: text('driver_email'),
  driverPhoneNormalized: text('driver_phone_normalized'),
  status: text('status').notNull().default('bekliyor'), // 'bekliyor' | 'aktif' | 'tamamlandı'
  assignedAt: timestamp('assigned_at').defaultNow().notNull(),
  autoAssigned: integer('auto_assigned').notNull().default(0),
  acceptedAt: timestamp('accepted_at'),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const trips = pgTable('trips', {
  id: uuid('id').defaultRandom().primaryKey(),
  tripId: text('trip_id').notNull().unique(),
  assignmentId: uuid('assignment_id')
    .references(() => assignments.id, { onDelete: 'cascade' })
    .notNull(),
  requestId: uuid('request_id')
    .references(() => loadRequests.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  requestCode: text('request_code'),
  carrierId: integer('carrier_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  origin: text('origin').notNull(),
  destination: text('destination').notNull(),
  cargoDetails: text('cargo_details').notNull(),
  status: text('status').notNull().default('bekliyor'), // 'bekliyor' | 'aktif' | 'tamamlandı' | 'iptal'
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

export const settlements = pgTable('settlements', {
  id: uuid('id').defaultRandom().primaryKey(),
  settlementCode: text('settlement_code').notNull().unique(),
  requestId: uuid('request_id')
    .references(() => loadRequests.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  requestCode: text('request_code'),
  customerId: integer('customer_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  carrierId: integer('carrier_id').references(() => users.id, {
    onDelete: 'set null',
  }),
  finalPrice: doublePrecision('final_price').notNull(),
  commissionRate: doublePrecision('commission_rate').notNull().default(0.05),
  commissionAmount: doublePrecision('commission_amount').notNull(),
  netPayoutAmount: doublePrecision('net_payout_amount').notNull(),
  status: text('status').notNull().default('pending_payout'), // 'pending_payout' | 'paid' | 'disputed'
  deliveredAt: timestamp('delivered_at').defaultNow().notNull(),
  paidAt: timestamp('paid_at'),
  notes: text('notes'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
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

export const driversRelations = relations(drivers, ({ one, many }) => ({
  carrier: one(users, {
    fields: [drivers.carrierId],
    references: [users.id],
  }),
  vehicle: one(vehicles, {
    fields: [drivers.vehicleId],
    references: [vehicles.id],
  }),
  assignments: many(assignments),
}));

export const assignmentsRelations = relations(assignments, ({ one, many }) => ({
  request: one(loadRequests, {
    fields: [assignments.requestId],
    references: [loadRequests.id],
  }),
  carrier: one(users, {
    fields: [assignments.carrierId],
    references: [users.id],
  }),
  vehicle: one(vehicles, {
    fields: [assignments.vehicleId],
    references: [vehicles.id],
  }),
  driver: one(drivers, {
    fields: [assignments.driverId],
    references: [drivers.id],
  }),
  trips: many(trips),
}));

export const tripsRelations = relations(trips, ({ one }) => ({
  assignment: one(assignments, {
    fields: [trips.assignmentId],
    references: [assignments.id],
  }),
  request: one(loadRequests, {
    fields: [trips.requestId],
    references: [loadRequests.id],
  }),
  carrier: one(users, {
    fields: [trips.carrierId],
    references: [users.id],
  }),
}));
