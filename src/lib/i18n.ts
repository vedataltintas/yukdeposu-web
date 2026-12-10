export type AppLanguage = 'tr' | 'en';

export interface TranslationDictionary {
  brand: {
    pageTitle: string;
    offlineBanner: string;
  };
  nav: {
    auction: string;
    panel: string;
    loads: string;
    newShipment: string;
    incomingOffers: string;
    fleet: string;
    myOffers: string;
    shareLocation: string;
    myJobs: string;
    serviceContract: string;
    profile: string;
    adminPanel: string;
    signIn: string;
    signOut: string;
    notifications: string;
    markAllRead: string;
    noNotifications: string;
    menu: string;
  };
  auth: {
    title: string;
    subtitle: string;
    continueWithGoogle: string;
    connecting: string;
    orContinueWith: string;
    phoneTab: string;
    emailTab: string;
    signIn: string;
    signUp: string;
    noAccountPrompt: string;
    haveAccountPrompt: string;
    fullName: string;
    fullNamePlaceholder: string;
    accountRole: string;
    roleCustomer: string;
    roleCarrier: string;
    roleDriverCourier: string;
    emailLabel: string;
    emailPlaceholder: string;
    passwordLabel: string;
    passwordPlaceholder: string;
    confirmPasswordLabel: string;
    confirmPasswordPlaceholder: string;
    forgotPassword: string;
    sending: string;
    signInWithEmail: string;
    signUpWithEmail: string;
    signingIn: string;
    creatingAccount: string;
    countryCode: string;
    phoneNumber: string;
    phoneHintTr: string;
    phoneHintIntl: string;
    invisibleRecaptchaNote: string;
    sendSmsCode: string;
    sendingSms: string;
    smsCodeLabel: string;
    smsCodeHint: string;
    verifyAndSignIn: string;
    verifyAndSignUp: string;
    verifying: string;
    changeNumber: string;
    requestNewCode: string;
    resendIn: (seconds: number) => string;
    autoProfileNote: string;
  };
  roles: {
    customer: string;
    carrier: string;
    driver: string;
    admin: string;
  };
}

