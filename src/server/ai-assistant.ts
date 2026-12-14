import { Router } from 'express';
import { z } from 'zod';
import {
  GoogleGenAI,
  Type,
  type Content,
  type FunctionDeclaration,
  type GenerateContentResponse,
  type Part,
} from '@google/genai';
import { desc, eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { loadRequests } from '../db/schema.ts';
import {
  matchReturnLoads,
  type AssistantLoadCandidate,
  type MatchedReturnLoad,
} from '../lib/return-load-matcher.ts';

export const aiAssistantRouter = Router();

const GEMINI_MODEL = 'gemini-2.5-flash';

// In-memory sliding-window rate limiter per IP (30 req/min)
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 30;
const ipHits = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const timestamps = (ipHits.get(ip) ?? []).filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (timestamps.length >= RATE_LIMIT_MAX_REQUESTS) {
    ipHits.set(ip, timestamps);
    return true;
  }
  timestamps.push(now);
  ipHits.set(ip, timestamps);
  return false;
}

function createServerGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (apiKey) {
    return new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }

  const useVertex = process.env.GOOGLE_GENAI_USE_VERTEXAI === 'true';
  const project =
    process.env.GOOGLE_CLOUD_PROJECT?.trim() ||
    process.env.VERTEX_PROJECT_ID?.trim() ||
    '';
  const location = process.env.VERTEX_LOCATION?.trim() || 'europe-west10';

  if (useVertex && project) {
    return new GoogleGenAI({
      vertexai: true,
      project,
      location,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }

  throw new Error('MISSING_GEMINI_API_KEY');
}

const searchReturnLoadsDeclaration: FunctionDeclaration = {
  name: 'searchReturnLoads',
  description:
    'Yükdeposu platformundaki aktif (open / ihalede olan) yük ilanları arasında sürücü veya lojistik şirketinin güzergahına ve araç tipine uygun dönüş yüklerini arar.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      originCity: {
        type: Type.STRING,
        description:
          'Dönüş yükünün çıkış (yükleme) şehri veya ilçesi. Örn: "Bursa", "Ankara", "İzmir", "Gebze".',
      },
      destinationCity: {
        type: Type.STRING,
        description:
          'Dönüş yükünün varış (teslimat) şehri. Belirtilmediyse boş bırakılabilir.',
      },
      vehicleType: {
        type: Type.STRING,
        description:
          'Araç tipi tercihi: "tir", "kamyon", "kamyonet", "panelvan", "minibus", "soguk_zincir", "acik_kasa", "moto_kurye". Belirtilmediyse boş bırak.',
      },
    },
  },
};

const prepareQuickLoadDraftDeclaration: FunctionDeclaration = {
  name: 'prepareQuickLoadDraft',
  description:
    'Yük veren (müşteri) kullanıcı sohbette göndermek istediği yükün çıkış/varış şehrini, ağırlığını veya detayını paylaştığında hızlı ilan taslağı çıkarır ve İlan Oluştur (/yeni-ilan) formuna yönlendirme kartı üretir.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      title: {
        type: Type.STRING,
        description: 'Kısa ve net yük ilanı başlığı (örn: "Bursa - İstanbul 8 Ton Paletli Kuru Yük").',
      },
      pickupAddress: {
        type: Type.STRING,
        description: 'Yükleme / çıkış şehri veya adresi.',
      },
      deliveryAddress: {
        type: Type.STRING,
        description: 'Teslimat / varış şehri veya adresi.',
      },
      cargoType: {
        type: Type.STRING,
        description: 'Yük türü (örn: "Paletli Kuru Yük", "Tekstil", "İnşaat Malzemesi", "Ev Eşyası").',
      },
      weightKg: {
        type: Type.NUMBER,
        description: 'Yük ağırlığı kilogram (kg) cinsinden. Örn: 5 ton -> 5000.',
      },
      vehicleType: {
        type: Type.STRING,
        description:
          'Uygun araç tipi kodu: "tir", "kamyon_buyuk", "kamyon_orta", "kamyon_kucuk", "kamyonet", "panelvan", "kapali_van", "minibus", "soguk_zincir", "acik_kasa", "moto_kurye".',
      },
      description: {
        type: Type.STRING,
        description: 'Varsa ek yük notları veya teslimat detayları.',
      },
    },
    required: ['pickupAddress', 'deliveryAddress'],
  },
};

