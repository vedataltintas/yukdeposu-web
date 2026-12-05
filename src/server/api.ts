import { and, asc, desc, eq, inArray, ne, or, sql } from 'drizzle-orm';
import { Router } from 'express';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  adminLedger,
  assignments,
  contracts,
  customDepartments,
  drivers,
  invoices,
  jobMessages,
  leads,
  liveLocations,
  loadRequests,
  notifications,
  offers,
  roleAuditLog,
  users,
  vehicles,
} from '../db/schema.ts';
import type { AuthRequest } from '../middleware/auth.ts';
import { requireAdmin, requireAuth } from '../middleware/auth.ts';
import { isNewLoadBroadcastNotification } from '../lib/notifications.ts';

async function pushNotification(
  userId: number | null | undefined,
  title: string,
  body: string,
  link = '/panel'
) {
  if (!userId) return;
  try {
    await db.insert(notifications).values({ userId, title, body, link });
  } catch (err) {
    console.error('Failed to push notification:', err);
  }
}

export const apiRouter = Router();

// ==================== PUBLIC ROUTES ====================

apiRouter.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'yuk-deposu-cloud-backend' });
});

apiRouter.get('/public/firebase-config', (_req, res) => {
  const apiKey =
    process.env.FIREBASE_API_KEY?.trim() ||
    process.env.VITE_FIREBASE_API_KEY?.trim() ||
    '';
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    apiKey,
    authDomain: 'gen-lang-client-0309774494.firebaseapp.com',
    projectId: 'gen-lang-client-0309774494',
    storageBucket: 'gen-lang-client-0309774494.firebasestorage.app',
    messagingSenderId: '171186845993',
    appId: '1:171186845993:web:34196fb59aee53abc05f38',
    firestoreDatabaseId: 'ai-studio-android-ykdeposu-f8545bca-2c96-4f73-a259-36f9e29e0b31',
    configured: Boolean(apiKey),
  });
});

apiRouter.get('/public/maps-config', (_req, res) => {
  const apiKey =
    process.env.VITE_GOOGLE_MAPS_API_KEY?.trim() ||
    process.env.GOOGLE_MAPS_API_KEY?.trim() ||
    '';
  res.setHeader('Cache-Control', 'no-store');
  res.json({ apiKey, configured: Boolean(apiKey) });
});

apiRouter.get('/public/geocode', async (req, res) => {
  const rawAddress = typeof req.query.address === 'string' ? req.query.address.trim() : '';
  const lang = req.query.lang === 'en' ? 'en' : 'tr';
  if (rawAddress.length < 3 || rawAddress.length > 300) {
    return res.status(400).json({ error: 'Geçerli bir teslimat adresi girin.' });
  }

  const apiKey =
    process.env.VITE_GOOGLE_MAPS_API_KEY?.trim() ||
    process.env.GOOGLE_MAPS_API_KEY?.trim() ||
    '';
  if (!apiKey) {
    return res.status(503).json({ error: 'Google Maps API anahtarı yapılandırılmamış.' });
  }

  const headers = {
    'X-Goog-Api-Key': apiKey,
    'X-Goog-Maps-Solution-ID': 'gmp_mcp_codeassist_v1_aistudio',
  };

  try {
    // 1. Primary: Modern Geocoding API v4 with Field Mask
    const v4Url = `https://geocode.googleapis.com/v4/geocode/address/${encodeURIComponent(
      rawAddress
    )}?regionCode=TR&languageCode=${lang}`;
    const v4Res = await fetch(v4Url, {
      method: 'GET',
      headers: {
        ...headers,
        'X-Goog-FieldMask': 'results.placeId,results.location,results.formattedAddress',
      },
    });

    if (v4Res.status === 429) {
      return res.status(429).json({ error: 'RESOURCE_EXHAUSTED', quotaExceeded: true });
    }

    if (v4Res.ok) {
      const data = (await v4Res.json()) as {
        results?: Array<{
          placeId?: string;
          formattedAddress?: string;
          location?: { latitude?: number; longitude?: number };
        }>;
      };
      const first = data.results?.[0];
      if (
        first?.location &&
        typeof first.location.latitude === 'number' &&
        typeof first.location.longitude === 'number'
      ) {
        return res.json({
          lat: first.location.latitude,
          lng: first.location.longitude,
          formattedAddress: first.formattedAddress || rawAddress,
          placeId: first.placeId || null,
        });
      }
    } else {
      const errText = await v4Res.text().catch(() => '');
      if (errText.includes('RESOURCE_EXHAUSTED') || errText.includes('OVER_QUERY_LIMIT')) {
        return res.status(429).json({ error: 'RESOURCE_EXHAUSTED', quotaExceeded: true });
      }
    }

    // 2. Fallback: Places API (New) Text Search with Field Mask
    const placesRes = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        ...headers,
        'Content-Type': 'application/json',
        'X-Goog-FieldMask': 'places.id,places.location,places.formattedAddress,places.displayName',
      },
      body: JSON.stringify({
        textQuery: rawAddress,
        regionCode: 'TR',
        languageCode: lang,
        maxResultCount: 1,
      }),
    });

    if (placesRes.status === 429) {
      return res.status(429).json({ error: 'RESOURCE_EXHAUSTED', quotaExceeded: true });
    }

    if (placesRes.ok) {
      const pData = (await placesRes.json()) as {
        places?: Array<{
          id?: string;
          formattedAddress?: string;
          displayName?: { text?: string };
          location?: { latitude?: number; longitude?: number };
        }>;
      };
      const firstPlace = pData.places?.[0];
      if (
        firstPlace?.location &&
        typeof firstPlace.location.latitude === 'number' &&
        typeof firstPlace.location.longitude === 'number'
      ) {
        return res.json({
          lat: firstPlace.location.latitude,
          lng: firstPlace.location.longitude,
          formattedAddress:
            firstPlace.formattedAddress || firstPlace.displayName?.text || rawAddress,
          placeId: firstPlace.id || null,
        });
      }
    } else {
      const pErrText = await placesRes.text().catch(() => '');
      if (pErrText.includes('RESOURCE_EXHAUSTED') || pErrText.includes('OVER_QUERY_LIMIT')) {
        return res.status(429).json({ error: 'RESOURCE_EXHAUSTED', quotaExceeded: true });
      }
    }

    return res.status(404).json({ error: 'Adres haritada bulunamadı.' });
  } catch (err) {
    console.error('Geocode proxy failed:', err);
    return res.status(502).json({ error: 'Adres sorgulanırken bir hata oluştu.' });
  }
});

apiRouter.get('/public/loads', async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: loadRequests.id,
        title: loadRequests.title,
        vehicleType: loadRequests.vehicleType,
        pickupAddress: loadRequests.pickupAddress,
        deliveryAddress: loadRequests.deliveryAddress,
        weightKg: loadRequests.weightKg,
        status: loadRequests.status,
        createdAt: loadRequests.createdAt,
      })
      .from(loadRequests)
      .where(eq(loadRequests.status, 'open'))
      .orderBy(desc(loadRequests.createdAt))
      .limit(50);
    res.json(rows);
  } catch (err) {
    console.error('Failed to fetch public loads:', err);
    res.status(500).json({ error: 'Açık yük ilanları alınamadı.' });
  }
});

const leadSchema = z
  .object({
    full_name: z.string().trim().min(2).max(100),
    email: z.string().trim().max(255).email().optional().or(z.literal('')),
    phone: z.string().trim().max(30).optional().or(z.literal('')),
    message: z.string().trim().max(1000).optional().or(z.literal('')),
    website: z.string().max(200).optional(),
    source: z.string().max(50).optional(),
  })
  .refine(
    (d) => (d.email && d.email.length > 0) || (d.phone && d.phone.length > 0),
    { message: 'E-posta veya telefon zorunludur.' }
  );

apiRouter.post('/public/leads', async (req, res) => {
  const parsed = leadSchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ error: parsed.error.issues[0]?.message || 'Geçersiz form verisi.' });
  }

  // Honeypot check
  if (parsed.data.website && parsed.data.website.trim().length > 0) {
    return res.json({ ok: true });
  }

  try {
    const inserted = await db
      .insert(leads)
      .values({
        fullName: parsed.data.full_name,
        email: parsed.data.email || null,
        phone: parsed.data.phone || null,
        message: parsed.data.message || null,
        source: parsed.data.source || 'landing',
        status: 'new',
      })
      .returning();
    res.status(201).json(inserted[0]);
  } catch (err) {
    console.error('Failed to save lead:', err);
    res.status(500).json({ error: 'İletişim talebi kaydedilemedi.' });
  }
});

// ==================== AUTH & PROFILE ====================

apiRouter.get('/auth/me', requireAuth, (req: AuthRequest, res) => {
  res.json(req.dbUser);
});

const profileUpdateSchema = z.object({
  fullName: z.string().trim().min(1).max(120).optional(),
  phone: z.string().trim().max(40).nullable().optional(),
  companyName: z.string().trim().max(200).nullable().optional(),
  taxNo: z.string().trim().max(50).nullable().optional(),
  taxOffice: z.string().trim().max(200).nullable().optional(),
  address: z.string().trim().max(500).nullable().optional(),
  role: z.enum(['musteri', 'tasiyici', 'surucu']).optional(),
});

apiRouter.patch('/auth/profile', requireAuth, async (req: AuthRequest, res) => {
  const parsed = profileUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz profil verisi.' });
  }
  const current = req.dbUser!;

  // Admins keep admin role via self-service; role switches between musteri/tasiyici/surucu for non-admins
  const nextRole =
    current.role === 'admin'
      ? 'admin'
      : parsed.data.role ?? current.role;

  try {
    const updated = await db
      .update(users)
      .set({
        ...(parsed.data.fullName !== undefined ? { fullName: parsed.data.fullName } : {}),
        ...(parsed.data.phone !== undefined ? { phone: parsed.data.phone } : {}),
        ...(parsed.data.companyName !== undefined
          ? { companyName: parsed.data.companyName }
          : {}),
        ...(parsed.data.taxNo !== undefined ? { taxNo: parsed.data.taxNo } : {}),
        ...(parsed.data.taxOffice !== undefined ? { taxOffice: parsed.data.taxOffice } : {}),
        ...(parsed.data.address !== undefined ? { address: parsed.data.address } : {}),
        role: nextRole,
        updatedAt: new Date(),
      })
      .where(eq(users.id, current.id))
      .returning();

    if (nextRole !== current.role) {
      await db.insert(roleAuditLog).values({
        userId: current.id,
        action: 'self_role_switch',
        role: nextRole,
        changedBy: current.id,
      });
    }

    res.json(updated[0]);
  } catch (err) {
    console.error('Profile update failed:', err);
    res.status(500).json({ error: 'Profil güncellenemedi.' });
  }
});

