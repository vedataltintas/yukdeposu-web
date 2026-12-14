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
  Menu,
  LayoutGrid,
  PlusCircle,
  FileBox,
  Inbox,
  Shield,
  FileSignature,
  Bell,
  User,
  Gavel,
  FileCheck2,
  Landmark,
  FlaskConical,
  ChevronDown,
  Building2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Logo } from '@/components/Logo';
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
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
import {
  DEMO_PERSONA_LIST,
  getDemoLandingRoute,
  type DemoPersona,
} from '@/lib/demo-session';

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
  const { user, dbUser, role, fullName, isDemo, enterDemoMode, signOut } = useAuth();
  const isCompanyDriver = isCompanyDriverProfile(dbUser);
  const isIndependentDriver = isIndependentDriverProfile(dbUser);
  const { lang, t } = useLanguage();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [notifOpen, setNotifOpen] = useState(false);
  const [demoMenuOpen, setDemoMenuOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const snapshotInitializedRef = useRef(false);

  const handleQuickDemo = async (persona: DemoPersona) => {
    setDemoMenuOpen(false);
    setMenuOpen(false);
    await enterDemoMode(persona);
    qc.clear();
    const item = DEMO_PERSONA_LIST.find((p) => p.persona === persona);
    toast.success(
      t(
        `${item?.badgeTr ?? 'Demo'} oturumu açıldı! Kayıt olmadan keşfedebilirsiniz.`,
        `${item?.badgeEn ?? 'Demo'} session started! Explore without registration.`
      )
    );
    navigate(getDemoLandingRoute(persona));
  };

  const { data: notifData } = useQuery({
    queryKey: ['notifications', user?.uid, role, isDemo],
    queryFn: () => apiFetch<NotificationResponse>('/api/notifications'),
    enabled: !!user && !!role,
  });

  useEffect(() => {
    if (!user?.uid || !role || isDemo) {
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
  }, [user?.uid, role, isDemo, qc, t]);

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

  const renderNavButtons = (stacked: boolean) => {
    const itemClass = stacked ? 'h-11 w-full justify-start' : 'whitespace-nowrap shrink-0';
    const closeMenu = () => setMenuOpen(false);
    return (
      <>
        <Button variant="ghost" size="sm" className={itemClass} asChild>
          <Link to="/ihale" onClick={closeMenu}>
            <Gavel className="h-4 w-4" /> {t('Ters İhale', 'Auction')}
          </Link>
        </Button>
        <Button variant="ghost" size="sm" className={itemClass} asChild>
          <Link to="/surucu-belgeleri" onClick={closeMenu}>
            <FileCheck2 className="h-4 w-4" /> {t('Sürücü Belgeleri', 'Driver Docs')}
          </Link>
        </Button>
        {user && (
          <>
            <Button variant="ghost" size="sm" className={itemClass} asChild>
              <Link to="/panel" onClick={closeMenu}>
                <LayoutGrid className="h-4 w-4" /> {t('Panel', 'Dashboard')}
              </Link>
            </Button>
            <Button variant="ghost" size="sm" className={itemClass} asChild>
              <Link to="/talepler" onClick={closeMenu}>
                <Package className="h-4 w-4" /> {t('Talepler', 'Loads')}
              </Link>
            </Button>
            {(isCustomerRole(role) || role === 'admin') && (
              <>
                <Button variant="ghost" size="sm" className={itemClass} asChild>
                  <Link to="/yeni-ilan" onClick={closeMenu}>
                    <PlusCircle className="h-4 w-4" /> {t('Yük Oluştur', 'Post Load')}
                  </Link>
                </Button>
                <Button variant="ghost" size="sm" className={itemClass} asChild>
                  <Link to="/gelen-teklifler" onClick={closeMenu}>
                    <Inbox className="h-4 w-4" /> {t('Gelen Teklifler', 'Incoming Offers')}
                  </Link>
                </Button>
              </>
            )}
            {(isCompanyRole(role) || role === 'admin') && (
              <>
                <Button variant="ghost" size="sm" className={itemClass} asChild>
                  <Link to="/tasiyici" onClick={closeMenu}>
                    <Truck className="h-4 w-4" /> {t('Filom', 'My Fleet')}
                  </Link>
                </Button>
                <Button variant="ghost" size="sm" className={itemClass} asChild>
                  <Link to="/tekliflerim" onClick={closeMenu}>
                    <FileBox className="h-4 w-4" /> {t('Tekliflerim', 'My Offers')}
                  </Link>
                </Button>
                <Button variant="ghost" size="sm" className={itemClass} asChild>
                  <Link to="/konum" onClick={closeMenu}>
                    <MapPin className="h-4 w-4" /> {t('Konum Paylaş', 'Share Location')}
                  </Link>
                </Button>
                <Button variant="ghost" size="sm" className={itemClass} asChild>
                  <Link to="/finans" onClick={closeMenu}>
                    <Landmark className="h-4 w-4" /> {t('Finans', 'Finance')}
                  </Link>
                </Button>
              </>
            )}
            {isDriverRole(role) && (
              <>
                {isIndependentDriver && (
                  <Button variant="ghost" size="sm" className={itemClass} asChild>
                    <Link to="/tekliflerim" onClick={closeMenu}>
                      <FileBox className="h-4 w-4" /> {t('Tekliflerim', 'My Offers')}
                    </Link>
                  </Button>
                )}
                <Button variant="ghost" size="sm" className={itemClass} asChild>
                  <Link to="/tasiyici" onClick={closeMenu}>
                    <Truck className="h-4 w-4" /> {t('Görevlerim', 'My Jobs')}
                  </Link>
                </Button>
                <Button variant="ghost" size="sm" className={itemClass} asChild>
                  <Link to="/konum" onClick={closeMenu}>
                    <MapPin className="h-4 w-4" /> {t('Konum Paylaş', 'Share Location')}
                  </Link>
                </Button>
                <Button variant="ghost" size="sm" className={itemClass} asChild>
                  <Link to="/finans" onClick={closeMenu}>
                    <Landmark className="h-4 w-4" /> {t('Finans', 'Finance')}
                  </Link>
                </Button>
              </>
            )}
            {!isCompanyDriver && (
              <Button variant="ghost" size="sm" className={itemClass} asChild>
                <Link to="/sozlesmeler" onClick={closeMenu}>
                  <FileSignature className="h-4 w-4" /> {t('Tarife & Sözleşme', 'Rates & Contract')}
                </Link>
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className={itemClass}
              onClick={() => {
                closeMenu();
                navigate('/panel?profil=1', { state: { openProfileAt: Date.now() } });
              }}
            >
              <User className="h-4 w-4" /> {t('Profil', 'Profile')}
            </Button>
            {role === 'admin' && (
              <Button variant="ghost" size="sm" className={itemClass} asChild>
                <Link to="/admin" onClick={closeMenu}>
                  <Shield className="h-4 w-4" /> {t('Yönetim Paneli', 'Admin Panel')}
                </Link>
              </Button>
            )}
          </>
        )}
      </>
    );
  };

  return (
    <header className="sticky top-0 z-40 w-full border-b border-border bg-card/85 pt-[env(safe-area-inset-top)] backdrop-blur-md">
      <div className="container mx-auto flex h-14 items-center gap-2 px-3 sm:h-16 sm:gap-4 sm:px-4">
        <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="md:hidden"
            aria-label={t('Menü', 'Menu')}
            onClick={() => setMenuOpen(true)}
          >
            <Menu className="h-5 w-5" />
          </Button>
          <SheetContent
            side="left"
            className="w-[min(100%,20rem)] overflow-y-auto pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))]"
          >
            <SheetHeader className="text-left">
              <SheetTitle>{t('Menü', 'Menu')}</SheetTitle>
            </SheetHeader>
            <nav className="mt-4 flex flex-col gap-1">
              {renderNavButtons(true)}
              {!user && (
                <div className="mt-3 space-y-1.5 border-t border-border pt-3">
                  <div className="flex items-center gap-1.5 px-2 text-[11px] font-bold uppercase tracking-wide text-primary">
                    <FlaskConical className="h-3.5 w-3.5" />
                    {t('Kayıtsız Hızlı Demo Giriş', 'Quick Guest Demo')}
                  </div>
                  {DEMO_PERSONA_LIST.map((item) => (
                    <Button
                      key={item.persona}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="w-full justify-start text-xs font-medium"
                      onClick={() => void handleQuickDemo(item.persona)}
                    >
                      {item.persona === 'shipper' ? (
                        <Package className="h-3.5 w-3.5 text-blue-600" />
                      ) : item.persona === 'carrier' ? (
                        <Truck className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Building2 className="h-3.5 w-3.5 text-amber-600" />
                      )}
                      <span className="truncate">
                        {lang === 'en' ? item.shortTitleEn : item.shortTitleTr}
                      </span>
                    </Button>
                  ))}
                </div>
              )}
            </nav>
          </SheetContent>
        </Sheet>

        <Link to="/" className="flex min-w-0 items-center gap-2">
          <Logo className="text-lg font-bold tracking-tight sm:text-xl [&>span]:hidden sm:[&>span]:inline" />
        </Link>

        <nav className="hidden min-w-0 flex-1 items-center gap-1 overflow-x-auto md:flex">
          {renderNavButtons(false)}
        </nav>

        <div className="ml-auto flex items-center gap-1.5 shrink-0 sm:gap-2.5">
          {/* Language Switcher */}
          <LanguageSwitcher />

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
                  <div className="absolute right-0 z-50 mt-2 w-[min(20rem,calc(100vw-1.5rem))] space-y-2 rounded-xl border border-border bg-card p-3 shadow-lg">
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
                {isDemo && (
                  <span className="mr-1.5 inline-flex items-center rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-700 dark:text-amber-300">
                    DEMO
                  </span>
                )}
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
              <Button
                variant="outline"
                size="sm"
                className="whitespace-nowrap shrink-0 px-2 sm:px-3"
                onClick={handleSignOut}
              >
                <LogOut className="h-4 w-4" />
                <span className="hidden sm:inline">
                  {isDemo ? t('Demo Çıkış', 'Exit Demo') : t('Çıkış', 'Sign Out')}
                </span>
              </Button>
            </>
          ) : (
            <div className="flex items-center gap-1.5 sm:gap-2">
              <div className="relative">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="whitespace-nowrap shrink-0 border-primary/35 bg-primary/5 text-primary hover:bg-primary/10 font-semibold"
                  onClick={() => setDemoMenuOpen((o) => !o)}
                  aria-expanded={demoMenuOpen}
                  aria-haspopup="menu"
                >
                  <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">{t('Demo İncele', 'Try Demo')}</span>
                  <span className="sm:hidden">Demo</span>
                  <ChevronDown className="h-3.5 w-3.5 opacity-75" aria-hidden="true" />
                </Button>

                {demoMenuOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setDemoMenuOpen(false)}
                      aria-hidden="true"
                    />
                    <div
                      role="menu"
                      className="absolute right-0 z-50 mt-2 w-[min(21rem,calc(100vw-1.5rem))] space-y-1.5 rounded-xl border border-border bg-card p-2.5 shadow-xl"
                    >
                      <div className="border-b border-border px-2 pb-2">
                        <div className="text-xs font-bold text-foreground">
                          {t('Kayıtsız Hızlı Demo Giriş', 'Instant Guest Demo Login')}
                        </div>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">
                          {t(
                            'Bilgi girmeden tek tıkla rol seçip paneli keşfedin.',
                            'Pick a role in one click with zero registration.'
                          )}
                        </p>
                      </div>
                      {DEMO_PERSONA_LIST.map((item) => (
                        <button
                          key={item.persona}
                          type="button"
                          role="menuitem"
                          onClick={() => void handleQuickDemo(item.persona)}
                          className="flex w-full items-start gap-2.5 rounded-lg p-2 text-left transition-colors hover:bg-muted"
                        >
                          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                            {item.persona === 'shipper' ? (
                              <Package className="h-3.5 w-3.5" />
                            ) : item.persona === 'carrier' ? (
                              <Truck className="h-3.5 w-3.5" />
                            ) : (
                              <Building2 className="h-3.5 w-3.5" />
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-xs font-semibold text-foreground">
                              {lang === 'en' ? item.buttonTitleEn : item.buttonTitleTr}
                            </span>
                            <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">
                              {lang === 'en' ? item.descriptionEn : item.descriptionTr}
                            </span>
                          </span>
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>

              <Button variant="hero" size="sm" className="whitespace-nowrap shrink-0" asChild>
                <Link to="/auth">{t('Giriş Yap', 'Sign In')}</Link>
              </Button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