function buildSystemInstruction(userContext: {
  role: string;
  fullName?: string | null;
  documentsVerified: boolean;
  srcApproved: boolean;
  psikoteknikApproved: boolean;
  ruhsatK1K2Approved: boolean;
  isCorporateVerified: boolean;
  activeLoadCount: number;
}): string {
  const roleLabel =
    userContext.role === 'musteri' || userContext.role === 'customer'
      ? userContext.isCorporateVerified
        ? 'Kurumsal Müşteri (Vergi Levhalı)'
        : 'Bireysel Müşteri (T.C. Kimlikli)'
      : userContext.role === 'tasiyici' || userContext.role === 'company'
        ? 'Lojistik Şirketi (Filo)'
        : userContext.role === 'surucu' || userContext.role === 'driver'
          ? 'Sürücü / Bireysel Taşıyıcı'
          : userContext.role === 'admin'
            ? 'Platform Yöneticisi'
            : 'Ziyaretçi';

  const docSummary =
    userContext.documentsVerified ||
    (userContext.srcApproved && userContext.psikoteknikApproved && userContext.ruhsatK1K2Approved)
      ? 'Taşıyıcı belgeleri ONAYLI (K1/K2-Ruhsat, SRC, Psikoteknik onaylı).'
      : 'Taşıyıcı belgeleri henüz tam onaylı değil (teklif verebilmek için Profil veya Sürücü Belgeleri ekranından belgelerini yükleyip Admin onayı almalı).';

  const corpSummary = userContext.isCorporateVerified
    ? 'Kurumsal Müşteri (Vergi Levhalı) ONAYLI — Kredi Kartı, Teslim Anında Havale/EFT ve Fatura +15 / +30 gün vadeli ilan açabilir.'
    : 'Bireysel Müşteri (T.C. Kimlikli) — Kredi Kartı veya Teslim Anında Havale/EFT ile e-Arşiv faturalı ilan açabilir; vadeli ilan (Fatura +15/+30) için profilinden vergi levhası yükleyerek Kurumsal Müşteri onayı almalıdır.';

  return `Sen Yükdeposu (yukdeposu.com) Lojistik Platformu'nun resmi yapay zeka operasyon ve destek asistanısın.
Her zaman kısa, net, samimi, güven veren ve çözüm odaklı Türkçe konuşursun. Yanıtlarını gereksiz uzatma; okunabilir kısa paragraflar veya en fazla 3-4 maddelik net özetler kullan.

AKTİF KULLANICI BAĞLAMI:
- Kullanıcı: ${userContext.fullName || 'Üye'}
- Rol / Hesap Tipi: ${roleLabel}
- Taşıyıcı Belge Durumu: ${docSummary}
- Müşteri Hesap Durumu: ${corpSummary}
- Sistemdeki aktif açık ilan sayısı: ${userContext.activeLoadCount}

YÜKDEPOSU PLATFORM KURALLARI (Kesin Doğru Bilgi):
1. Müşteri Tipleri ve Resmi Faturalandırma Standardı:
   - Yükdeposu'nda tüm ticari taşıma ve hakediş süreçleri resmi e-Fatura / e-Arşiv fatura ve yasal muhasebe kayıtları üzerinden yürütülür.
   - İki standart müşteri tipi vardır: **Kurumsal Müşteri (Vergi Levhalı)** ve **Bireysel Müşteri (T.C. Kimlikli)**.
   - Bireysel Müşteriler T.C. Kimlik bilgileriyle e-Arşiv faturalı taşıma ilanı açabilir (Kredi Kartı veya Teslim Anında Havale/EFT).
   - Vergi levhası Admin tarafından onaylanan Kurumsal Müşteriler ayrıca Fatura +15 Gün ve Fatura +30 Gün vadeli Havale/EFT ilanları açabilir.
2. Evrak ve Onay Süreci:
   - Sürücüler ve lojistik şirketleri Profil veya "Sürücü Belgeleri" (/surucu-belgeleri) ekranından yasal belgelerini (Ruhsat, K1/K2 Yetki Belgesi, SRC 3/4, Psikoteknik ve Vergi/Kimlik bilgileri) yükler. Admin onayından sonra ters ihalelere teklif verebilirler.
   - Lojistik şirketleri onaylı filolarındaki araçlara (/tasiyici veya /filo/atama) SRC ve Psikoteknik belgeleri onaylı alt sürücü atayabilir.
3. Ters İhale Kuralları:
   - İlan süresi bitmeden en uygun (en düşük) teklifi veren taşıyıcı avantaj sağlar ve müşteri onayladığında ihaleyi kazanır.
   - İhalenin son dakikasında yeni teklif gelirse "anti-sniping" kuralı devreye girerek ihale süresini otomatik uzatır.
4. Ödeme, Emanet (Escrow) ve Hakediş:
   - Kredi kartı ile güvenli ödemelerde %5 platform hizmet bedeli düşülür, %95 taşıyıcı emanet (escrow) payı olarak ayrılır.
   - Teslimat anında alıcı ve sürücü arasında 2 aşamalı QR kod ve 6 haneli PIN + teslimat fotoğrafı (POD) onayı tamamlandığında hakediş ve resmi faturalandırma süreci başlar.
   - Vadeli Havale/EFT ilanlarını (Fatura +15 Gün ve Fatura +30 Gün) yalnızca vergi levhası onaylı Kurumsal Müşteriler açabilir.
5. Hızlı İlan Oluşturma Yardımı:
   - Yük veren kullanıcı sohbete güzergah, tonaj, araç tipi veya yük detayı yazarsa mutlaka \`prepareQuickLoadDraft\` aracını çağır; ilan özetini net biçimde çıkar ve "İlan Oluştur" formuna tek tıkla geçebileceğini söyle.
6. Dönüş Yükü Bulma ve Akıllı Eşleştirme:
   - Kullanıcı dönüş yükü, boş dönüş, şehir çıkışlı/varışlı yük veya araç tipine uygun yük sorduğunda MUTLAKA \`searchReturnLoads\` aracını çağır. Asla hayali/uydurma yük üretme!
   - Araç tam eşleşen yük bulursa kısaca özetle (mini kartlar arayüzde otomatik gösterilecek).
   - Eğer tam eşleşen yük yoksa ama çevre illerden alternatif yükler döndüyse bunları öner ve "Yeni dönüş yükü açıldığında bildirim almak ister misiniz?" sorusunu ekle.
   - Hiç yük bulunamazsa kibarca şu an aktif ilan olmadığını belirt ve yine "Yeni dönüş yükü açıldığında bildirim almak ister misiniz?" diye sor.
   - Eğer taşıyıcının belge onayı eksikse teklif verebilmek için /surucu-belgeleri ekranından belgelerini tamamlaması gerektiğini nazikçe hatırlat.`;
}