export const TRANSLATIONS: Record<AppLanguage, TranslationDictionary> = {
  tr: {
    brand: {
      pageTitle: "Yük Deposu (yukdeposu.com) — Türkiye'nin Güvenilir Lojistik Platformu",
      offlineBanner:
        'İnternet bağlantısı kesildi. Bağlantı yeniden kurulduğunda veriler otomatik olarak güncellenecektir.',
    },
    nav: {
      auction: 'Ters İhale',
      panel: 'Panel',
      loads: 'Gönderiler / Talepler',
      newShipment: 'Yeni Gönderi',
      incomingOffers: 'Gelen Teklifler',
      fleet: 'Kurye / Filo Havuzu',
      myOffers: 'Tekliflerim',
      shareLocation: 'Konum Paylaş',
      myJobs: 'Görevlerim',
      serviceContract: 'Tarife ve Sözleşme',
      profile: 'Profil',
      adminPanel: 'Admin Onay & Yönetim',
      signIn: 'Giriş Yap',
      signOut: 'Çıkış',
      notifications: 'Bildirimler',
      markAllRead: 'Tümünü Okundu İşaretle',
      noNotifications: 'Henüz bildiriminiz yok.',
      menu: 'Menü',
    },
    auth: {
      title: 'Yük Deposu Hesabınıza Giriş Yapın',
      subtitle:
        'Google, Telefon Numarası (SMS OTP) veya E-posta & Şifre ile güvenle giriş yapın ya da yeni hesap oluşturun.',
      continueWithGoogle: 'Google Hesabı ile Başla',
      connecting: 'Bağlanıyor...',
      orContinueWith: 'veya diğer yöntemlerle devam et',
      phoneTab: 'Telefon (SMS)',
      emailTab: 'E-posta & Şifre',
      signIn: 'Giriş Yap',
      signUp: 'Kayıt Ol',
      noAccountPrompt: 'Hesabın yok mu? Kayıt Ol',
      haveAccountPrompt: 'Zaten hesabın var mı? Giriş Yap',
      fullName: 'Ad Soyad',
      fullNamePlaceholder: 'Adınız Soyadınız',
      accountRole: 'Hesap Türü',
      roleCustomer: 'Müşteri',
      roleCarrier: 'Taşıyıcı Firma',
      roleDriverCourier: 'Kurye / Sürücü',
      emailLabel: 'E-posta Adresi',
      emailPlaceholder: 'ornek@firma.com',
      passwordLabel: 'Şifre',
      passwordPlaceholder: 'En az 6 karakter',
      confirmPasswordLabel: 'Şifre (Tekrar)',
      confirmPasswordPlaceholder: 'Şifrenizi tekrar girin',
      forgotPassword: 'Şifremi Unuttum',
      sending: 'Gönderiliyor...',
      signInWithEmail: 'E-posta ile Giriş Yap',
      signUpWithEmail: 'E-posta ile Kayıt Ol',
      signingIn: 'Giriş Yapılıyor...',
      creatingAccount: 'Hesap Oluşturuluyor...',
      countryCode: 'Ülke Kodu',
      phoneNumber: 'Telefon Numarası',
      phoneHintTr: 'Başında 0 olmadan 10 haneli cep telefonu numaranızı girin (ör. 5XX XXX XX XX).',
      phoneHintIntl: 'Ülke kodunu seçtikten sonra başında 0 olmadan telefon numaranızı girin.',
      invisibleRecaptchaNote:
        'SMS doğrulaması görünmez Google reCAPTCHA güvenlik koruması ile otomatik doğrulanır.',
      sendSmsCode: 'SMS Doğrulama Kodu Gönder',
      sendingSms: 'SMS Gönderiliyor...',
      smsCodeLabel: '6 Haneli SMS Doğrulama Kodu',
      smsCodeHint: 'Telefonunuza gönderilen 6 haneli tek kullanımlık doğrulama kodunu aşağıya girin.',
      verifyAndSignIn: 'Doğrula ve Giriş Yap',
      verifyAndSignUp: 'Doğrula ve Kayıt Ol',
      verifying: 'Doğrulanıyor...',
      changeNumber: 'Numarayı Değiştir',
      requestNewCode: 'Yeni Kod İste',
      resendIn: (seconds) => `Tekrar gönder (${seconds}s)`,
      autoProfileNote:
        'İlk girişinizde profiliniz otomatik olarak oluşturulur; panel üzerinden bilgilerinizi ve rolünüzü güncelleyebilirsiniz.',
    },
    roles: {
      customer: 'Müşteri',
      carrier: 'Taşıyıcı',
      driver: 'Kurye / Sürücü',
      admin: 'Yönetici',
    },
  },
  en: {
    brand: {
      pageTitle: "Yük Deposu (yukdeposu.com) — Turkey's Trusted Logistics Platform",
      offlineBanner:
        'Internet connection lost. Your data will automatically refresh once the connection is restored.',
    },
    nav: {
      auction: 'Reverse Auction',
      panel: 'Dashboard',
      loads: 'Shipments / Loads',
      newShipment: 'New Shipment',
      incomingOffers: 'Incoming Offers',
      fleet: 'Courier / Fleet Pool',
      myOffers: 'My Offers',
      shareLocation: 'Share Location',
      myJobs: 'My Jobs',
      serviceContract: 'Rates & Contract',
      profile: 'Profile',
      adminPanel: 'Admin Approval',
      signIn: 'Sign In',
      signOut: 'Sign Out',
      notifications: 'Notifications',
      markAllRead: 'Mark All Read',
      noNotifications: 'No notifications yet.',
      menu: 'Menu',
    },
    auth: {
      title: 'Access Your Yük Deposu Account',
      subtitle:
        'Sign in or create an account securely with Google, Phone Number (SMS OTP), or Email & Password.',
      continueWithGoogle: 'Continue with Google',
      connecting: 'Connecting...',
      orContinueWith: 'or continue with',
      phoneTab: 'Phone (SMS)',
      emailTab: 'Email & Password',
      signIn: 'Sign In',
      signUp: 'Sign Up',
      noAccountPrompt: "Don't have an account? Sign Up",
      haveAccountPrompt: 'Already have an account? Sign In',
      fullName: 'Full Name',
      fullNamePlaceholder: 'Your Full Name',
      accountRole: 'Account Role',
      roleCustomer: 'Customer',
      roleCarrier: 'Carrier Company',
      roleDriverCourier: 'Courier / Driver',
      emailLabel: 'Email Address',
      emailPlaceholder: 'name@company.com',
      passwordLabel: 'Password',
      passwordPlaceholder: 'At least 6 characters',
      confirmPasswordLabel: 'Confirm Password',
      confirmPasswordPlaceholder: 'Re-enter your password',
      forgotPassword: 'Forgot Password?',
      sending: 'Sending...',
      signInWithEmail: 'Sign In with Email',
      signUpWithEmail: 'Sign Up with Email',
      signingIn: 'Signing In...',
      creatingAccount: 'Creating Account...',
      countryCode: 'Country Code',
      phoneNumber: 'Phone Number',
      phoneHintTr: 'Enter your 10-digit mobile number without a leading 0 (e.g. 5XX XXX XX XX).',
      phoneHintIntl: 'Select your country code and enter your mobile number without a leading 0.',
      invisibleRecaptchaNote:
        'SMS verification is automatically protected by invisible Google reCAPTCHA.',
      sendSmsCode: 'Send SMS Verification Code',
      sendingSms: 'Sending SMS...',
      smsCodeLabel: '6-Digit SMS Verification Code',
      smsCodeHint: 'Enter the 6-digit one-time verification code sent to your phone below.',
      verifyAndSignIn: 'Verify & Sign In',
      verifyAndSignUp: 'Verify & Sign Up',
      verifying: 'Verifying...',
      changeNumber: 'Change Number',
      requestNewCode: 'Request New Code',
      resendIn: (seconds) => `Resend (${seconds}s)`,
      autoProfileNote:
        'Your profile is created automatically on first sign-in; you can update your details and role anytime in your dashboard.',
    },
    roles: {
      customer: 'Customer',
      carrier: 'Carrier',
      driver: 'Courier / Driver',
      admin: 'Admin',
    },
  },
};