// ==================== DASHBOARD & NOTIFICATIONS ====================

apiRouter.get('/notifications', requireAuth, async (req: AuthRequest, res) => {
  const me = req.dbUser!;
  try {
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, me.id))
      .orderBy(desc(notifications.createdAt))
      .limit(25);
    const filteredRows =
      me.role === 'musteri'
        ? rows.filter(
            (r) => !isNewLoadBroadcastNotification({ title: r.title, link: r.link })
          )
        : rows;
    res.json({
      items: filteredRows,
      unreadCount: filteredRows.filter((r) => r.isRead === 0).length,
    });
  } catch (err) {
    console.error('Failed to fetch notifications:', err);
    res.status(500).json({ error: 'Bildirimler alınamadı.' });
  }
});

apiRouter.post('/notifications/read', requireAuth, async (req: AuthRequest, res) => {
  const me = req.dbUser!;
  const id = typeof req.body?.id === 'string' ? req.body.id : null;
  try {
    if (id) {
      await db
        .update(notifications)
        .set({ isRead: 1 })
        .where(and(eq(notifications.id, id), eq(notifications.userId, me.id)));
    } else {
      await db
        .update(notifications)
        .set({ isRead: 1 })
        .where(eq(notifications.userId, me.id));
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('Failed to mark notifications read:', err);
    res.status(500).json({ error: 'Bildirim durumu güncellenemedi.' });
  }
});

apiRouter.get('/dashboard/summary', requireAuth, async (req: AuthRequest, res) => {
  const me = req.dbUser!;
  try {
    const [allLoads, myOffers, myContracts, myVehicles, myDrivers, myInvoices, locs] =
      await Promise.all([
        db
          .select()
          .from(loadRequests)
          .where(
            me.role === 'admin'
              ? undefined
              : or(
                  eq(loadRequests.status, 'open'),
                  eq(loadRequests.customerId, me.id),
                  eq(loadRequests.assignedCarrierId, me.id),
                  eq(loadRequests.assignedDriverUserId, me.id),
                  sql`lower(${loadRequests.assignedDriverEmail}) = ${me.email.toLowerCase()}`
                )
          )
          .orderBy(desc(loadRequests.createdAt)),
        db.select().from(offers).where(eq(offers.carrierId, me.id)),
        db
          .select()
          .from(contracts)
          .where(
            me.role === 'admin'
              ? undefined
              : or(eq(contracts.customerId, me.id), eq(contracts.carrierId, me.id))
          ),
        db.select().from(vehicles).where(eq(vehicles.carrierId, me.id)),
        db.select().from(drivers).where(eq(drivers.carrierId, me.id)),
        db
          .select()
          .from(invoices)
          .where(
            me.role === 'admin'
              ? undefined
              : or(eq(invoices.customerId, me.id), eq(invoices.carrierId, me.id))
          ),
        db.select().from(liveLocations),
      ]);

    const myLoadIds = new Set(
      allLoads.filter((l) => l.customerId === me.id).map((l) => l.id)
    );
    const incomingPendingOffers =
      myLoadIds.size > 0
        ? await db
            .select()
            .from(offers)
            .where(
              and(
                inArray(offers.requestId, Array.from(myLoadIds)),
                eq(offers.status, 'pending')
              )
            )
        : [];

    const activeShipments = allLoads.filter(
      (l) =>
        (l.status === 'assigned' || l.status === 'in_transit') &&
        (me.role === 'admin' ||
          l.customerId === me.id ||
          l.assignedCarrierId === me.id ||
          l.assignedDriverUserId === me.id ||
          (l.assignedDriverEmail?.toLowerCase() === me.email.toLowerCase()))
    );

    const locMap = new Map(locs.map((loc) => [loc.carrierId, loc]));

    res.json({
      kpis: {
        openLoads: allLoads.filter((l) => l.status === 'open').length,
        myLoads: allLoads.filter((l) => l.customerId === me.id).length,
        activeShipments: activeShipments.length,
        completedJobs: allLoads.filter(
          (l) =>
            l.status === 'completed' &&
            (me.role === 'admin' ||
              l.customerId === me.id ||
              l.assignedCarrierId === me.id ||
              l.assignedDriverUserId === me.id ||
              (l.assignedDriverEmail?.toLowerCase() === me.email.toLowerCase()))
        ).length,
        pendingOffers:
          me.role === 'tasiyici'
            ? myOffers.filter((o) => o.status === 'pending').length
            : incomingPendingOffers.length,
        unsignedContracts: myContracts.filter((c) => !c.fullySignedAt).length,
        vehicleCount: myVehicles.length,
        driverCount: myDrivers.length,
        totalVolume: myInvoices.reduce((s, inv) => s + Number(inv.amount), 0),
      },
      activeShipments: activeShipments.slice(0, 10).map((s) => ({
        ...s,
        liveLocation: s.assignedCarrierId
          ? locMap.get(s.assignedCarrierId) ?? null
          : null,
      })),
    });
  } catch (err) {
    console.error('Failed to build dashboard summary:', err);
    res.status(500).json({ error: 'Panel özeti alınamadı.' });
  }
});

// ==================== LOADS & OFFERS ====================

apiRouter.get('/loads', requireAuth, async (req: AuthRequest, res) => {
  const me = req.dbUser!;
  const scope = typeof req.query.scope === 'string' ? req.query.scope : 'all';
  const vehicleFilter =
    typeof req.query.vehicleType === 'string' ? req.query.vehicleType.trim() : '';
  const search = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

  try {
    let rows;
    if (scope === 'mine') {
      rows = await db
        .select()
        .from(loadRequests)
        .where(
          or(
            eq(loadRequests.customerId, me.id),
            eq(loadRequests.assignedCarrierId, me.id),
            eq(loadRequests.assignedDriverUserId, me.id),
            sql`lower(${loadRequests.assignedDriverEmail}) = ${me.email.toLowerCase()}`
          )
        )
        .orderBy(desc(loadRequests.createdAt));
    } else if (me.role === 'musteri') {
      rows = await db
        .select()
        .from(loadRequests)
        .where(eq(loadRequests.customerId, me.id))
        .orderBy(desc(loadRequests.createdAt))
        .limit(100);
      if (scope === 'open') {
        rows = rows.filter(
          (r) => r.status === 'open' || r.status === 'assigned' || r.status === 'in_transit'
        );
      }
    } else if (scope === 'open') {
      rows = await db
        .select()
        .from(loadRequests)
        .where(inArray(loadRequests.status, ['open', 'assigned', 'in_transit']))
        .orderBy(desc(loadRequests.createdAt))
        .limit(100);
    } else {
      rows = await db
        .select()
        .from(loadRequests)
        .where(
          me.role === 'admin'
            ? undefined
            : or(
                inArray(loadRequests.status, ['open', 'assigned', 'in_transit']),
                eq(loadRequests.customerId, me.id),
                eq(loadRequests.assignedCarrierId, me.id),
                eq(loadRequests.assignedDriverUserId, me.id),
                sql`lower(${loadRequests.assignedDriverEmail}) = ${me.email.toLowerCase()}`
              )
        )
        .orderBy(desc(loadRequests.createdAt))
        .limit(100);
    }

    if (scope === 'active') {
      rows = rows.filter((r) => r.status === 'assigned' || r.status === 'in_transit');
    } else if (scope === 'completed') {
      rows = rows.filter((r) => r.status === 'completed');
    }

    if (vehicleFilter) {
      rows = rows.filter((r) => r.vehicleType === vehicleFilter);
    }

    if (search) {
      rows = rows.filter(
        (r) =>
          r.title.toLowerCase().includes(search) ||
          r.pickupAddress.toLowerCase().includes(search) ||
          r.deliveryAddress.toLowerCase().includes(search) ||
          (r.description && r.description.toLowerCase().includes(search))
      );
    }

    const userIds = Array.from(
      new Set(
        rows
          .flatMap((r) => [r.customerId, r.assignedCarrierId])
          .filter((x): x is number => typeof x === 'number')
      )
    );
    const userRows = userIds.length
      ? await db
          .select({ id: users.id, fullName: users.fullName, phone: users.phone })
          .from(users)
          .where(inArray(users.id, userIds))
      : [];
    const userMap = new Map(userRows.map((u) => [u.id, u]));

    const reqIds = rows.map((r) => r.id);
    const offerRows = reqIds.length
      ? await db
          .select()
          .from(offers)
          .where(inArray(offers.requestId, reqIds))
      : [];

    res.json(
      rows.map((r) => {
        const loadOffers = offerRows.filter((o) => o.requestId === r.id);
        const pendingPrices = loadOffers
          .filter((o) => o.status === 'pending' || o.status === 'accepted')
          .map((o) => o.counterPrice ?? o.price);
        return {
          ...r,
          customerName: userMap.get(r.customerId)?.fullName ?? 'Müşteri',
          carrierName: r.assignedCarrierId
            ? userMap.get(r.assignedCarrierId)?.fullName ?? 'Taşıyıcı'
            : null,
          offerCount: loadOffers.length,
          lowestOffer: pendingPrices.length > 0 ? Math.min(...pendingPrices) : null,
        };
      })
    );
  } catch (err) {
    console.error('Failed to list loads:', err);
    res.status(500).json({ error: 'Yük talepleri alınamadı.' });
  }
});

const createLoadSchema = z.object({
  title: z.string().trim().min(3).max(150),
  description: z.string().trim().max(1000).optional(),
  vehicleType: z.string().trim().min(1).max(60),
  pickupAddress: z.string().trim().min(3).max(300),
  deliveryAddress: z.string().trim().min(3).max(300),
  pickupLat: z.number().nullable().optional(),
  pickupLng: z.number().nullable().optional(),
  deliveryLat: z.number().nullable().optional(),
  deliveryLng: z.number().nullable().optional(),
  weightKg: z.number().nonnegative().nullable().optional(),
  lengthCm: z.number().nonnegative().nullable().optional(),
  widthCm: z.number().nonnegative().nullable().optional(),
  heightCm: z.number().nonnegative().nullable().optional(),
});

apiRouter.post('/loads', requireAuth, async (req: AuthRequest, res) => {
  const parsed = createLoadSchema.safeParse(req.body);
  if (!parsed.success) {
    return res
      .status(400)
      .json({ error: parsed.error.issues[0]?.message || 'Geçersiz ilan bilgileri.' });
  }

  try {
    const created = await db
      .insert(loadRequests)
      .values({
        customerId: req.dbUser!.id,
        title: parsed.data.title,
        description: parsed.data.description || null,
        vehicleType: parsed.data.vehicleType,
        pickupAddress: parsed.data.pickupAddress,
        deliveryAddress: parsed.data.deliveryAddress,
        pickupLat: parsed.data.pickupLat ?? null,
        pickupLng: parsed.data.pickupLng ?? null,
        deliveryLat: parsed.data.deliveryLat ?? null,
        deliveryLng: parsed.data.deliveryLng ?? null,
        weightKg: parsed.data.weightKg ?? null,
        lengthCm: parsed.data.lengthCm ?? null,
        widthCm: parsed.data.widthCm ?? null,
        heightCm: parsed.data.heightCm ?? null,
        status: 'open',
      })
      .returning();

    // Notify ONLY carriers (tasiyici) and drivers (surucu) — never customers (musteri)
    try {
      const recipients = await db
        .select({ id: users.id })
        .from(users)
        .where(inArray(users.role, ['tasiyici', 'surucu']));
      const bodyText = `${parsed.data.title} (${parsed.data.pickupAddress} → ${parsed.data.deliveryAddress})`;
      await Promise.all(
        recipients
          .filter((u) => u.id !== req.dbUser!.id)
          .map((u) =>
            pushNotification(u.id, 'Yeni Yük İlanı', bodyText, '/talepler')
          )
      );
    } catch (notifyErr) {
      console.warn('New load carrier/driver notification skipped:', notifyErr);
    }

    res.status(201).json(created[0]);
  } catch (err) {
    console.error('Failed to create load:', err);
    res.status(500).json({ error: 'Yük ilanı oluşturulamadı.' });
  }
});

apiRouter.get('/loads/:id', requireAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const me = req.dbUser!;

  try {
    const rows = await db
      .select()
      .from(loadRequests)
      .where(eq(loadRequests.id, id))
      .limit(1);
    const load = rows[0];
    if (!load) {
      return res.status(404).json({ error: 'İlan bulunamadı.' });
    }

    const offerRows = await db
      .select()
      .from(offers)
      .where(eq(offers.requestId, id))
      .orderBy(asc(offers.price), desc(offers.createdAt));

    const isAssignedDriver =
      load.assignedDriverUserId === me.id ||
      (!!load.assignedDriverEmail &&
        load.assignedDriverEmail.toLowerCase() === me.email.toLowerCase());

    const isParticipant =
      me.role === 'admin' ||
      load.customerId === me.id ||
      load.assignedCarrierId === me.id ||
      isAssignedDriver ||
      offerRows.some((o) => o.carrierId === me.id);

    if (load.status !== 'open' && !isParticipant) {
      return res.status(403).json({ error: 'Bu ilanın detaylarını görüntüleme yetkiniz yok.' });
    }

    const visibleOffers =
      me.role === 'admin' || load.customerId === me.id
        ? offerRows
        : offerRows.filter((o) => o.carrierId === me.id);

    const userIds = Array.from(
      new Set([
        load.customerId,
        ...(load.assignedCarrierId ? [load.assignedCarrierId] : []),
        ...visibleOffers.map((o) => o.carrierId),
      ])
    );
    const userRows = userIds.length
      ? await db
          .select({
            id: users.id,
            fullName: users.fullName,
            phone: users.phone,
            companyName: users.companyName,
          })
          .from(users)
          .where(inArray(users.id, userIds))
      : [];
    const userMap = new Map(userRows.map((u) => [u.id, u]));

    const contractRows = isParticipant
      ? await db
          .select()
          .from(contracts)
          .where(eq(contracts.requestId, id))
          .limit(1)
      : [];

    const messageRows = isParticipant
      ? await db
          .select()
          .from(jobMessages)
          .where(eq(jobMessages.requestId, id))
          .orderBy(jobMessages.createdAt)
      : [];

    const locationRows =
      load.assignedCarrierId && isParticipant
        ? await db
            .select()
            .from(liveLocations)
            .where(eq(liveLocations.carrierId, load.assignedCarrierId))
            .limit(1)
        : [];

    const assignmentRows =
      load.assignedCarrierId && isParticipant
        ? await db
            .select()
            .from(assignments)
            .where(eq(assignments.requestId, id))
            .limit(1)
        : [];

    let assignmentDetail: {
      vehiclePlate: string | null;
      vehicleModel: string | null;
      driverName: string | null;
      driverPhone: string | null;
      notes: string | null;
    } | null = null;

    if (assignmentRows[0]) {
      const a = assignmentRows[0];
      const [vehRows, drvRows] = await Promise.all([
        a.vehicleId
          ? db.select().from(vehicles).where(eq(vehicles.id, a.vehicleId)).limit(1)
          : Promise.resolve([]),
        a.driverId
          ? db.select().from(drivers).where(eq(drivers.id, a.driverId)).limit(1)
          : Promise.resolve([]),
      ]);
      assignmentDetail = {
        vehiclePlate: vehRows[0]?.plate ?? null,
        vehicleModel: vehRows[0]?.brandModel ?? null,
        driverName: drvRows[0]?.fullName ?? null,
        driverPhone: drvRows[0]?.phone ?? null,
        notes: a.notes ?? null,
      };
    }

    res.json({
      load: {
        ...load,
        customerName: userMap.get(load.customerId)?.fullName ?? 'Müşteri',
        carrierName: load.assignedCarrierId
          ? userMap.get(load.assignedCarrierId)?.fullName ?? 'Taşıyıcı'
          : null,
        carrierCompany: load.assignedCarrierId
          ? userMap.get(load.assignedCarrierId)?.companyName ?? null
          : null,
        carrierPhone:
          load.assignedCarrierId && isParticipant
            ? userMap.get(load.assignedCarrierId)?.phone ?? null
            : null,
      },
      offers: visibleOffers.map((o, idx) => ({
        ...o,
        rank: idx + 1,
        carrierName: userMap.get(o.carrierId)?.fullName ?? 'Taşıyıcı',
        carrierCompany: userMap.get(o.carrierId)?.companyName ?? null,
      })),
      contract: contractRows[0] ?? null,
      messages: messageRows.map((m) => ({
        ...m,
        senderName: m.senderId ? userMap.get(m.senderId)?.fullName ?? 'Kullanıcı' : 'Sistem',
      })),
      liveLocation: locationRows[0] ?? null,
      assignment: assignmentDetail,
    });
  } catch (err) {
    console.error('Failed to get load details:', err);
    res.status(500).json({ error: 'İlan detayları alınamadı.' });
  }
});

