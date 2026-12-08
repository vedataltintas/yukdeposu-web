import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { AuthProvider, useAuth } from '@/hooks/useAuth';
import { LanguageProvider, useLanguage } from '@/hooks/useLanguage';
import { Navbar } from '@/components/Navbar';
import { MobileBottomNav } from '@/components/MobileBottomNav';
import { WhatsAppButton } from '@/components/WhatsAppButton';
import { LandingPage } from '@/pages/LandingPage';
import { AuthPage } from '@/pages/AuthPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { LoadsPage } from '@/pages/LoadsPage';
import { OffersPage } from '@/pages/OffersPage';
import { ContractsPage } from '@/pages/ContractsPage';
import { CarrierFleetPage } from '@/pages/CarrierFleetPage';
import { AdminPanelPage } from '@/pages/AdminPanelPage';
import { ReverseAuctionPage } from '@/pages/ReverseAuctionPage';
import {
  getNetworkStatus,
  initNativeShell,
  subscribeNetworkStatus,
} from '@/lib/native-shell';

const queryClient = new QueryClient();

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const { t } = useLanguage();
  if (loading) {
    return (
      <div className="container mx-auto p-8 text-sm text-muted-foreground">
        {t('Oturum doğrulanıyor...', 'Verifying session...')}
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/auth" replace />;
  }
  return <>{children}</>;
}

export default function App() {
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const [isOffline, setIsOffline] = useState(false);

  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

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
      <LanguageProvider>
        <AuthProvider>
          <BrowserRouter>
            <div className="min-h-dvh flex flex-col bg-background text-foreground">
              {isOffline && (
                <div
                  role="alert"
                  className="sticky top-0 z-50 border-b border-rose-300 bg-rose-50 px-4 pb-2 pt-[max(0.5rem,env(safe-area-inset-top,0px))] text-center text-xs font-medium text-rose-900"
                >
                  İnternet bağlantısı kesildi. Bağlantı yeniden kurulduğunda veriler otomatik olarak güncellenecektir.
                </div>
              )}
              {gmpQuotaExceeded && (
                <div
                  role="alert"
                  className="sticky top-0 z-50 border-b border-amber-300 bg-amber-50 px-4 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top,0px))] text-center text-xs text-amber-950"
                >
                  Daily free Google Maps quota reached. Wait until the daily quota resets, or switch to your own Google Cloud billing project for higher limits.{' '}
                  <a
                    href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold underline hover:text-amber-800"
                  >
                    Learn more
                  </a>
                </div>
              )}
              <Navbar />
              <main className="flex-1">
                <Routes>
                  <Route path="/" element={<LandingPage />} />
                  <Route path="/auth" element={<AuthPage />} />
                  <Route path="/ihale" element={<ReverseAuctionPage />} />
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
                  <Route
                    path="/tasiyici"
                    element={
                      <ProtectedRoute>
                        <CarrierFleetPage mode="fleet" />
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
              <WhatsAppButton />
              <MobileBottomNav />
            </div>
            <Toaster richColors position="top-right" />
          </BrowserRouter>
        </AuthProvider>
      </LanguageProvider>
    </QueryClientProvider>
  );
}
