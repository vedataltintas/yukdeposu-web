import type { LucideIcon } from 'lucide-react';
import {
  FileBox,
  Gavel,
  Home,
  Inbox,
  LayoutGrid,
  LogIn,
  MapPin,
  Package,
  PlusCircle,
  Shield,
  Truck,
  User,
  Landmark,
} from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/hooks/useLanguage';
import {
  isCompanyRole,
  isCustomerRole,
  isDriverRole,
  isIndependentDriverProfile,
} from '@/lib/identifiers';

interface BottomNavItem {
  id: string;
  label: string;
  to: string;
  icon: LucideIcon;
  isActive: (pathname: string, search: string) => boolean;
  onSelect?: () => void;
  highlight?: boolean;
}

export function MobileBottomNav() {
  const { user, dbUser, role } = useAuth();
  const { t } = useLanguage();
  const location = useLocation();
  const navigate = useNavigate();

  const isIndependentDriver = isIndependentDriverProfile(dbUser);
  const hasProfileQuery = (search: string) =>
    new URLSearchParams(search).get('profil') === '1';

  const openProfile = () => {
    navigate('/panel?profil=1', { state: { openProfileAt: Date.now() } });
  };

  let items: BottomNavItem[];

  if (!user) {
    items = [
      {
        id: 'home',
        label: t('Ana Sayfa', 'Home'),
        to: '/',
        icon: Home,
        isActive: (p) => p === '/',
      },
      {
        id: 'auction',
        label: t('Ters İhale', 'Auction'),
        to: '/ihale',
        icon: Gavel,
        isActive: (p) => p.startsWith('/ihale'),
      },
      {
        id: 'auth',
        label: t('Giriş Yap', 'Sign In'),
        to: '/auth',
        icon: LogIn,
        isActive: (p) => p.startsWith('/auth'),
        highlight: true,
      },
    ];
  } else if (role === 'admin') {
    items = [
      {
        id: 'panel',
        label: t('Panel', 'Panel'),
        to: '/panel',
        icon: LayoutGrid,
        isActive: (p, s) => p === '/panel' && !hasProfileQuery(s),
      },
      {
        id: 'loads',
        label: t('Talepler', 'Loads'),
        to: '/talepler',
        icon: Package,
        isActive: (p) => p.startsWith('/talepler') || p.startsWith('/ilanlarim'),
      },
      {
        id: 'auction',
        label: t('İhale', 'Auction'),
        to: '/ihale',
        icon: Gavel,
        isActive: (p) => p.startsWith('/ihale'),
      },
      {
        id: 'admin',
        label: t('Yönetim', 'Admin'),
        to: '/admin',
        icon: Shield,
        isActive: (p) => p.startsWith('/admin'),
      },
      {
        id: 'profile',
        label: t('Profil', 'Profile'),
        to: '/panel?profil=1',
        icon: User,
        isActive: (p, s) => p === '/panel' && hasProfileQuery(s),
        onSelect: openProfile,
      },
    ];
  } else if (isCustomerRole(role)) {
    items = [
      {
        id: 'panel',
        label: t('Panel', 'Panel'),
        to: '/panel',
        icon: LayoutGrid,
        isActive: (p, s) => p === '/panel' && !hasProfileQuery(s),
      },
      {
        id: 'loads',
        label: t('Talepler', 'Loads'),
        to: '/talepler',
        icon: Package,
        isActive: (p) => p.startsWith('/talepler') || p.startsWith('/ilanlarim'),
      },
      {
        id: 'new-load',
        label: t('Yük Ekle', 'Post'),
        to: '/yeni-ilan',
        icon: PlusCircle,
        isActive: (p) => p.startsWith('/yeni-ilan'),
        highlight: true,
      },
      {
        id: 'offers',
        label: t('Teklifler', 'Offers'),
        to: '/gelen-teklifler',
        icon: Inbox,
        isActive: (p) => p.startsWith('/gelen-teklifler'),
      },
      {
        id: 'profile',
        label: t('Profil', 'Profile'),
        to: '/panel?profil=1',
        icon: User,
        isActive: (p, s) => p === '/panel' && hasProfileQuery(s),
        onSelect: openProfile,
      },
    ];
  } else if (isCompanyRole(role)) {
    items = [
      {
        id: 'panel',
        label: t('Panel', 'Panel'),
        to: '/panel',
        icon: LayoutGrid,
        isActive: (p, s) => p === '/panel' && !hasProfileQuery(s),
      },
      {
        id: 'auction',
        label: t('İhale', 'Auction'),
        to: '/ihale',
        icon: Gavel,
        isActive: (p) => p.startsWith('/ihale'),
      },
      {
        id: 'fleet',
        label: t('Filom', 'Fleet'),
        to: '/tasiyici',
        icon: Truck,
        isActive: (p) => p.startsWith('/tasiyici'),
      },
      {
        id: 'my-offers',
        label: t('Teklifler', 'Offers'),
        to: '/tekliflerim',
        icon: FileBox,
        isActive: (p) => p.startsWith('/tekliflerim'),
      },
      {
        id: 'finance',
        label: t('Finans', 'Finance'),
        to: '/finans',
        icon: Landmark,
        isActive: (p) => p.startsWith('/finans'),
      },
    ];
  } else if (isDriverRole(role)) {
    items = [
      {
        id: 'panel',
        label: t('Panel', 'Panel'),
        to: '/panel',
        icon: LayoutGrid,
        isActive: (p, s) => p === '/panel' && !hasProfileQuery(s),
      },
      {
        id: 'jobs',
        label: t('Görevler', 'Jobs'),
        to: '/tasiyici',
        icon: Truck,
        isActive: (p) => p.startsWith('/tasiyici'),
      },
      {
        id: 'location',
        label: t('Konum', 'GPS'),
        to: '/konum',
        icon: MapPin,
        isActive: (p) => p.startsWith('/konum'),
        highlight: true,
      },
      {
        id: 'finance',
        label: t('Finans', 'Finance'),
        to: '/finans',
        icon: Landmark,
        isActive: (p) => p.startsWith('/finans'),
      },
      isIndependentDriver
        ? {
            id: 'my-offers',
            label: t('Teklifler', 'Offers'),
            to: '/tekliflerim',
            icon: FileBox,
            isActive: (p) => p.startsWith('/tekliflerim'),
          }
        : {
            id: 'profile',
            label: t('Profil', 'Profile'),
            to: '/panel?profil=1',
            icon: User,
            isActive: (p, s) => p === '/panel' && hasProfileQuery(s),
            onSelect: openProfile,
          },
    ];
  } else {
    items = [
      {
        id: 'panel',
        label: t('Panel', 'Panel'),
        to: '/panel',
        icon: LayoutGrid,
        isActive: (p, s) => p === '/panel' && !hasProfileQuery(s),
      },
      {
        id: 'loads',
        label: t('Talepler', 'Loads'),
        to: '/talepler',
        icon: Package,
        isActive: (p) => p.startsWith('/talepler'),
      },
      {
        id: 'auction',
        label: t('İhale', 'Auction'),
        to: '/ihale',
        icon: Gavel,
        isActive: (p) => p.startsWith('/ihale'),
      },
      {
        id: 'profile',
        label: t('Profil', 'Profile'),
        to: '/panel?profil=1',
        icon: User,
        isActive: (p, s) => p === '/panel' && hasProfileQuery(s),
        onSelect: openProfile,
      },
    ];
  }

  return (
    <nav
      aria-label={t('Mobil alt gezinme menüsü', 'Mobile bottom navigation')}
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border/80 bg-card/95 backdrop-blur-md shadow-[0_-6px_24px_-12px_rgba(15,23,42,0.18)] pb-[env(safe-area-inset-bottom,0px)] pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)] md:hidden"
    >
      <div className="mx-auto flex h-15 max-w-lg items-stretch justify-around px-1">
        {items.map((item) => {
          const active = item.isActive(location.pathname, location.search);
          const Icon = item.icon;

          return (
            <button
              key={item.id}
              type="button"
              aria-current={active ? 'page' : undefined}
              onClick={() => {
                if (item.onSelect) {
                  item.onSelect();
                } else {
                  navigate(item.to);
                }
              }}
              className={`relative flex min-h-[48px] min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-1 py-1.5 transition-all duration-150 active:scale-95 ${
                active
                  ? 'text-primary'
                  : item.highlight
                    ? 'text-primary/85 hover:text-primary'
                    : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <span
                aria-hidden="true"
                className={`absolute top-0 h-0.5 w-8 rounded-b-full transition-opacity duration-150 ${
                  active ? 'bg-primary opacity-100' : 'opacity-0'
                }`}
              />
              <span
                className={`flex h-7 w-10 items-center justify-center rounded-xl transition-colors ${
                  active
                    ? 'bg-primary/12'
                    : item.highlight
                      ? 'bg-primary/8'
                      : 'bg-transparent'
                }`}
              >
                <Icon
                  className="h-5 w-5 shrink-0"
                  strokeWidth={active ? 2.3 : 1.85}
                />
              </span>
              <span
                className={`max-w-full truncate text-[11px] leading-tight ${
                  active ? 'font-semibold' : 'font-medium'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