const statusUpdateSchema = z.object({
  status: z.enum(['open', 'assigned', 'in_transit', 'completed', 'cancelled']),
  recipientName: z.string().trim().max(120).optional(),
  recipientPhone: z.string().trim().max(40).optional(),
  recipientRole: z.string().trim().max(60).optional(),
});

apiRouter.patch('/loads/:id/status', requireAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const me = req.dbUser!;
  const parsed = statusUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz durum bilgisi.' });
  }

  try {
    const existing = await db
      .select()
      .from(loadRequests)
      .where(eq(loadRequests.id, id))
      .limit(1);
    const load = existing[0];
    if (!load) return res.status(404).json({ error: 'İlan bulunamadı.' });

    const isAssignedDriver =
      load.assignedDriverUserId === me.id ||
      (!!load.assignedDriverEmail &&
        load.assignedDriverEmail.toLowerCase() === me.email.toLowerCase());

    const allowed =
      me.role === 'admin' ||
      load.customerId === me.id ||
      load.assignedCarrierId === me.id ||
      isAssignedDriver;
    if (!allowed) {
      return res.status(403).json({ error: 'Bu ilanı güncelleme yetkiniz yok.' });
    }

    const updatedLoad = await db.transaction(async (tx) => {
      const updated = await tx
        .update(loadRequests)
        .set({
          status: parsed.data.status,
          ...(parsed.data.status === 'completed'
            ? {
                deliveredAt: new Date(),
                recipientName: parsed.data.recipientName || null,
                recipientPhone: parsed.data.recipientPhone || null,
                recipientRole: parsed.data.recipientRole || null,
              }
            : {}),
          updatedAt: new Date(),
        })
        .where(eq(loadRequests.id, id))
        .returning();

      if (parsed.data.status === 'completed' || parsed.data.status === 'in_transit') {
        await tx
          .update(assignments)
          .set({
            status: parsed.data.status === 'completed' ? 'completed' : 'in_transit',
            updatedAt: new Date(),
          })
          .where(eq(assignments.requestId, id));
      }

      if (parsed.data.status === 'completed' && load.status !== 'completed') {
        const existingInv = await tx
          .select({ id: invoices.id })
          .from(invoices)
          .where(eq(invoices.requestId, id))
          .limit(1);

        if (!existingInv[0]) {
          const contractRows = await tx
            .select()
            .from(contracts)
            .where(eq(contracts.requestId, id))
            .limit(1);

          const acceptedOfferRows = !contractRows[0]
            ? await tx
                .select()
                .from(offers)
                .where(and(eq(offers.requestId, id), eq(offers.status, 'accepted')))
                .limit(1)
            : [];

          const agreedAmount =
            contractRows[0]?.price ?? acceptedOfferRows[0]?.price ?? 0;

          if (agreedAmount > 0) {
            const inv = await tx
              .insert(invoices)
              .values({
                requestId: load.id,
                carrierId: load.assignedCarrierId ?? null,
                customerId: load.customerId,
                amount: agreedAmount,
                source: 'auto_delivery',
                notes: `Teslimat tamamlama otomatik faturası: ${load.title}`,
              })
              .returning();

            const commission = Math.round(agreedAmount * 0.1 * 100) / 100;
            await tx.insert(adminLedger).values({
              requestId: load.id,
              invoiceId: inv[0].id,
              carrierId: load.assignedCarrierId ?? null,
              amount: commission,
              description: `%10 platform komisyonu (${load.title})`,
            });
          }
        }
      }

      await tx.insert(jobMessages).values({
        requestId: load.id,
        senderId: me.id,
        kind: 'status_card',
        content:
          parsed.data.status === 'completed'
            ? `Teslimat tamamlandı${parsed.data.recipientName ? ` · Teslim Alan: ${parsed.data.recipientName}` : ''}. Otomatik fatura ve %10 komisyon işlendi.`
            : parsed.data.status === 'in_transit'
            ? 'Yük teslim alındı ve sevkiyat yola çıktı.'
            : `Sevkiyat durumu güncellendi: ${parsed.data.status}`,
      });

      return updated[0];
    });

    const targetNotifyUser =
      me.id === load.customerId ? load.assignedCarrierId : load.customerId;
    await pushNotification(
      targetNotifyUser,
      'Sevkiyat Durumu Güncellendi',
      `${load.title} ilanı durumu güncellendi: ${parsed.data.status}`,
      '/talepler'
    );

    res.json(updatedLoad);
  } catch (err) {
    console.error('Failed to update load status:', err);
    res.status(500).json({ error: 'İlan durumu güncellenemedi.' });
  }
});

