import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RecaptchaVerifier, type ConfirmationResult } from 'firebase/auth';
import {
  Eye,
  EyeOff,
  FlaskConical,
  KeyRound,
  Loader2,
  Mail,
  Phone,
  RefreshCw,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth, type SelectableRole } from '@/hooks/useAuth';
import { useLanguage } from '@/hooks/useLanguage';
import { DEMO_SIGNUP_ENABLED } from '@/lib/demo-signup';
import { ensureFirebaseReady, getFirebaseAuth } from '@/lib/firebase';
import { toast } from 'sonner';

type AuthMethodTab = 'email' | 'phone';
type AuthMode = 'login' | 'register';

function normalizeTurkishLocalDigits(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('90') && digits.length > 10) {
    digits = digits.slice(2);
  }
  if (digits.startsWith('0') && digits.length > 10) {
    digits = digits.slice(1);
  } else if (digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  return digits.slice(0, 10);
}

function formatTurkishLocalPhone(digits: string): string {
  const clean = digits.slice(0, 10);
  if (clean.length <= 3) return clean;
  if (clean.length <= 6) return `${clean.slice(0, 3)} ${clean.slice(3)}`;
  if (clean.length <= 8) return `${clean.slice(0, 3)} ${clean.slice(3, 6)} ${clean.slice(6)}`;
  return `${clean.slice(0, 3)} ${clean.slice(3, 6)} ${clean.slice(6, 8)} ${clean.slice(8, 10)}`;
}

function mapFirebaseAuthError(err: unknown, lang: 'tr' | 'en'): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';
  const en = lang === 'en';

  switch (code) {
    case 'auth/email-already-in-use':
      return en
        ? 'An account with this email already exists. Please sign in.'
        : 'Bu e-posta adresiyle kayıtlı bir hesap zaten var. Lütfen giriş yapın.';
    case 'auth/invalid-email':
      return en ? 'Please enter a valid email address.' : 'Lütfen geçerli bir e-posta adresi girin.';
    case 'auth/weak-password':
      return en
        ? 'Password must be at least 6 characters long.'
        : 'Şifre en az 6 karakter uzunluğunda olmalıdır.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return en
        ? 'Invalid email or password. Please check your credentials.'
        : 'E-posta veya şifre hatalı. Lütfen bilgilerinizi kontrol edin.';
    case 'auth/invalid-phone-number':
      return en
        ? 'Invalid phone number. Enter a 10-digit Turkish number after +90.'
        : 'Geçersiz telefon numarası. +90 sonrası 10 haneli numaranızı girin.';
    case 'auth/invalid-verification-code':
      return en
        ? 'The 6-digit SMS code is incorrect. Please check and try again.'
        : 'Girilen 6 haneli SMS kodu hatalı. Lütfen kontrol edip tekrar deneyin.';
    case 'auth/code-expired':
      return en
        ? 'The SMS verification code has expired. Please request a new code.'
        : 'SMS doğrulama kodunun süresi doldu. Lütfen yeni kod isteyin.';
    case 'auth/too-many-requests':
      return en
        ? 'Too many attempts. Please wait a few minutes and try again.'
        : 'Çok fazla deneme yapıldı. Lütfen birkaç dakika bekleyip tekrar deneyin.';
    case 'auth/captcha-check-failed':
      return en
        ? 'reCAPTCHA verification failed. Please complete the checkbox again.'
        : 'reCAPTCHA doğrulaması başarısız oldu. Lütfen doğrulamayı tekrar tamamlayın.';
    case 'auth/operation-not-allowed':
      return en
        ? 'This sign-in method is not enabled in Firebase Console.'
        : 'Bu giriş yöntemi Firebase Console üzerinde etkinleştirilmemiş.';
    case 'auth/unauthorized-domain':
      return en
        ? 'This domain is not in Firebase Authorized Domains. Add it in Firebase Console.'
        : 'Bu alan adı Firebase Yetkili Alan Adları (Authorized Domains) listesinde değil.';
    case 'auth/popup-closed-by-user':
      return en ? 'Google sign-in popup was closed.' : 'Google giriş penceresi kapatıldı.';
    default:
      if (err instanceof Error && err.message) return err.message;
      return en ? 'Authentication failed. Please try again.' : 'Kimlik doğrulama başarısız oldu.';
  }
}

