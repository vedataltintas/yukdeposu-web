import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { AuthProvider, useAuth } from '@/hooks/useAuth';
import { LanguageProvider, useLanguage } from '@/hooks/useLanguage';
import { Navbar } from '@/components/Navbar';
import { DemoModeBanner } from '@/components/DemoModeBanner';
import { MobileBottomNav } from '@/components/MobileBottomNav';
import { WhatsAppButton } from '@/components/WhatsAppButton';
import { YukDeposuAssistantWidget } from '@/components/YukDeposuAssistantWidget';
import { SiteFooter } from '@/components/SiteFooter';
import { SeoProvider, RouteSeoManager } from '@/components/SeoHead';
import { LandingPage } from '@/pages/LandingPage';
import { AuthPage } from '@/pages/AuthPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { LoadsPage } from '@/pages/LoadsPage';
import { OffersPage } from '@/pages/OffersPage';
import { ContractsPage } from '@/pages/ContractsPage';
import { CarrierFleetPage } from '@/pages/CarrierFleetPage';
import { AdminPanelPage } from '@/pages/AdminPanelPage';
import { ReverseAuctionPage } from '@/pages/ReverseAuctionPage';
import { CorridorLandingPage, CorporateSeoPage } from '@/pages/SeoInfoPage';
import { DriverDocumentsPage } from '@/pages/DriverDocumentsPage';
import { CheckoutPage } from '@/pages/CheckoutPage';
import { FinanceCenterPage } from '@/pages/FinanceCenterPage';
import {
  getNetworkStatus,
  initNativeShell,
  subscribeNetworkStatus,
} from '@/lib/native-shell';

const queryClient = new QueryClient();

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, isDemo, loading } = useAuth();
  const { t } = useLanguage();
  if (loading) {
    return (
      <div className="container mx-auto p-8 text-sm text-muted-foreground">
        {t('Oturum doğrulanıyor...', 'Verifying session...')}
      </div>
    );
  }
  if (!user && !isDemo) {
    return <Navigate to="/auth" replace />;
  }
  return <>{children}</>;
}

function OfflineAlertBanner() {
  const { dict } = useLanguage();
  return (
    <div
      role="alert"
      className="sticky top-0 z-50 border-b border-rose-300 bg-rose-50 px-4 pb-2 pt-[max(0.5rem,env(safe-area-inset-top,0px))] text-center text-xs font-medium text-rose-900"
    >
      {dict.brand.offlineBanner}
    </div>
  );
}

export default function App() {
  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    let cleanupNetwork: (() => Promise<void>) | null = null;
    void initNativeShell();
    void getNetworkStatus()
      .then((st) => setIsOffline(!st.connected))
      .catch(() => {});
    void subscribeNetworkStatus((st) => setIsOffline(!st.connected))
      .then((unsub) => {
        cleanupNetwork = unsub;
      })
      .catch(() => {});
    return () => {
      if (cleanupNetwork) void cleanupNetwork();
    };
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <SeoProvider>
        <LanguageProvider>
          <AuthProvider>
            <BrowserRouter>
              <RouteSeoManager />
              <div className="min-h-dvh flex flex-col bg-background text-foreground">
                {isOffline && <OfflineAlertBanner />}
                <DemoModeBanner />
                <Navbar />
                <main className="flex-1">
                  <Routes>
                    <Route path="/" element={<LandingPage />} />
                    <Route path="/auth" element={<AuthPage />} />
                    <Route path="/ihale" element={<ReverseAuctionPage />} />
                    <Route path="/nakliye/:slug" element={<CorridorLandingPage />} />
                    <Route path="/hakkimizda" element={<CorporateSeoPage mode="about" />} />
                    <Route path="/nasil-calisir" element={<CorporateSeoPage mode="how-it-works" />} />
                    <Route path="/iletisim" element={<CorporateSeoPage mode="contact" />} />
                    <Route
                      path="/nakliyeci-kayit"
                      element={<CorporateSeoPage mode="carrier-register" />}
                    />
                    <Route path="/surucu-belgeleri" element={<DriverDocumentsPage />} />
                  <Route
                    path="/panel"
                    element={
                      <ProtectedRoute>
                        <DashboardPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/talepler"
                    element={
                      <ProtectedRoute>
                        <LoadsPage mode="list" />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/yeni-ilan"
                    element={
                      <ProtectedRoute>
                        <LoadsPage mode="create" />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/ilanlarim"
                    element={
                      <ProtectedRoute>
                        <LoadsPage mode="list" />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/gelen-teklifler"
                    element={
                      <ProtectedRoute>
                        <OffersPage mode="incoming" />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/tekliflerim"
                    element={
                      <ProtectedRoute>
                        <OffersPage mode="mine" />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/sozlesmeler"
                    element={
                      <ProtectedRoute>
                        <ContractsPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route path="/odeme/:ilanId" element={<CheckoutPage />} />
                  <Route path="/checkout/:ilanId" element={<CheckoutPage />} />
                  <Route
                    path="/tasiyici"
                    element={
                      <ProtectedRoute>
                        <CarrierFleetPage mode="fleet" />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/filo/atama"
                    element={
                      <ProtectedRoute>
                        <CarrierFleetPage mode="assign" />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/konum"
                    element={
                      <ProtectedRoute>
                        <CarrierFleetPage mode="location" />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/finans"
                    element={
                      <ProtectedRoute>
                        <FinanceCenterPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/admin/*"
                    element={
                      <ProtectedRoute>
                        <AdminPanelPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
                </main>
                <SiteFooter />
                <WhatsAppButton />
                <YukDeposuAssistantWidget />
                <MobileBottomNav />
              </div>
              <Toaster richColors position="top-right" />
            </BrowserRouter>
          </AuthProvider>
        </LanguageProvider>
      </SeoProvider>
    </QueryClientProvider>
  );
}
