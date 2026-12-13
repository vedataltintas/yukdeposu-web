import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Bell,
  BellRing,
  Bot,
  CheckCircle2,
  Clock,
  FileCheck2,
  Loader2,
  MapPin,
  Mic,
  MicOff,
  PackagePlus,
  Send,
  ShieldCheck,
  Sparkles,
  Truck,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/hooks/useAuth';
import { vehicleLabel } from '@/lib/constants';
import { isCompanyRole, isCustomerRole, isDriverRole } from '@/lib/identifiers';
import type { MatchedReturnLoad } from '@/lib/return-load-matcher';
import {
  detectProactiveReturnLoads,
  saveReturnLoadAlert,
  sendAssistantMessage,
  type AssistantChatHistoryTurn,
  type AssistantQuickLoadDraft,
  type ProactiveReturnLoadBannerData,
} from '@/lib/ai-assistant-client';

interface ChatMessageItem {
  id: string;
  role: 'user' | 'model';
  text: string;
  createdAt: string;
  matchedLoads?: MatchedReturnLoad[];
  matchType?: 'exact' | 'corridor_alternative' | 'none' | null;
  searchCriteria?: {
    originCity: string | null;
    destinationCity: string | null;
    vehicleType: string | null;
  } | null;
  offerAlertSubscription?: boolean;
  alertSubscribed?: boolean;
  quickLoadDraft?: AssistantQuickLoadDraft | null;
  isError?: boolean;
}

interface QuickChipItem {
  id: string;
  label: string;
  prompt: string;
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: {
    results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }>;
  }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => BrowserSpeechRecognition;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function formatRemainingAuction(auctionEndsAt: string | null): string {
  if (!auctionEndsAt) return 'Aktif İhale';
  const diffMs = new Date(auctionEndsAt).getTime() - Date.now();
  if (!Number.isFinite(diffMs) || diffMs <= 0) return 'Süre Dolmak Üzere';
  const totalMins = Math.ceil(diffMs / 60_000);
  if (totalMins < 60) return `${totalMins} dk kaldı`;
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  if (hours < 24) return mins > 0 ? `${hours} sa ${mins} dk` : `${hours} saat kaldı`;
  const days = Math.floor(hours / 24);
  return `${days} gün kaldı`;
}

function isSafeInternalPath(path: string): boolean {
  return path.startsWith('/') && !path.startsWith('//') && !path.includes('://');
}

