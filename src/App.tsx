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
  return (
    <QueryClientProvider client={queryClient}>
      <LanguageProvider>
        <AuthProvider>
          <BrowserRouter>
            <div className="min-h-screen flex flex-col bg-background text-foreground">
              <Navbar />
              <main className="flex-1">
                <Routes>
                  <Route path="/" element={<LandingPage />} />
                  <Route path="/auth" element={<AuthPage />} />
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
