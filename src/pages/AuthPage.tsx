import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/hooks/useAuth';
import { useLanguage } from '@/hooks/useLanguage';
import { toast } from 'sonner';

export function AuthPage() {
  const { user, role, loading, signInWithGoogle } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && user && role) {
      navigate(role === 'admin' ? '/admin' : '/panel', { replace: true });
    }
  }, [user, role, loading, navigate]);

  const handleGoogleSignIn = async () => {
    setBusy(true);
    try {
      await signInWithGoogle();
      toast.success(t('Oturum açıldı.', 'Signed in successfully.'));
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('Giriş yapılamadı.', 'Sign in failed.');
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="container mx-auto flex min-h-[75vh] items-center justify-center px-4 py-12">
      <Card className="w-full max-w-md shadow-card">
        <CardHeader className="text-center space-y-3">
          <img
            src="/assets/aistudio/yukdeposu-png_8b5c41fe.png"
            alt="YÜK DEPOSU"
            className="mx-auto h-16 w-auto rounded object-contain"
          />
          <CardTitle className="text-2xl">
            {t('YÜK DEPOSU Hesabınıza Giriş Yapın', 'Sign In to YÜK DEPOSU')}
          </CardTitle>
          <CardDescription>
            {t(
              'Müşteri, taşıyıcı veya yönetici paneline erişmek için Google hesabınızla devam edin.',
              'Continue with your Google account to access customer, carrier, or admin portals.'
            )}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Button
            type="button"
            variant="hero"
            size="lg"
            className="w-full"
            disabled={busy || loading}
            onClick={handleGoogleSignIn}
          >
            {busy || loading ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> {t('Bağlanıyor...', 'Connecting...')}
              </>
            ) : (
              <>
                <ShieldCheck className="h-4 w-4" /> {t('Google ile Giriş Yap', 'Sign In with Google')}
              </>
            )}
          </Button>
          <p className="text-center text-xs text-muted-foreground">
            {t(
              'İlk girişinizde profiliniz otomatik oluşturulur; panel üzerinden müşteri veya taşıyıcı rolünüzü seçebilirsiniz.',
              'Your profile is created automatically on first sign-in; you can switch between customer and carrier roles in your dashboard.'
            )}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
