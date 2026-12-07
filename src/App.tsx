import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Toaster } from 'sonner';
import { AuthProvider, useAuth } from '@/hooks/useAuth';
import { LanguageProvider, useLanguage } from '@/hooks/useLanguage';
import { Navbar } from '@/components/Navbar';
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
import { initNativeShell } from '@/lib/native-shell';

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

  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  useEffect(() => {
    void initNativeShell();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <LanguageProvider>
        <AuthProvider>
          <BrowserRouter>
            <div className="min-h-screen flex flex-col bg-background text-foreground">
              {gmpQuotaExceeded && (
                <div
                  role="alert"
                  className="sticky top-0 z-50 border-b border-amber-300 bg-amber-50 px-4 py-2.5 text-center text-xs text-amber-950"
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
            </div>
            <Toaster richColors position="top-right" />
          </BrowserRouter>
        </AuthProvider>
      </LanguageProvider>
    </QueryClientProvider>
  );
}
