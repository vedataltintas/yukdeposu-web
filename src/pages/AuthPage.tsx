import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { RecaptchaVerifier, type ConfirmationResult } from 'firebase/auth';
import {
  Eye,
  EyeOff,
  FileCheck2,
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
import { LanguageSwitcher } from '@/components/LanguageSwitcher';
import { useAuth, type SelectableRole } from '@/hooks/useAuth';
import { useLanguage } from '@/hooks/useLanguage';
import { DEMO_SIGNUP_ENABLED } from '@/lib/demo-signup';
import { ensureFirebaseReady, getFirebaseAuth } from '@/lib/firebase';
import { mapFirebaseAuthErrorMessage } from '@/lib/i18n';
import { toast } from 'sonner';

type AuthMethodTab = 'phone' | 'email';
type AuthMode = 'login' | 'register';

interface CountryDialOption {
  code: string;
  iso: string;
  labelTr: string;
  labelEn: string;
}

const COUNTRY_DIAL_CODES: CountryDialOption[] = [
  { code: '+90', iso: 'TR', labelTr: 'Türkiye', labelEn: 'Turkey' },
  { code: '+49', iso: 'DE', labelTr: 'Almanya', labelEn: 'Germany' },
  { code: '+44', iso: 'GB', labelTr: 'Birleşik Krallık', labelEn: 'United Kingdom' },
  { code: '+1', iso: 'US', labelTr: 'ABD / Kanada', labelEn: 'US / Canada' },
  { code: '+31', iso: 'NL', labelTr: 'Hollanda', labelEn: 'Netherlands' },
  { code: '+33', iso: 'FR', labelTr: 'Fransa', labelEn: 'France' },
  { code: '+39', iso: 'IT', labelTr: 'İtalya', labelEn: 'Italy' },
  { code: '+34', iso: 'ES', labelTr: 'İspanya', labelEn: 'Spain' },
  { code: '+994', iso: 'AZ', labelTr: 'Azerbaycan', labelEn: 'Azerbaijan' },
  { code: '+971', iso: 'AE', labelTr: 'BAE', labelEn: 'UAE' },
  { code: '+966', iso: 'SA', labelTr: 'Suudi Arabistan', labelEn: 'Saudi Arabia' },
  { code: '+30', iso: 'GR', labelTr: 'Yunanistan', labelEn: 'Greece' },
  { code: '+359', iso: 'BG', labelTr: 'Bulgaristan', labelEn: 'Bulgaria' },
  { code: '+40', iso: 'RO', labelTr: 'Romanya', labelEn: 'Romania' },
  { code: '+48', iso: 'PL', labelTr: 'Polonya', labelEn: 'Poland' },
  { code: '+41', iso: 'CH', labelTr: 'İsviçre', labelEn: 'Switzerland' },
  { code: '+43', iso: 'AT', labelTr: 'Avusturya', labelEn: 'Austria' },
  { code: '+32', iso: 'BE', labelTr: 'Belçika', labelEn: 'Belgium' },
  { code: '+46', iso: 'SE', labelTr: 'İsveç', labelEn: 'Sweden' },
  { code: '+380', iso: 'UA', labelTr: 'Ukrayna', labelEn: 'Ukraine' },
  { code: '+7', iso: 'RU', labelTr: 'Rusya / Kazakistan', labelEn: 'Russia / Kazakhstan' },
];

function normalizeNationalDigits(raw: string, dialCode: string): string {
  let digits = raw.replace(/\D/g, '');
  const codeDigits = dialCode.replace(/\D/g, '');
  if (dialCode === '+90') {
    if (digits.startsWith('90') && digits.length > 10) {
      digits = digits.slice(2);
    }
    if (digits.startsWith('0')) {
      digits = digits.slice(1);
    }
    return digits.slice(0, 10);
  }
  if (codeDigits && digits.startsWith(codeDigits) && digits.length > 11) {
    digits = digits.slice(codeDigits.length);
  }
  if (digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  return digits.slice(0, 14);
}

function formatNationalPhone(digits: string, dialCode: string): string {
  if (dialCode !== '+90') {
    return digits.replace(/(\d{3})(?=\d)/g, '$1 ').trim();
  }
  const clean = digits.slice(0, 10);
  if (clean.length <= 3) return clean;
  if (clean.length <= 6) return `${clean.slice(0, 3)} ${clean.slice(3)}`;
  if (clean.length <= 8) return `${clean.slice(0, 3)} ${clean.slice(3, 6)} ${clean.slice(6)}`;
  return `${clean.slice(0, 3)} ${clean.slice(3, 6)} ${clean.slice(6, 8)} ${clean.slice(8, 10)}`;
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
  const { lang, t, dict } = useLanguage();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<AuthMethodTab>('phone');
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

  // Phone (SMS OTP + Country Code + Invisible reCAPTCHA) state
  const [phoneMode, setPhoneMode] = useState<AuthMode>('login');
  const [countryCode, setCountryCode] = useState('+90');
  const [phoneDigits, setPhoneDigits] = useState('');
  const [phoneFullName, setPhoneFullName] = useState('');
  const [phoneRole, setPhoneRole] = useState<SelectableRole>('musteri');
  const [otpCode, setOtpCode] = useState('');
  const [confirmationResult, setConfirmationResult] = useState<ConfirmationResult | null>(null);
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
        // ignore clear errors
      }
      recaptchaVerifierRef.current = null;
    }
    if (recaptchaHostRef.current) {
      recaptchaHostRef.current.innerHTML = '';
    }
  }, []);

  useEffect(() => {
    return () => {
      clearRecaptcha();
    };
  }, [clearRecaptcha]);

  const getOrCreateInvisibleRecaptcha = useCallback(async (): Promise<RecaptchaVerifier> => {
    clearRecaptcha();
    const ready = await ensureFirebaseReady();
    if (!ready) {
      throw new Error(
        t(
          'Firebase yapılandırması hazır değil. Lütfen tekrar deneyin.',
          'Firebase configuration is not ready. Please try again.'
        )
      );
    }
    if (!recaptchaHostRef.current) {
      throw new Error(
        t('reCAPTCHA kapsayıcısı oluşturulamadı.', 'Could not initialize reCAPTCHA container.')
      );
    }

    const auth = getFirebaseAuth();
    auth.languageCode = lang;
    const widgetHost = document.createElement('div');
    recaptchaHostRef.current.appendChild(widgetHost);

    const verifier = new RecaptchaVerifier(auth, widgetHost, {
      size: 'invisible',
      'expired-callback': () => {
        clearRecaptcha();
      },
    });

    recaptchaVerifierRef.current = verifier;
    await verifier.render();
    return verifier;
  }, [clearRecaptcha, lang, t]);

  const handleGoogleSignIn = async () => {
    setGoogleBusy(true);
    try {
      await signInWithGoogle(lang);
      toast.success(t('Google ile oturum açıldı.', 'Signed in with Google.'));
    } catch (err) {
      toast.error(mapFirebaseAuthErrorMessage(err, lang));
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
      toast.error(mapFirebaseAuthErrorMessage(err, lang));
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
          lang,
        });
        toast.success(t('Hesabınız oluşturuldu ve giriş yapıldı.', 'Account created and signed in.'));
      }
    } catch (err) {
      toast.error(mapFirebaseAuthErrorMessage(err, lang));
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
      toast.error(mapFirebaseAuthErrorMessage(err, lang));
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
    const minLen = countryCode === '+90' ? 10 : 7;
    if (phoneDigits.length < minLen || (countryCode === '+90' && phoneDigits.length !== 10)) {
      toast.error(
        countryCode === '+90'
          ? t(
              'Lütfen +90 sonrası 10 haneli geçerli bir telefon numarası girin (ör. 5XX XXX XX XX).',
              'Please enter a valid 10-digit Turkish phone number after +90 (e.g. 5XX XXX XX XX).'
            )
          : t(
              'Lütfen seçtiğiniz ülke kodu için geçerli bir telefon numarası girin.',
              'Please enter a valid phone number for the selected country code.'
            )
      );
      return;
    }

    const phoneE164 = `${countryCode}${phoneDigits}`;
    setPhoneBusy(true);
    try {
      const verifier = await getOrCreateInvisibleRecaptcha();
      const result = await sendPhoneOtp(phoneE164, verifier, lang);
      setConfirmationResult(result);
      setOtpCode('');
      setResendSeconds(60);
      toast.success(
        t(
          `${countryCode} ${formatNationalPhone(phoneDigits, countryCode)} numarasına 6 haneli doğrulama kodu gönderildi.`,
          `A 6-digit verification code was sent to ${countryCode} ${formatNationalPhone(phoneDigits, countryCode)}.`
        )
      );
    } catch (err) {
      clearRecaptcha();
      toast.error(mapFirebaseAuthErrorMessage(err, lang));
    } finally {
      setPhoneBusy(false);
    }
  };

  const handleVerifySmsCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmationResult) return;
    const cleanCode = otpCode.replace(/\D/g, '');
    if (cleanCode.length !== 6) {
      toast.error(
        t('Lütfen 6 haneli SMS doğrulama kodunu girin.', 'Please enter the 6-digit SMS code.')
      );
      return;
    }

    setPhoneBusy(true);
    try {
      await verifyPhoneOtp({
        confirmationResult,
        code: cleanCode,
        fullName: phoneMode === 'register' ? phoneFullName.trim() : undefined,
        role: phoneMode === 'register' ? phoneRole : undefined,
        phoneE164: `${countryCode}${phoneDigits}`,
      });
      toast.success(
        phoneMode === 'register'
          ? t('Telefon doğrulandı ve hesabınız oluşturuldu.', 'Phone verified and account created.')
          : t('Telefon doğrulandı, giriş yapıldı.', 'Phone verified and signed in.')
      );
    } catch (err) {
      toast.error(mapFirebaseAuthErrorMessage(err, lang));
    } finally {
      setPhoneBusy(false);
    }
  };

  const handleResetPhoneFlow = () => {
    clearRecaptcha();
    setConfirmationResult(null);
    setOtpCode('');
    setResendSeconds(0);
  };

  const roleOptions: Array<{ value: SelectableRole; label: string }> = [
    { value: 'musteri', label: dict.auth.roleCustomer },
    { value: 'tasiyici', label: dict.auth.roleCarrier },
    { value: 'surucu', label: dict.auth.roleDriverCourier },
  ];

  const renderRoleSelector = (
    value: SelectableRole,
    onChange: (next: SelectableRole) => void
  ) => (
    <div className="space-y-1.5">
      <Label>{dict.auth.accountRole}</Label>
      <div className="grid grid-cols-3 gap-2">
        {roleOptions.map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            className={`rounded-md border px-2.5 py-2 text-xs font-semibold transition-colors ${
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
    <div className="container mx-auto flex min-h-[80vh] items-center justify-center px-4 py-8 sm:py-10">
      <Card className="w-full max-w-lg shadow-card">
        <CardHeader className="relative text-center space-y-2.5 pb-4">
          <div className="flex items-center justify-end">
            <LanguageSwitcher />
          </div>
          <img
            src="/assets/aistudio/yukdeposu-png_8b5c41fe.png"
            alt="Yük Deposu — Türkiye Dijital Yük Borsası Giriş Logosu"
            width={80}
            height={80}
            decoding="async"
            className="mx-auto h-20 w-auto rounded-lg object-contain shadow-sm"
          />
          <h1 className="text-2xl font-semibold leading-none tracking-tight">
            {dict.auth.title}
          </h1>
          <CardDescription>{dict.auth.subtitle}</CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          {/* Primary Google Sign-In + Quick Demo Button */}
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
                  <Loader2 className="h-4 w-4 animate-spin" /> {dict.auth.connecting}
                </>
              ) : (
                <>
                  <ShieldCheck className="h-4 w-4" /> {dict.auth.continueWithGoogle}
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
                <FlaskConical className="h-4 w-4" /> Demo
              </Button>
            )}
          </div>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-border" />
            <span className="mx-3 shrink-0 text-xs font-medium uppercase tracking-wide text-muted-foreground">
              {dict.auth.orContinueWith}
            </span>
            <div className="flex-grow border-t border-border" />
          </div>

          <Tabs
            value={activeTab}
            onValueChange={(v) => setActiveTab(v as AuthMethodTab)}
            className="w-full"
          >
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="phone" className="gap-1.5">
                <Phone className="h-4 w-4" />
                {dict.auth.phoneTab}
              </TabsTrigger>
              <TabsTrigger value="email" className="gap-1.5">
                <Mail className="h-4 w-4" />
                {dict.auth.emailTab}
              </TabsTrigger>
            </TabsList>

            {/* 1. PHONE (COUNTRY CODE + INVISIBLE RECAPTCHA + SMS OTP) TAB */}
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
                      {dict.auth.signIn}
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
                      {dict.auth.signUp}
                    </button>
                  </div>

                  <form onSubmit={handleSendSmsCode} className="space-y-3.5">
                    {phoneMode === 'register' && (
                      <>
                        <div className="space-y-1.5">
                          <Label htmlFor="auth-phone-fullname">{dict.auth.fullName}</Label>
                          <Input
                            id="auth-phone-fullname"
                            required
                            minLength={2}
                            maxLength={100}
                            autoComplete="name"
                            value={phoneFullName}
                            onChange={(e) => setPhoneFullName(e.target.value)}
                            placeholder={dict.auth.fullNamePlaceholder}
                          />
                        </div>
                        {renderRoleSelector(phoneRole, setPhoneRole)}
                      </>
                    )}

                    <div className="space-y-1.5">
                      <Label htmlFor="auth-phone-number">{dict.auth.phoneNumber}</Label>
                      <div className="flex items-stretch gap-2">
                        <select
                          aria-label={dict.auth.countryCode}
                          value={countryCode}
                          onChange={(e) => {
                            const nextCode = e.target.value;
                            setCountryCode(nextCode);
                            setPhoneDigits((prev) => normalizeNationalDigits(prev, nextCode));
                          }}
                          className="h-10 w-[132px] shrink-0 rounded-md border border-input bg-muted/70 px-2.5 text-xs font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                        >
                          {COUNTRY_DIAL_CODES.map((c) => (
                            <option key={`${c.iso}-${c.code}`} value={c.code}>
                              {c.iso} {c.code} ({lang === 'en' ? c.labelEn : c.labelTr})
                            </option>
                          ))}
                        </select>
                        <Input
                          id="auth-phone-number"
                          type="tel"
                          inputMode="tel"
                          autoComplete="tel-national"
                          required
                          value={formatNationalPhone(phoneDigits, countryCode)}
                          onChange={(e) =>
                            setPhoneDigits(normalizeNationalDigits(e.target.value, countryCode))
                          }
                          placeholder={countryCode === '+90' ? '5XX XXX XX XX' : '555 123 4567'}
                          className="flex-1 tabular-nums"
                        />
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {countryCode === '+90' ? dict.auth.phoneHintTr : dict.auth.phoneHintIntl}
                      </p>
                    </div>

                    <div className="rounded-lg border border-border bg-muted/35 px-3 py-2 text-[11px] text-muted-foreground">
                      {dict.auth.invisibleRecaptchaNote}
                    </div>

                    <Button
                      type="submit"
                      className="w-full"
                      size="lg"
                      disabled={phoneBusy || loading || !firebaseConfigured}
                    >
                      {phoneBusy ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" /> {dict.auth.sendingSms}
                        </>
                      ) : (
                        <>
                          <Phone className="h-4 w-4" /> {dict.auth.sendSmsCode}
                        </>
                      )}
                    </Button>

                    <div className="text-center text-xs text-muted-foreground pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          setPhoneMode((m) => (m === 'login' ? 'register' : 'login'))
                        }
                        className="font-medium text-primary hover:underline"
                      >
                        {phoneMode === 'login'
                          ? dict.auth.noAccountPrompt
                          : dict.auth.haveAccountPrompt}
                      </button>
                    </div>
                  </form>
                </>
              ) : (
                <form onSubmit={handleVerifySmsCode} className="space-y-4">
                  <div className="rounded-lg border border-border bg-muted/40 p-3 text-sm">
                    <div className="font-semibold text-foreground tabular-nums">
                      {countryCode} {formatNationalPhone(phoneDigits, countryCode)}
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {dict.auth.smsCodeHint}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="auth-sms-code">{dict.auth.smsCodeLabel}</Label>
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
                        <Loader2 className="h-4 w-4 animate-spin" /> {dict.auth.verifying}
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="h-4 w-4" />{' '}
                        {phoneMode === 'register'
                          ? dict.auth.verifyAndSignUp
                          : dict.auth.verifyAndSignIn}
                      </>
                    )}
                  </Button>

                  <div className="flex items-center justify-between text-xs">
                    <button
                      type="button"
                      onClick={handleResetPhoneFlow}
                      className="font-medium text-muted-foreground hover:text-foreground hover:underline"
                    >
                      {dict.auth.changeNumber}
                    </button>
                    <button
                      type="button"
                      disabled={resendSeconds > 0}
                      onClick={handleResetPhoneFlow}
                      className="inline-flex items-center gap-1 font-medium text-primary hover:underline disabled:text-muted-foreground disabled:no-underline"
                    >
                      <RefreshCw className="h-3 w-3" />
                      {resendSeconds > 0
                        ? dict.auth.resendIn(resendSeconds)
                        : dict.auth.requestNewCode}
                    </button>
                  </div>
                </form>
              )}
            </TabsContent>

            {/* 2. EMAIL & PASSWORD TAB */}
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
                  {dict.auth.signIn}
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
                  {dict.auth.signUp}
                </button>
              </div>

              <form onSubmit={handleEmailSubmit} className="space-y-3.5">
                {emailMode === 'register' && (
                  <>
                    <div className="space-y-1.5">
                      <Label htmlFor="auth-email-fullname">{dict.auth.fullName}</Label>
                      <Input
                        id="auth-email-fullname"
                        required
                        minLength={2}
                        maxLength={100}
                        autoComplete="name"
                        value={emailFullName}
                        onChange={(e) => setEmailFullName(e.target.value)}
                        placeholder={dict.auth.fullNamePlaceholder}
                      />
                    </div>
                    {renderRoleSelector(emailRole, setEmailRole)}
                  </>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="auth-email">{dict.auth.emailLabel}</Label>
                  <Input
                    id="auth-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={emailAddress}
                    onChange={(e) => setEmailAddress(e.target.value)}
                    placeholder={dict.auth.emailPlaceholder}
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="auth-password">{dict.auth.passwordLabel}</Label>
                    {emailMode === 'login' && (
                      <button
                        type="button"
                        disabled={resetBusy}
                        onClick={handlePasswordReset}
                        className="text-xs font-medium text-primary hover:underline disabled:opacity-50"
                      >
                        {resetBusy ? dict.auth.sending : dict.auth.forgotPassword}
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
                      placeholder={dict.auth.passwordPlaceholder}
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
                      {dict.auth.confirmPasswordLabel}
                    </Label>
                    <Input
                      id="auth-password-confirm"
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder={dict.auth.confirmPasswordPlaceholder}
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
                      {emailMode === 'login' ? dict.auth.signingIn : dict.auth.creatingAccount}
                    </>
                  ) : emailMode === 'login' ? (
                    <>
                      <KeyRound className="h-4 w-4" /> {dict.auth.signInWithEmail}
                    </>
                  ) : (
                    <>
                      <UserPlus className="h-4 w-4" /> {dict.auth.signUpWithEmail}
                    </>
                  )}
                </Button>

                <div className="text-center text-xs text-muted-foreground pt-1">
                  <button
                    type="button"
                    onClick={() =>
                      setEmailMode((m) => (m === 'login' ? 'register' : 'login'))
                    }
                    className="font-medium text-primary hover:underline"
                  >
                    {emailMode === 'login'
                      ? dict.auth.noAccountPrompt
                      : dict.auth.haveAccountPrompt}
                  </button>
                </div>
              </form>
            </TabsContent>
          </Tabs>

          {/* Invisible reCAPTCHA mount point */}
          <div id="recaptcha-container" ref={recaptchaHostRef} className="sr-only" />

          <p className="text-center text-xs text-muted-foreground">
            {dict.auth.autoProfileNote}
          </p>

          <div className="border-t border-border pt-3 text-center">
            <Link
              to="/surucu-belgeleri"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
            >
              <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
              {t(
                'Sürücü & nakliyeci kaydı için istenen belgeleri incele',
                'View required documents for driver & carrier registration'
              )}
            </Link>
          </div>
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
