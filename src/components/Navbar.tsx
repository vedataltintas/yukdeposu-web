import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { toast } from 'sonner';
import {
  Truck,
  Package,
  MapPin,
  LogOut,
  LayoutGrid,
  PlusCircle,
  FileBox,
  Inbox,
  Shield,
  FileSignature,
  Bell,
  User,
  Gavel,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Logo } from '@/components/Logo';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/hooks/useLanguage';
import { apiFetch } from '@/lib/api';
import { ensureFirebaseReady, getFirestoreDb } from '@/lib/firebase';
import {
  isCompanyDriverProfile,
  isCompanyRole,
  isCustomerRole,
  isDriverRole,
  isIndependentDriverProfile,
} from '@/lib/identifiers';
import { isNewLoadBroadcastNotification } from '@/lib/notifications';

interface NotificationResponse {
  unreadCount: number;
  items: Array<{
    id: string;
    title: string;
    body: string;
    link: string | null;
    isRead: number;
    createdAt: string;
  }>;
}

export function Navbar() {
  const { user, dbUser, role, fullName, signOut } = useAuth();
  const isCompanyDriver = isCompanyDriverProfile(dbUser);
  const isIndependentDriver = isIndependentDriverProfile(dbUser);
  const { lang, setLang, t } = useLanguage();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [notifOpen, setNotifOpen] = useState(false);
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const snapshotInitializedRef = useRef(false);

  const { data: notifData } = useQuery({
    queryKey: ['notifications', user?.uid, role],
    queryFn: () => apiFetch<NotificationResponse>('/api/notifications'),
    enabled: !!user && !!role,
  });

  useEffect(() => {
    if (!user?.uid || !role) {
      seenNotifIdsRef.current.clear();
      snapshotInitializedRef.current = false;
      return;
    }

    let active = true;
    let unsubscribe: (() => void) | null = null;
    seenNotifIdsRef.current.clear();
    snapshotInitializedRef.current = false;

    (async () => {
      const ready = await ensureFirebaseReady();
      if (!active || !ready) return;

      const db = getFirestoreDb();
      const q = query(
        collection(db, 'users', user.uid, 'notifications'),
        where('read', '==', false),
        limit(20)
      );

      unsubscribe = onSnapshot(
        q,
        (snap) => {
          if (!active) return;

          if (!snapshotInitializedRef.current) {
            for (const d of snap.docs) {
              seenNotifIdsRef.current.add(d.id);
            }
            snapshotInitializedRef.current = true;
            return;
          }

          let hasRelevantChange = false;
          for (const change of snap.docChanges()) {
            if (change.type !== 'added') {
              hasRelevantChange = true;
              continue;
            }
            const docId = change.doc.id;
            if (seenNotifIdsRef.current.has(docId)) continue;
            seenNotifIdsRef.current.add(docId);

            const data = change.doc.data();
            const isNewLoadAlert = isNewLoadBroadcastNotification({
              title: data.title,
              linkRoute: data.linkRoute,
            });

            // Customers must never receive alerts for other customers' new load listings
            if (role === 'musteri' && isNewLoadAlert) {
              continue;
            }

            hasRelevantChange = true;

            // Only carriers & drivers get live new-load listing alerts; other personal alerts show normally
            if (!isNewLoadAlert || role === 'tasiyici' || isDriverRole(role)) {
              const titleText = String(data.title ?? t('Yeni Bildirim', 'New Notification'));
              const bodyText = typeof data.body === 'string' ? data.body : undefined;
              toast.info(titleText, { description: bodyText });
            }
          }

          if (hasRelevantChange) {
            qc.invalidateQueries({ queryKey: ['notifications'] });
          }
        },
        (err) => {
          console.warn('Notification listener error:', err);
        }
      );
    })();

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [user?.uid, role, qc, t]);

  const handleOpenNotif = async (id: string, link: string | null) => {
    try {
      await apiFetch('/api/notifications/read', {
        method: 'POST',
        body: JSON.stringify({ id }),
      });
      qc.invalidateQueries({ queryKey: ['notifications'] });
    } catch {
      // ignore
    }
    setNotifOpen(false);
    navigate(link || '/panel');
  };

  const handleMarkAllRead = async () => {
    try {
      await apiFetch('/api/notifications/read', {
        method: 'POST',
        body: JSON.stringify({}),
      });
      qc.invalidateQueries({ queryKey: ['notifications'] });
    } catch {
      // ignore
    }
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/');
  };

  return (
    <header className="sticky top-0 z-40 w-full border-b border-border bg-card/85 backdrop-blur-md">
      <div className="container mx-auto flex h-16 items-center justify-between gap-4 px-4">
        <Link to="/" className="flex items-center gap-2 shrink-0 whitespace-nowrap">
          <Logo className="text-xl font-bold tracking-tight" />
        </Link>

        <nav className="hidden items-center gap-1 md:flex overflow-x-auto">
          <Button variant="ghost" size="sm" className="whitespace-nowrap shrink-0" asChild>
            <Link to="/ihale">
              <Gavel className="h-4 w-4" /> {t('Ters İhale', 'Auction')}
            </Link>
          </Button>
          {user && (
            <>
              <Button variant="ghost" size="sm" className="whitespace-nowrap shrink-0" asChild>
                <Link to="/panel">
                  <LayoutGrid className="h-4 w-4" /> {t('Panel', 'Dashboard')}
                </Link>
              </Button>
              <Button variant="ghost" size="sm" className="whitespace-nowrap shrink-0" asChild>
                <Link to="/talepler">
                  <Package className="h-4 w-4" /> {t('Talepler', 'Loads')}
                </Link>
              </Button>
              {(isCustomerRole(role) || role === 'admin') && (
                <>
                  <Button variant="ghost" size="sm" className="whitespace-nowrap shrink-0" asChild>
                    <Link to="/yeni-ilan">
                      <PlusCircle className="h-4 w-4" /> {t('Yük Oluştur', 'Post Load')}
                    </Link>
                  </Button>
                  <Button variant="ghost" size="sm" className="whitespace-nowrap shrink-0" asChild>
                    <Link to="/gelen-teklifler">
                      <Inbox className="h-4 w-4" /> {t('Gelen Teklifler', 'Incoming Offers')}
                    </Link>
                  </Button>
                </>
              )}
              {(isCompanyRole(role) || role === 'admin') && (
                <>
                  <Button variant="ghost" size="sm" className="whitespace-nowrap shrink-0" asChild>
                    <Link to="/tasiyici">
                      <Truck className="h-4 w-4" /> {t('Filom', 'My Fleet')}
                    </Link>
                  </Button>
                  <Button variant="ghost" size="sm" className="whitespace-nowrap shrink-0" asChild>
                    <Link to="/tekliflerim">
                      <FileBox className="h-4 w-4" /> {t('Tekliflerim', 'My Offers')}
                    </Link>
                  </Button>
                  <Button variant="ghost" size="sm" className="whitespace-nowrap shrink-0" asChild>
                    <Link to="/konum">
                      <MapPin className="h-4 w-4" /> {t('Konum Paylaş', 'Share Location')}
                    </Link>
                  </Button>
                </>
              )}
              {isDriverRole(role) && (
                <>
                  {isIndependentDriver && (
                    <Button variant="ghost" size="sm" className="whitespace-nowrap shrink-0" asChild>
                      <Link to="/tekliflerim">
                        <FileBox className="h-4 w-4" /> {t('Tekliflerim', 'My Offers')}
                      </Link>
                    </Button>
                  )}
                  <Button variant="ghost" size="sm" className="whitespace-nowrap shrink-0" asChild>
                    <Link to="/tasiyici">
                      <Truck className="h-4 w-4" /> {t('Görevlerim', 'My Jobs')}
                    </Link>
                  </Button>
                  <Button variant="ghost" size="sm" className="whitespace-nowrap shrink-0" asChild>
                    <Link to="/konum">
                      <MapPin className="h-4 w-4" /> {t('Konum Paylaş', 'Share Location')}
                    </Link>
                  </Button>
                </>
              )}
              {!isCompanyDriver && (
                <Button variant="ghost" size="sm" className="whitespace-nowrap shrink-0" asChild>
                  <Link to="/sozlesmeler">
                    <FileSignature className="h-4 w-4" /> {t('Sözleşmeler', 'Contracts')}
                  </Link>
                </Button>
              )}
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="whitespace-nowrap shrink-0"
                onClick={() => navigate('/panel?profil=1', { state: { openProfileAt: Date.now() } })}
              >
                <User className="h-4 w-4" /> {t('Profil', 'Profile')}
              </Button>
              {role === 'admin' && (
                <Button variant="ghost" size="sm" className="whitespace-nowrap shrink-0" asChild>
                  <Link to="/admin">
                    <Shield className="h-4 w-4" /> {t('Yönetim Paneli', 'Admin Panel')}
                  </Link>
                </Button>
              )}
            </>
          )}
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          {/* Language Switcher */}
          <div
            role="group"
            aria-label={t('Dil seçimi', 'Language selector')}
            className="flex items-center rounded-lg border border-border bg-muted/60 p-0.5 text-xs shrink-0"
          >
            <button
              type="button"
              onClick={() => setLang('tr')}
              className={`rounded-md px-2 py-1 font-semibold whitespace-nowrap transition-colors ${
                lang === 'tr'
                  ? 'bg-card text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              TR
            </button>
            <button
              type="button"
              onClick={() => setLang('en')}
              className={`rounded-md px-2 py-1 font-semibold whitespace-nowrap transition-colors ${
                lang === 'en'
                  ? 'bg-card text-foreground shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              EN
            </button>
          </div>

          {user ? (
            <>
              <div className="relative">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={t('Bildirimler', 'Notifications')}
                  onClick={() => setNotifOpen((o) => !o)}
                >
                  <Bell className="h-4 w-4" />
                  {(notifData?.unreadCount ?? 0) > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground tabular-nums">
                      {notifData?.unreadCount}
                    </span>
                  )}
                </Button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 rounded-xl border border-border bg-card p-3 shadow-lg z-50 space-y-2">
                    <div className="flex items-center justify-between border-b pb-2">
                      <span className="text-xs font-semibold">
                        {t('Bildirimler', 'Notifications')}
                      </span>
                      {(notifData?.unreadCount ?? 0) > 0 && (
                        <button
                          type="button"
                          onClick={handleMarkAllRead}
                          className="text-[11px] font-medium text-primary hover:underline"
                        >
                          {t('Tümünü Okundu İşaretle', 'Mark All Read')}
                        </button>
                      )}
                    </div>
                    <div className="max-h-72 space-y-1.5 overflow-y-auto">
                      {(notifData?.items ?? []).length === 0 ? (
                        <p className="py-6 text-center text-xs text-muted-foreground">
                          {t('Henüz bildiriminiz yok.', 'No notifications yet.')}
                        </p>
                      ) : (
                        notifData?.items.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => handleOpenNotif(n.id, n.link)}
                            className={`w-full rounded-lg p-2.5 text-left text-xs transition-colors ${
                              n.isRead === 0 ? 'bg-primary/5 hover:bg-primary/10' : 'hover:bg-muted'
                            }`}
                          >
                            <div className="font-semibold text-foreground">{n.title}</div>
                            <div className="mt-0.5 text-muted-foreground">{n.body}</div>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              <span className="hidden text-xs text-muted-foreground lg:inline whitespace-nowrap">
                {fullName || user.email}
                {role && (
                  <span className="ml-1.5 font-medium text-foreground">
                    ·{' '}
                    {role === 'musteri'
                      ? t('Müşteri', 'Customer')
                      : role === 'tasiyici'
                      ? t('Taşıyıcı', 'Carrier')
                      : isDriverRole(role)
                      ? t('Sürücü', 'Driver')
                      : t('Yönetici', 'Admin')}
                  </span>
                )}
              </span>
              <Button variant="outline" size="sm" className="whitespace-nowrap shrink-0" onClick={handleSignOut}>
                <LogOut className="h-4 w-4" /> {t('Çıkış', 'Sign Out')}
              </Button>
            </>
          ) : (
            <Button variant="hero" size="sm" className="whitespace-nowrap shrink-0" asChild>
              <Link to="/auth">{t('Giriş Yap', 'Sign In')}</Link>
            </Button>
          )}
        </div>
      </div>
    </header>
  );
}