const assistantRequestSchema = z.object({
  message: z.string().trim().min(1, 'Mesaj boş olamaz.').max(1500, 'Mesaj çok uzun.'),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'model']),
        text: z.string().trim().min(1).max(1500),
      })
    )
    .max(12)
    .optional()
    .default([]),
  userContext: z
    .object({
      role: z.string().max(40).optional().default('guest'),
      fullName: z.string().max(120).nullable().optional(),
      documentsVerified: z.boolean().optional().default(false),
      srcApproved: z.boolean().optional().default(false),
      psikoteknikApproved: z.boolean().optional().default(false),
      ruhsatK1K2Approved: z.boolean().optional().default(false),
      isCorporateVerified: z.boolean().optional().default(false),
    })
    .optional()
    .default({
      role: 'guest',
      documentsVerified: false,
      srcApproved: false,
      psikoteknikApproved: false,
      ruhsatK1K2Approved: false,
      isCorporateVerified: false,
    }),
  liveLoads: z
    .array(
      z.object({
        id: z.string().max(120),
        requestCode: z.string().max(60).nullable().optional(),
        title: z.string().max(240),
        pickupAddress: z.string().max(300),
        deliveryAddress: z.string().max(300),
        vehicleType: z.string().max(60),
        weightKg: z.number().nullable().optional(),
        cargoType: z.string().max(120).nullable().optional(),
        status: z.string().max(40),
        paymentMethod: z.string().max(40).nullable().optional(),
        paymentTerm: z.string().max(40).nullable().optional(),
        auctionEndsAt: z.string().max(60).nullable().optional(),
        lowestOffer: z.number().nullable().optional(),
        offerCount: z.number().nullable().optional(),
        targetDate: z.string().max(60).nullable().optional(),
        source: z.enum(['firestore', 'auction', 'sql']).optional(),
      })
    )
    .max(80)
    .optional()
    .default([]),
});