const createOfferSchema = z.object({
  price: z.number().positive(),
  message: z.string().trim().max(500).optional(),
  vehicleId: z.string().uuid().nullable().optional(),
  vehiclePlate: z.string().trim().max(30).nullable().optional(),
  vehicleBrandModel: z.string().trim().max(100).nullable().optional(),
});

apiRouter.post('/loads/:id/offers', requireAuth, async (req: AuthRequest, res) => {
  const requestId = String(req.params.id);
  const me = req.dbUser!;
  const parsed = createOfferSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçerli bir teklif tutarı girin.' });
  }

  try {
    const loadRows = await db
      .select()
      .from(loadRequests)
      .where(eq(loadRequests.id, requestId))
      .limit(1);
    const load = loadRows[0];
    if (!load) return res.status(404).json({ error: 'İlan bulunamadı.' });
    if (me.role === 'musteri') {
      return res.status(403).json({ error: 'Müşteri hesapları yük ilanlarına teklif veremez.' });
    }
    if (load.status !== 'open') {
      return res.status(400).json({ error: 'Bu ilan artık tekliflere kapalı.' });
    }
    if (load.customerId === me.id) {
      return res.status(400).json({ error: 'Kendi ilanınıza teklif veremezsiniz.' });
    }

    let resolvedVehicleId = parsed.data.vehicleId ?? null;
    let resolvedVehiclePlate = parsed.data.vehiclePlate ?? null;
    let resolvedVehicleBrandModel = parsed.data.vehicleBrandModel ?? null;

    if (!resolvedVehicleId) {
      const myVehs = await db
        .select()
        .from(vehicles)
        .where(eq(vehicles.carrierId, me.id))
        .limit(2);
      if (myVehs.length === 1) {
        resolvedVehicleId = myVehs[0].id;
        resolvedVehiclePlate = myVehs[0].plate;
        resolvedVehicleBrandModel = myVehs[0].brandModel;
      }
    }

    const created = await db
      .insert(offers)
      .values({
        requestId,
        carrierId: me.id,
        vehicleId: resolvedVehicleId,
        vehiclePlate: resolvedVehiclePlate,
        vehicleBrandModel: resolvedVehicleBrandModel,
        price: parsed.data.price,
        message: parsed.data.message || null,
        status: 'pending',
      })
      .returning();

    await pushNotification(
      load.customerId,
      'Yeni Taşıma Teklifi',
      `"${load.title}" ilanınıza ${parsed.data.price.toLocaleString('tr-TR')} TL teklif geldi.`,
      '/gelen-teklifler'
    );

    res.status(201).json(created[0]);
  } catch (err) {
    console.error('Failed to submit offer:', err);
    res.status(500).json({ error: 'Teklif gönderilemedi.' });
  }
});

apiRouter.get('/offers/mine', requireAuth, async (req: AuthRequest, res) => {
  const me = req.dbUser!;
  try {
    const myOffers = await db
      .select()
      .from(offers)
      .where(eq(offers.carrierId, me.id))
      .orderBy(desc(offers.createdAt));

    const reqIds = Array.from(new Set(myOffers.map((o) => o.requestId)));
    const reqRows = reqIds.length
      ? await db
          .select()
          .from(loadRequests)
          .where(inArray(loadRequests.id, reqIds))
      : [];
    const reqMap = new Map(reqRows.map((r) => [r.id, r]));

    res.json(
      myOffers.map((o) => ({
        ...o,
        loadTitle: reqMap.get(o.requestId)?.title ?? 'Yük Talebi',
        loadStatus: reqMap.get(o.requestId)?.status ?? 'open',
        pickupAddress: reqMap.get(o.requestId)?.pickupAddress ?? '',
        deliveryAddress: reqMap.get(o.requestId)?.deliveryAddress ?? '',
      }))
    );
  } catch (err) {
    console.error('Failed to fetch my offers:', err);
    res.status(500).json({ error: 'Teklifler alınamadı.' });
  }
});

apiRouter.get('/offers/incoming', requireAuth, async (req: AuthRequest, res) => {
  const me = req.dbUser!;
  try {
    const myLoads = await db
      .select()
      .from(loadRequests)
      .where(eq(loadRequests.customerId, me.id));
    if (myLoads.length === 0) return res.json([]);

    const loadIds = myLoads.map((l) => l.id);
    const loadMap = new Map(myLoads.map((l) => [l.id, l]));

    const incoming = await db
      .select()
      .from(offers)
      .where(inArray(offers.requestId, loadIds))
      .orderBy(desc(offers.createdAt));

    const carrierIds = Array.from(new Set(incoming.map((o) => o.carrierId)));
    const carrierRows = carrierIds.length
      ? await db
          .select({ id: users.id, fullName: users.fullName, companyName: users.companyName })
          .from(users)
          .where(inArray(users.id, carrierIds))
      : [];
    const carrierMap = new Map(carrierRows.map((c) => [c.id, c]));

    res.json(
      incoming.map((o) => ({
        ...o,
        loadTitle: loadMap.get(o.requestId)?.title ?? 'Yük Talebi',
        carrierName: carrierMap.get(o.carrierId)?.fullName ?? 'Taşıyıcı',
        carrierCompany: carrierMap.get(o.carrierId)?.companyName ?? null,
      }))
    );
  } catch (err) {
    console.error('Failed to fetch incoming offers:', err);
    res.status(500).json({ error: 'Gelen teklifler alınamadı.' });
  }
});

const offerActionSchema = z.object({
  status: z.enum(['accepted', 'rejected', 'withdrawn']),
});

apiRouter.patch('/offers/:id', requireAuth, async (req: AuthRequest, res) => {
  const offerId = String(req.params.id);
  const me = req.dbUser!;
  const parsed = offerActionSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz teklif işlemi.' });
  }

  try {
    const offerRows = await db
      .select()
      .from(offers)
      .where(eq(offers.id, offerId))
      .limit(1);
    const offer = offerRows[0];
    if (!offer) return res.status(404).json({ error: 'Teklif bulunamadı.' });

    const loadRows = await db
      .select()
      .from(loadRequests)
      .where(eq(loadRequests.id, offer.requestId))
      .limit(1);
    const load = loadRows[0];
    if (!load) return res.status(404).json({ error: 'İlan bulunamadı.' });

    if (offer.status !== 'pending') {
      return res.status(400).json({ error: 'Bu teklif üzerinde daha önce işlem yapılmış.' });
    }

    if (parsed.data.status === 'withdrawn') {
      if (offer.carrierId !== me.id && me.role !== 'admin') {
        return res.status(403).json({ error: 'Bu teklifi geri çekemezsiniz.' });
      }
      const updated = await db
        .update(offers)
        .set({ status: 'withdrawn', updatedAt: new Date() })
        .where(eq(offers.id, offerId))
        .returning();
      return res.json(updated[0]);
    }

    if (parsed.data.status === 'rejected') {
      if (load.customerId !== me.id && offer.carrierId !== me.id && me.role !== 'admin') {
        return res.status(403).json({ error: 'Bu işlem için yetkiniz yok.' });
      }
      const updated = await db
        .update(offers)
        .set({ status: 'rejected', updatedAt: new Date() })
        .where(eq(offers.id, offerId))
        .returning();
      return res.json(updated[0]);
    }

    // Acceptance authorization:
    // If customer placed a counter-offer, carrier (or admin) can accept it.
    // Otherwise customer (or admin) accepts carrier's latest price.
    const customerCountered =
      offer.counterPrice !== null && offer.counterBy === load.customerId;
    const canAccept =
      me.role === 'admin' ||
      (customerCountered ? offer.carrierId === me.id : load.customerId === me.id);

    if (!canAccept) {
      return res.status(403).json({
        error: customerCountered
          ? 'Karşı teklifinizi taşıyıcının onaylaması bekleniyor.'
          : 'Bu teklifi kabul etme yetkiniz yok.',
      });
    }

    if (load.status !== 'open') {
      return res.status(400).json({ error: 'Bu ilan artık teklif kabulüne kapalı.' });
    }

    const finalPrice = offer.counterPrice ?? offer.price;

    // Accepting offer atomically: assign carrier, reject others, generate contract
    await db.transaction(async (tx) => {
      await tx
        .update(offers)
        .set({ status: 'accepted', price: finalPrice, updatedAt: new Date() })
        .where(eq(offers.id, offerId));

      await tx
        .update(offers)
        .set({ status: 'rejected', updatedAt: new Date() })
        .where(and(eq(offers.requestId, load.id), ne(offers.id, offerId)));

      await tx
        .update(loadRequests)
        .set({
          assignedCarrierId: offer.carrierId,
          ...(offer.vehicleId ? { assignedVehicleId: offer.vehicleId } : {}),
          ...(offer.vehiclePlate ? { assignedVehiclePlate: offer.vehiclePlate } : {}),
          ...(offer.vehicleBrandModel
            ? { assignedVehicleBrandModel: offer.vehicleBrandModel }
            : {}),
          status: 'assigned',
          updatedAt: new Date(),
        })
        .where(eq(loadRequests.id, load.id));

      if (offer.vehicleId) {
        await tx
          .insert(assignments)
          .values({
            requestId: load.id,
            carrierId: offer.carrierId,
            vehicleId: offer.vehicleId,
            status: 'auto_assigned',
            autoAssigned: 1,
          })
          .onConflictDoUpdate({
            target: assignments.requestId,
            set: {
              vehicleId: offer.vehicleId,
              status: 'auto_assigned',
              autoAssigned: 1,
              updatedAt: new Date(),
            },
          });
      }

      const existingContract = await tx
        .select()
        .from(contracts)
        .where(eq(contracts.requestId, load.id))
        .limit(1);

      if (!existingContract[0]) {
        const contractText = [
          `TAŞIMA HİZMET SÖZLEŞMESİ`,
          `İlan Başlığı: ${load.title}`,
          `Alım Adresi: ${load.pickupAddress}`,
          `Teslimat Adresi: ${load.deliveryAddress}`,
          `Anlaşılan Tutar: ${finalPrice.toLocaleString('tr-TR')} TL`,
          `Taraflar: Yük Sahibi (#${load.customerId}) ve Taşıyıcı (#${offer.carrierId}) işbu taşıma koşullarını elektronik ortamda onaylar.`,
        ].join('\n');

        await tx.insert(contracts).values({
          requestId: load.id,
          offerId: offer.id,
          customerId: load.customerId,
          carrierId: offer.carrierId,
          price: finalPrice,
          content: contractText,
        });
      }

      await tx.insert(jobMessages).values({
        requestId: load.id,
        senderId: me.id,
        kind: 'status_card',
        content: `${finalPrice.toLocaleString('tr-TR')} TL tutarındaki teklif kabul edildi. Taşıma sözleşmesi oluşturuldu.`,
      });
    });

    await Promise.all([
      pushNotification(
        offer.carrierId,
        'Teklifiniz Kabul Edildi',
        `"${load.title}" işi size atandı. Sözleşmeyi onaylayabilirsiniz.`,
        '/sozlesmeler'
      ),
      pushNotification(
        load.customerId,
        'Taşıma Sözleşmesi Hazır',
        `"${load.title}" için sözleşme oluşturuldu.`,
        '/sozlesmeler'
      ),
    ]);

    res.json({ ok: true, status: 'accepted', finalPrice });
  } catch (err) {
    console.error('Failed to process offer action:', err);
    res.status(500).json({ error: 'Teklif işlemi tamamlanamadı.' });
  }
});

