import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import {
  ensureFirebaseReady,
  getFirebaseAuth,
  getFirebaseAuthOrNull,
  getFirestoreDb,
} from './firebase';
import { handleFirestoreError, OperationType } from './firestore-errors';
import { isNewLoadBroadcastNotification } from './notifications';

const VERIFIED_ADMIN_EMAIL = 'pedroalenzinho@gmail.com';

type AppRole = 'musteri' | 'tasiyici' | 'surucu' | 'admin';

export interface PendingSignupProfile {
  fullName?: string;
  phone?: string;
  role?: 'musteri' | 'tasiyici' | 'surucu';
}

let pendingSignupProfile: PendingSignupProfile | null = null;

export function setPendingSignupProfile(profile: PendingSignupProfile | null) {
  pendingSignupProfile = profile;
}

function toIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function toIsoOrNull(val: unknown): string | null {
  if (!val) return null;
  return toIso(val);
}

function cleanString(val: unknown, maxLen: number): string | undefined {
  if (typeof val !== 'string') return undefined;
  const trimmed = val.trim();
  if (!trimmed) return undefined;
  return trimmed.slice(0, maxLen);
}

function omitUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined && v !== null) {
      out[k] = v;
    }
  }
  return out;
}

function isPrimaryAdminEmail(email?: string | null, emailVerified?: boolean | null): boolean {
  return Boolean(
    email &&
      email.toLowerCase() === VERIFIED_ADMIN_EMAIL &&
      emailVerified === true
  );
}

async function requireSignedIn() {
  const ready = await ensureFirebaseReady();
  if (!ready) {
    throw new Error(
      'Firebase API anahtarı tanımlı değil. Lütfen FIREBASE_API_KEY veya VITE_FIREBASE_API_KEY gizli değişkenini ekleyin.'
    );
  }
  const auth = getFirebaseAuth();
  const db = getFirestoreDb();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Devam etmek için Google ile giriş yapmalısınız.');
  }
  return { auth, db, user };
}

async function getCurrentProfile(uid: string): Promise<DocumentData | null> {
  const db = getFirestoreDb();
  const auth = getFirebaseAuthOrNull();
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() ? { id: snap.id, ...snap.data() } : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path, auth);
  }
}

async function checkIsAdmin(uid: string): Promise<boolean> {
  const auth = getFirebaseAuthOrNull();
  const user = auth?.currentUser;
  if (isPrimaryAdminEmail(user?.email, user?.emailVerified)) return true;
  const db = getFirestoreDb();
  try {
    const adminSnap = await getDoc(doc(db, 'admins', uid));
    return adminSnap.exists();
  } catch {
    return false;
  }
}

async function pushNotification(
  targetUid: string | null | undefined,
  senderUid: string,
  title: string,
  body: string,
  linkRoute = '/panel'
) {
  if (!targetUid) return;
  const db = getFirestoreDb();
  const ref = doc(collection(db, 'users', targetUid, 'notifications'));
  try {
    await setDoc(
      ref,
      omitUndefined({
        userId: targetUid,
        senderId: senderUid,
        title: title.trim().slice(0, 200),
        body: body.trim().slice(0, 1000) || undefined,
        linkRoute: linkRoute.trim().slice(0, 200) || undefined,
        read: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
  } catch (err) {
    console.warn('Notification write skipped:', err);
  }
}

function buildContractContent(params: {
  title: string;
  pickup: string;
  delivery: string;
  customerName: string;
  carrierName: string;
  price: number;
}): string {
  return [
    'YÜK DEPOSU DİJİTAL TAŞIMA HİZMET SÖZLEŞMESİ',
    `İlan: ${params.title}`,
    `Alış Adresi: ${params.pickup}`,
    `Teslim Adresi: ${params.delivery}`,
    `Müşteri: ${params.customerName}`,
    `Taşıyıcı: ${params.carrierName}`,
    `Anlaşılan Tutar: ${params.price.toLocaleString('tr-TR')} TL`,
    'Taraflar işbu taşıma hizmetinin YÜK DEPOSU platform kuralları kapsamında güvenle gerçekleştirileceğini dijital olarak onaylar.',
  ].join('\n');
}

type FirestoreRecord = { id: string } & DocumentData;

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of items) {
    if (!map.has(item.id)) map.set(item.id, item);
  }
  return Array.from(map.values());
}

async function fetchUserLoads(
  uid: string,
  email: string | null,
  isAdmin: boolean,
  userRole?: AppRole | null
): Promise<FirestoreRecord[]> {
  const db = getFirestoreDb();
  const auth = getFirebaseAuthOrNull();
  if (isAdmin) {
    try {
      const snap = await getDocs(collection(db, 'load_requests'));
      return snap.docs.map((d): FirestoreRecord => ({ id: d.id, ...d.data() }));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'load_requests', auth);
    }
  }

  // Customers strictly see only their own load requests
  if (userRole === 'musteri') {
    try {
      const snap = await getDocs(
        query(collection(db, 'load_requests'), where('customerId', '==', uid), limit(100))
      );
      return snap.docs.map((d): FirestoreRecord => ({ id: d.id, ...d.data() }));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'load_requests', auth);
    }
  }

  const queries = [
    getDocs(query(collection(db, 'load_requests'), where('status', '==', 'open'), limit(100))),
    getDocs(
      query(
        collection(db, 'load_requests'),
        where('status', 'in', ['assigned', 'in_transit']),
        limit(100)
      )
    ),
    getDocs(query(collection(db, 'load_requests'), where('customerId', '==', uid), limit(100))),
    getDocs(query(collection(db, 'load_requests'), where('assignedCarrierId', '==', uid), limit(100))),
    getDocs(query(collection(db, 'load_requests'), where('assignedDriverUserId', '==', uid), limit(100))),
  ];
  const cleanEmail = email?.trim().toLowerCase();
  if (cleanEmail) {
    queries.push(
      getDocs(
        query(
          collection(db, 'load_requests'),
          where('assignedDriverEmail', '==', cleanEmail),
          limit(100)
        )
      )
    );
  }

  const results = await Promise.allSettled(queries);
  const all: FirestoreRecord[] = [];
  for (const res of results) {
    if (res.status === 'fulfilled') {
      for (const d of res.value.docs) {
        all.push({ id: d.id, ...d.data() });
      }
    }
  }
  return dedupeById(all);
}

async function fetchAccessibleOffers(
  uid: string,
  isAdmin: boolean
): Promise<FirestoreRecord[]> {
  const db = getFirestoreDb();
  const auth = getFirebaseAuthOrNull();
  if (isAdmin) {
    try {
      const snap = await getDocs(collection(db, 'offers'));
      return snap.docs.map((d): FirestoreRecord => ({ id: d.id, ...d.data() }));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'offers', auth);
    }
  }
  const results = await Promise.allSettled([
    getDocs(query(collection(db, 'offers'), where('customerId', '==', uid))),
    getDocs(query(collection(db, 'offers'), where('carrierId', '==', uid))),
  ]);
  const all: FirestoreRecord[] = [];
  for (const res of results) {
    if (res.status === 'fulfilled') {
      for (const d of res.value.docs) {
        all.push({ id: d.id, ...d.data() });
      }
    }
  }
  return dedupeById(all);
}

async function fetchAccessibleContracts(
  uid: string,
  isAdmin: boolean
): Promise<FirestoreRecord[]> {
  const db = getFirestoreDb();
  const auth = getFirebaseAuthOrNull();
  if (isAdmin) {
    try {
      const snap = await getDocs(collection(db, 'contracts'));
      return snap.docs.map((d): FirestoreRecord => ({ id: d.id, ...d.data() }));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'contracts', auth);
    }
  }
  const results = await Promise.allSettled([
    getDocs(query(collection(db, 'contracts'), where('customerId', '==', uid))),
    getDocs(query(collection(db, 'contracts'), where('carrierId', '==', uid))),
  ]);
  const all: FirestoreRecord[] = [];
  for (const res of results) {
    if (res.status === 'fulfilled') {
      for (const d of res.value.docs) {
        all.push({ id: d.id, ...d.data() });
      }
    }
  }
  return dedupeById(all);
}

async function fetchPublicProfileMap(): Promise<Map<string, DocumentData>> {
  const db = getFirestoreDb();
  const map = new Map<string, DocumentData>();
  try {
    const snap = await getDocs(
      query(
        collection(db, 'public_profiles'),
        where('role', 'in', ['musteri', 'tasiyici', 'surucu', 'admin'])
      )
    );
    for (const d of snap.docs) {
      map.set(d.id, d.data());
    }
  } catch {
    // Non-fatal fallback
  }
  return map;
}

async function fetchAccessibleLiveLocations(
  uid: string,
  isAdmin: boolean
): Promise<FirestoreRecord[]> {
  const db = getFirestoreDb();
  if (isAdmin) {
    const snap = await getDocs(collection(db, 'live_locations'));
    return snap.docs.map((d): FirestoreRecord => ({ id: d.id, ...d.data() }));
  }
  const results = await Promise.allSettled([
    getDocs(query(collection(db, 'live_locations'), where('carrierId', '==', uid))),
    getDocs(query(collection(db, 'live_locations'), where('driverUserId', '==', uid))),
    getDocs(query(collection(db, 'live_locations'), where('activeCustomerIds', 'array-contains', uid))),
    getDocs(query(collection(db, 'live_locations'), where('activeFleetCarrierIds', 'array-contains', uid))),
  ]);
  const all: FirestoreRecord[] = [];
  for (const res of results) {
    if (res.status === 'fulfilled') {
      for (const d of res.value.docs) {
        all.push({ id: d.id, ...d.data() });
      }
    }
  }
  return dedupeById(all);
}

// ==================== MAIN ROUTER ADAPTER ====================