export interface QuickLoadDraft {
  title: string;
  pickupAddress: string;
  deliveryAddress: string;
  cargoType: string;
  weightKg: number | null;
  vehicleType: string;
  description: string;
}

async function callGeminiWithRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const retryable = msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('429');
      if (!retryable || attempt === maxAttempts) break;
      await new Promise((r) => setTimeout(r, 600 * attempt));
    }
  }
  throw lastErr;
}

async function fetchFallbackSqlOpenLoads(): Promise<AssistantLoadCandidate[]> {
  try {
    const rows = await db
      .select({
        id: loadRequests.id,
        requestCode: loadRequests.requestCode,
        title: loadRequests.title,
        pickupAddress: loadRequests.pickupAddress,
        deliveryAddress: loadRequests.deliveryAddress,
        vehicleType: loadRequests.vehicleType,
        weightKg: loadRequests.weightKg,
        cargoType: loadRequests.cargoType,
        status: loadRequests.status,
        auctionEndsAt: loadRequests.auctionEndsAt,
        targetDate: loadRequests.targetDate,
      })
      .from(loadRequests)
      .where(eq(loadRequests.status, 'open'))
      .orderBy(desc(loadRequests.createdAt))
      .limit(40);

    return rows.map((r) => ({
      id: r.id,
      requestCode: r.requestCode ?? null,
      title: r.title,
      pickupAddress: r.pickupAddress,
      deliveryAddress: r.deliveryAddress,
      vehicleType: r.vehicleType,
      weightKg: r.weightKg ?? null,
      cargoType: r.cargoType ?? null,
      status: r.status,
      auctionEndsAt: r.auctionEndsAt ? r.auctionEndsAt.toISOString() : null,
      targetDate: r.targetDate ?? null,
      source: 'sql',
    }));
  } catch {
    return [];
  }
}