const counterOfferSchema = z.object({
  counterPrice: z.number().positive(),
  note: z.string().trim().max(400).optional(),
});

apiRouter.patch('/offers/:id/counter', requireAuth, async (req: AuthRequest, res) => {
  const offerId = String(req.params.id);
  const me = req.dbUser!;
  const parsed = counterOfferSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçerli bir karşı teklif tutarı girin.' });
  }

  try {
    const offerRows = await db
      .select()
      .from(offers)
      .where(eq(offers.id, offerId))
      .limit(1);
    const offer = offerRows[0];
    if (!offer || offer.status !== 'pending') {
      return res.status(400).json({ error: 'Yalnızca bekleyen tekliflerde pazarlık yapılabilir.' });
    }

    const loadRows = await db
      .select()
      .from(loadRequests)
      .where(eq(loadRequests.id, offer.requestId))
      .limit(1);
    const load = loadRows[0];
    if (!load || load.status !== 'open') {
      return res.status(400).json({ error: 'Bu ilan pazarlığa kapalı.' });
    }

    if (load.customerId !== me.id && offer.carrierId !== me.id && me.role !== 'admin') {
      return res.status(403).json({ error: 'Bu teklif için pazarlık yetkiniz yok.' });
    }

    const updated = await db
      .update(offers)
      .set({
        counterPrice: parsed.data.counterPrice,
        counterBy: me.id,
        updatedAt: new Date(),
      })
      .where(eq(offers.id, offerId))
      .returning();

    await db.insert(jobMessages).values({
      requestId: load.id,
      senderId: me.id,
      kind: 'counter_offer',
      content: `Karşı teklif iletildi: ${parsed.data.counterPrice.toLocaleString('tr-TR')} TL${parsed.data.note ? ` (${parsed.data.note})` : ''}`,
    });

    const recipient = me.id === load.customerId ? offer.carrierId : load.customerId;
    await pushNotification(
      recipient,
      'Yeni Karşı Teklif',
      `"${load.title}" için ${parsed.data.counterPrice.toLocaleString('tr-TR')} TL karşı teklif var.`,
      me.id === load.customerId ? '/tekliflerim' : '/gelen-teklifler'
    );

    res.json(updated[0]);
  } catch (err) {
    console.error('Failed to send counter offer:', err);
    res.status(500).json({ error: 'Karşı teklif gönderilemedi.' });
  }
});

// ==================== JOB MESSAGES ====================

const messageSchema = z.object({
  content: z.string().trim().min(1).max(1500),
  kind: z.enum(['message', 'approval_request', 'status_card']).optional().default('message'),
});

apiRouter.post('/loads/:id/messages', requireAuth, async (req: AuthRequest, res) => {
  const requestId = String(req.params.id);
  const me = req.dbUser!;
  const parsed = messageSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Mesaj boş olamaz.' });
  }

  try {
    const loadRows = await db
      .select()
      .from(loadRequests)
      .where(eq(loadRequests.id, requestId))
      .limit(1);
    const load = loadRows[0];
    if (!load) return res.status(404).json({ error: 'İlan bulunamadı.' });

    const myOffer = await db
      .select({ id: offers.id })
      .from(offers)
      .where(and(eq(offers.requestId, requestId), eq(offers.carrierId, me.id)))
      .limit(1);

    const canMessage =
      me.role === 'admin' ||
      load.customerId === me.id ||
      load.assignedCarrierId === me.id ||
      myOffer.length > 0;

    if (!canMessage) {
      return res.status(403).json({
        error: 'Mesaj göndermek için ilanın sahibi, atanan taşıyıcısı veya teklif vereni olmalısınız.',
      });
    }

    const created = await db
      .insert(jobMessages)
      .values({
        requestId,
        senderId: me.id,
        kind: parsed.data.kind,
        content: parsed.data.content,
      })
      .returning();

    res.status(201).json({
      ...created[0],
      senderName: me.fullName || me.email,
    });
  } catch (err) {
    console.error('Failed to post message:', err);
    res.status(500).json({ error: 'Mesaj gönderilemedi.' });
  }
});

// ==================== CONTRACTS ====================

apiRouter.get('/contracts', requireAuth, async (req: AuthRequest, res) => {
  const me = req.dbUser!;
  try {
    const rows = await db
      .select()
      .from(contracts)
      .where(
        me.role === 'admin'
          ? undefined
          : or(eq(contracts.customerId, me.id), eq(contracts.carrierId, me.id))
      )
      .orderBy(desc(contracts.createdAt));

    const reqIds = rows.map((c) => c.requestId);
    const reqRows = reqIds.length
      ? await db
          .select({ id: loadRequests.id, title: loadRequests.title })
          .from(loadRequests)
          .where(inArray(loadRequests.id, reqIds))
      : [];
    const reqMap = new Map(reqRows.map((r) => [r.id, r.title]));

    res.json(
      rows.map((c) => ({
        ...c,
        loadTitle: reqMap.get(c.requestId) ?? 'Taşıma Sözleşmesi',
      }))
    );
  } catch (err) {
    console.error('Failed to list contracts:', err);
    res.status(500).json({ error: 'Sözleşmeler alınamadı.' });
  }
});

apiRouter.post('/contracts/:id/sign', requireAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const me = req.dbUser!;

  try {
    const rows = await db
      .select()
      .from(contracts)
      .where(eq(contracts.id, id))
      .limit(1);
    const contract = rows[0];
    if (!contract) return res.status(404).json({ error: 'Sözleşme bulunamadı.' });

    const isCustomer = contract.customerId === me.id;
    const isCarrier = contract.carrierId === me.id;
    if (!isCustomer && !isCarrier) {
      return res.status(403).json({ error: 'Bu sözleşmeyi imzalama yetkiniz yok.' });
    }

    const now = new Date();
    const customerApprovedAt = isCustomer
      ? contract.customerApprovedAt ?? now
      : contract.customerApprovedAt;
    const carrierApprovedAt = isCarrier
      ? contract.carrierApprovedAt ?? now
      : contract.carrierApprovedAt;
    const fullySignedAt =
      customerApprovedAt && carrierApprovedAt ? contract.fullySignedAt ?? now : null;

    const updated = await db
      .update(contracts)
      .set({
        customerApprovedAt,
        carrierApprovedAt,
        fullySignedAt,
        updatedAt: now,
      })
      .where(eq(contracts.id, id))
      .returning();

    res.json(updated[0]);
  } catch (err) {
    console.error('Failed to sign contract:', err);
    res.status(500).json({ error: 'Sözleşme onaylanamadı.' });
  }
});

// ==================== CARRIER FLEET & TRACKING ====================

apiRouter.get('/carrier/fleet', requireAuth, async (req: AuthRequest, res) => {
  const me = req.dbUser!;
  try {
    const [myVehicles, myDrivers, myJobs, myAssignments, myLiveLocs] = await Promise.all([
      db
        .select()
        .from(vehicles)
        .where(eq(vehicles.carrierId, me.id))
        .orderBy(desc(vehicles.createdAt)),
      db
        .select()
        .from(drivers)
        .where(eq(drivers.carrierId, me.id))
        .orderBy(desc(drivers.createdAt)),
      db
        .select()
        .from(loadRequests)
        .where(eq(loadRequests.assignedCarrierId, me.id))
        .orderBy(desc(loadRequests.createdAt)),
      db.select().from(assignments).where(eq(assignments.carrierId, me.id)),
      db.select().from(liveLocations).where(eq(liveLocations.carrierId, me.id)),
    ]);

    res.json({
      vehicles: myVehicles,
      drivers: myDrivers,
      jobs: myJobs,
      assignments: myAssignments,
      liveLocations: myLiveLocs,
    });
  } catch (err) {
    console.error('Failed to fetch fleet:', err);
    res.status(500).json({ error: 'Filo bilgileri alınamadı.' });
  }
});

const vehicleSchema = z.object({
  plate: z.string().trim().min(2).max(20),
  brandModel: z.string().trim().max(120).optional(),
  loadCapacityKg: z.number().nonnegative().nullable().optional(),
  loadLengthCm: z.number().nonnegative().nullable().optional(),
  loadWidthCm: z.number().nonnegative().nullable().optional(),
  loadHeightCm: z.number().nonnegative().nullable().optional(),
});

apiRouter.post('/carrier/vehicles', requireAuth, async (req: AuthRequest, res) => {
  const parsed = vehicleSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçerli bir plaka ve araç bilgisi girin.' });
  }
  try {
    const created = await db
      .insert(vehicles)
      .values({
        carrierId: req.dbUser!.id,
        plate: parsed.data.plate,
        brandModel: parsed.data.brandModel || null,
        loadCapacityKg: parsed.data.loadCapacityKg ?? null,
        loadLengthCm: parsed.data.loadLengthCm ?? null,
        loadWidthCm: parsed.data.loadWidthCm ?? null,
        loadHeightCm: parsed.data.loadHeightCm ?? null,
      })
      .returning();
    res.status(201).json(created[0]);
  } catch (err) {
    console.error('Failed to add vehicle:', err);
    res.status(500).json({ error: 'Araç eklenemedi.' });
  }
});