export async function firestoreApiFetch<T>(
  rawPath: string,
  options: RequestInit = {}
): Promise<T> {
  const method = (options.method || 'GET').toUpperCase();
  const url = new URL(rawPath, window.location.origin);
  const pathname = url.pathname;
  const search = url.searchParams;
  const body =
    typeof options.body === 'string' && options.body.trim()
      ? (JSON.parse(options.body) as Record<string, unknown>)
      : {};

  // ---- PUBLIC ROUTES ----
  if (pathname === '/api/public/loads' && method === 'GET') {
    const ready = await ensureFirebaseReady();
    if (!ready) return [] as unknown as T;
    const auth = getFirebaseAuthOrNull();
    if (!auth?.currentUser) {
      // Firestore rules require signed-in user to read load_requests
      return [] as unknown as T;
    }
    const db = getFirestoreDb();
    try {
      const uid = auth.currentUser.uid;
      const results = await Promise.allSettled([
        getDocs(query(collection(db, 'load_requests'), where('status', '==', 'open'), limit(24))),
        getDocs(
          query(
            collection(db, 'load_requests'),
            where('status', 'in', ['assigned', 'in_transit']),
            limit(24)
          )
        ),
        getDocs(query(collection(db, 'load_requests'), where('customerId', '==', uid), limit(24))),
        getDocs(
          query(collection(db, 'load_requests'), where('assignedCarrierId', '==', uid), limit(24))
        ),
      ]);
      const raw: FirestoreRecord[] = [];
      for (const res of results) {
        if (res.status === 'fulfilled') {
          for (const d of res.value.docs) {
            raw.push({ id: d.id, ...d.data() });
          }
        }
      }
      const showcaseStatuses = new Set(['open', 'assigned', 'in_transit']);
      const items = dedupeById(raw)
        .filter((data) => showcaseStatuses.has(String(data.status ?? 'open')))
        .map((data) => ({
          id: data.id,
          title: String(data.title ?? ''),
          vehicleType: String(data.vehicleType ?? 'minibus'),
          pickupAddress: String(data.pickupAddress ?? ''),
          deliveryAddress: String(data.deliveryAddress ?? ''),
          weightKg: typeof data.weightKg === 'number' ? data.weightKg : null,
          status: String(data.status ?? 'open'),
          createdAt: toIso(data.createdAt),
        }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      return items as unknown as T;
    } catch {
      return [] as unknown as T;
    }
  }

  if (pathname === '/api/public/leads' && method === 'POST') {
    const ready = await ensureFirebaseReady();
    const auth = getFirebaseAuthOrNull();
    if (ready && auth?.currentUser) {
      const db = getFirestoreDb();
      const fullName = cleanString(body.full_name ?? body.fullName, 120);
      if (!fullName || fullName.length < 2) {
        throw new Error('Ad Soyad en az 2 karakter olmalıdır.');
      }
      const ref = doc(collection(db, 'leads'));
      try {
        await setDoc(
          ref,
          omitUndefined({
            fullName,
            email: cleanString(body.email, 200),
            phone: cleanString(body.phone, 40),
            message: cleanString(body.message, 2000),
            status: 'yeni',
            source: cleanString(body.source, 40) ?? 'landing',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
        return { ok: true, id: ref.id } as unknown as T;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `leads/${ref.id}`, auth);
      }
    }
    throw new Error(
      'İletişim talebi göndermek için lütfen önce Google hesabınızla giriş yapın.'
    );
  }

  // ---- AUTH & PROFILE ----
  if (pathname === '/api/auth/me' && method === 'GET') {
    const { auth, db, user } = await requireSignedIn();
    const uid = user.uid;
    const path = `users/${uid}`;
    let existing = await getCurrentProfile(uid);

    if (!existing) {
      const pending = pendingSignupProfile;
      pendingSignupProfile = null;

      const email = user.email?.trim() || `${uid}@firebase.local`;
      const isPrimaryAdmin = isPrimaryAdminEmail(user.email, user.emailVerified);
      const role: AppRole = isPrimaryAdmin
        ? 'admin'
        : pending?.role && ['musteri', 'tasiyici', 'surucu'].includes(pending.role)
        ? pending.role
        : 'musteri';
      const cleanPhone =
        cleanString(pending?.phone, 40) || cleanString(user.phoneNumber, 40);
      const fallbackName =
        cleanString(pending?.fullName, 100) ||
        cleanString(user.displayName, 100) ||
        (user.email ? cleanString(user.email.split('@')[0], 100) : undefined) ||
        (cleanPhone ? `Üye ${cleanPhone.slice(-4)}` : 'Kullanıcı');
      const fullName = fallbackName.length >= 2 ? fallbackName : `${fallbackName} User`;

      const batch = writeBatch(db);
      batch.set(
        doc(db, 'users', uid),
        omitUndefined({
          userId: uid,
          email,
          role,
          fullName,
          phone: cleanPhone,
          department: isPrimaryAdmin ? 'super_admin' : undefined,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      batch.set(doc(db, 'public_profiles', uid), {
        userId: uid,
        displayName: fullName,
        role,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const auditRef = doc(collection(db, 'role_audit_log'));
      batch.set(auditRef, {
        userId: uid,
        userName: fullName,
        action: 'GRANT',
        role,
        changedBy: uid,
        changedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      });
      if (isPrimaryAdmin) {
        batch.set(doc(db, 'admins', uid), {
          userId: uid,
          email,
          createdAt: serverTimestamp(),
        });
      }

      try {
        await batch.commit();
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, path, auth);
      }
      existing = await getCurrentProfile(uid);
    } else if (pendingSignupProfile) {
      pendingSignupProfile = null;
    }

    const role = (existing?.role as AppRole) || 'musteri';
    return {
      id: uid,
      uid,
      email: String(existing?.email ?? user.email ?? ''),
      role,
      department: (existing?.department as string | null) ?? (role === 'admin' ? 'super_admin' : null),
      fullName: (existing?.fullName as string | null) ?? user.displayName ?? null,
      phone: (existing?.phone as string | null) ?? user.phoneNumber ?? null,
      companyName: (existing?.companyName as string | null) ?? null,
      taxNo: (existing?.taxNo as string | null) ?? null,
      taxOffice: (existing?.taxOffice as string | null) ?? null,
      address: (existing?.address as string | null) ?? null,
    } as unknown as T;
  }

  if (pathname === '/api/auth/profile' && method === 'PATCH') {
    const { auth, db, user } = await requireSignedIn();
    const uid = user.uid;
    const current = await getCurrentProfile(uid);
    const isAdmin = await checkIsAdmin(uid);

    const nextFullName =
      cleanString(body.fullName, 100) ||
      cleanString(current?.fullName, 100) ||
      cleanString(user.displayName, 100) ||
      'Kullanıcı';
    if (nextFullName.length < 2) {
      throw new Error('Ad Soyad en az 2 karakter olmalıdır.');
    }

    const requestedRole = typeof body.role === 'string' ? body.role : undefined;
    const currentRole = (current?.role as AppRole) || 'musteri';
    const nextRole: AppRole =
      requestedRole && ['musteri', 'tasiyici', 'surucu'].includes(requestedRole)
        ? (requestedRole as AppRole)
        : isAdmin && requestedRole === 'admin'
        ? 'admin'
        : currentRole;

    const cleanCompany = cleanString(body.companyName, 140);
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid), {
      fullName: nextFullName,
      phone: cleanString(body.phone, 40) ?? deleteField(),
      companyName: cleanCompany ?? deleteField(),
      taxNo: cleanString(body.taxNo, 40) ?? deleteField(),
      taxOffice: cleanString(body.taxOffice, 120) ?? deleteField(),
      address: cleanString(body.address, 300) ?? deleteField(),
      role: nextRole,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'public_profiles', uid), {
      displayName: nextFullName,
      companyName: cleanCompany ?? deleteField(),
      role: nextRole,
      updatedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`, auth);
    }
    return { ok: true } as unknown as T;
  }

  // ---- NOTIFICATIONS ----
  if (pathname === '/api/notifications' && method === 'GET') {
    const { auth, db, user } = await requireSignedIn();
    const path = `users/${user.uid}/notifications`;
    try {
      const [snap, profile] = await Promise.all([
        getDocs(query(collection(db, 'users', user.uid, 'notifications'), limit(50))),
        getCurrentProfile(user.uid),
      ]);
      const isCustomer = profile?.role === 'musteri';
      const items = snap.docs
        .filter((d) => {
          if (!isCustomer) return true;
          const data = d.data();
          return !isNewLoadBroadcastNotification({
            title: data.title,
            linkRoute: data.linkRoute,
          });
        })
        .map((d) => {
          const data = d.data();
          const isRead = data.read ? 1 : 0;
          return {
            id: d.id,
            title: String(data.title ?? ''),
            body: String(data.body ?? ''),
            link: (data.linkRoute as string | null) ?? '/panel',
            isRead,
            createdAt: toIso(data.createdAt),
          };
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const unreadCount = items.filter((n) => n.isRead === 0).length;
      return { unreadCount, items } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, path, auth);
    }
  }

  if (pathname === '/api/notifications/read' && method === 'POST') {
    const { auth, db, user } = await requireSignedIn();
    const notifId = typeof body.id === 'string' ? body.id : null;
    try {
      if (notifId) {
        await updateDoc(doc(db, 'users', user.uid, 'notifications', notifId), {
          read: true,
          updatedAt: serverTimestamp(),
        });
      } else {
        const snap = await getDocs(
          query(collection(db, 'users', user.uid, 'notifications'), where('read', '==', false))
        );
        const batch = writeBatch(db);
        for (const d of snap.docs) {
          batch.update(d.ref, { read: true, updatedAt: serverTimestamp() });
        }
        if (!snap.empty) await batch.commit();
      }
      return { ok: true } as unknown as T;
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `users/${user.uid}/notifications/${notifId ?? '*'}`,
        auth
      );
    }
  }

  // ---- DASHBOARD SUMMARY ----
  if (pathname === '/api/dashboard/summary' && method === 'GET') {
    const { db, user } = await requireSignedIn();
    const uid = user.uid;
    const [isAdmin, profile] = await Promise.all([checkIsAdmin(uid), getCurrentProfile(uid)]);
    const userRole = (profile?.role as AppRole | undefined) ?? null;
    const [loads, offers, contracts, liveLocs, vehiclesSnap, driversSnap] = await Promise.all([
      fetchUserLoads(uid, user.email, isAdmin, userRole),
      fetchAccessibleOffers(uid, isAdmin),
      fetchAccessibleContracts(uid, isAdmin),
      fetchAccessibleLiveLocations(uid, isAdmin),
      getDocs(query(collection(db, 'vehicles'), where('carrierId', '==', uid))).catch(() => null),
      getDocs(query(collection(db, 'drivers'), where('carrierId', '==', uid))).catch(() => null),
    ]);

    const openLoads = loads.filter((l) => l.status === 'open').length;
    const myLoads = loads.filter(
      (l) => l.customerId === uid || l.assignedCarrierId === uid || l.assignedDriverUserId === uid
    ).length;
    const activeLoads = loads.filter(
      (l) =>
        (l.status === 'assigned' || l.status === 'in_transit') &&
        (isAdmin ||
          l.customerId === uid ||
          l.assignedCarrierId === uid ||
          l.assignedDriverUserId === uid ||
          (user.email && l.assignedDriverEmail === user.email.toLowerCase()))
    );
    const completedJobs = loads.filter((l) => l.status === 'completed').length;
    const pendingOffers = offers.filter((o) => o.status === 'pending').length;
    const unsignedContracts = contracts.filter((c) => !c.fullySignedAt).length;
    const totalVolume = contracts.reduce(
      (sum, c) => sum + (typeof c.price === 'number' ? c.price : 0),
      0
    );

    const activeShipments = activeLoads.map((l) => {
      const loc = liveLocs.find(
        (x) =>
          (l.assignedDriverUserId && x.driverUserId === l.assignedDriverUserId) ||
          (l.assignedCarrierId && (x.carrierId === l.assignedCarrierId || x.id === l.assignedCarrierId)) ||
          x.activeRequestId === l.id
      );
      return {
        id: l.id,
        title: String(l.title ?? ''),
        vehicleType: String(l.vehicleType ?? 'minibus'),
        pickupAddress: String(l.pickupAddress ?? ''),
        deliveryAddress: String(l.deliveryAddress ?? ''),
        status: String(l.status ?? 'assigned'),
        liveLocation: loc
          ? {
              carrierId: String(loc.carrierId ?? loc.id),
              latitude: Number(loc.latitude ?? 0),
              longitude: Number(loc.longitude ?? 0),
              speedKmh: typeof loc.speedKmh === 'number' ? loc.speedKmh : null,
              updatedAt: toIso(loc.updatedAt),
            }
          : null,
      };
    });

    return {
      kpis: {
        openLoads,
        myLoads,
        activeShipments: activeLoads.length,
        completedJobs,
        pendingOffers,
        unsignedContracts,
        vehicleCount: vehiclesSnap?.size ?? 0,
        driverCount: driversSnap?.size ?? 0,
        totalVolume,
      },
      activeShipments,
    } as unknown as T;
  }

  // ---- LOADS ----
  if (pathname === '/api/loads' && method === 'GET') {
    const { user } = await requireSignedIn();
    const uid = user.uid;
    const [isAdmin, profile] = await Promise.all([checkIsAdmin(uid), getCurrentProfile(uid)]);
    const userRole = (profile?.role as AppRole | undefined) ?? null;
    const isCustomer = !isAdmin && userRole === 'musteri';
    const [loads, offers] = await Promise.all([
      fetchUserLoads(uid, user.email, isAdmin, userRole),
      fetchAccessibleOffers(uid, isAdmin),
    ]);

    const scope = search.get('scope') || 'all';
    const vehicleTypeFilter = search.get('vehicleType') || '';
    const q = (search.get('q') || '').trim().toLowerCase();

    const filtered = loads
      .filter((l) => {
        if (isCustomer && l.customerId !== uid) return false;
        // Showcase ("open") keeps assigned/in_transit loads visible with passive bid button
        if (
          scope === 'open' &&
          l.status !== 'open' &&
          l.status !== 'assigned' &&
          l.status !== 'in_transit'
        ) {
          return false;
        }
        if (
          scope === 'mine' &&
          l.customerId !== uid &&
          l.assignedCarrierId !== uid &&
          l.assignedDriverUserId !== uid
        ) {
          return false;
        }
        if (scope === 'active' && l.status !== 'assigned' && l.status !== 'in_transit') {
          return false;
        }
        if (scope === 'completed' && l.status !== 'completed') return false;
        if (vehicleTypeFilter && l.vehicleType !== vehicleTypeFilter) return false;
        if (q) {
          const hay = `${l.title ?? ''} ${l.pickupAddress ?? ''} ${l.deliveryAddress ?? ''} ${l.description ?? ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .map((l) => {
        const loadOffers = offers.filter((o) => o.requestId === l.id && o.status !== 'withdrawn');
        const prices = loadOffers
          .map((o) => Number(o.price))
          .filter((n) => Number.isFinite(n) && n > 0);
        return {
          id: l.id,
          customerId: String(l.customerId ?? ''),
          assignedCarrierId: l.assignedCarrierId ? String(l.assignedCarrierId) : null,
          title: String(l.title ?? ''),
          description: (l.description as string | null) ?? null,
          vehicleType: String(l.vehicleType ?? 'minibus'),
          pickupAddress: String(l.pickupAddress ?? ''),
          deliveryAddress: String(l.deliveryAddress ?? ''),
          deliveryLat: typeof l.deliveryLat === 'number' ? l.deliveryLat : null,
          deliveryLng: typeof l.deliveryLng === 'number' ? l.deliveryLng : null,
          weightKg: typeof l.weightKg === 'number' ? l.weightKg : null,
          lengthCm: typeof l.lengthCm === 'number' ? l.lengthCm : null,
          widthCm: typeof l.widthCm === 'number' ? l.widthCm : null,
          heightCm: typeof l.heightCm === 'number' ? l.heightCm : null,
          status: String(l.status ?? 'open'),
          customerName: String(l.customerName ?? 'Müşteri'),
          carrierName: (l.assignedCarrierName as string | null) ?? null,
          carrierCompany: null,
          carrierPhone: null,
          offerCount: loadOffers.length,
          lowestOffer: prices.length > 0 ? Math.min(...prices) : null,
          createdAt: toIso(l.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return filtered as unknown as T;
  }

  if (pathname === '/api/loads' && method === 'POST') {
    const { auth, db, user } = await requireSignedIn();
    const uid = user.uid;
    const profile = await getCurrentProfile(uid);

    const title = cleanString(body.title, 200);
    const pickupAddress = cleanString(body.pickupAddress, 300);
    const deliveryAddress = cleanString(body.deliveryAddress, 300);
    const vehicleType = cleanString(body.vehicleType, 50) ?? 'minibus';
    const rawWeight = Number(body.weightKg);
    const weightKg = Number.isFinite(rawWeight) && rawWeight > 0 ? rawWeight : 100;

    if (!title || title.length < 3) throw new Error('İlan başlığı en az 3 karakter olmalıdır.');
    if (!pickupAddress || pickupAddress.length < 3 || !deliveryAddress || deliveryAddress.length < 3) {
      throw new Error('Çıkış ve varış adresleri en az 3 karakter olmalıdır.');
    }

    const customerName =
      cleanString(profile?.fullName, 120) ||
      cleanString(user.displayName, 120) ||
      'Müşteri';

    const rawDeliveryLat = body.deliveryLat !== undefined && body.deliveryLat !== null ? Number(body.deliveryLat) : undefined;
    const rawDeliveryLng = body.deliveryLng !== undefined && body.deliveryLng !== null ? Number(body.deliveryLng) : undefined;
    const deliveryLat =
      rawDeliveryLat !== undefined && Number.isFinite(rawDeliveryLat) && rawDeliveryLat >= -90 && rawDeliveryLat <= 90
        ? rawDeliveryLat
        : undefined;
    const deliveryLng =
      rawDeliveryLng !== undefined && Number.isFinite(rawDeliveryLng) && rawDeliveryLng >= -180 && rawDeliveryLng <= 180
        ? rawDeliveryLng
        : undefined;

    const toOptionalPositive = (v: unknown): number | undefined => {
      if (v === undefined || v === null || v === '') return undefined;
      const n = Number(v);
      return Number.isFinite(n) && n > 0 ? n : undefined;
    };

    const ref = doc(collection(db, 'load_requests'));
    try {
      await setDoc(
        ref,
        omitUndefined({
          customerId: uid,
          customerName,
          title,
          description: cleanString(body.description, 2000),
          weightKg,
          lengthCm: toOptionalPositive(body.lengthCm),
          widthCm: toOptionalPositive(body.widthCm),
          heightCm: toOptionalPositive(body.heightCm),
          vehicleType,
          pickupAddress,
          deliveryAddress,
          deliveryLat,
          deliveryLng,
          status: 'open',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      // Notify ONLY carriers (tasiyici) and drivers (surucu) — never other customers (musteri)
      try {
        const recipientsSnap = await getDocs(
          query(
            collection(db, 'public_profiles'),
            where('role', 'in', ['tasiyici', 'surucu']),
            limit(100)
          )
        );
        const targetIds = recipientsSnap.docs
          .filter((d) => {
            const targetRole = String(d.data().role ?? '');
            return d.id !== uid && (targetRole === 'tasiyici' || targetRole === 'surucu');
          })
          .map((d) => d.id);

        if (targetIds.length > 0) {
          const notifBatch = writeBatch(db);
          const notifBody = `${title} (${pickupAddress} → ${deliveryAddress})`.slice(0, 1000);
          for (const targetUid of targetIds) {
            const notifRef = doc(collection(db, 'users', targetUid, 'notifications'));
            notifBatch.set(notifRef, {
              userId: targetUid,
              senderId: uid,
              title: 'Yeni Yük İlanı',
              body: notifBody,
              linkRoute: '/talepler',
              read: false,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
          await notifBatch.commit();
        }
      } catch (notifyErr) {
        console.warn('New load carrier/driver notification dispatch skipped:', notifyErr);
      }

      return { id: ref.id } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `load_requests/${ref.id}`, auth);
    }
  }

  // GET /api/loads/:id
  const loadDetailMatch = pathname.match(/^\/api\/loads\/([^/]+)$/);
  if (loadDetailMatch && method === 'GET') {
    const { auth, db, user } = await requireSignedIn();
    const requestId = decodeURIComponent(loadDetailMatch[1]);
    const uid = user.uid;
    const [isAdmin, profile] = await Promise.all([checkIsAdmin(uid), getCurrentProfile(uid)]);

    let loadSnap;
    try {
      loadSnap = await getDoc(doc(db, 'load_requests', requestId));
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `load_requests/${requestId}`, auth);
    }
    if (!loadSnap.exists()) throw new Error('İlan bulunamadı.');
    const l = loadSnap.data();

    if (!isAdmin && profile?.role === 'musteri' && String(l.customerId ?? '') !== uid) {
      throw new Error('Sadece kendi oluşturduğunuz yük taleplerini görüntüleyebilirsiniz.');
    }

    const isParticipant =
      isAdmin ||
      String(l.customerId ?? '') === uid ||
      String(l.assignedCarrierId ?? '') === uid ||
      String(l.assignedDriverUserId ?? '') === uid ||
      Boolean(
        user.email &&
          String(l.assignedDriverEmail ?? '').toLowerCase() === user.email.toLowerCase()
      );

    const [offersAll, profilesMap, liveLocs] = await Promise.all([
      fetchAccessibleOffers(uid, isAdmin),
      fetchPublicProfileMap(),
      fetchAccessibleLiveLocations(uid, isAdmin),
    ]);

    const loadOffers = offersAll
      .filter((o) => o.requestId === requestId)
      .sort((a, b) => Number(a.price ?? 0) - Number(b.price ?? 0))
      .map((o, idx) => {
        const p = profilesMap.get(String(o.carrierId ?? ''));
        return {
          id: o.id,
          rank: idx + 1,
          carrierId: String(o.carrierId ?? ''),
          carrierName: String(o.carrierName ?? p?.displayName ?? 'Taşıyıcı'),
          carrierCompany: (p?.companyName as string | null) ?? null,
          price: Number(o.price ?? 0),
          counterPrice: null,
          counterBy: null,
          message: (o.message as string | null) ?? null,
          status: String(o.status ?? 'pending'),
        };
      });

    let messages: Array<{
      id: string;
      kind: string;
      senderName: string;
      content: string;
      createdAt: string;
    }> = [];
    try {
      const msgCol = collection(db, 'load_requests', requestId, 'messages');
      const msgQuery = isAdmin
        ? msgCol
        : query(msgCol, where('participantIds', 'array-contains', uid));
      const msgSnap = await getDocs(msgQuery);
      messages = msgSnap.docs
        .map((d) => {
          const m = d.data();
          const senderProfile = m.senderId ? profilesMap.get(String(m.senderId)) : null;
          return {
            id: d.id,
            kind:
              m.kind === 'action'
                ? 'approval_request'
                : m.kind === 'agent'
                ? 'status_card'
                : 'message',
            senderName: String(senderProfile?.displayName ?? (m.senderId === uid ? 'Siz' : 'Katılımcı')),
            content: String(m.content ?? ''),
            createdAt: toIso(m.createdAt),
          };
        })
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    } catch {
      messages = [];
    }

    let assignment: {
      vehiclePlate: string | null;
      vehicleModel: string | null;
      driverName: string | null;
      driverPhone: string | null;
      notes: string | null;
    } | null = null;
    if (isParticipant) {
      try {
        const aSnap = await getDoc(doc(db, 'assignments', requestId));
        if (aSnap.exists()) {
          const a = aSnap.data();
          assignment = {
            vehiclePlate: (a.vehiclePlate as string | null) ?? (l.assignedVehiclePlate as string | null) ?? null,
            vehicleModel: (a.vehicleBrandModel as string | null) ?? (l.assignedVehicleBrandModel as string | null) ?? null,
            driverName: (a.driverName as string | null) ?? (l.assignedDriverName as string | null) ?? null,
            driverPhone: (a.driverPhone as string | null) ?? null,
            notes: (a.notes as string | null) ?? null,
          };
        } else if (l.assignedVehiclePlate || l.assignedDriverName) {
          assignment = {
            vehiclePlate: (l.assignedVehiclePlate as string | null) ?? null,
            vehicleModel: (l.assignedVehicleBrandModel as string | null) ?? null,
            driverName: (l.assignedDriverName as string | null) ?? null,
            driverPhone: null,
            notes: null,
          };
        }
      } catch {
        if (l.assignedVehiclePlate || l.assignedDriverName) {
          assignment = {
            vehiclePlate: (l.assignedVehiclePlate as string | null) ?? null,
            vehicleModel: (l.assignedVehicleBrandModel as string | null) ?? null,
            driverName: (l.assignedDriverName as string | null) ?? null,
            driverPhone: null,
            notes: null,
          };
        }
      }
    }

    const loc = liveLocs.find(
      (x) =>
        x.activeRequestId === requestId ||
        (l.assignedDriverUserId && x.driverUserId === l.assignedDriverUserId) ||
        (l.assignedCarrierId && (x.carrierId === l.assignedCarrierId || x.id === l.assignedCarrierId))
    );

    const prices = loadOffers.filter((o) => o.status !== 'withdrawn').map((o) => o.price);
    return {
      load: {
        id: loadSnap.id,
        customerId: String(l.customerId ?? ''),
        assignedCarrierId: l.assignedCarrierId ? String(l.assignedCarrierId) : null,
        title: String(l.title ?? ''),
        description: (l.description as string | null) ?? null,
        vehicleType: String(l.vehicleType ?? 'minibus'),
        pickupAddress: String(l.pickupAddress ?? ''),
        deliveryAddress: String(l.deliveryAddress ?? ''),
        deliveryLat: typeof l.deliveryLat === 'number' ? l.deliveryLat : null,
        deliveryLng: typeof l.deliveryLng === 'number' ? l.deliveryLng : null,
        weightKg: typeof l.weightKg === 'number' ? l.weightKg : null,
        lengthCm: typeof l.lengthCm === 'number' ? l.lengthCm : null,
        widthCm: typeof l.widthCm === 'number' ? l.widthCm : null,
        heightCm: typeof l.heightCm === 'number' ? l.heightCm : null,
        status: String(l.status ?? 'open'),
        customerName: String(l.customerName ?? 'Müşteri'),
        carrierName: (l.assignedCarrierName as string | null) ?? null,
        carrierCompany: l.assignedCarrierId
          ? ((profilesMap.get(String(l.assignedCarrierId))?.companyName as string | null) ?? null)
          : null,
        carrierPhone: null,
        offerCount: loadOffers.length,
        lowestOffer: prices.length > 0 ? Math.min(...prices) : null,
        createdAt: toIso(l.createdAt),
      },
      offers: loadOffers,
      messages,
      liveLocation: loc
        ? {
            latitude: Number(loc.latitude ?? 0),
            longitude: Number(loc.longitude ?? 0),
            speedKmh: typeof loc.speedKmh === 'number' ? loc.speedKmh : null,
            updatedAt: toIso(loc.updatedAt),
          }
        : null,
      assignment,
    } as unknown as T;
  }

  // POST /api/loads/:id/offers
  const loadOffersMatch = pathname.match(/^\/api\/loads\/([^/]+)\/offers$/);
  if (loadOffersMatch && method === 'POST') {
    const { auth, db, user } = await requireSignedIn();
    const requestId = decodeURIComponent(loadOffersMatch[1]);
    const uid = user.uid;
    const price = Number(body.price);
    if (!Number.isFinite(price) || price <= 0) {
      throw new Error('Teklif tutarı 0’dan büyük olmalıdır.');
    }

    const [loadSnap, profile, isAdmin] = await Promise.all([
      getDoc(doc(db, 'load_requests', requestId)),
      getCurrentProfile(uid),
      checkIsAdmin(uid),
    ]);
    if (!loadSnap.exists()) throw new Error('İlan bulunamadı.');
    const load = loadSnap.data();
    if (!isAdmin && profile?.role === 'musteri') {
      throw new Error('Müşteri hesapları yük ilanlarına teklif veremez.');
    }
    if (String(load.customerId ?? '') === uid) {
      throw new Error('Kendi ilanınıza teklif veremezsiniz.');
    }
    if (load.status !== 'open') {
      throw new Error('Bu ihale taşımaya döndüğü için teklife kapalıdır.');
    }

    const carrierName =
      cleanString(profile?.fullName, 120) ||
      cleanString(user.displayName, 120) ||
      'Taşıyıcı';

    let vehicleId = cleanString(body.vehicleId, 128);
    let vehiclePlate = cleanString(body.vehiclePlate, 30);
    let vehicleBrandModel = cleanString(body.vehicleBrandModel, 100);
    if (!vehicleId) {
      const myVehicles = await getDocs(
        query(collection(db, 'vehicles'), where('carrierId', '==', uid), limit(2))
      );
      if (myVehicles.size === 1) {
        const v = myVehicles.docs[0];
        vehicleId = v.id;
        vehiclePlate = cleanString(v.data().plate, 30);
        vehicleBrandModel = cleanString(v.data().brandModel, 100);
      }
    }

    const existingSnap = await getDocs(
      query(
        collection(db, 'offers'),
        where('requestId', '==', requestId),
        where('carrierId', '==', uid)
      )
    );
    const pendingDoc = existingSnap.docs.find((d) => d.data().status === 'pending');
    const cleanMsg = cleanString(body.message, 1000);
    const batch = writeBatch(db);
    let offerId: string;

    if (pendingDoc) {
      offerId = pendingDoc.id;
      const updatePayload: Record<string, unknown> = {
        price,
        status: 'pending',
        vehicleId: vehicleId ?? deleteField(),
        vehiclePlate: vehiclePlate ?? deleteField(),
        vehicleBrandModel: vehicleBrandModel ?? deleteField(),
        updatedAt: serverTimestamp(),
      };
      if (cleanMsg !== undefined) updatePayload.message = cleanMsg;
      batch.update(pendingDoc.ref, updatePayload);
    } else {
      const newRef = doc(collection(db, 'offers'));
      offerId = newRef.id;
      batch.set(
        newRef,
        omitUndefined({
          requestId,
          customerId: String(load.customerId),
          carrierId: uid,
          carrierName,
          vehicleId,
          vehiclePlate,
          vehicleBrandModel,
          price,
          message: cleanMsg,
          status: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }

    try {
      await batch.commit();
      await pushNotification(
        String(load.customerId),
        uid,
        pendingDoc ? 'Teklif Güncellendi' : 'Yeni Teklif Geldi',
        `${carrierName} · ${price.toLocaleString('tr-TR')} TL (${load.title})`,
        '/gelen-teklifler'
      );
      return { id: offerId } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `offers/${offerId}`, auth);
    }
  }

  // POST /api/loads/:id/messages
  const loadMsgMatch = pathname.match(/^\/api\/loads\/([^/]+)\/messages$/);
  if (loadMsgMatch && method === 'POST') {
    const { auth, db, user } = await requireSignedIn();
    const requestId = decodeURIComponent(loadMsgMatch[1]);
    const uid = user.uid;
    const content = cleanString(body.content, 4000);
    if (!content) throw new Error('Mesaj boş olamaz.');

    const loadSnap = await getDoc(doc(db, 'load_requests', requestId));
    if (!loadSnap.exists()) throw new Error('İlan bulunamadı.');
    const load = loadSnap.data();

    const participants = Array.from(
      new Set(
        [
          uid,
          load.customerId as string | undefined,
          load.assignedCarrierId as string | undefined,
          load.assignedDriverUserId as string | undefined,
        ].filter((v): v is string => Boolean(v))
      )
    ).slice(0, 10);

    const rawKind = String(body.kind ?? 'message');
    const mappedKind =
      rawKind === 'approval_request'
        ? 'action'
        : rawKind === 'status_card'
        ? 'agent'
        : 'user';

    const ref = doc(collection(db, 'load_requests', requestId, 'messages'));
    try {
      await setDoc(
        ref,
        omitUndefined({
          requestId,
          senderId: uid,
          participantIds: participants,
          kind: mappedKind,
          content,
          actionStatus: mappedKind === 'action' ? 'pending' : undefined,
          actionFor:
            mappedKind === 'action'
              ? participants.find((p) => p !== uid) ?? uid
              : undefined,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      return { id: ref.id } as unknown as T;
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.CREATE,
        `load_requests/${requestId}/messages/${ref.id}`,
        auth
      );
    }
  }

  // PATCH /api/loads/:id/status
  const loadStatusMatch = pathname.match(/^\/api\/loads\/([^/]+)\/status$/);
  if (loadStatusMatch && method === 'PATCH') {
    const { auth, db, user } = await requireSignedIn();
    const requestId = decodeURIComponent(loadStatusMatch[1]);
    const uid = user.uid;
    const nextStatus = String(body.status ?? '');
    if (!['open', 'assigned', 'in_transit', 'completed', 'cancelled'].includes(nextStatus)) {
      throw new Error('Geçersiz durum.');
    }

    const loadRef = doc(db, 'load_requests', requestId);
    const loadSnap = await getDoc(loadRef);
    if (!loadSnap.exists()) throw new Error('İlan bulunamadı.');
    const load = loadSnap.data();

    const batch = writeBatch(db);
    const loadUpdates: Record<string, unknown> = {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    };

    if (nextStatus === 'completed') {
      const rName = cleanString(body.recipientName, 120);
      const rPhone = cleanString(body.recipientPhone, 40);
      const rRole = cleanString(body.recipientRole, 80);
      if (rName) loadUpdates.recipientName = rName;
      if (rPhone) loadUpdates.recipientPhone = rPhone;
      if (rRole) loadUpdates.recipientRole = rRole;
      loadUpdates.deliveredAt = serverTimestamp();

      // Determine agreed price from contract or accepted offer
      let agreedPrice = 0;
      try {
        const contractSnap = await getDoc(doc(db, 'contracts', requestId));
        if (contractSnap.exists()) {
          agreedPrice = Number(contractSnap.data().price ?? 0);
        }
      } catch {
        // fallback below
      }
      if (!agreedPrice || agreedPrice <= 0) {
        const offers = await fetchAccessibleOffers(uid, await checkIsAdmin(uid));
        const accepted = offers.find(
          (o) => o.requestId === requestId && o.status === 'accepted'
        );
        agreedPrice = Number(accepted?.price ?? 1000);
      }
      if (agreedPrice <= 0) agreedPrice = 1000;

      const invoiceRef = doc(collection(db, 'invoices'));
      const ledgerRef = doc(collection(db, 'admin_ledger'));
      const commission = Math.max(1, Math.round(agreedPrice * 0.1));

      batch.set(
        invoiceRef,
        omitUndefined({
          requestId,
          carrierId: load.assignedCarrierId ? String(load.assignedCarrierId) : uid,
          customerId: String(load.customerId),
          amount: agreedPrice,
          source: 'auto',
          notes: `Teslimat tamamlandı: ${String(load.title ?? requestId)}`.slice(0, 500),
          issuedAt: serverTimestamp(),
          createdAt: serverTimestamp(),
        })
      );
      batch.set(
        ledgerRef,
        omitUndefined({
          invoiceId: invoiceRef.id,
          requestId,
          carrierId: load.assignedCarrierId ? String(load.assignedCarrierId) : uid,
          amount: commission,
          createdAt: serverTimestamp(),
        })
      );
    }

    batch.update(loadRef, loadUpdates);

    // Sync assignment status if assignment exists
    try {
      const assignRef = doc(db, 'assignments', requestId);
      const assignSnap = await getDoc(assignRef);
      if (assignSnap.exists() && (nextStatus === 'in_transit' || nextStatus === 'completed')) {
        batch.update(assignRef, {
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // ignore if user has no assignment access
    }

    try {
      await batch.commit();
      if (nextStatus === 'completed' || nextStatus === 'in_transit') {
        await pushNotification(
          String(load.customerId),
          uid,
          nextStatus === 'completed' ? 'Teslimat Tamamlandı' : 'Sevkiyat Yola Çıktı',
          `${load.title} durumu güncellendi.`,
          '/talepler'
        );
      }
      return { ok: true } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `load_requests/${requestId}`, auth);
    }
  }

  // ---- OFFERS ----
  if (pathname === '/api/offers/incoming' && method === 'GET') {
    const { user } = await requireSignedIn();
    const uid = user.uid;
    const isAdmin = await checkIsAdmin(uid);
    const [offers, loads, profiles] = await Promise.all([
      fetchAccessibleOffers(uid, isAdmin),
      fetchUserLoads(uid, user.email, isAdmin),
      fetchPublicProfileMap(),
    ]);
    const loadMap = new Map(loads.map((l) => [l.id, l]));
    const incoming = offers
      .filter((o) => isAdmin || o.customerId === uid)
      .sort((a, b) => toIso(b.createdAt).localeCompare(toIso(a.createdAt)))
      .map((o) => {
        const load = loadMap.get(String(o.requestId));
        const p = profiles.get(String(o.carrierId ?? ''));
        return {
          id: o.id,
          requestId: String(o.requestId ?? ''),
          loadTitle: String(load?.title ?? 'Yük İlanı'),
          carrierId: String(o.carrierId ?? ''),
          carrierName: String(o.carrierName ?? p?.displayName ?? 'Taşıyıcı'),
          carrierCompany: (p?.companyName as string | null) ?? null,
          price: Number(o.price ?? 0),
          counterPrice: null,
          counterBy: null,
          message: (o.message as string | null) ?? null,
          status: String(o.status ?? 'pending'),
        };
      });
    return incoming as unknown as T;
  }

  if (pathname === '/api/offers/mine' && method === 'GET') {
    const { user } = await requireSignedIn();
    const uid = user.uid;
    const isAdmin = await checkIsAdmin(uid);
    const [offers, loads] = await Promise.all([
      fetchAccessibleOffers(uid, isAdmin),
      fetchUserLoads(uid, user.email, isAdmin),
    ]);
    const loadMap = new Map(loads.map((l) => [l.id, l]));
    const mine = offers
      .filter((o) => o.carrierId === uid)
      .sort((a, b) => toIso(b.createdAt).localeCompare(toIso(a.createdAt)))
      .map((o) => {
        const load = loadMap.get(String(o.requestId));
        return {
          id: o.id,
          requestId: String(o.requestId ?? ''),
          loadTitle: String(load?.title ?? 'Yük İlanı'),
          pickupAddress: String(load?.pickupAddress ?? '-'),
          deliveryAddress: String(load?.deliveryAddress ?? '-'),
          price: Number(o.price ?? 0),
          counterPrice: null,
          counterBy: null,
          message: (o.message as string | null) ?? null,
          status: String(o.status ?? 'pending'),
        };
      });
    return mine as unknown as T;
  }

  const offerCounterMatch = pathname.match(/^\/api\/offers\/([^/]+)\/counter$/);
  if (offerCounterMatch && method === 'PATCH') {
    const { auth, db, user } = await requireSignedIn();
    const offerId = decodeURIComponent(offerCounterMatch[1]);
    const uid = user.uid;
    const counterPrice = Number(body.counterPrice);
    if (!Number.isFinite(counterPrice) || counterPrice <= 0) {
      throw new Error('Geçerli bir karşı teklif tutarı girin.');
    }

    const offerRef = doc(db, 'offers', offerId);
    const offerSnap = await getDoc(offerRef);
    if (!offerSnap.exists()) throw new Error('Teklif bulunamadı.');
    const offer = offerSnap.data();

    if (offer.carrierId === uid) {
      try {
        await updateDoc(offerRef, {
          price: counterPrice,
          message: `Güncel teklif: ${counterPrice.toLocaleString('tr-TR')} TL`,
          status: 'pending',
          updatedAt: serverTimestamp(),
        });
        await pushNotification(
          String(offer.customerId),
          uid,
          'Karşı Teklif Geldi',
          `${offer.carrierName} teklifini ${counterPrice.toLocaleString('tr-TR')} TL olarak güncelledi.`,
          '/gelen-teklifler'
        );
        return { ok: true } as unknown as T;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `offers/${offerId}`, auth);
      }
    } else {
      // Customer counter-offer: notify carrier & log in load chat (firestore.rules locks customer offer updates to status only)
      const requestId = String(offer.requestId);
      const msgRef = doc(collection(db, 'load_requests', requestId, 'messages'));
      try {
        await setDoc(msgRef, {
          requestId,
          senderId: uid,
          participantIds: Array.from(new Set([uid, String(offer.carrierId)])),
          kind: 'user',
          content: `Müşteri karşı teklifi: ${counterPrice.toLocaleString('tr-TR')} TL`,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await pushNotification(
          String(offer.carrierId),
          uid,
          'Müşteriden Karşı Teklif',
          `Müşteri ${counterPrice.toLocaleString('tr-TR')} TL karşı teklif iletti.`,
          '/tekliflerim'
        );
        return { ok: true } as unknown as T;
      } catch (err) {
        handleFirestoreError(
          err,
          OperationType.CREATE,
          `load_requests/${requestId}/messages/${msgRef.id}`,
          auth
        );
      }
    }
  }

  const offerActionMatch = pathname.match(/^\/api\/offers\/([^/]+)$/);
  if (offerActionMatch && method === 'PATCH') {
    const { auth, db, user } = await requireSignedIn();
    const offerId = decodeURIComponent(offerActionMatch[1]);
    const uid = user.uid;
    const newStatus = String(body.status ?? '');
    if (!['accepted', 'rejected', 'withdrawn'].includes(newStatus)) {
      throw new Error('Geçersiz teklif durumu.');
    }

    const offerRef = doc(db, 'offers', offerId);
    const offerSnap = await getDoc(offerRef);
    if (!offerSnap.exists()) throw new Error('Teklif bulunamadı.');
    const offer = offerSnap.data();

    if (newStatus !== 'accepted') {
      try {
        await updateDoc(offerRef, {
          status: newStatus,
          updatedAt: serverTimestamp(),
        });
        return { ok: true } as unknown as T;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `offers/${offerId}`, auth);
      }
    }

    const requestId = String(offer.requestId);
    const loadRef = doc(db, 'load_requests', requestId);
    const loadSnap = await getDoc(loadRef);
    if (!loadSnap.exists()) throw new Error('İlan bulunamadı.');
    const load = loadSnap.data();

    const relatedOffersSnap = await getDocs(
      query(
        collection(db, 'offers'),
        where('requestId', '==', requestId),
        where('customerId', '==', uid)
      )
    );
    const existingContractSnap = await getDoc(doc(db, 'contracts', requestId)).catch(() => null);

    const batch = writeBatch(db);
    for (const d of relatedOffersSnap.docs) {
      if (d.id === offerId) {
        batch.update(d.ref, { status: 'accepted', updatedAt: serverTimestamp() });
      } else if (d.data().status === 'pending') {
        batch.update(d.ref, { status: 'rejected', updatedAt: serverTimestamp() });
      }
    }

    const loadUpdate: Record<string, unknown> = {
      status: 'assigned',
      assignedCarrierId: String(offer.carrierId),
      assignedCarrierName: String(offer.carrierName ?? 'Taşıyıcı'),
      updatedAt: serverTimestamp(),
    };
    if (offer.vehicleId) loadUpdate.assignedVehicleId = String(offer.vehicleId);
    if (offer.vehiclePlate) loadUpdate.assignedVehiclePlate = String(offer.vehiclePlate);
    if (offer.vehicleBrandModel) loadUpdate.assignedVehicleBrandModel = String(offer.vehicleBrandModel);
    batch.update(loadRef, loadUpdate);

    if (offer.vehicleId) {
      batch.set(
        doc(db, 'assignments', requestId),
        omitUndefined({
          requestId,
          carrierId: String(offer.carrierId),
          carrierName: cleanString(offer.carrierName, 120),
          customerId: uid,
          customerName: cleanString(load.customerName, 120),
          vehicleId: cleanString(offer.vehicleId, 128),
          vehiclePlate: cleanString(offer.vehiclePlate, 30),
          vehicleBrandModel: cleanString(offer.vehicleBrandModel, 100),
          loadTitle: cleanString(load.title, 200),
          pickupAddress: cleanString(load.pickupAddress, 300),
          deliveryAddress: cleanString(load.deliveryAddress, 300),
          weightKg: typeof load.weightKg === 'number' ? load.weightKg : undefined,
          vehicleType: cleanString(load.vehicleType, 50),
          status: 'auto_assigned',
          autoAssigned: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }

    if (!existingContractSnap?.exists()) {
      batch.set(doc(db, 'contracts', requestId), {
        requestId,
        offerId,
        customerId: String(load.customerId),
        carrierId: String(offer.carrierId),
        price: Number(offer.price ?? 0),
        content: buildContractContent({
          title: String(load.title ?? ''),
          pickup: String(load.pickupAddress ?? ''),
          delivery: String(load.deliveryAddress ?? ''),
          customerName: String(load.customerName ?? 'Müşteri'),
          carrierName: String(offer.carrierName ?? 'Taşıyıcı'),
          price: Number(offer.price ?? 0),
        }),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
      await pushNotification(
        String(offer.carrierId),
        uid,
        'Teklifiniz Kabul Edildi!',
        `${load.title} için sözleşme oluşturuldu.`,
        '/sozlesmeler'
      );
      return { ok: true } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `offers/${offerId}`, auth);
    }
  }

  // ---- CONTRACTS ----
  if (pathname === '/api/contracts' && method === 'GET') {
    const { user } = await requireSignedIn();
    const uid = user.uid;
    const isAdmin = await checkIsAdmin(uid);
    const [contracts, loads] = await Promise.all([
      fetchAccessibleContracts(uid, isAdmin),
      fetchUserLoads(uid, user.email, isAdmin),
    ]);
    const loadMap = new Map(loads.map((l) => [l.id, l]));
    const items = contracts
      .sort((a, b) => toIso(b.createdAt).localeCompare(toIso(a.createdAt)))
      .map((c) => ({
        id: c.id,
        requestId: String(c.requestId ?? ''),
        loadTitle: String(loadMap.get(String(c.requestId))?.title ?? 'Taşıma Sözleşmesi'),
        customerId: String(c.customerId ?? ''),
        carrierId: String(c.carrierId ?? ''),
        price: Number(c.price ?? 0),
        content: String(c.content ?? ''),
        customerApprovedAt: toIsoOrNull(c.customerApprovedAt),
        carrierApprovedAt: toIsoOrNull(c.carrierApprovedAt),
        fullySignedAt: toIsoOrNull(c.fullySignedAt),
        createdAt: toIso(c.createdAt),
      }));
    return items as unknown as T;
  }

  const contractSignMatch = pathname.match(/^\/api\/contracts\/([^/]+)\/sign$/);
  if (contractSignMatch && method === 'POST') {
    const { auth, db, user } = await requireSignedIn();
    const contractId = decodeURIComponent(contractSignMatch[1]);
    const uid = user.uid;
    const contractRef = doc(db, 'contracts', contractId);
    const snap = await getDoc(contractRef);
    if (!snap.exists()) throw new Error('Sözleşme bulunamadı.');
    const c = snap.data();

    if (c.fullySignedAt) throw new Error('Bu sözleşme zaten tamamen imzalandı.');

    const updates: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (c.customerId === uid) {
      if (c.customerApprovedAt) throw new Error('Müşteri onayı zaten verildi.');
      updates.customerApprovedAt = serverTimestamp();
      if (c.carrierApprovedAt) updates.fullySignedAt = serverTimestamp();
    } else if (c.carrierId === uid) {
      if (c.carrierApprovedAt) throw new Error('Taşıyıcı onayı zaten verildi.');
      updates.carrierApprovedAt = serverTimestamp();
      if (c.customerApprovedAt) updates.fullySignedAt = serverTimestamp();
    } else {
      throw new Error('Bu sözleşmeyi onaylama yetkiniz yok.');
    }

    try {
      await updateDoc(contractRef, updates);
      return { ok: true } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `contracts/${contractId}`, auth);
    }
  }

  // ---- CARRIER FLEET & DRIVER ASSIGNMENTS ----
  if (pathname === '/api/carrier/fleet' && method === 'GET') {
    const { auth, db, user } = await requireSignedIn();
    const uid = user.uid;
    try {
      const isAdmin = await checkIsAdmin(uid);
      const [vehiclesSnap, driversSnap, jobsSnap, assignSnap, liveLocs] = await Promise.all([
        getDocs(query(collection(db, 'vehicles'), where('carrierId', '==', uid))),
        getDocs(query(collection(db, 'drivers'), where('carrierId', '==', uid))),
        getDocs(query(collection(db, 'load_requests'), where('assignedCarrierId', '==', uid))),
        getDocs(query(collection(db, 'assignments'), where('carrierId', '==', uid))),
        fetchAccessibleLiveLocations(uid, isAdmin),
      ]);

      return {
        vehicles: vehiclesSnap.docs.map((d) => ({
          id: d.id,
          plate: String(d.data().plate ?? ''),
          brandModel: (d.data().brandModel as string | null) ?? null,
          loadCapacityKg:
            typeof d.data().loadCapacityKg === 'number' ? d.data().loadCapacityKg : null,
        })),
        drivers: driversSnap.docs.map((d) => ({
          id: d.id,
          fullName: String(d.data().fullName ?? ''),
          phone: (d.data().phone as string | null) ?? null,
          licenseNo: (d.data().licenseNo as string | null) ?? null,
          driverEmail: (d.data().driverEmail as string | null) ?? null,
          driverUserId: (d.data().driverUserId as string | null) ?? null,
          licensePhotoUrl: (d.data().licenseImageUri as string | null) ?? null,
          vehicleId: (d.data().vehicleId as string | null) ?? null,
        })),
        jobs: jobsSnap.docs.map((d) => ({
          id: d.id,
          title: String(d.data().title ?? ''),
          pickupAddress: String(d.data().pickupAddress ?? ''),
          deliveryAddress: String(d.data().deliveryAddress ?? ''),
          status: String(d.data().status ?? 'assigned'),
        })),
        assignments: assignSnap.docs.map((d) => ({
          id: d.id,
          requestId: String(d.data().requestId ?? ''),
          vehicleId: (d.data().vehicleId as string | null) ?? null,
          vehiclePlate: (d.data().vehiclePlate as string | null) ?? null,
          vehicleBrandModel: (d.data().vehicleBrandModel as string | null) ?? null,
          driverId: (d.data().driverId as string | null) ?? null,
          driverUserId: (d.data().driverUserId as string | null) ?? null,
          driverName: (d.data().driverName as string | null) ?? null,
          status: (d.data().status as string | null) ?? null,
          notes: (d.data().notes as string | null) ?? null,
        })),
        liveLocations: liveLocs.map((loc) => ({
          id: loc.id,
          carrierId: String(loc.carrierId ?? ''),
          driverUserId: (loc.driverUserId as string | null) ?? null,
          driverName: (loc.driverName as string | null) ?? null,
          activeRequestId: (loc.activeRequestId as string | null) ?? null,
          latitude: Number(loc.latitude ?? 0),
          longitude: Number(loc.longitude ?? 0),
          speedKmh: typeof loc.speedKmh === 'number' ? loc.speedKmh : null,
          updatedAt: toIso(loc.updatedAt),
        })),
      } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'vehicles|drivers|assignments', auth);
    }
  }

  if (pathname === '/api/carrier/vehicles' && method === 'POST') {
    const { auth, db, user } = await requireSignedIn();
    const plate = cleanString(body.plate, 30)?.toUpperCase();
    if (!plate || plate.length < 2) throw new Error('Plaka en az 2 karakter olmalıdır.');
    const cap = Number(body.loadCapacityKg);
    const ref = doc(collection(db, 'vehicles'));
    try {
      await setDoc(
        ref,
        omitUndefined({
          carrierId: user.uid,
          plate,
          brandModel: cleanString(body.brandModel, 100),
          loadCapacityKg: Number.isFinite(cap) && cap >= 0 ? cap : undefined,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      return { id: ref.id } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `vehicles/${ref.id}`, auth);
    }
  }

  const vehicleDeleteMatch = pathname.match(/^\/api\/carrier\/vehicles\/([^/]+)$/);
  if (vehicleDeleteMatch && method === 'DELETE') {
    const { auth, db } = await requireSignedIn();
    const id = decodeURIComponent(vehicleDeleteMatch[1]);
    try {
      await deleteDoc(doc(db, 'vehicles', id));
      return { ok: true } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `vehicles/${id}`, auth);
    }
  }

  if (pathname === '/api/carrier/drivers' && method === 'POST') {
    const { auth, db, user } = await requireSignedIn();
    const fullName = cleanString(body.fullName, 120);
    if (!fullName || fullName.length < 2) throw new Error('Sürücü adı en az 2 karakter olmalıdır.');
    const rawPhoto = typeof body.licensePhotoUrl === 'string' ? body.licensePhotoUrl.trim() : '';
    const licenseImageUri = rawPhoto && rawPhoto.length <= 1000 ? rawPhoto : undefined;
    const rawEmail = cleanString(body.driverEmail, 200)?.toLowerCase();

    const ref = doc(collection(db, 'drivers'));
    try {
      await setDoc(
        ref,
        omitUndefined({
          carrierId: user.uid,
          vehicleId: cleanString(body.vehicleId, 128),
          driverEmail: rawEmail,
          fullName,
          phone: cleanString(body.phone, 40),
          licenseNo: cleanString(body.licenseNo, 50),
          licenseImageUri,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      return { id: ref.id } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `drivers/${ref.id}`, auth);
    }
  }

  const driverDeleteMatch = pathname.match(/^\/api\/carrier\/drivers\/([^/]+)$/);
  if (driverDeleteMatch && method === 'DELETE') {
    const { auth, db } = await requireSignedIn();
    const id = decodeURIComponent(driverDeleteMatch[1]);
    try {
      await deleteDoc(doc(db, 'drivers', id));
      return { ok: true } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `drivers/${id}`, auth);
    }
  }

  if (pathname === '/api/carrier/assignments' && method === 'POST') {
    const { auth, db, user } = await requireSignedIn();
    const uid = user.uid;
    const requestId = cleanString(body.requestId, 128);
    if (!requestId) throw new Error('İlan kimliği zorunludur.');

    const vehicleId = cleanString(body.vehicleId, 128);
    const driverId = cleanString(body.driverId, 128);
    const [loadSnap, vehicleSnap, driverSnap, profile] = await Promise.all([
      getDoc(doc(db, 'load_requests', requestId)),
      vehicleId ? getDoc(doc(db, 'vehicles', vehicleId)) : Promise.resolve(null),
      driverId ? getDoc(doc(db, 'drivers', driverId)) : Promise.resolve(null),
      getCurrentProfile(uid),
    ]);
    if (!loadSnap.exists()) throw new Error('İlan bulunamadı.');
    const load = loadSnap.data();
    const vehicle = vehicleSnap?.exists() ? vehicleSnap.data() : null;
    const driver = driverSnap?.exists() ? driverSnap.data() : null;

    const assignRef = doc(db, 'assignments', requestId);
    const existingAssign = await getDoc(assignRef).catch(() => null);
    const batch = writeBatch(db);

    const assignData = omitUndefined({
      requestId,
      carrierId: uid,
      carrierName: cleanString(profile?.fullName, 120) ?? cleanString(user.displayName, 120),
      customerId: cleanString(load.customerId, 128),
      customerName: cleanString(load.customerName, 120),
      vehicleId,
      vehiclePlate: cleanString(vehicle?.plate, 30),
      vehicleBrandModel: cleanString(vehicle?.brandModel, 100),
      vehicleCapacityKg:
        typeof vehicle?.loadCapacityKg === 'number' ? vehicle.loadCapacityKg : undefined,
      driverId,
      driverUserId: cleanString(driver?.driverUserId, 128),
      driverEmail: cleanString(driver?.driverEmail, 200)?.toLowerCase(),
      driverName: cleanString(driver?.fullName, 120),
      driverPhone: cleanString(driver?.phone, 40),
      loadTitle: cleanString(load.title, 200),
      pickupAddress: cleanString(load.pickupAddress, 300),
      deliveryAddress: cleanString(load.deliveryAddress, 300),
      weightKg: typeof load.weightKg === 'number' ? load.weightKg : undefined,
      vehicleType: cleanString(load.vehicleType, 50),
      status: driver ? 'pending_driver' : 'auto_assigned',
      autoAssigned: false,
      notes: cleanString(body.notes, 500),
      updatedAt: serverTimestamp(),
    });

    if (existingAssign?.exists()) {
      batch.update(assignRef, assignData);
    } else {
      batch.set(assignRef, { ...assignData, createdAt: serverTimestamp() });
    }

    batch.update(doc(db, 'load_requests', requestId), {
      assignedVehicleId: vehicleId ?? deleteField(),
      assignedVehiclePlate: cleanString(vehicle?.plate, 30) ?? deleteField(),
      assignedVehicleBrandModel: cleanString(vehicle?.brandModel, 100) ?? deleteField(),
      assignedDriverId: driverId ?? deleteField(),
      assignedDriverUserId: cleanString(driver?.driverUserId, 128) ?? deleteField(),
      assignedDriverEmail: cleanString(driver?.driverEmail, 200)?.toLowerCase() ?? deleteField(),
      assignedDriverName: cleanString(driver?.fullName, 120) ?? deleteField(),
      updatedAt: serverTimestamp(),
    });

    try {
      await batch.commit();
      return { id: requestId } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `assignments/${requestId}`, auth);
    }
  }

  if (pathname === '/api/driver/assignments' && method === 'GET') {
    const { db, user } = await requireSignedIn();
    const uid = user.uid;
    const cleanEmail = user.email?.trim().toLowerCase();
    const queries = [
      getDocs(query(collection(db, 'assignments'), where('driverUserId', '==', uid))),
    ];
    if (cleanEmail) {
      queries.push(
        getDocs(query(collection(db, 'assignments'), where('driverEmail', '==', cleanEmail)))
      );
    }
    const results = await Promise.allSettled(queries);
    const all: Array<{ id: string } & DocumentData> = [];
    for (const res of results) {
      if (res.status === 'fulfilled') {
        for (const d of res.value.docs) {
          all.push({ id: d.id, ...d.data() });
        }
      }
    }
    const items = dedupeById(all)
      .sort((a, b) => toIso(b.updatedAt).localeCompare(toIso(a.updatedAt)))
      .map((a) => ({
        id: a.id,
        requestId: String(a.requestId ?? a.id),
        status: String(a.status ?? 'pending_driver'),
        loadTitle: (a.loadTitle as string | null) ?? null,
        pickupAddress: (a.pickupAddress as string | null) ?? null,
        deliveryAddress: (a.deliveryAddress as string | null) ?? null,
        weightKg: typeof a.weightKg === 'number' ? a.weightKg : null,
        vehicleType: (a.vehicleType as string | null) ?? null,
        loadStatus: String(a.status ?? 'assigned'),
        vehiclePlate: (a.vehiclePlate as string | null) ?? null,
        vehicleBrandModel: (a.vehicleBrandModel as string | null) ?? null,
      }));
    return items as unknown as T;
  }

  const driverRespondMatch = pathname.match(/^\/api\/driver\/assignments\/([^/]+)\/respond$/);
  if (driverRespondMatch && method === 'POST') {
    const { auth, db, user } = await requireSignedIn();
    const assignmentId = decodeURIComponent(driverRespondMatch[1]);
    const accept = Boolean(body.accept);
    const startTransit = body.startTransit !== false;

    const assignRef = doc(db, 'assignments', assignmentId);
    const assignSnap = await getDoc(assignRef);
    if (!assignSnap.exists()) throw new Error('Atama bulunamadı.');
    const assign = assignSnap.data();
    const requestId = String(assign.requestId ?? assignmentId);

    const batch = writeBatch(db);
    if (accept) {
      const nextStatus = startTransit ? 'in_transit' : 'accepted';
      batch.update(assignRef, {
        driverUserId: user.uid,
        status: nextStatus,
        acceptedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'load_requests', requestId), {
        assignedDriverUserId: user.uid,
        driverAcceptedAt: serverTimestamp(),
        status: startTransit ? 'in_transit' : 'assigned',
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.update(assignRef, {
        driverUserId: user.uid,
        status: 'rejected',
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
      return { ok: true } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `assignments/${assignmentId}`, auth);
    }
  }

  // ---- LIVE LOCATION ----
  if (pathname === '/api/carrier/location' && method === 'POST') {
    const { auth, db, user } = await requireSignedIn();
    const uid = user.uid;
    const latitude = Number(body.latitude);
    const longitude = Number(body.longitude);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      throw new Error('Geçerli enlem ve boylam bilgisi gereklidir.');
    }

    const [profile, loads] = await Promise.all([
      getCurrentProfile(uid),
      fetchUserLoads(uid, user.email, false),
    ]);
    const activeLoads = loads.filter(
      (l) =>
        (l.status === 'assigned' || l.status === 'in_transit') &&
        (l.assignedCarrierId === uid ||
          l.assignedDriverUserId === uid ||
          (user.email && l.assignedDriverEmail === user.email.toLowerCase()))
    );
    const activeCustomerIds = Array.from(
      new Set(activeLoads.map((l) => String(l.customerId)).filter(Boolean))
    ).slice(0, 50);
    const activeFleetCarrierIds = Array.from(
      new Set(
        activeLoads
          .map((l) => (l.assignedCarrierId ? String(l.assignedCarrierId) : ''))
          .filter((id) => id && id !== uid)
      )
    ).slice(0, 50);

    const displayName =
      cleanString(profile?.fullName, 120) ||
      cleanString(user.displayName, 120) ||
      'Taşıyıcı';
    const isDriver = profile?.role === 'surucu';
    const speedKmh = Number(body.speedKmh);
    const heading = Number(body.heading);

    const locRef = doc(db, 'live_locations', uid);
    const existing = await getDoc(locRef).catch(() => null);
    const payload = omitUndefined({
      carrierId: isDriver && activeLoads[0]?.assignedCarrierId
        ? String(activeLoads[0].assignedCarrierId)
        : uid,
      carrierName: displayName,
      driverUserId: isDriver ? uid : undefined,
      driverName: isDriver ? displayName : undefined,
      vehiclePlate: cleanString(body.vehiclePlate ?? activeLoads[0]?.assignedVehiclePlate, 30),
      activeRequestId: cleanString(body.activeRequestId ?? activeLoads[0]?.id, 128),
      latitude,
      longitude,
      speedKmh: Number.isFinite(speedKmh) && speedKmh >= 0 ? speedKmh : undefined,
      heading: Number.isFinite(heading) && heading >= 0 ? heading : undefined,
      activeCustomerIds,
      activeFleetCarrierIds,
      updatedAt: serverTimestamp(),
    });

    try {
      if (existing?.exists()) {
        await updateDoc(locRef, payload);
      } else {
        await setDoc(locRef, { ...payload, createdAt: serverTimestamp() });
      }
      return { ok: true } as unknown as T;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `live_locations/${uid}`, auth);
    }
  }

  // ---- ADMIN ROUTES ----
  if (pathname.startsWith('/api/admin/')) {
    const { auth, db, user } = await requireSignedIn();
    const isAdmin = await checkIsAdmin(user.uid);
    if (!isAdmin) throw new Error('Bu işlem için yönetici (admin) yetkisi gerekir.');

    if (pathname === '/api/admin/overview' && method === 'GET') {
      const [usersSnap, loadsSnap, leadsSnap, invoicesSnap, ledgerSnap] = await Promise.all([
        getDocs(collection(db, 'users')),
        getDocs(collection(db, 'load_requests')),
        getDocs(collection(db, 'leads')),
        getDocs(collection(db, 'invoices')),
        getDocs(collection(db, 'admin_ledger')),
      ]);

      const now = new Date();
      const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
      const yearStart = new Date(now.getFullYear(), 0, 1).getTime();

      const users = usersSnap.docs.map((d) => d.data());
      const loads = loadsSnap.docs.map((d) => d.data());
      const leads = leadsSnap.docs.map((d) => d.data());
      const invoices = invoicesSnap.docs.map((d) => d.data());
      const ledger = ledgerSnap.docs.map((d) => d.data());

      let revenueMonth = 0;
      let revenueYear = 0;
      for (const inv of invoices) {
        const amt = Number(inv.amount ?? 0);
        const ts = new Date(toIso(inv.issuedAt ?? inv.createdAt)).getTime();
        if (ts >= monthStart) revenueMonth += amt;
        if (ts >= yearStart) revenueYear += amt;
      }

      let cashTotal = 0;
      let cashMonth = 0;
      for (const entry of ledger) {
        const amt = Number(entry.amount ?? 0);
        const ts = new Date(toIso(entry.createdAt)).getTime();
        cashTotal += amt;
        if (ts >= monthStart) cashMonth += amt;
      }

      return {
        carriers: users.filter((u) => u.role === 'tasiyici').length,
        customers: users.filter((u) => u.role === 'musteri').length,
        admins: users.filter((u) => u.role === 'admin').length,
        open_requests: loads.filter((l) => l.status === 'open').length,
        active_requests: loads.filter((l) => l.status === 'assigned' || l.status === 'in_transit').length,
        completed_requests: loads.filter((l) => l.status === 'completed').length,
        new_leads: leads.filter((l) => l.status === 'yeni').length,
        revenue_month: revenueMonth,
        revenue_year: revenueYear,
        cash_total: cashTotal,
        cash_month: cashMonth,
      } as unknown as T;
    }

    if (pathname === '/api/admin/users' && method === 'GET') {
      const snap = await getDocs(collection(db, 'users'));
      return snap.docs
        .map((d) => ({
          id: d.id,
          email: String(d.data().email ?? ''),
          fullName: (d.data().fullName as string | null) ?? null,
          role: (d.data().role as AppRole) ?? 'musteri',
          department: (d.data().department as string | null) ?? null,
          phone: (d.data().phone as string | null) ?? null,
          createdAt: toIso(d.data().createdAt),
        }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)) as unknown as T;
    }

    const adminRoleMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/role$/);
    if (adminRoleMatch && method === 'PATCH') {
      const targetUid = decodeURIComponent(adminRoleMatch[1]);
      const nextRole = String(body.role ?? 'musteri') as AppRole;
      const nextDept = cleanString(body.department, 80);

      const userRef = doc(db, 'users', targetUid);
      const targetSnap = await getDoc(userRef);
      if (!targetSnap.exists()) throw new Error('Kullanıcı bulunamadı.');
      const target = targetSnap.data();

      const batch = writeBatch(db);
      batch.update(userRef, {
        role: nextRole,
        department: nextDept ?? deleteField(),
        updatedAt: serverTimestamp(),
      });
      batch.set(
        doc(db, 'public_profiles', targetUid),
        omitUndefined({
          userId: targetUid,
          displayName: cleanString(target.fullName, 100) ?? 'Kullanıcı',
          companyName: cleanString(target.companyName, 140),
          role: nextRole,
          createdAt: target.createdAt ?? serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
        { merge: true }
      );
      if (nextRole === 'admin') {
        batch.set(doc(db, 'admins', targetUid), {
          userId: targetUid,
          email: String(target.email ?? ''),
          createdAt: serverTimestamp(),
        });
      }
      const auditRef = doc(collection(db, 'role_audit_log'));
      batch.set(auditRef, {
        userId: targetUid,
        userName: cleanString(target.fullName, 120) ?? String(target.email ?? targetUid),
        action: 'UPDATE',
        role: nextRole,
        changedBy: user.uid,
        changedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
      });

      try {
        await batch.commit();
        return { ok: true } as unknown as T;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${targetUid}`, auth);
      }
    }

    if (pathname === '/api/admin/carriers' && method === 'GET') {
      const [usersSnap, loadsSnap, vehiclesSnap, invoicesSnap] = await Promise.all([
        getDocs(collection(db, 'users')),
        getDocs(collection(db, 'load_requests')),
        getDocs(collection(db, 'vehicles')),
        getDocs(collection(db, 'invoices')),
      ]);
      const carriers = usersSnap.docs.filter((d) => d.data().role === 'tasiyici');
      return carriers.map((c) => {
        const cid = c.id;
        const cInvs = invoicesSnap.docs.filter((i) => i.data().carrierId === cid);
        return {
          id: cid,
          fullName: (c.data().fullName as string | null) ?? null,
          email: String(c.data().email ?? ''),
          phone: (c.data().phone as string | null) ?? null,
          shipments: loadsSnap.docs.filter((l) => l.data().assignedCarrierId === cid).length,
          vehicle_count: vehiclesSnap.docs.filter((v) => v.data().carrierId === cid).length,
          invoice_count: cInvs.length,
          total_amount: cInvs.reduce((sum, i) => sum + Number(i.data().amount ?? 0), 0),
        };
      }) as unknown as T;
    }

    const carrierDetailMatch = pathname.match(/^\/api\/admin\/carriers\/([^/]+)$/);
    if (carrierDetailMatch && method === 'GET') {
      const cid = decodeURIComponent(carrierDetailMatch[1]);
      const [userSnap, vehiclesSnap, driversSnap, invoicesSnap] = await Promise.all([
        getDoc(doc(db, 'users', cid)),
        getDocs(query(collection(db, 'vehicles'), where('carrierId', '==', cid))),
        getDocs(query(collection(db, 'drivers'), where('carrierId', '==', cid))),
        getDocs(query(collection(db, 'invoices'), where('carrierId', '==', cid))),
      ]);
      const u = userSnap.data() ?? {};
      return {
        profile: {
          fullName: (u.fullName as string | null) ?? null,
          email: String(u.email ?? ''),
          phone: (u.phone as string | null) ?? null,
        },
        vehicles: vehiclesSnap.docs.map((d) => ({
          id: d.id,
          plate: String(d.data().plate ?? ''),
          brandModel: (d.data().brandModel as string | null) ?? null,
        })),
        drivers: driversSnap.docs.map((d) => ({
          id: d.id,
          fullName: String(d.data().fullName ?? ''),
          phone: (d.data().phone as string | null) ?? null,
          licenseNo: (d.data().licenseNo as string | null) ?? null,
          licensePhotoUrl: (d.data().licenseImageUri as string | null) ?? null,
        })),
        grand_total: invoicesSnap.docs.reduce((s, d) => s + Number(d.data().amount ?? 0), 0),
      } as unknown as T;
    }

    if (pathname === '/api/admin/customers' && method === 'GET') {
      const [usersSnap, loadsSnap, invoicesSnap] = await Promise.all([
        getDocs(collection(db, 'users')),
        getDocs(collection(db, 'load_requests')),
        getDocs(collection(db, 'invoices')),
      ]);
      return usersSnap.docs
        .filter((d) => d.data().role === 'musteri')
        .map((c) => {
          const cid = c.id;
          const cLoads = loadsSnap.docs.filter((l) => l.data().customerId === cid);
          const cInvs = invoicesSnap.docs.filter((i) => i.data().customerId === cid);
          return {
            id: cid,
            fullName: (c.data().fullName as string | null) ?? null,
            email: String(c.data().email ?? ''),
            phone: (c.data().phone as string | null) ?? null,
            requests: cLoads.length,
            completed: cLoads.filter((l) => l.data().status === 'completed').length,
            total_spend: cInvs.reduce((s, i) => s + Number(i.data().amount ?? 0), 0),
          };
        }) as unknown as T;
    }

    if (pathname === '/api/admin/loads' && method === 'GET') {
      const snap = await getDocs(collection(db, 'load_requests'));
      return snap.docs
        .map((d) => ({
          id: d.id,
          title: String(d.data().title ?? ''),
          vehicleType: String(d.data().vehicleType ?? 'minibus'),
          pickupAddress: String(d.data().pickupAddress ?? ''),
          deliveryAddress: String(d.data().deliveryAddress ?? ''),
          status: String(d.data().status ?? 'open'),
          customerName: String(d.data().customerName ?? 'Müşteri'),
          carrierName: (d.data().assignedCarrierName as string | null) ?? null,
          createdAt: toIso(d.data().createdAt),
        }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)) as unknown as T;
    }

    if (pathname === '/api/admin/invoices' && method === 'GET') {
      const [invSnap, usersSnap] = await Promise.all([
        getDocs(collection(db, 'invoices')),
        getDocs(collection(db, 'users')),
      ]);
      const userMap = new Map(usersSnap.docs.map((d) => [d.id, d.data()]));
      return invSnap.docs
        .map((d) => {
          const inv = d.data();
          return {
            id: d.id,
            amount: Number(inv.amount ?? 0),
            source: String(inv.source ?? 'manual'),
            notes: (inv.notes as string | null) ?? null,
            issuedAt: toIso(inv.issuedAt ?? inv.createdAt),
            carrierName: inv.carrierId
              ? String(userMap.get(String(inv.carrierId))?.fullName ?? inv.carrierId)
              : null,
            customerName: inv.customerId
              ? String(userMap.get(String(inv.customerId))?.fullName ?? inv.customerId)
              : null,
          };
        })
        .sort((a, b) => b.issuedAt.localeCompare(a.issuedAt)) as unknown as T;
    }

    if (pathname === '/api/admin/invoices' && method === 'POST') {
      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount <= 0) throw new Error('Geçerli tutar girin.');
      const batch = writeBatch(db);
      const invRef = doc(collection(db, 'invoices'));
      batch.set(
        invRef,
        omitUndefined({
          amount,
          source: 'manual',
          notes: cleanString(body.notes, 500),
          issuedAt: serverTimestamp(),
          createdAt: serverTimestamp(),
        })
      );
      if (body.addToLedger) {
        const ledgerRef = doc(collection(db, 'admin_ledger'));
        batch.set(ledgerRef, {
          invoiceId: invRef.id,
          amount: Math.max(1, Math.round(amount * 0.1)),
          createdAt: serverTimestamp(),
        });
      }
      try {
        await batch.commit();
        return { id: invRef.id } as unknown as T;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `invoices/${invRef.id}`, auth);
      }
    }

    if (pathname === '/api/admin/ledger' && method === 'GET') {
      const [ledgerSnap, usersSnap] = await Promise.all([
        getDocs(collection(db, 'admin_ledger')),
        getDocs(collection(db, 'users')),
      ]);
      const userMap = new Map(usersSnap.docs.map((d) => [d.id, d.data()]));
      const rows = ledgerSnap.docs
        .map((d) => {
          const e = d.data();
          return {
            id: d.id,
            amount: Number(e.amount ?? 0),
            description: e.invoiceId ? `Fatura #${String(e.invoiceId).slice(0, 8)}` : null,
            carrierName: e.carrierId
              ? String(userMap.get(String(e.carrierId))?.fullName ?? e.carrierId)
              : null,
            createdAt: toIso(e.createdAt),
          };
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const total = rows.reduce((s, r) => s + r.amount, 0);
      return { rows, total } as unknown as T;
    }

    if (pathname === '/api/admin/ledger' && method === 'POST') {
      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount <= 0) throw new Error('Geçerli tutar girin.');
      const ref = doc(collection(db, 'admin_ledger'));
      try {
        await setDoc(ref, {
          amount,
          createdAt: serverTimestamp(),
        });
        return { id: ref.id } as unknown as T;
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `admin_ledger/${ref.id}`, auth);
      }
    }

    if (pathname === '/api/admin/live-map' && method === 'GET') {
      const [locSnap, loadsSnap] = await Promise.all([
        getDocs(collection(db, 'live_locations')),
        getDocs(collection(db, 'load_requests')),
      ]);
      return {
        carriers: locSnap.docs.map((d) => ({
          carrierId: String(d.data().carrierId ?? d.id),
          carrierName: String(d.data().carrierName ?? 'Taşıyıcı'),
          latitude: Number(d.data().latitude ?? 0),
          longitude: Number(d.data().longitude ?? 0),
          speedKmh: typeof d.data().speedKmh === 'number' ? d.data().speedKmh : null,
          updatedAt: toIso(d.data().updatedAt),
        })),
        loads: loadsSnap.docs
          .filter((d) => d.data().status === 'assigned' || d.data().status === 'in_transit')
          .map((d) => ({
            id: d.id,
            title: String(d.data().title ?? ''),
            pickupAddress: String(d.data().pickupAddress ?? ''),
            deliveryAddress: String(d.data().deliveryAddress ?? ''),
            status: String(d.data().status ?? 'assigned'),
          })),
      } as unknown as T;
    }

    if (pathname === '/api/admin/leads' && method === 'GET') {
      const snap = await getDocs(collection(db, 'leads'));
      return snap.docs
        .map((d) => ({
          id: d.id,
          fullName: String(d.data().fullName ?? ''),
          email: (d.data().email as string | null) ?? null,
          phone: (d.data().phone as string | null) ?? null,
          message: (d.data().message as string | null) ?? null,
          status: String(d.data().status ?? 'yeni'),
          createdAt: toIso(d.data().createdAt),
        }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)) as unknown as T;
    }

    const leadPatchMatch = pathname.match(/^\/api\/admin\/leads\/([^/]+)$/);
    if (leadPatchMatch && method === 'PATCH') {
      const leadId = decodeURIComponent(leadPatchMatch[1]);
      const status = String(body.status ?? 'yeni');
      try {
        await updateDoc(doc(db, 'leads', leadId), {
          status,
          updatedAt: serverTimestamp(),
        });
        return { ok: true } as unknown as T;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `leads/${leadId}`, auth);
      }
    }

    if (pathname === '/api/admin/audit' && method === 'GET') {
      const [auditSnap, usersSnap] = await Promise.all([
        getDocs(collection(db, 'role_audit_log')),
        getDocs(collection(db, 'users')),
      ]);
      const userMap = new Map(usersSnap.docs.map((d) => [d.id, d.data()]));
      return auditSnap.docs
        .map((d) => {
          const a = d.data();
          const changer = a.changedBy ? userMap.get(String(a.changedBy)) : null;
          return {
            id: d.id,
            userName: String(a.userName ?? a.userId ?? ''),
            changedByName: String(changer?.fullName ?? a.changedBy ?? 'Sistem'),
            action: String(a.action ?? ''),
            role: String(a.role ?? ''),
            department: null,
            changedAt: toIso(a.changedAt ?? a.createdAt),
          };
        })
        .sort((a, b) => b.changedAt.localeCompare(a.changedAt)) as unknown as T;
    }
  }

  throw new Error(`Desteklenmeyen Firestore API yolu: ${method} ${pathname}`);
}