export function YukDeposuAssistantWidget() {
  const { user, dbUser, role } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [proactiveBanner, setProactiveBanner] = useState<ProactiveReturnLoadBannerData | null>(null);
  const [dismissedBannerLoadId, setDismissedBannerLoadId] = useState<string | null>(null);

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const isCarrierOrDriver = isCompanyRole(role) || isDriverRole(role);
  const isCustomer = isCustomerRole(role);

  const quickChips: QuickChipItem[] = useMemo(() => {
    if (isCarrierOrDriver) {
      return [
        {
          id: 'return-load',
          label: '🚚 Dönüş Yükü Ara',
          prompt: "Bursa'dan İstanbul'a veya aktif güzergahlardaki en güncel dönüş yüklerini gösterir misin?",
        },
        {
          id: 'docs',
          label: '📄 Hangi Belgeler Gerekli?',
          prompt: 'Resmi ve gayriresmi ilanlara teklif vermek için hangi belgeler gerekli, nereden yüklenir?',
        },
        {
          id: 'payout',
          label: '💰 Hakediş & Komisyon Nasıl İşler?',
          prompt: 'Kredi kartı komisyon oranı, emanet ödemesi ve hakediş süreci nasıl işliyor?',
        },
        {
          id: 'qr-pin',
          label: '📱 QR/PIN Teslimat Nasıl Yapılır?',
          prompt: 'Teslimatta 2 aşamalı QR kod, 6 haneli PIN ve fotoğraf (POD) onayı nasıl yapılır?',
        },
      ];
    }
    if (isCustomer) {
      return [
        {
          id: 'quick-load',
          label: '📦 Hızlı İlan Oluştur',
          prompt: "İstanbul'dan Ankara'ya 5 ton paletli kuru yük göndermek istiyorum, hızlı ilan taslağı hazırlar mısın?",
        },
        {
          id: 'official-diff',
          label: '⚖️ Resmi / Gayriresmi İlan Farkı',
          prompt: 'Resmi (faturalı) ve gayriresmi (bireysel) yük ilanları arasındaki fark nedir?',
        },
        {
          id: 'payment-terms',
          label: '💳 Ödeme & Vadeli İlan Kuralları',
          prompt: 'Kredi kartı, teslim anında havale ve Fatura +15/+30 gün vadeli ilan kuralları nelerdir?',
        },
      ];
    }
    // Guest / Admin default helpful mix
    return [
      {
        id: 'guest-return',
        label: '🚚 Dönüş Yükü Ara',
        prompt: 'Şu an aktif olan en güncel dönüş yüklerini listeler misin?',
      },
      {
        id: 'guest-diff',
        label: '⚖️ Resmi / Gayriresmi İlan Farkı',
        prompt: 'Resmi ve gayriresmi yük ilanları arasındaki farklar ve belge kuralları nelerdir?',
      },
      {
        id: 'guest-auction',
        label: '⚡ Ters İhale Nasıl Çalışır?',
        prompt: 'Yükdeposu ters ihale, anti-sniping ve QR/PIN teslimat sistemi nasıl çalışır?',
      },
    ];
  }, [isCarrierOrDriver, isCustomer]);

  // Welcome message initialized once per role change when chat has no user messages yet
  useEffect(() => {
    setMessages((prev) => {
      const hasUserMsg = prev.some((m) => m.role === 'user');
      if (hasUserMsg) return prev;
      const greeting = isCarrierOrDriver
        ? `Merhaba${dbUser?.fullName ? ` ${dbUser.fullName.split(' ')[0]}` : ''}! Ben Yükdeposu Akıllı Asistanı. Güzergahını yaz veya mikrofonla söyle, sana uygun canlı dönüş yüklerini hemen bulayım.`
        : isCustomer
          ? `Merhaba${dbUser?.fullName ? ` ${dbUser.fullName.split(' ')[0]}` : ''}! Yük göndermek istediğin güzergah ve tonajı yaz, saniyeler içinde ilan özetini hazırlayayım veya ödeme/ihale kurallarında destek olayım.`
          : 'Merhaba! Ben Yükdeposu 7/24 Akıllı Asistanı. Dönüş yükü arama, resmi/gayriresmi ilan kuralları, evrak onayı veya ödeme süreçleri hakkında her şeyi sorabilirsin.';
      return [
        {
          id: 'welcome',
          role: 'model',
          text: greeting,
          createdAt: new Date().toISOString(),
        },
      ];
    });
  }, [dbUser?.fullName, isCarrierOrDriver, isCustomer]);

  // Scroll to newest message when messages change or drawer opens
  useEffect(() => {
    if (isOpen) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen, sending]);

  // Proactive return-load check for drivers & fleet companies
  useEffect(() => {
    if (!user || !dbUser || !isCarrierOrDriver) {
      setProactiveBanner(null);
      return;
    }

    let cancelled = false;
    const runCheck = async () => {
      const found = await detectProactiveReturnLoads(dbUser);
      if (!cancelled && found) {
        setProactiveBanner(found);
      }
    };

    void runCheck();
    const interval = window.setInterval(() => {
      void runCheck();
    }, 60_000);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [user, dbUser, isCarrierOrDriver, location.pathname]);

  // Clean up speech recognition on unmount
  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore stop errors
      }
    };
  }, []);

  const handleSend = useCallback(
    async (overrideText?: string) => {
      const text = (overrideText ?? input).trim();
      if (!text || sending) return;

      const userMsg: ChatMessageItem = {
        id: `u-${Date.now()}`,
        role: 'user',
        text,
        createdAt: new Date().toISOString(),
      };

      const historyPayload: AssistantChatHistoryTurn[] = messages
        .filter((m) => m.id !== 'welcome' && !m.isError)
        .slice(-10)
        .map((m) => ({ role: m.role, text: m.text }));

      setMessages((prev) => [...prev, userMsg]);
      if (!overrideText) setInput('');
      setSending(true);

      try {
        const res = await sendAssistantMessage({
          message: text,
          history: historyPayload,
          dbUser,
          isSignedIn: Boolean(user),
        });

        const botMsg: ChatMessageItem = {
          id: `m-${Date.now()}`,
          role: 'model',
          text: res.reply,
          createdAt: new Date().toISOString(),
          matchedLoads: res.matchedLoads,
          matchType: res.matchType,
          searchCriteria: res.searchCriteria,
          offerAlertSubscription: res.offerAlertSubscription,
          quickLoadDraft: res.quickLoadDraft,
        };
        setMessages((prev) => [...prev, botMsg]);
      } catch (err) {
        const errorText =
          err instanceof Error
            ? err.message
            : 'Asistan bağlantısında beklenmeyen bir sorun oluştu.';
        setMessages((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: 'model',
            text: errorText,
            createdAt: new Date().toISOString(),
            isError: true,
          },
        ]);
      } finally {
        setSending(false);
      }
    },
    [input, sending, messages, dbUser, user]
  );

  const toggleVoiceInput = () => {
    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore
      }
      setIsListening(false);
      return;
    }

    const SpeechCtor = getSpeechRecognitionCtor();
    if (!SpeechCtor) {
      toast.error('Tarayıcınız sesli yazma (Web Speech API) özelliğini desteklemiyor.');
      return;
    }

    try {
      const recognition = new SpeechCtor();
      recognition.lang = 'tr-TR';
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.maxAlternatives = 1;

      let latestTranscript = '';

      recognition.onresult = (event) => {
        let combined = '';
        for (let i = 0; i < event.results.length; i++) {
          combined += event.results[i][0]?.transcript || '';
        }
        latestTranscript = combined.trim();
        setInput(latestTranscript);
      };

      recognition.onerror = (ev) => {
        setIsListening(false);
        if (ev.error === 'not-allowed') {
          toast.error('Mikrofon izni verilmedi. Tarayıcı ayarlarından mikrofon erişimini açabilirsiniz.');
        } else if (ev.error !== 'no-speech') {
          toast.error('Ses algılanırken bir sorun oluştu, lütfen tekrar deneyin.');
        }
      };

      recognition.onend = () => {
        setIsListening(false);
        if (latestTranscript.length >= 3) {
          toast.success('Sesiniz metne çevrildi, gönderiliyor...');
          void handleSend(latestTranscript);
        }
      };

      recognitionRef.current = recognition;
      setIsListening(true);
      recognition.start();
    } catch {
      setIsListening(false);
      toast.error('Mikrofon başlatılamadı.');
    }
  };

  const handleSubscribeReturnAlert = (
    messageId: string,
    criteria?: { originCity: string | null; destinationCity: string | null; vehicleType: string | null } | null
  ) => {
    const saved = saveReturnLoadAlert({
      originCity: criteria?.originCity ?? null,
      destinationCity: criteria?.destinationCity ?? null,
      vehicleType: criteria?.vehicleType ?? null,
    });
    setMessages((prev) =>
      prev.map((m) => (m.id === messageId ? { ...m, alertSubscribed: true } : m))
    );
    const routeLabel = [saved.originCity, saved.destinationCity].filter(Boolean).join(' → ') || 'Seçili güzergah';
    toast.success(`${routeLabel} için dönüş yükü bildirimi aktif edildi!`);
  };

  const handleOpenProactiveBanner = () => {
    if (!proactiveBanner) return;
    const banner = proactiveBanner;
    setDismissedBannerLoadId(banner.loadId);
    setIsOpen(true);

    const summaryMsg: ChatMessageItem = {
      id: `proactive-${Date.now()}`,
      role: 'model',
      text:
        banner.triggerType === 'delivered'
          ? `Teslimatınız hayırlı olsun! ${banner.city} çıkışlı ${banner.count} adet aktif dönüş yükü buldum. Boş dönmemek için aşağıdaki ilanlardan hemen teklif verebilirsiniz:`
          : `${banner.city} varış noktanıza yaklaşıyorsunuz! ${banner.city} çıkışlı ${banner.count} adet aktif dönüş yükü hazır. Aşağıdaki kartlardan inceleyip teklif verebilirsiniz:`,
      createdAt: new Date().toISOString(),
      matchedLoads: banner.matchedLoads,
      matchType: 'exact',
      searchCriteria: {
        originCity: banner.city,
        destinationCity: null,
        vehicleType: null,
      },
    };
    setMessages((prev) => [...prev, summaryMsg]);
  };

  const handleOpenLoadCard = (load: MatchedReturnLoad) => {
    const safeTarget = isSafeInternalPath(load.targetPath) ? load.targetPath : '/ihale';
    if (!user && safeTarget.startsWith('/talepler')) {
      navigate('/ihale');
    } else {
      navigate(safeTarget);
    }
    setIsOpen(false);
  };

  const handleTransferDraftToForm = (draft: AssistantQuickLoadDraft) => {
    if (!user) {
      toast.info('İlan oluşturmak için önce giriş yapmalısınız.');
      navigate('/auth');
      setIsOpen(false);
      return;
    }
    navigate('/yeni-ilan', { state: { assistantDraft: draft } });
    setIsOpen(false);
    toast.success('İlan taslağı form alanlarına aktarıldı!');
  };

  const showProactiveToast =
    !isOpen &&
    proactiveBanner !== null &&
    dismissedBannerLoadId !== proactiveBanner.loadId;

  return (
    <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] right-3 z-50 flex flex-col items-end gap-2.5 sm:right-5 md:bottom-6 md:right-6">
      {/* Proactive Return-Load Notification Banner above the bubble */}
      {showProactiveToast && proactiveBanner && (
        <div
          role="status"
          className="w-[min(20.5rem,calc(100vw-1.5rem))] rounded-2xl border border-emerald-500/35 bg-card/95 p-3.5 shadow-xl backdrop-blur-md animate-in fade-in slide-in-from-bottom-3"
        >
          <div className="flex items-start gap-2.5">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <BellRing className="h-4 w-4" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-400">
                  {proactiveBanner.triggerType === 'delivered'
                    ? 'Teslimat Tamamlandı'
                    : 'Dönüş Yükü Fırsatı'}
                </span>
                <button
                  type="button"
                  aria-label="Bildirimi kapat"
                  onClick={() => setDismissedBannerLoadId(proactiveBanner.loadId)}
                  className="rounded-md p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-foreground">
                {proactiveBanner.triggerType === 'delivered'
                  ? `Teslimat tamamlandı! ${proactiveBanner.city} çıkışlı ${proactiveBanner.count} adet aktif dönüş yükü bulundu. Görmek ister misiniz?`
                  : `${proactiveBanner.city} varışına yaklaşıyorsunuz! ${proactiveBanner.city} çıkışlı ${proactiveBanner.count} adet aktif dönüş yükü bulundu. Görmek ister misiniz?`}
              </p>
              <div className="mt-2.5 flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  className="h-7 flex-1 rounded-lg bg-emerald-600 text-xs font-semibold text-white hover:bg-emerald-700"
                  onClick={handleOpenProactiveBanner}
                >
                  <Truck className="mr-1.5 h-3.5 w-3.5" />
                  Yükleri Gör ({proactiveBanner.count})
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs text-muted-foreground"
                  onClick={() => setDismissedBannerLoadId(proactiveBanner.loadId)}
                >
                  Sonra
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Expandable Assistant Chat Window */}
      {isOpen && (
        <section
          aria-label="Yükdeposu Akıllı Asistanı"
          className="flex h-[min(37rem,calc(100dvh-7.5rem))] w-[min(24.5rem,calc(100vw-1.5rem))] flex-col overflow-hidden rounded-2xl border border-border/80 bg-card shadow-2xl ring-1 ring-black/5 animate-in fade-in zoom-in-95 duration-150"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-border/70 bg-gradient-to-r from-slate-900 via-slate-800 to-amber-950 px-4 py-3 text-white">
            <div className="flex items-center gap-2.5">
              <div className="relative flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/30">
                <Sparkles className="h-4 w-4" />
                <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-slate-900 bg-emerald-400" />
              </div>
              <div>
                <h2 className="text-sm font-bold leading-tight">Yükdeposu Asistan</h2>
                <p className="text-[11px] text-slate-300">
                  7/24 Dönüş Yükü &amp; Operasyon Desteği
                </p>
              </div>
            </div>
            <button
              type="button"
              aria-label="Asistanı kapat"
              onClick={() => setIsOpen(false)}
              className="rounded-lg p-1.5 text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Messages Area */}
          <div className="flex-1 space-y-3 overflow-y-auto bg-muted/20 px-3.5 py-3">
            {messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed whitespace-pre-wrap ${
                      isUser
                        ? 'rounded-br-sm bg-primary text-primary-foreground shadow-sm'
                        : msg.isError
                          ? 'rounded-bl-sm border border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-900/50 dark:bg-rose-950/50 dark:text-rose-200'
                          : 'rounded-bl-sm border border-border/70 bg-card text-foreground shadow-xs'
                    }`}
                  >
                    {msg.text}
                  </div>

                  {/* Mini Clickable Return-Load Cards */}
                  {!isUser && msg.matchedLoads && msg.matchedLoads.length > 0 && (
                    <div className="mt-2 w-full space-y-2">
                      <div className="flex items-center justify-between px-0.5 text-[11px] font-medium text-muted-foreground">
                        <span>
                          {msg.matchType === 'corridor_alternative'
                            ? 'Yakın Koridor / Çevre İl Önerileri'
                            : 'Güzergaha Uygun Aktif Yükler'}
                        </span>
                        <span>{msg.matchedLoads.length} ilan</span>
                      </div>

                      {msg.matchedLoads.map((load) => (
                        <div
                          key={load.id}
                          className="rounded-xl border border-border/80 bg-card p-3 shadow-xs transition-colors hover:border-primary/40"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span
                                  className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                                    load.isOfficial
                                      ? 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'
                                      : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                  }`}
                                >
                                  {load.isOfficial ? (
                                    <>
                                      <ShieldCheck className="h-3 w-3" />
                                      Resmi (Faturalı)
                                    </>
                                  ) : (
                                    <>
                                      <FileCheck2 className="h-3 w-3" />
                                      Gayriresmi
                                    </>
                                  )}
                                </span>
                                <span className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">
                                  <Clock className="h-3 w-3" />
                                  {formatRemainingAuction(load.auctionEndsAt)}
                                </span>
                              </div>

                              <p className="mt-1.5 flex items-center gap-1 text-xs font-bold text-foreground">
                                <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" />
                                <span className="truncate">
                                  {load.originCity} → {load.destinationCity}
                                </span>
                              </p>
                              <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
                                {load.title}
                              </p>
                            </div>
                          </div>

                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2">
                            <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                              <span className="font-medium text-foreground">
                                {vehicleLabel(load.vehicleType, 'tr')}
                              </span>
                              {load.weightKg ? (
                                <span>• {load.weightKg.toLocaleString('tr-TR')} kg</span>
                              ) : null}
                              {load.lowestOffer ? (
                                <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                  • En iyi: {load.lowestOffer.toLocaleString('tr-TR')} ₺
                                </span>
                              ) : null}
                            </div>

                            <Button
                              type="button"
                              size="sm"
                              className="h-7 rounded-lg px-2.5 text-[11px] font-semibold"
                              onClick={() => handleOpenLoadCard(load)}
                            >
                              İhaleye Git / Teklif Ver
                              <ArrowRight className="ml-1 h-3 w-3" />
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Return-Load Alert Subscription CTA when no exact match */}
                  {!isUser && msg.offerAlertSubscription && (
                    <div className="mt-2 w-full rounded-xl border border-amber-500/30 bg-amber-50/70 p-2.5 dark:bg-amber-950/30">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs text-amber-950 dark:text-amber-200">
                          {msg.alertSubscribed ? (
                            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                          ) : (
                            <Bell className="h-4 w-4 shrink-0 text-amber-600" />
                          )}
                          <span className="font-medium">
                            {msg.alertSubscribed
                              ? 'Dönüş yükü bildiriminiz aktif edildi.'
                              : 'Yeni dönüş yükü açıldığında bildirim almak ister misiniz?'}
                          </span>
                        </div>
                        {!msg.alertSubscribed && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 shrink-0 border-amber-500/50 bg-background px-2.5 text-[11px] font-semibold hover:bg-amber-100 dark:hover:bg-amber-900/40"
                            onClick={() =>
                              handleSubscribeReturnAlert(msg.id, msg.searchCriteria)
                            }
                          >
                            Bildirim Al
                          </Button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Customer Quick Load Draft Transfer Card */}
                  {!isUser && msg.quickLoadDraft && (
                    <div className="mt-2 w-full rounded-xl border border-primary/30 bg-primary/5 p-3">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-primary">
                        <PackagePlus className="h-4 w-4" />
                        Hızlı İlan Taslağı Hazır
                      </div>
                      <dl className="mt-1.5 space-y-1 text-[11px] text-foreground">
                        <div className="flex justify-between gap-2">
                          <dt className="text-muted-foreground">Güzergah:</dt>
                          <dd className="font-semibold text-right">
                            {msg.quickLoadDraft.pickupAddress} → {msg.quickLoadDraft.deliveryAddress}
                          </dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt className="text-muted-foreground">Yük / Araç:</dt>
                          <dd className="font-medium text-right">
                            {msg.quickLoadDraft.cargoType} •{' '}
                            {vehicleLabel(msg.quickLoadDraft.vehicleType, 'tr')}
                          </dd>
                        </div>
                        {msg.quickLoadDraft.weightKg ? (
                          <div className="flex justify-between gap-2">
                            <dt className="text-muted-foreground">Ağırlık:</dt>
                            <dd className="font-medium">
                              {msg.quickLoadDraft.weightKg.toLocaleString('tr-TR')} kg
                            </dd>
                          </div>
                        ) : null}
                      </dl>
                      <Button
                        type="button"
                        size="sm"
                        className="mt-2.5 h-8 w-full rounded-lg text-xs font-semibold"
                        onClick={() => handleTransferDraftToForm(msg.quickLoadDraft!)}
                      >
                        İlan Oluştur Formuna Aktar
                        <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}

            {sending && (
              <div className="flex items-center gap-2 rounded-2xl rounded-bl-sm border border-border/60 bg-card px-3.5 py-2.5 text-xs text-muted-foreground w-fit">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" />
                <span>Canlı ilanlar ve kurallar kontrol ediliyor...</span>
              </div>
            )}

            <div ref={scrollEndRef} />
          </div>

          {/* Role-Based Quick Chips */}
          <div className="flex gap-1.5 overflow-x-auto border-t border-border/60 bg-card/90 px-3 py-2 scrollbar-none">
            {quickChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                disabled={sending}
                onClick={() => void handleSend(chip.prompt)}
                className="shrink-0 rounded-lg border border-border/80 bg-muted/50 px-2.5 py-1 text-[11px] font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-primary/10 disabled:opacity-50"
              >
                {chip.label}
              </button>
            ))}
          </div>

          {/* Composer with Voice Speech Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSend();
            }}
            className="flex items-center gap-1.5 border-t border-border/70 bg-card px-3 py-2.5"
          >
            <Button
              type="button"
              size="icon"
              variant={isListening ? 'destructive' : 'outline'}
              onClick={toggleVoiceInput}
              disabled={sending}
              title={isListening ? 'Dinlemeyi durdur' : 'Sesli yaz (Mikrofon)'}
              aria-label={isListening ? 'Sesli yazmayı durdur' : 'Mikrofon ile konuşarak sor'}
              className={`h-9 w-9 shrink-0 rounded-xl ${
                isListening ? 'animate-pulse' : ''
              }`}
            >
              {isListening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </Button>

            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                isListening
                  ? 'Dinliyorum, güzergahınızı söyleyin...'
                  : 'Örn: Bursa İstanbul dönüş yükü var mı?'
              }
              maxLength={1000}
              disabled={sending}
              className="h-9 min-w-0 flex-1 rounded-xl border border-input bg-background px-3 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
            />

            <Button
              type="submit"
              size="icon"
              disabled={sending || !input.trim()}
              aria-label="Mesaj gönder"
              className="h-9 w-9 shrink-0 rounded-xl"
            >
              {sending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
            </Button>
          </form>
        </section>
      )}

      {/* Floating Launcher Button */}
      <button
        type="button"
        onClick={() => {
          setIsOpen((prev) => !prev);
          window.setTimeout(() => inputRef.current?.focus(), 120);
        }}
        aria-label="Yükdeposu Akıllı Asistanını aç"
        className="group relative flex items-center gap-2 rounded-2xl border border-amber-400/30 bg-gradient-to-r from-slate-900 via-slate-800 to-amber-900 px-4 py-3 text-white shadow-xl transition-all duration-200 hover:scale-[1.02] hover:shadow-2xl active:scale-95"
      >
        <span className="relative flex h-7 w-7 items-center justify-center rounded-xl bg-amber-400/20 text-amber-300">
          {isOpen ? <X className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
          {!isOpen && (
            <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-slate-900 bg-emerald-400" />
          )}
        </span>
        <span className="text-xs font-bold tracking-tight sm:text-sm">
          Yükdeposu Asistan
        </span>
        {proactiveBanner && !isOpen && (
          <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-emerald-500 px-1.5 text-[10px] font-extrabold text-white">
            {proactiveBanner.count}
          </span>
        )}
      </button>
    </div>
  );
}