apiRouter.delete('/carrier/vehicles/:id', requireAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const me = req.dbUser!;
  try {
    await db
      .delete(vehicles)
      .where(and(eq(vehicles.id, id), eq(vehicles.carrierId, me.id)));
    res.json({ ok: true });
  } catch (err) {
    console.error('Failed to delete vehicle:', err);
    res.status(500).json({ error: 'Araç silinemedi.' });
  }
});

const driverSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  phone: z.string().trim().max(40).optional(),
  licenseNo: z.string().trim().max(60).optional(),
  driverEmail: z.string().trim().email().max(200).nullable().optional().or(z.literal('')),
  driverUserId: z.number().int().positive().nullable().optional(),
  vehicleId: z.string().uuid().nullable().optional(),
  licensePhotoUrl: z
    .string()
    .max(600000)
    .refine((v) => v.startsWith('data:image/') || v.startsWith('https://'), {
      message: 'Geçersiz ehliyet görseli formatı.',
    })
    .nullable()
    .optional(),
  licenseImageUri: z.string().max(600000).nullable().optional(),
});

apiRouter.post('/carrier/drivers', requireAuth, async (req: AuthRequest, res) => {
  const parsed = driverSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçerli sürücü bilgileri girin.' });
  }
  try {
    if (parsed.data.vehicleId) {
      const ownedVehicle = await db
        .select({ id: vehicles.id })
        .from(vehicles)
        .where(
          and(
            eq(vehicles.id, parsed.data.vehicleId),
            eq(vehicles.carrierId, req.dbUser!.id)
          )
        )
        .limit(1);
      if (!ownedVehicle[0]) {
        return res.status(403).json({ error: 'Seçilen araç filonuza ait değil.' });
      }
    }

    const cleanDriverEmail = parsed.data.driverEmail?.trim().toLowerCase() || null;
    let resolvedDriverUserId = parsed.data.driverUserId ?? null;
    if (!resolvedDriverUserId && cleanDriverEmail) {
      const matchedUsers = await db
        .select({ id: users.id })
        .from(users)
        .where(sql`lower(${users.email}) = ${cleanDriverEmail}`)
        .limit(1);
      resolvedDriverUserId = matchedUsers[0]?.id ?? null;
    }

    const rawImg = parsed.data.licensePhotoUrl ?? parsed.data.licenseImageUri ?? null;
    const safePhoto =
      rawImg && (rawImg.startsWith('data:image/') || rawImg.startsWith('https://'))
        ? rawImg
        : null;

    const created = await db
      .insert(drivers)
      .values({
        carrierId: req.dbUser!.id,
        fullName: parsed.data.fullName,
        phone: parsed.data.phone || null,
        licenseNo: parsed.data.licenseNo || null,
        driverEmail: cleanDriverEmail,
        driverUserId: resolvedDriverUserId,
        vehicleId: parsed.data.vehicleId ?? null,
        licensePhotoUrl: safePhoto,
      })
      .returning();
    res.status(201).json(created[0]);
  } catch (err) {
    console.error('Failed to add driver:', err);
    res.status(500).json({ error: 'Sürücü eklenemedi.' });
  }
});

apiRouter.delete('/carrier/drivers/:id', requireAuth, async (req: AuthRequest, res) => {
  const id = String(req.params.id);
  const me = req.dbUser!;
  try {
    await db
      .delete(drivers)
      .where(and(eq(drivers.id, id), eq(drivers.carrierId, me.id)));
    res.json({ ok: true });
  } catch (err) {
    console.error('Failed to delete driver:', err);
    res.status(500).json({ error: 'Sürücü silinemedi.' });
  }
});

const assignmentSchema = z.object({
  requestId: z.string().uuid(),
  vehicleId: z.string().uuid().nullable().optional(),
  driverId: z.string().uuid().nullable().optional(),
  notes: z.string().trim().max(400).optional(),
});

apiRouter.post('/carrier/assignments', requireAuth, async (req: AuthRequest, res) => {
  const me = req.dbUser!;
  const parsed = assignmentSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz görev atama verisi.' });
  }

  try {
    const loadRows = await db
      .select()
      .from(loadRequests)
      .where(eq(loadRequests.id, parsed.data.requestId))
      .limit(1);
    const load = loadRows[0];
    if (!load) return res.status(404).json({ error: 'İlan bulunamadı.' });
    if (load.assignedCarrierId !== me.id && me.role !== 'admin') {
      return res.status(403).json({ error: 'Bu işe araç/sürücü atama yetkiniz yok.' });
    }

    let vehRecord: typeof vehicles.$inferSelect | null = null;
    if (parsed.data.vehicleId) {
      const ownVeh = await db
        .select()
        .from(vehicles)
        .where(
          and(
            eq(vehicles.id, parsed.data.vehicleId),
            eq(vehicles.carrierId, load.assignedCarrierId ?? me.id)
          )
        )
        .limit(1);
      if (!ownVeh[0]) {
        return res.status(403).json({ error: 'Seçilen araç filonuza ait değil.' });
      }
      vehRecord = ownVeh[0];
    }

    let drvRecord: typeof drivers.$inferSelect | null = null;
    if (parsed.data.driverId) {
      const ownDrv = await db
        .select()
        .from(drivers)
        .where(
          and(
            eq(drivers.id, parsed.data.driverId),
            eq(drivers.carrierId, load.assignedCarrierId ?? me.id)
          )
        )
        .limit(1);
      if (!ownDrv[0]) {
        return res.status(403).json({ error: 'Seçilen sürücü filonuza ait değil.' });
      }
      drvRecord = ownDrv[0];
    }

    let resolvedDrvUid = drvRecord?.driverUserId ?? null;
    if (!resolvedDrvUid && drvRecord?.driverEmail) {
      const matched = await db
        .select({ id: users.id })
        .from(users)
        .where(sql`lower(${users.email}) = ${drvRecord.driverEmail.toLowerCase()}`)
        .limit(1);
      resolvedDrvUid = matched[0]?.id ?? null;
    }

    const assignStatus = drvRecord ? 'pending_driver' : 'auto_assigned';
    const autoAssignedVal = drvRecord ? 0 : 1;

    const saved = await db
      .insert(assignments)
      .values({
        requestId: load.id,
        carrierId: load.assignedCarrierId ?? me.id,
        vehicleId: parsed.data.vehicleId ?? null,
        driverId: parsed.data.driverId ?? null,
        driverUserId: resolvedDrvUid,
        driverEmail: drvRecord?.driverEmail ?? null,
        status: assignStatus,
        autoAssigned: autoAssignedVal,
        notes: parsed.data.notes || null,
      })
      .onConflictDoUpdate({
        target: assignments.requestId,
        set: {
          vehicleId: parsed.data.vehicleId ?? null,
          driverId: parsed.data.driverId ?? null,
          driverUserId: resolvedDrvUid,
          driverEmail: drvRecord?.driverEmail ?? null,
          status: assignStatus,
          autoAssigned: autoAssignedVal,
          notes: parsed.data.notes || null,
          updatedAt: new Date(),
        },
      })
      .returning();

    await db
      .update(loadRequests)
      .set({
        assignedVehicleId: vehRecord?.id ?? null,
        assignedVehiclePlate: vehRecord?.plate ?? null,
        assignedVehicleBrandModel: vehRecord?.brandModel ?? null,
        assignedDriverId: drvRecord?.id ?? null,
        assignedDriverUserId: resolvedDrvUid,
        assignedDriverEmail: drvRecord?.driverEmail ?? null,
        assignedDriverName: drvRecord?.fullName ?? null,
        updatedAt: new Date(),
      })
      .where(eq(loadRequests.id, load.id));

    await pushNotification(
      load.customerId,
      'Araç ve Sürücü Atandı',
      `"${load.title}" sevkiyatınız için araç ve sürücü ataması güncellendi.`,
      '/talepler'
    );
    if (resolvedDrvUid) {
      await pushNotification(
        resolvedDrvUid,
        'Yeni Taşıma Görevi Atandı',
        `${load.title} (${load.pickupAddress} → ${load.deliveryAddress})`,
        '/tasiyici'
      );
    }

    res.json(saved[0]);
  } catch (err) {
    console.error('Failed to assign fleet:', err);
    res.status(500).json({ error: 'Görev ataması kaydedilemedi.' });
  }
});

// Driver (surucu) assignments & response endpoints (Android FirestoreRepository parity)
apiRouter.get('/driver/assignments', requireAuth, async (req: AuthRequest, res) => {
  const me = req.dbUser!;
  try {
    const myAssignments = await db
      .select()
      .from(assignments)
      .where(
        or(
          eq(assignments.driverUserId, me.id),
          sql`lower(${assignments.driverEmail}) = ${me.email.toLowerCase()}`
        )
      )
      .orderBy(desc(assignments.updatedAt));

    const reqIds = myAssignments.map((a) => a.requestId);
    const vehIds = myAssignments
      .map((a) => a.vehicleId)
      .filter((v): v is string => !!v);

    const [loadRows, vehRows] = await Promise.all([
      reqIds.length
        ? db.select().from(loadRequests).where(inArray(loadRequests.id, reqIds))
        : Promise.resolve([]),
      vehIds.length
        ? db.select().from(vehicles).where(inArray(vehicles.id, vehIds))
        : Promise.resolve([]),
    ]);

    const loadMap = new Map(loadRows.map((l) => [l.id, l]));
    const vehMap = new Map(vehRows.map((v) => [v.id, v]));

    res.json(
      myAssignments.map((a) => {
        const load = loadMap.get(a.requestId) ?? null;
        const veh = a.vehicleId ? vehMap.get(a.vehicleId) ?? null : null;
        return {
          ...a,
          loadTitle: load?.title ?? null,
          pickupAddress: load?.pickupAddress ?? null,
          deliveryAddress: load?.deliveryAddress ?? null,
          weightKg: load?.weightKg ?? null,
          vehicleType: load?.vehicleType ?? null,
          loadStatus: load?.status ?? null,
          vehiclePlate: veh?.plate ?? load?.assignedVehiclePlate ?? null,
          vehicleBrandModel: veh?.brandModel ?? load?.assignedVehicleBrandModel ?? null,
        };
      })
    );
  } catch (err) {
    console.error('Failed to fetch driver assignments:', err);
    res.status(500).json({ error: 'Sürücü görevleri alınamadı.' });
  }
});