export function AuthPage() {
  const {
    user,
    role,
    loading,
    firebaseConfigured,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    sendPasswordReset,
    sendPhoneOtp,
    verifyPhoneOtp,
    signUpDemoAccount,
  } = useAuth();
  const { lang, t } = useLanguage();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<AuthMethodTab>('email');
  const [googleBusy, setGoogleBusy] = useState(false);

  // Temporary Demo registration state
  const [demoDialogOpen, setDemoDialogOpen] = useState(false);
  const [demoRole, setDemoRole] = useState<SelectableRole>('musteri');
  const [demoFullName, setDemoFullName] = useState('');
  const [demoBusy, setDemoBusy] = useState(false);

  // Email/Password state
  const [emailMode, setEmailMode] = useState<AuthMode>('login');
  const [emailAddress, setEmailAddress] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [emailFullName, setEmailFullName] = useState('');
  const [emailRole, setEmailRole] = useState<SelectableRole>('musteri');
  const [showPassword, setShowPassword] = useState(false);
  const [emailBusy, setEmailBusy] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);

  // Phone (+90) state
  const [phoneMode, setPhoneMode] = useState<AuthMode>('login');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [phoneFullName, setPhoneFullName] = useState('');
  const [phoneRole, setPhoneRole] = useState<SelectableRole>('musteri');
  const [otpCode, setOtpCode] = useState('');
  const [confirmationResult, setConfirmationResult] = useState<ConfirmationResult | null>(null);
  const [captchaReady, setCaptchaReady] = useState(false);
  const [captchaVerified, setCaptchaVerified] = useState(false);
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [resendSeconds, setResendSeconds] = useState(0);

  const recaptchaHostRef = useRef<HTMLDivElement | null>(null);
  const recaptchaVerifierRef = useRef<RecaptchaVerifier | null>(null);

  useEffect(() => {
    if (!loading && user && role) {
      navigate(role === 'admin' ? '/admin' : '/panel', { replace: true });
    }
  }, [user, role, loading, navigate]);

  useEffect(() => {
    if (resendSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setResendSeconds((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendSeconds]);

  const clearRecaptcha = useCallback(() => {
    if (recaptchaVerifierRef.current) {
      try {
        recaptchaVerifierRef.current.clear();
      } catch {
        // ignore clear error
      }
      recaptchaVerifierRef.current = null;
    }
    if (recaptchaHostRef.current) {
      recaptchaHostRef.current.innerHTML = '';
    }
    setCaptchaReady(false);
    setCaptchaVerified(false);
  }, []);

  const mountRecaptcha = useCallback(async () => {
    clearRecaptcha();
    if (!recaptchaHostRef.current) return;

    const ready = await ensureFirebaseReady();
    if (!ready || !recaptchaHostRef.current) return;

    try {
      const auth = getFirebaseAuth();
      auth.languageCode = lang;
      const widgetHost = document.createElement('div');
      recaptchaHostRef.current.appendChild(widgetHost);

      const verifier = new RecaptchaVerifier(auth, widgetHost, {
        size: 'normal',
        callback: () => {
          setCaptchaVerified(true);
        },
        'expired-callback': () => {
          setCaptchaVerified(false);
          toast.error(
            lang === 'en'
              ? 'reCAPTCHA expired. Please verify again.'
              : 'reCAPTCHA süresi doldu. Lütfen tekrar onaylayın.'
          );
        },
      });

      recaptchaVerifierRef.current = verifier;
      await verifier.render();
      setCaptchaReady(true);
    } catch (err) {
      console.error('Failed to render reCAPTCHA:', err);
      setCaptchaReady(false);
    }
  }, [clearRecaptcha, lang]);

  useEffect(() => {
    if (activeTab === 'phone' && !confirmationResult && firebaseConfigured) {
      const timer = window.setTimeout(() => {
        void mountRecaptcha();
      }, 60);
      return () => {
        window.clearTimeout(timer);
        clearRecaptcha();
      };
    }
    return () => {
      clearRecaptcha();
    };
  }, [activeTab, confirmationResult, firebaseConfigured, mountRecaptcha, clearRecaptcha]);

  const handleGoogleSignIn = async () => {
    setGoogleBusy(true);
    try {
      await signInWithGoogle();
      toast.success(t('Google ile oturum açıldı.', 'Signed in with Google.'));
    } catch (err) {
      toast.error(mapFirebaseAuthError(err, lang));
    } finally {
      setGoogleBusy(false);
    }
  };

  const handleDemoRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setDemoBusy(true);
    try {
      const created = await signUpDemoAccount({
        role: demoRole,
        fullName: demoFullName,
      });
      setDemoDialogOpen(false);
      toast.success(
        t(
          `Demo hesabınız oluşturuldu (${created.fullName}). Normal üye gibi tüm işlemleri yapabilirsiniz.`,
          `Demo account created (${created.fullName}). You now have full member access.`
        )
      );
    } catch (err) {
      toast.error(mapFirebaseAuthError(err, lang));
    } finally {
      setDemoBusy(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = emailAddress.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      toast.error(t('Lütfen geçerli bir e-posta adresi girin.', 'Please enter a valid email address.'));
      return;
    }
    if (password.length < 6) {
      toast.error(t('Şifre en az 6 karakter olmalıdır.', 'Password must be at least 6 characters.'));
      return;
    }

    if (emailMode === 'register') {
      if (emailFullName.trim().length < 2) {
        toast.error(t('Ad Soyad en az 2 karakter olmalıdır.', 'Full name must be at least 2 characters.'));
        return;
      }
      if (password !== confirmPassword) {
        toast.error(t('Şifreler birbiriyle eşleşmiyor.', 'Passwords do not match.'));
        return;
      }
    }

    setEmailBusy(true);
    try {
      if (emailMode === 'login') {
        await signInWithEmail(cleanEmail, password);
        toast.success(t('E-posta ile giriş yapıldı.', 'Signed in with email.'));
      } else {
        await signUpWithEmail({
          email: cleanEmail,
          password,
          fullName: emailFullName.trim(),
          role: emailRole,
        });
        toast.success(t('Hesabınız oluşturuldu ve giriş yapıldı.', 'Account created and signed in.'));
      }
    } catch (err) {
      toast.error(mapFirebaseAuthError(err, lang));
    } finally {
      setEmailBusy(false);
    }
  };

  const handlePasswordReset = async () => {
    const cleanEmail = emailAddress.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      toast.error(
        t(
          'Şifre sıfırlama bağlantısı için önce e-posta adresinizi yazın.',
          'Enter your email address first to receive a password reset link.'
        )
      );
      return;
    }
    setResetBusy(true);
    try {
      await sendPasswordReset(cleanEmail, lang);
      toast.success(
        t(
          'Şifre sıfırlama bağlantısı e-posta adresinize gönderildi.',
          'Password reset link has been sent to your email.'
        )
      );
    } catch (err) {
      toast.error(mapFirebaseAuthError(err, lang));
    } finally {
      setResetBusy(false);
    }
  };

  const handleSendSmsCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (phoneMode === 'register' && phoneFullName.trim().length < 2) {
      toast.error(t('Ad Soyad en az 2 karakter olmalıdır.', 'Full name must be at least 2 characters.'));
      return;
    }
    if (phoneDigits.length !== 10) {
      toast.error(
        t(
          'Lütfen +90 sonrası 10 haneli geçerli bir telefon numarası girin (ör. 5XX XXX XX XX).',
          'Please enter a valid 10-digit Turkish phone number after +90 (e.g. 5XX XXX XX XX).'
        )
      );
      return;
    }
    if (!recaptchaVerifierRef.current) {
      toast.error(
        t(
          'reCAPTCHA doğrulaması henüz hazır değil. Lütfen tekrar deneyin.',
          'reCAPTCHA verification is not ready yet. Please try again.'
        )
      );
      void mountRecaptcha();
      return;
    }
    if (!captchaVerified) {
      toast.error(
        t(
          'SMS kodu göndermeden önce "Ben robot değilim" doğrulamasını işaretleyin.',
          'Please complete the reCAPTCHA checkbox before sending the SMS code.'
        )
      );
      return;
    }

    const phoneE164 = `+90${phoneDigits}`;
    setPhoneBusy(true);
    try {
      const result = await sendPhoneOtp(phoneE164, recaptchaVerifierRef.current, lang);
      setConfirmationResult(result);
      setOtpCode('');
      setResendSeconds(60);
      toast.success(
        t(
          `+90 ${formatTurkishLocalPhone(phoneDigits)} numarasına 6 haneli doğrulama kodu gönderildi.`,
          `A 6-digit verification code was sent to +90 ${formatTurkishLocalPhone(phoneDigits)}.`
        )
      );
    } catch (err) {
      toast.error(mapFirebaseAuthError(err, lang));
      void mountRecaptcha();
    } finally {
      setPhoneBusy(false);
    }
  };

  const handleVerifySmsCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmationResult) return;
    const cleanCode = otpCode.replace(/\D/g, '');
    if (cleanCode.length !== 6) {
      toast.error(t('Lütfen 6 haneli SMS doğrulama kodunu girin.', 'Please enter the 6-digit SMS code.'));
      return;
    }

    setPhoneBusy(true);
    try {
      await verifyPhoneOtp({
        confirmationResult,
        code: cleanCode,
        fullName: phoneMode === 'register' ? phoneFullName.trim() : undefined,
        role: phoneMode === 'register' ? phoneRole : undefined,
        phoneE164: `+90${phoneDigits}`,
      });
      toast.success(
        phoneMode === 'register'
          ? t('Telefon doğrulandı ve hesabınız oluşturuldu.', 'Phone verified and account created.')
          : t('Telefon doğrulandı, giriş yapıldı.', 'Phone verified and signed in.')
      );
    } catch (err) {
      toast.error(mapFirebaseAuthError(err, lang));
    } finally {
      setPhoneBusy(false);
    }
  };

  const handleResetPhoneFlow = () => {
    setConfirmationResult(null);
    setOtpCode('');
    setResendSeconds(0);
  };

  const roleOptions: Array<{ value: SelectableRole; label: string }> = [
    { value: 'musteri', label: t('Müşteri', 'Customer') },
    { value: 'tasiyici', label: t('Taşıyıcı', 'Carrier') },
    { value: 'surucu', label: t('Sürücü', 'Driver') },
  ];

  const renderRoleSelector = (
    value: SelectableRole,
    onChange: (next: SelectableRole) => void
  ) => (
    <div className="space-y-1.5">
      <Label>{t('Hesap Türü', 'Account Role')}</Label>
      <div className="grid grid-cols-3 gap-2">
        {roleOptions.map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`rounded-md border px-3 py-2 text-xs font-semibold transition-colors ${
              value === opt.value
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-background text-foreground hover:bg-muted'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div className="container mx-auto flex min-h-[80vh] items-center justify-center px-4 py-10">
      <Card className="w-full max-w-lg shadow-card">
        <CardHeader className="text-center space-y-2.5 pb-4">
          <img
            src="/assets/aistudio/yukdeposu-png_8b5c41fe.png"
            alt="YÜK DEPOSU"
            className="mx-auto h-20 w-auto rounded-lg object-contain shadow-sm"
          />
          <CardTitle className="text-2xl">
            {t('YÜK DEPOSU Hesabınıza Erişin', 'Access Your YÜK DEPOSU Account')}
          </CardTitle>
          <CardDescription>
            {t(
              'Google, e-posta & şifre veya telefon numaranız (+90 SMS) ile güvenle giriş yapın ya da kayıt olun.',
              'Sign in or register securely with Google, email & password, or your +90 phone number via SMS.'
            )}
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          {/* Existing Google Sign-In + Temporary Demo Button */}
          <div className="flex flex-col sm:flex-row gap-2.5">
            <Button
              type="button"
              variant="hero"
              size="lg"
              className="flex-1"
              disabled={googleBusy || demoBusy || loading}
              onClick={handleGoogleSignIn}
            >
              {googleBusy || loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> {t('Bağlanıyor...', 'Connecting...')}
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4" /> {t('Google ile Giriş Yap', 'Sign In with Google')}
                </>
              )}
            </Button>

            {DEMO_SIGNUP_ENABLED && (
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="sm:w-auto border-primary/40 bg-primary/5 text-primary hover:bg-primary/10 font-semibold"
                disabled={googleBusy || demoBusy || loading}
                onClick={() => setDemoDialogOpen(true)}
              >
                <FlaskConical className="h-4 w-4" /> {t('Demo', 'Demo')}
              </Button>
            )}
          </div>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-border" />
            <span className="mx-3 shrink-0 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {t('veya diğer yöntemlerle devam et', 'or continue with')}
            </span>
            <div className="flex-grow border-t border-border" />
          </div>

          <Tabs
            value={activeTab}
            onValueChange={(v) => setActiveTab(v as AuthMethodTab)}
            className="w-full"
          >
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="email" className="gap-1.5">
                <Mail className="h-4 w-4" />
                {t('E-posta & Şifre', 'Email & Password')}
              </TabsTrigger>
              <TabsTrigger value="phone" className="gap-1.5">
                <Phone className="h-4 w-4" />
                {t('Telefon (+90)', 'Phone (+90)')}
              </TabsTrigger>
            </TabsList>

            {/* 1. EMAIL & PASSWORD TAB */}
            <TabsContent value="email" className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-muted p-1">
                <button
                  type="button"
                  onClick={() => setEmailMode('login')}
                  className={`rounded-md py-1.5 text-sm font-medium transition-colors ${
                    emailMode === 'login'
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {t('Giriş Yap', 'Sign In')}
                </button>
                <button
                  type="button"
                  onClick={() => setEmailMode('register')}
                  className={`rounded-md py-1.5 text-sm font-medium transition-colors ${
                    emailMode === 'register'
                      ? 'bg-background text-foreground shadow-xs'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {t('Kayıt Ol', 'Sign Up')}
                </button>
              </div>

              <form onSubmit={handleEmailSubmit} className="space-y-3.5">
                {emailMode === 'register' && (
                  <>
                    <div className="space-y-1.5">
                      <Label htmlFor="auth-email-fullname">{t('Ad Soyad', 'Full Name')}</Label>
                      <Input
                        id="auth-email-fullname"
                        required
                        minLength={2}
                        maxLength={100}
                        autoComplete="name"
                        value={emailFullName}
                        onChange={(e) => setEmailFullName(e.target.value)}
                        placeholder={t('Adınız Soyadınız', 'Your Full Name')}
                      />
                    </div>
                    {renderRoleSelector(emailRole, setEmailRole)}
                  </>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="auth-email">{t('E-posta Adresi', 'Email Address')}</Label>
                  <Input
                    id="auth-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={emailAddress}
                    onChange={(e) => setEmailAddress(e.target.value)}
                    placeholder={t('ornek@firma.com', 'name@company.com')}
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="auth-password">{t('Şifre', 'Password')}</Label>
                    {emailMode === 'login' && (
                      <button
                        type="button"
                        disabled={resetBusy}
                        onClick={handlePasswordReset}
                        className="text-xs font-medium text-primary hover:underline disabled:opacity-50"
                      >
                        {resetBusy
                          ? t('Gönderiliyor...', 'Sending...')
                          : t('Şifremi Unuttum', 'Forgot Password?')}
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <Input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete={emailMode === 'login' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={t('En az 6 karakter', 'At least 6 characters')}
                      className="pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={t('Şifreyi göster/gizle', 'Toggle password visibility')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {emailMode === 'register' && (
                  <div className="space-y-1.5">
                    <Label htmlFor="auth-password-confirm">
                      {t('Şifre (Tekrar)', 'Confirm Password')}
                    </Label>
                    <Input
                      id="auth-password-confirm"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder={t('Şifrenizi tekrar girin', 'Re-enter your password')}
                    />
                  </div>
                )}

                <Button
                  type="submit"
                  className="w-full"
                  size="lg"
                  disabled={emailBusy || loading}
                >
                  {emailBusy ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />{' '}
                      {emailMode === 'login'
                        ? t('Giriş Yapılıyor...', 'Signing In...')
                        : t('Hesap Oluşturuluyor...', 'Creating Account...')}
                    </>
                  ) : emailMode === 'login' ? (
                    <>
                      <KeyRound className="h-4 w-4" /> {t('E-posta ile Giriş Yap', 'Sign In with Email')}
                    </>
                  ) : (
                    <>
                      <UserPlus className="h-4 w-4" /> {t('E-posta ile Kayıt Ol', 'Sign Up with Email')}
                    </>
                  )}
                </Button>
              </form>
            </TabsContent>

            {/* 2. PHONE (+90 + VISIBLE RECAPTCHA + SMS OTP) TAB */}
            <TabsContent value="phone" className="mt-4 space-y-4">
              {!confirmationResult ? (
                <>
                  <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-muted p-1">
                    <button
                      type="button"
                      onClick={() => setPhoneMode('login')}
                      className={`rounded-md py-1.5 text-sm font-medium transition-colors ${
                        phoneMode === 'login'
                          ? 'bg-background text-foreground shadow-xs'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {t('Giriş Yap', 'Sign In')}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPhoneMode('register')}
                      className={`rounded-md py-1.5 text-sm font-medium transition-colors ${
                        phoneMode === 'register'
                          ? 'bg-background text-foreground shadow-xs'
                          : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {t('Kayıt Ol', 'Sign Up')}
                    </button>
                  </div>

                  <div className="rounded-lg border border-primary/20 bg-primary/5 px-3 py-2.5 text-xs text-muted-foreground">
                    <span className="font-semibold text-foreground">
                      {t('Sürücü Profili (Driver_ID):', 'Driver Profile (Driver_ID):')}
                    </span>{' '}
                    {t(
                      'Sürücüler kendi telefon numaraları ile giriş yaptığında cihazları sistemdeki Driver_ID (Sürücü Kimliği) ile otomatik eşleştirilir.',
                      'When drivers sign in with their mobile number, their device is automatically paired with their system Driver_ID.'
                    )}
                  </div>

                  <form onSubmit={handleSendSmsCode} className="space-y-3.5">
                    {phoneMode === 'register' && (
                      <>
                        <div className="space-y-1.5">
                          <Label htmlFor="auth-phone-fullname">{t('Ad Soyad', 'Full Name')}</Label>
                          <Input
                            id="auth-phone-fullname"
                            required
                            minLength={2}
                            maxLength={100}
                            autoComplete="name"
                            value={phoneFullName}
                            onChange={(e) => setPhoneFullName(e.target.value)}
                            placeholder={t('Adınız Soyadınız', 'Your Full Name')}
                          />
                        </div>
                        {renderRoleSelector(phoneRole, setPhoneRole)}
                      </>
                    )}

                    <div className="space-y-1.5">
                      <Label htmlFor="auth-phone-number">
                        {t('Telefon Numarası (+90)', 'Phone Number (+90)')}
                      </Label>
                      <div className="flex items-stretch">
                        <span className="inline-flex items-center rounded-l-md border border-r-0 border-input bg-muted px-3 text-sm font-semibold text-foreground select-none">
                          +90
                        </span>
                        <Input
                          id="auth-phone-number"
                          type="tel"
                          inputMode="tel"
                          autoComplete="tel-national"
                          required
                          value={formatTurkishLocalPhone(phoneDigits)}
                          onChange={(e) =>
                            setPhoneDigits(normalizeTurkishLocalDigits(e.target.value))
                          }
                          placeholder="5XX XXX XX XX"
                          className="rounded-l-none tabular-nums"
                        />
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {t(
                          'Başında 0 olmadan 10 haneli cep telefonu numaranızı girin.',
                          'Enter your 10-digit mobile number without a leading 0.'
                        )}
                      </p>
                    </div>

                    {/* Visible reCAPTCHA Container */}
                    <div className="space-y-1.5">
                      <Label>{t('Güvenlik Doğrulaması (reCAPTCHA)', 'Security Verification (reCAPTCHA)')}</Label>
                      <div className="flex min-h-[82px] flex-col items-center justify-center rounded-lg border border-border bg-muted/30 p-2 overflow-x-auto">
                        <div ref={recaptchaHostRef} />
                        {!captchaReady && firebaseConfigured && (
                          <span className="flex items-center gap-2 text-xs text-muted-foreground">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            {t('reCAPTCHA yükleniyor...', 'Loading reCAPTCHA...')}
                          </span>
                        )}
                        {!firebaseConfigured && (
                          <span className="text-center text-xs text-muted-foreground">
                            {t(
                              'reCAPTCHA için Firebase API anahtarının ortam değişkeni olarak tanımlanması gerekir.',
                              'Firebase API key environment variable is required to render reCAPTCHA.'
                            )}
                          </span>
                        )}
                      </div>
                    </div>

                    <Button
                      type="submit"
                      className="w-full"
                      size="lg"
                      disabled={phoneBusy || loading || !captchaVerified}
                    >
                      {phoneBusy ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />{' '}
                          {t('SMS Gönderiliyor...', 'Sending SMS...')}
                        </>
                      ) : (
                        <>
                          <Phone className="h-4 w-4" />{' '}
                          {t('SMS Doğrulama Kodu Gönder', 'Send SMS Verification Code')}
                        </>
                      )}
                    </Button>
                  </form>
                </>
              ) : (
                <form onSubmit={handleVerifySmsCode} className="space-y-4">
                  <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm">
                    <div className="font-medium text-foreground">
                      +90 {formatTurkishLocalPhone(phoneDigits)}
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {t(
                        'Numaranıza gelen 6 haneli SMS doğrulama kodunu aşağıya girin.',
                        'Enter the 6-digit SMS verification code sent to your number.'
                      )}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="auth-sms-code">
                      {t('6 Haneli SMS Kodu', '6-Digit SMS Code')}
                    </Label>
                    <Input
                      id="auth-sms-code"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      required
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="123456"
                      className="text-center text-lg font-semibold tracking-[0.4em] tabular-nums"
                    />
                  </div>

                  <Button
                    type="submit"
                    className="w-full"
                    size="lg"
                    disabled={phoneBusy || otpCode.length !== 6}
                  >
                    {phoneBusy ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />{' '}
                        {t('Doğrulanıyor...', 'Verifying...')}
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="h-4 w-4" />{' '}
                        {phoneMode === 'register'
                          ? t('Doğrula ve Kayıt Ol', 'Verify & Sign Up')
                          : t('Doğrula ve Giriş Yap', 'Verify & Sign In')}
                      </>
                    )}
                  </Button>

                  <div className="flex items-center justify-between text-xs">
                    <button
                      type="button"
                      onClick={handleResetPhoneFlow}
                      className="font-medium text-muted-foreground hover:text-foreground hover:underline"
                    >
                      {t('Numarayı Değiştir', 'Change Number')}
                    </button>
                    <button
                      type="button"
                      disabled={resendSeconds > 0}
                      onClick={handleResetPhoneFlow}
                      className="inline-flex items-center gap-1 font-medium text-primary hover:underline disabled:text-muted-foreground disabled:no-underline"
                    >
                      <RefreshCw className="h-3 w-3" />
                      {resendSeconds > 0
                        ? t(`Tekrar gönder (${resendSeconds}s)`, `Resend (${resendSeconds}s)`)
                        : t('Yeni Kod İste', 'Request New Code')}
                    </button>
                  </div>
                </form>
              )}
            </TabsContent>
          </Tabs>

          <p className="text-center text-xs text-muted-foreground">
            {t(
              'İlk girişinizde profiliniz otomatik oluşturulur; panel üzerinden müşteri, taşıyıcı veya sürücü rolünüzü güncelleyebilirsiniz.',
              'Your profile is created automatically on first sign-in; you can update your customer, carrier, or driver role in your dashboard.'
            )}
          </p>
        </CardContent>
      </Card>

      {DEMO_SIGNUP_ENABLED && (
        <Dialog open={demoDialogOpen} onOpenChange={setDemoDialogOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <FlaskConical className="h-4 w-4 text-primary" />
                {t('Hızlı Demo Üye Kaydı', 'Quick Demo Registration')}
              </DialogTitle>
              <DialogDescription>
                {t(
                  'Evrak, vergi no veya telefon doğrulaması istenmeden demo hesap oluşturup normal üye gibi tüm site işlemlerini yapabilirsiniz.',
                  'Create a demo account with no documents or verification required and use all platform features like a regular member.'
                )}
              </DialogDescription>
            </DialogHeader>

            <form onSubmit={handleDemoRegister} className="space-y-4">
              {renderRoleSelector(demoRole, setDemoRole)}

              <div className="space-y-1.5">
                <Label htmlFor="demo-fullname">
                  {t('Ad Soyad (İsteğe bağlı)', 'Full Name (Optional)')}
                </Label>
                <Input
                  id="demo-fullname"
                  maxLength={100}
                  value={demoFullName}
                  onChange={(e) => setDemoFullName(e.target.value)}
                  placeholder={t(
                    'Boş bırakırsanız otomatik atanır (ör. Demo Müşteri)',
                    'Auto-generated if left blank (e.g. Demo Customer)'
                  )}
                />
              </div>

              <div className="rounded-lg border border-border bg-muted/40 px-3 py-2.5 text-xs text-muted-foreground">
                {t(
                  'Demo hesap için hiçbir evrak talep edilmez; ilan oluşturma, teklif verme, pazarlık, sözleşme ve filo yönetimi dahil tüm özellikler açıktır.',
                  'No documents are requested for demo accounts; load posting, bidding, negotiation, contracts, and fleet management are all enabled.'
                )}
              </div>

              <Button
                type="submit"
                variant="hero"
                size="lg"
                className="w-full"
                disabled={demoBusy || loading}
              >
                {demoBusy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />{' '}
                    {t('Demo Hesap Oluşturuluyor...', 'Creating Demo Account...')}
                  </>
                ) : (
                  <>
                    <UserPlus className="h-4 w-4" />{' '}
                    {t('Demo Hesap Oluştur ve Giriş Yap', 'Create Demo Account & Sign In')}
                  </>
                )}
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