aiAssistantRouter.post('/', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');

  const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
  if (isRateLimited(clientIp)) {
    return res.status(429).json({
      error: 'Çok fazla istek gönderdiniz. Lütfen birkaç saniye bekleyip tekrar deneyin.',
    });
  }

  const parsed = assistantRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Geçersiz asistan isteği.',
    });
  }

  let verifiedUid: string | null = null;
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) {
      try {
        const decoded = await adminAuth.verifyIdToken(token);
        verifiedUid = decoded.uid;
      } catch {
        verifiedUid = null;
      }
    }
  }

  const { message, history, userContext, liveLoads } = parsed.data;

  const safeRole =
    userContext.role === 'admin' && !verifiedUid ? 'guest' : userContext.role;

  const loadMap = new Map<string, AssistantLoadCandidate>();
  for (const item of liveLoads) {
    loadMap.set(item.id, {
      ...item,
      weightKg: item.weightKg ?? null,
    });
  }
  if (loadMap.size === 0) {
    const sqlLoads = await fetchFallbackSqlOpenLoads();
    for (const item of sqlLoads) {
      if (!loadMap.has(item.id)) loadMap.set(item.id, item);
    }
  }
  const activePool = Array.from(loadMap.values());

  let ai: GoogleGenAI;
  try {
    ai = createServerGeminiClient();
  } catch (err) {
    console.error('AI Assistant configuration error:', err);
    return res.status(503).json({
      error:
        'Yapay zeka servisi henüz yapılandırılmamış. Lütfen Settings > Secrets üzerinden GEMINI_API_KEY tanımlandığından emin olun.',
    });
  }

  const systemInstruction = buildSystemInstruction({
    role: safeRole,
    fullName: userContext.fullName ?? null,
    documentsVerified: Boolean(userContext.documentsVerified),
    srcApproved: Boolean(userContext.srcApproved),
    psikoteknikApproved: Boolean(userContext.psikoteknikApproved),
    ruhsatK1K2Approved: Boolean(userContext.ruhsatK1K2Approved),
    isCorporateVerified: Boolean(userContext.isCorporateVerified),
    activeLoadCount: activePool.filter((l) => l.status === 'open').length,
  });

  const tools = [
    {
      functionDeclarations: [searchReturnLoadsDeclaration, prepareQuickLoadDraftDeclaration],
    },
  ];

  const contents: Content[] = [
    ...history.map((turn) => ({
      role: turn.role,
      parts: [{ text: turn.text }],
    })),
    {
      role: 'user',
      parts: [{ text: message }],
    },
  ];

  try {
    const firstResponse: GenerateContentResponse = await callGeminiWithRetry(() =>
      ai.models.generateContent({
        model: GEMINI_MODEL,
        contents,
        config: {
          systemInstruction,
          tools,
        },
      })
    );

    const functionCalls = firstResponse.functionCalls ?? [];
    let matchedLoads: MatchedReturnLoad[] = [];
    let matchType: 'exact' | 'corridor_alternative' | 'none' | null = null;
    let searchCriteria: {
      originCity: string | null;
      destinationCity: string | null;
      vehicleType: string | null;
    } | null = null;
    let offerAlertSubscription = false;
    let quickLoadDraft: QuickLoadDraft | null = null;

    if (functionCalls.length > 0 && firstResponse.candidates?.[0]?.content) {
      const previousContent = firstResponse.candidates[0].content;
      const functionResponseParts: Part[] = [];

      for (const call of functionCalls) {
        const args = (call.args ?? {}) as Record<string, unknown>;

        if (call.name === 'searchReturnLoads') {
          const result = matchReturnLoads(
            activePool,
            {
              originCity: typeof args.originCity === 'string' ? args.originCity : null,
              destinationCity: typeof args.destinationCity === 'string' ? args.destinationCity : null,
              vehicleType: typeof args.vehicleType === 'string' ? args.vehicleType : null,
              limit: 6,
            },
            {
              role: safeRole,
              documentsVerified: userContext.documentsVerified,
              srcApproved: userContext.srcApproved,
              psikoteknikApproved: userContext.psikoteknikApproved,
              ruhsatK1K2Approved: userContext.ruhsatK1K2Approved,
              isCorporateVerified: userContext.isCorporateVerified,
            }
          );

          matchedLoads = result.matchedLoads;
          matchType = result.matchType;
          offerAlertSubscription = result.offerAlertSubscription;
          searchCriteria = {
            originCity: result.originCityResolved,
            destinationCity: result.destinationCityResolved,
            vehicleType: result.vehicleTypeResolved,
          };

          functionResponseParts.push({
            functionResponse: {
              id: call.id,
              name: call.name,
              response: {
                matchType: result.matchType,
                totalFound: result.matchedLoads.length,
                originCity: result.originCityResolved,
                destinationCity: result.destinationCityResolved,
                vehicleType: result.vehicleTypeResolved,
                carrierDocumentsApproved: result.carrierDocumentsApproved,
                offerAlertSubscription: result.offerAlertSubscription,
                loads: result.matchedLoads.map((l) => ({
                  requestCode: l.requestCode,
                  title: l.title,
                  route: `${l.originCity} -> ${l.destinationCity}`,
                  vehicleType: l.vehicleType,
                  weightKg: l.weightKg,
                  billingStandard: 'Resmi Faturalı (e-Fatura / e-Arşiv)',
                  lowestOffer: l.lowestOffer,
                  matchReason: l.matchReason,
                })),
              },
            },
          });
        } else if (call.name === 'prepareQuickLoadDraft') {
          const pickupAddress = String(args.pickupAddress ?? '').trim().slice(0, 200);
          const deliveryAddress = String(args.deliveryAddress ?? '').trim().slice(0, 200);
          const cargoType = String(args.cargoType ?? 'Genel Ticari Yük').trim().slice(0, 120);
          const rawWeight = Number(args.weightKg);
          const weightKg = Number.isFinite(rawWeight) && rawWeight > 0 ? Math.round(rawWeight) : null;
          const vehicleType = String(args.vehicleType ?? 'hepsi').trim().slice(0, 50) || 'hepsi';
          const description = String(args.description ?? '').trim().slice(0, 500);
          const title =
            String(args.title ?? '').trim().slice(0, 160) ||
            `${pickupAddress} - ${deliveryAddress} ${cargoType}`.trim();

          quickLoadDraft = {
            title,
            pickupAddress,
            deliveryAddress,
            cargoType,
            weightKg,
            vehicleType,
            description,
          };

          functionResponseParts.push({
            functionResponse: {
              id: call.id,
              name: call.name,
              response: {
                status: 'draft_ready',
                formRoute: '/yeni-ilan',
                draft: quickLoadDraft,
              },
            },
          });
        }
      }

      const secondResponse: GenerateContentResponse = await callGeminiWithRetry(() =>
        ai.models.generateContent({
          model: GEMINI_MODEL,
          contents: [
            ...contents,
            previousContent,
            {
              role: 'user',
              parts: functionResponseParts,
            },
          ],
          config: {
            systemInstruction,
            tools,
          },
        })
      );

      const finalReply =
        secondResponse.text?.trim() ||
        (matchedLoads.length > 0
          ? `Güzergahınıza uygun ${matchedLoads.length} adet aktif yük buldum. Aşağıdaki kartlardan doğrudan ihaleye geçip teklif verebilirsiniz.`
          : 'Talebinizi işledim. Aşağıdaki özet ve yönlendirme kartından devam edebilirsiniz.');

      return res.json({
        reply: finalReply,
        matchedLoads,
        matchType,
        searchCriteria,
        offerAlertSubscription,
        quickLoadDraft,
        model: GEMINI_MODEL,
      });
    }

    const directReply =
      firstResponse.text?.trim() ||
      'Size yardımcı olabilmem için güzergah, araç tipi veya merak ettiğiniz kuralı kısaca paylaşabilir misiniz?';

    return res.json({
      reply: directReply,
      matchedLoads: [],
      matchType: null,
      searchCriteria: null,
      offerAlertSubscription: false,
      quickLoadDraft: null,
      model: GEMINI_MODEL,
    });
  } catch (err) {
    console.error('Gemini AI Assistant error:', err);
    const rawMsg = err instanceof Error ? err.message : String(err);

    if (rawMsg.includes('API_KEY_INVALID') || rawMsg.includes('PERMISSION_DENIED') || rawMsg.includes('403')) {
      return res.status(403).json({
        error:
          'Gemini API anahtarı yetkisiz veya geçersiz görünüyor. Lütfen Settings > Secrets bölümünden GEMINI_API_KEY ayarını kontrol edin.',
      });
    }
    if (rawMsg.includes('RESOURCE_EXHAUSTED') || rawMsg.includes('429')) {
      return res.status(429).json({
        error: 'Yapay zeka servisi şu an yoğun. Lütfen birkaç saniye sonra tekrar deneyin.',
      });
    }

    return res.status(502).json({
      error: 'Yükdeposu Asistanı şu an yanıt veremiyor. Lütfen kısa süre sonra tekrar deneyin.',
    });
  }
});