const driverRespondSchema = z.object({
  accept: z.boolean(),
  startTransit: z.boolean().optional().default(true),
});

apiRouter.post('/driver/assignments/:id/respond', requireAuth, async (req: AuthRequest, res) => {
  const assignId = String(req.params.id);
  const me = req.dbUser!;
  const parsed = driverRespondSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz yanıt verisi.' });
  }

  try {
    const rows = await db
      .select()
      .from(assignments)
      .where(eq(assignments.id, assignId))
      .limit(1);
    const assign = rows[0];
    if (!assign) return res.status(404).json({ error: 'Atama bulunamadı.' });

    const isOwner =
      me.role === 'admin' ||
      assign.driverUserId === me.id ||
      (!!assign.driverEmail &&
        assign.driverEmail.toLowerCase() === me.email.toLowerCase());
    if (!isOwner) {
      return res.status(403).json({ error: 'Bu görevi yanıtlama yetkiniz yok.' });
    }

    const loadRows = await db
      .select()
      .from(loadRequests)
      .where(eq(loadRequests.id, assign.requestId))
      .limit(1);
    const load = loadRows[0];
    if (!load) return res.status(404).json({ error: 'İlan bulunamadı.' });

    const now = new Date();
    const newAssignStatus = parsed.data.accept
      ? parsed.data.startTransit
        ? 'in_transit'
        : 'accepted'
      : 'rejected';

    await db.transaction(async (tx) => {
      await tx
        .update(assignments)
        .set({
          driverUserId: me.id,
          status: newAssignStatus,
          ...(parsed.data.accept ? { acceptedAt: now } : {}),
          updatedAt: now,
        })
        .where(eq(assignments.id, assignId));

      if (
        parsed.data.accept &&
        load.status !== 'completed' &&
        load.status !== 'cancelled'
      ) {
        await tx
          .update(loadRequests)
          .set({
            assignedDriverUserId: me.id,
            driverAcceptedAt: now,
            status: parsed.data.startTransit ? 'in_transit' : 'assigned',
            updatedAt: now,
          })
          .where(eq(loadRequests.id, load.id));
      }
    });

    if (parsed.data.accept) {
      await Promise.all([
        pushNotification(
          assign.carrierId,
          'Sürücü Görevi Kabul Etti',
          `${load.title}: ${me.fullName || me.email} görevi kabul etti.`,
          '/tasiyici'
        ),
        pushNotification(
          load.customerId,
          'Aracınız Yola Çıktı',
          `${load.title} için sürücü sevkiyata başladı.`,
          '/talepler'
        ),
      ]);
    } else {
      await pushNotification(
        assign.carrierId,
        'Sürücü Görevi Reddetti',
        `${load.title} görevi sürücü tarafından reddedildi.`,
        '/tasiyici'
      );
    }

    res.json({ ok: true, status: newAssignStatus });
  } catch (err) {
    console.error('Failed to respond to driver assignment:', err);
    res.status(500).json({ error: 'Görev yanıtı kaydedilemedi.' });
  }
});

const locationSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  speedKmh: z.number().nonnegative().nullable().optional(),
  heading: z.number().nullable().optional(),
  activeRequestId: z.string().uuid().nullable().optional(),
  vehiclePlate: z.string().trim().max(30).nullable().optional(),
});

apiRouter.post('/carrier/location', requireAuth, async (req: AuthRequest, res) => {
  const parsed = locationSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz konum koordinatı.' });
  }
  const me = req.dbUser!;
  try {
    let targetCarrierId = me.id;
    let resolvedPlate = parsed.data.vehiclePlate ?? null;
    if (parsed.data.activeRequestId) {
      const loadRows = await db
        .select()
        .from(loadRequests)
        .where(eq(loadRequests.id, parsed.data.activeRequestId))
        .limit(1);
      const l = loadRows[0];
      if (
        l &&
        (l.assignedCarrierId === me.id ||
          l.assignedDriverUserId === me.id ||
          l.assignedDriverEmail?.toLowerCase() === me.email.toLowerCase())
      ) {
        if (l.assignedCarrierId) targetCarrierId = l.assignedCarrierId;
        if (!resolvedPlate && l.assignedVehiclePlate) {
          resolvedPlate = l.assignedVehiclePlate;
        }
      }
    }

    const isDriver = me.role === 'surucu' || targetCarrierId !== me.id;
    const saved = await db
      .insert(liveLocations)
      .values({
        carrierId: targetCarrierId,
        driverUserId: isDriver ? me.id : null,
        driverName: isDriver ? me.fullName || me.email : null,
        vehiclePlate: resolvedPlate,
        activeRequestId: parsed.data.activeRequestId ?? null,
        latitude: parsed.data.latitude,
        longitude: parsed.data.longitude,
        speedKmh: parsed.data.speedKmh ?? null,
        heading: parsed.data.heading ?? null,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: liveLocations.carrierId,
        set: {
          driverUserId: isDriver ? me.id : null,
          driverName: isDriver ? me.fullName || me.email : null,
          vehiclePlate: resolvedPlate,
          activeRequestId: parsed.data.activeRequestId ?? null,
          latitude: parsed.data.latitude,
          longitude: parsed.data.longitude,
          speedKmh: parsed.data.speedKmh ?? null,
          heading: parsed.data.heading ?? null,
          updatedAt: new Date(),
        },
      })
      .returning();
    res.json(saved[0]);
  } catch (err) {
    console.error('Failed to update live location:', err);
    res.status(500).json({ error: 'Konum güncellenemedi.' });
  }
});

// ==================== ADMIN MANAGEMENT PANEL ====================

apiRouter.use('/admin', requireAuth, requireAdmin);

apiRouter.get('/admin/overview', async (_req, res) => {
  try {
    const [allUsers, allLoads, allInvoices, allLedger, allLeads] = await Promise.all([
      db.select({ id: users.id, role: users.role }).from(users),
      db.select({ id: loadRequests.id, status: loadRequests.status }).from(loadRequests),
      db.select({ amount: invoices.amount, issuedAt: invoices.issuedAt }).from(invoices),
      db.select({ amount: adminLedger.amount, createdAt: adminLedger.createdAt }).from(adminLedger),
      db.select({ id: leads.id, status: leads.status }).from(leads),
    ]);

    const now = new Date();
    const ym = `${now.getUTCFullYear()}-${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const yr = String(now.getUTCFullYear());

    const sumPeriod = (
      items: Array<{ amount: number; date: Date }>,
      key: string
    ) =>
      items.reduce((acc, item) => {
        const d = new Date(item.date);
        const val =
          key.length === 4
            ? String(d.getUTCFullYear())
            : `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
        return val === key ? acc + Number(item.amount) : acc;
      }, 0);

    res.json({
      carriers: allUsers.filter((u) => u.role === 'tasiyici').length,
      drivers: allUsers.filter((u) => u.role === 'surucu').length,
      customers: allUsers.filter((u) => u.role === 'musteri').length,
      admins: allUsers.filter((u) => u.role === 'admin').length,
      open_requests: allLoads.filter((l) => l.status === 'open').length,
      active_requests: allLoads.filter(
        (l) => l.status === 'assigned' || l.status === 'in_transit'
      ).length,
      completed_requests: allLoads.filter((l) => l.status === 'completed').length,
      new_leads: allLeads.filter((l) => l.status === 'new' || l.status === 'yeni').length,
      revenue_month: sumPeriod(
        allInvoices.map((i) => ({ amount: i.amount, date: i.issuedAt })),
        ym
      ),
      revenue_year: sumPeriod(
        allInvoices.map((i) => ({ amount: i.amount, date: i.issuedAt })),
        yr
      ),
      cash_total: allLedger.reduce((s, r) => s + Number(r.amount), 0),
      cash_month: sumPeriod(
        allLedger.map((l) => ({ amount: l.amount, date: l.createdAt })),
        ym
      ),
    });
  } catch (err) {
    console.error('Admin overview failed:', err);
    res.status(500).json({ error: 'Yönetim özeti alınamadı.' });
  }
});

apiRouter.get('/admin/users', async (_req, res) => {
  try {
    const rows = await db
      .select()
      .from(users)
      .orderBy(desc(users.createdAt));
    res.json(rows);
  } catch (err) {
    console.error('Admin list users failed:', err);
    res.status(500).json({ error: 'Kullanıcı listesi alınamadı.' });
  }
});

const rolePatchSchema = z.object({
  role: z.enum(['musteri', 'tasiyici', 'surucu', 'admin']),
  department: z.string().trim().max(50).nullable().optional(),
});