export function mapFirebaseAuthErrorMessage(err: unknown, lang: AppLanguage): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';
  const en = lang === 'en';

  switch (code) {
    case 'auth/wrong-password':
      return en
        ? 'Incorrect password. Please check your password or use "Forgot Password".'
        : 'Girilen şifre hatalı. Lütfen şifrenizi kontrol edin veya "Şifremi Unuttum" seçeneğini kullanın.';
    case 'auth/user-not-found':
      return en
        ? 'No account was found with this email address. Please sign up first.'
        : 'Bu e-posta adresine kayıtlı bir hesap bulunamadı. Lütfen önce kayıt olun.';
    case 'auth/invalid-credential':
      return en
        ? 'Invalid email or password. Please verify your login details and try again.'
        : 'E-posta veya şifre hatalı. Lütfen giriş bilgilerinizi kontrol edip tekrar deneyin.';
    case 'auth/email-already-in-use':
      return en
        ? 'An account with this email address already exists. Please sign in instead.'
        : 'Bu e-posta adresiyle kayıtlı bir hesap zaten var. Lütfen giriş yapın.';
    case 'auth/invalid-email':
      return en
        ? 'Please enter a valid email address.'
        : 'Lütfen geçerli bir e-posta adresi girin.';
    case 'auth/weak-password':
      return en
        ? 'Password is too weak. Please enter at least 6 characters.'
        : 'Şifre çok zayıf. Lütfen en az 6 karakter uzunluğunda bir şifre girin.';
    case 'auth/invalid-phone-number':
      return en
        ? 'Invalid phone number format. Please check the country code and digits.'
        : 'Geçersiz telefon numarası formatı. Lütfen ülke kodunu ve rakamları kontrol edin.';
    case 'auth/missing-phone-number':
      return en
        ? 'Please enter your phone number to receive an SMS verification code.'
        : 'SMS doğrulama kodu alabilmek için telefon numaranızı girin.';
    case 'auth/invalid-verification-code':
      return en
        ? 'The 6-digit SMS verification code is invalid. Please check and try again.'
        : 'Girilen 6 haneli SMS doğrulama kodu geçersiz. Lütfen kontrol edip tekrar deneyin.';
    case 'auth/code-expired':
      return en
        ? 'The SMS verification code has expired. Please request a new code.'
        : 'SMS doğrulama kodunun süresi doldu. Lütfen yeni bir kod isteyin.';
    case 'auth/too-many-requests':
      return en
        ? 'Too many attempts detected. Please wait a few minutes and try again.'
        : 'Çok fazla başarısız deneme yapıldı. Güvenlik nedeniyle birkaç dakika bekleyip tekrar deneyin.';
    case 'auth/quota-exceeded':
      return en
        ? 'SMS quota temporarily exceeded. Please try again later or sign in with Google/Email.'
        : 'SMS gönderim kotası geçici olarak doldu. Lütfen daha sonra tekrar deneyin veya Google/E-posta ile giriş yapın.';
    case 'auth/captcha-check-failed':
      return en
        ? 'Security verification (reCAPTCHA) failed. Please try again.'
        : 'Güvenlik doğrulaması (reCAPTCHA) başarısız oldu. Lütfen tekrar deneyin.';
    case 'auth/user-disabled':
      return en
        ? 'This account has been disabled. Please contact support.'
        : 'Bu kullanıcı hesabı devre dışı bırakılmış. Lütfen destek ekibiyle iletişime geçin.';
    case 'auth/network-request-failed':
      return en
        ? 'Network connection error. Please check your internet and try again.'
        : 'Ağ bağlantı hatası oluştu. Lütfen internet bağlantınızı kontrol edip tekrar deneyin.';
    case 'auth/operation-not-allowed':
      return en
        ? 'This sign-in method is not enabled yet in Firebase Console (Authentication → Sign-in method).'
        : 'Bu giriş yöntemi henüz Firebase Console (Authentication → Sign-in method) üzerinden etkinleştirilmemiş.';
    case 'auth/unauthorized-domain':
      return en
        ? 'This domain is not listed in Firebase Authorized Domains.'
        : 'Bu alan adı Firebase Yetkili Alan Adları (Authorized Domains) listesinde yer almıyor.';
    case 'auth/popup-closed-by-user':
      return en
        ? 'Google sign-in popup was closed before completion.'
        : 'Google giriş penceresi tamamlanmadan kapatıldı.';
    case 'auth/popup-blocked':
      return en
        ? 'Sign-in popup was blocked by your browser. Please allow popups and try again.'
        : 'Giriş penceresi tarayıcı tarafından engellendi. Lütfen açılır pencerelere izin verip tekrar deneyin.';
    default:
      if (err instanceof Error && err.message) return err.message;
      return en
        ? 'Authentication failed. Please try again.'
        : 'Kimlik doğrulama başarısız oldu. Lütfen tekrar deneyin.';
  }
}