apiRouter.patch('/admin/users/:id/role', async (req: AuthRequest, res) => {
  const userId = Number(req.params.id);
  if (!Number.isInteger(userId) || userId <= 0) {
    return res.status(400).json({ error: 'Geçersiz kullanıcı ID.' });
  }
  const parsed = rolePatchSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz rol veya departman.' });
  }

  try {
    const updated = await db
      .update(users)
      .set({
        role: parsed.data.role,
        department: parsed.data.role === 'admin' ? parsed.data.department ?? 'mudur' : null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning();

    if (!updated[0]) return res.status(404).json({ error: 'Kullanıcı bulunamadı.' });

    await db.insert(roleAuditLog).values({
      userId,
      action: 'admin_role_updated',
      role: parsed.data.role,
      department: updated[0].department,
      changedBy: req.dbUser!.id,
    });

    res.json(updated[0]);
  } catch (err) {
    console.error('Admin update role failed:', err);
    res.status(500).json({ error: 'Kullanıcı rolü güncellenemedi.' });
  }
});

apiRouter.get('/admin/carriers', async (_req, res) => {
  try {
    const [carrierUsers, allInvoices, allRequests, allVehicles] = await Promise.all([
      db.select().from(users).where(eq(users.role, 'tasiyici')).orderBy(desc(users.createdAt)),
      db.select().from(invoices),
      db.select().from(loadRequests),
      db.select().from(vehicles),
    ]);

    res.json(
      carrierUsers.map((c) => {
        const inv = allInvoices.filter((i) => i.carrierId === c.id);
        const done = allRequests.filter(
          (r) => r.assignedCarrierId === c.id && r.status === 'completed'
        );
        const fleetCount = allVehicles.filter((v) => v.carrierId === c.id).length;
        return {
          ...c,
          shipments: done.length,
          vehicle_count: fleetCount,
          invoice_count: inv.length,
          total_amount: inv.reduce((s, i) => s + Number(i.amount), 0),
        };
      })
    );
  } catch (err) {
    console.error('Admin carriers failed:', err);
    res.status(500).json({ error: 'Taşıyıcı listesi alınamadı.' });
  }
});

apiRouter.get('/admin/carriers/:id', async (req, res) => {
  const carrierId = Number(req.params.id);
  if (!Number.isInteger(carrierId) || carrierId <= 0) {
    return res.status(400).json({ error: 'Geçersiz taşıyıcı ID.' });
  }
  try {
    const [profileRows, invRows, vehRows, drvRows] = await Promise.all([
      db.select().from(users).where(eq(users.id, carrierId)).limit(1),
      db
        .select()
        .from(invoices)
        .where(eq(invoices.carrierId, carrierId))
        .orderBy(desc(invoices.issuedAt)),
      db
        .select()
        .from(vehicles)
        .where(eq(vehicles.carrierId, carrierId))
        .orderBy(desc(vehicles.createdAt)),
      db
        .select()
        .from(drivers)
        .where(eq(drivers.carrierId, carrierId))
        .orderBy(desc(drivers.createdAt)),
    ]);

    if (!profileRows[0]) {
      return res.status(404).json({ error: 'Taşıyıcı bulunamadı.' });
    }

    res.json({
      profile: profileRows[0],
      invoices: invRows,
      vehicles: vehRows.map((v) => ({
        ...v,
        drivers: drvRows.filter((d) => d.vehicleId === v.id),
      })),
      drivers: drvRows,
      grand_total: invRows.reduce((s, i) => s + Number(i.amount), 0),
    });
  } catch (err) {
    console.error('Admin carrier detail failed:', err);
    res.status(500).json({ error: 'Taşıyıcı detayı alınamadı.' });
  }
});

apiRouter.get('/admin/customers', async (_req, res) => {
  try {
    const [customerUsers, allRequests, allInvoices] = await Promise.all([
      db.select().from(users).where(eq(users.role, 'musteri')).orderBy(desc(users.createdAt)),
      db.select().from(loadRequests),
      db.select().from(invoices),
    ]);

    res.json(
      customerUsers.map((c) => {
        const reqs = allRequests.filter((r) => r.customerId === c.id);
        const completed = reqs.filter((r) => r.status === 'completed').length;
        const spend = allInvoices
          .filter((i) => i.customerId === c.id)
          .reduce((s, i) => s + Number(i.amount), 0);
        return {
          ...c,
          requests: reqs.length,
          completed,
          total_spend: spend,
        };
      })
    );
  } catch (err) {
    console.error('Admin customers failed:', err);
    res.status(500).json({ error: 'Müşteri listesi alınamadı.' });
  }
});

apiRouter.get('/admin/loads', async (_req, res) => {
  try {
    const [rows, allUsers] = await Promise.all([
      db.select().from(loadRequests).orderBy(desc(loadRequests.createdAt)).limit(200),
      db.select({ id: users.id, fullName: users.fullName, email: users.email }).from(users),
    ]);
    const userMap = new Map(allUsers.map((u) => [u.id, u]));
    res.json(
      rows.map((r) => ({
        ...r,
        customerName: userMap.get(r.customerId)?.fullName || userMap.get(r.customerId)?.email || '-',
        carrierName: r.assignedCarrierId
          ? userMap.get(r.assignedCarrierId)?.fullName || userMap.get(r.assignedCarrierId)?.email || '-'
          : null,
      }))
    );
  } catch (err) {
    console.error('Admin loads failed:', err);
    res.status(500).json({ error: 'Yük listesi alınamadı.' });
  }
});

apiRouter.get('/admin/invoices', async (_req, res) => {
  try {
    const [rows, allUsers] = await Promise.all([
      db.select().from(invoices).orderBy(desc(invoices.issuedAt)),
      db.select({ id: users.id, fullName: users.fullName, email: users.email }).from(users),
    ]);
    const userMap = new Map(allUsers.map((u) => [u.id, u]));
    res.json(
      rows.map((inv) => ({
        ...inv,
        carrierName: inv.carrierId ? userMap.get(inv.carrierId)?.fullName ?? null : null,
        customerName: inv.customerId ? userMap.get(inv.customerId)?.fullName ?? null : null,
      }))
    );
  } catch (err) {
    console.error('Admin invoices failed:', err);
    res.status(500).json({ error: 'Faturalar alınamadı.' });
  }
});

const invoiceCreateSchema = z.object({
  amount: z.number().positive(),
  carrierId: z.number().int().positive().nullable().optional(),
  customerId: z.number().int().positive().nullable().optional(),
  requestId: z.string().uuid().nullable().optional(),
  notes: z.string().trim().max(500).optional(),
  addToLedger: z.boolean().optional(),
});

apiRouter.post('/admin/invoices', async (req, res) => {
  const parsed = invoiceCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçerli bir fatura tutarı girin.' });
  }
  try {
    const created = await db
      .insert(invoices)
      .values({
        amount: parsed.data.amount,
        carrierId: parsed.data.carrierId ?? null,
        customerId: parsed.data.customerId ?? null,
        requestId: parsed.data.requestId ?? null,
        notes: parsed.data.notes || null,
        source: 'manual',
      })
      .returning();

    if (parsed.data.addToLedger) {
      await db.insert(adminLedger).values({
        invoiceId: created[0].id,
        carrierId: parsed.data.carrierId ?? null,
        requestId: parsed.data.requestId ?? null,
        amount: parsed.data.amount,
        description: parsed.data.notes || 'Fatura tahsilatı',
      });
    }

    res.status(201).json(created[0]);
  } catch (err) {
    console.error('Admin create invoice failed:', err);
    res.status(500).json({ error: 'Fatura oluşturulamadı.' });
  }
});

apiRouter.get('/admin/ledger', async (_req, res) => {
  try {
    const [rows, allUsers] = await Promise.all([
      db.select().from(adminLedger).orderBy(desc(adminLedger.createdAt)),
      db.select({ id: users.id, fullName: users.fullName }).from(users),
    ]);
    const map = new Map(allUsers.map((u) => [u.id, u.fullName]));
    const total = rows.reduce((s, r) => s + Number(r.amount), 0);
    res.json({
      rows: rows.map((r) => ({
        ...r,
        carrierName: r.carrierId ? map.get(r.carrierId) ?? null : null,
      })),
      total,
    });
  } catch (err) {
    console.error('Admin ledger failed:', err);
    res.status(500).json({ error: 'Kasa kayıtları alınamadı.' });
  }
});

const ledgerCreateSchema = z.object({
  amount: z.number(),
  description: z.string().trim().min(1).max(400),
});

apiRouter.post('/admin/ledger', async (req, res) => {
  const parsed = ledgerCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçerli tutar ve açıklama girin.' });
  }
  try {
    const created = await db
      .insert(adminLedger)
      .values({
        amount: parsed.data.amount,
        description: parsed.data.description,
      })
      .returning();
    res.status(201).json(created[0]);
  } catch (err) {
    console.error('Admin ledger create failed:', err);
    res.status(500).json({ error: 'Kasa hareketi eklenemedi.' });
  }
});

apiRouter.get('/admin/audit', async (_req, res) => {
  try {
    const [logs, allUsers] = await Promise.all([
      db.select().from(roleAuditLog).orderBy(desc(roleAuditLog.changedAt)).limit(200),
      db.select({ id: users.id, fullName: users.fullName, email: users.email }).from(users),
    ]);
    const map = new Map(allUsers.map((u) => [u.id, u.fullName || u.email]));
    res.json(
      logs.map((l) => ({
        ...l,
        userName: map.get(l.userId) ?? `#${l.userId}`,
        changedByName: l.changedBy ? map.get(l.changedBy) ?? `#${l.changedBy}` : 'Sistem',
      }))
    );
  } catch (err) {
    console.error('Admin audit failed:', err);
    res.status(500).json({ error: 'Denetim logları alınamadı.' });
  }
});

apiRouter.get('/admin/live-map', async (_req, res) => {
  try {
    const [locs, allUsers, activeLoads] = await Promise.all([
      db.select().from(liveLocations),
      db.select({ id: users.id, fullName: users.fullName, phone: users.phone }).from(users),
      db
        .select()
        .from(loadRequests)
        .where(inArray(loadRequests.status, ['open', 'assigned', 'in_transit'])),
    ]);
    const userMap = new Map(allUsers.map((u) => [u.id, u]));
    res.json({
      carriers: locs.map((l) => ({
        ...l,
        carrierName: userMap.get(l.carrierId)?.fullName ?? `Taşıyıcı #${l.carrierId}`,
        phone: userMap.get(l.carrierId)?.phone ?? null,
      })),
      loads: activeLoads,
    });
  } catch (err) {
    console.error('Admin live map failed:', err);
    res.status(500).json({ error: 'Canlı harita verisi alınamadı.' });
  }
});

apiRouter.get('/admin/leads', async (_req, res) => {
  try {
    const rows = await db
      .select()
      .from(leads)
      .orderBy(desc(leads.createdAt))
      .limit(200);
    res.json(rows);
  } catch (err) {
    console.error('Admin leads failed:', err);
    res.status(500).json({ error: 'İletişim talepleri alınamadı.' });
  }
});

const leadPatchSchema = z.object({
  status: z
    .enum([
      'new',
      'contacted',
      'qualified',
      'closed',
      'yeni',
      'arandi',
      'teklif_verildi',
      'kapandi',
    ])
    .optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});

apiRouter.patch('/admin/leads/:id', async (req, res) => {
  const id = String(req.params.id);
  const parsed = leadPatchSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Geçersiz talep güncellemesi.' });
  }
  try {
    const updated = await db
      .update(leads)
      .set({
        ...(parsed.data.status ? { status: parsed.data.status } : {}),
        ...(parsed.data.notes !== undefined ? { notes: parsed.data.notes } : {}),
        updatedAt: new Date(),
      })
      .where(eq(leads.id, id))
      .returning();
    if (!updated[0]) return res.status(404).json({ error: 'Talep bulunamadı.' });
    res.json(updated[0]);
  } catch (err) {
    console.error('Admin update lead failed:', err);
    res.status(500).json({ error: 'Talep güncellenemedi.' });
  }
});

apiRouter.get('/admin/departments', async (_req, res) => {
  try {
    const rows = await db.select().from(customDepartments);
    res.json(rows);
  } catch (err) {
    console.error('Admin departments failed:', err);
    res.status(500).json({ error: 'Departmanlar alınamadı.' });
  }
});
