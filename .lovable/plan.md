## Hedef
Admin paneli, kayıtlı taşıyıcı/müşteri listeleri, fatura yönetimi (otomatik + manuel), aylık/yıllık raporlar ve tamamlanan taşımalardan %5 komisyonun admin kasaya akması.

## 1. Veritabanı (migration)

**Yeni tablolar:**
- `invoices` — id, request_id (FK load_requests), carrier_id, customer_id, amount (numeric), source ('auto'|'manual'), issued_at, notes. RLS: admin tam yetki, taşıyıcı/müşteri kendi faturalarını okur.
- `admin_ledger` — id, request_id, invoice_id (nullable), amount (numeric, %5), created_at. RLS: sadece admin okur.
- `admin_departments` enum eklemiyoruz; kayıt aşamasındaki "alt menü" için `profiles` tablosuna `department text` ('muhasebe' | 'yazilim' | 'mudur') kolonu eklenir; sadece `role='admin'` için anlamlı.

**Trigger:**
- `load_requests.status` → `completed` olduğunda: kabul edilen offer tutarı bulunur, otomatik `invoices` (source='auto') + `admin_ledger` (amount = 0.05 × tutar) satırı yazılır (idempotent: aynı request_id için tekrar yazmaz).
- Manuel `invoices` eklendiğinde komisyon yazılmaz (kullanıcı talebine göre kasa sadece "taşıma tamamlandığında" dolar).

**handle_new_user güncellemesi:** raw_user_meta_data'dan `role='admin'` ve `department` gelirse atar. (Bu güvenlik açığı değil; sadece kayıt formundan tetiklenir, gerçek yetki kontrolü `user_roles` üzerinde RLS ile yapılır.)

## 2. Kayıt formu (`/auth`)
"Kayıt Ol" altında üç rol: Müşteri / Taşıyıcı / **Admin**. Admin seçilirse departman alt menüsü açılır: **Muhasebe, Yazılım, Müdür**. Form `role` ve `department` alanlarını signUp metadata olarak gönderir.

## 3. Admin paneli rotaları (`_authenticated/admin/...`)
Layout: `admin/route.tsx` — `has_role(admin)` değilse `/panel`'e redirect. Sol sidebar: Genel Bakış · Taşıyıcılar · Müşteriler · Faturalar · Kasa.

- `/admin` — özet kartları: toplam taşıyıcı, müşteri, açık ilan, bu ay/yıl ciro, kasa bakiyesi.
- `/admin/tasiyicilar` — liste (ad, telefon, taşıma sayısı, fatura sayısı, toplam tutar). Satıra tıkla → detay.
- `/admin/tasiyicilar/$id` — taşıyıcının aylık ve yıllık fatura tablosu (yıl/ay grupları + toplam) ve fatura listesi.
- `/admin/musteriler` — liste (ad, telefon, ilan sayısı, tamamlanan taşıma sayısı, harcama toplamı).
- `/admin/musteriler/$id` — detay benzeri.
- `/admin/faturalar` — tüm faturalar, filtre (ay/yıl/taşıyıcı), manuel "Fatura Ekle" butonu (dialog → request seç + tutar + not).
- `/admin/kasa` — admin_ledger satırları, aylık/yıllık toplam, genel toplam.

## 4. Server fonksiyonları
`src/lib/admin.functions.ts` (hepsi `requireSupabaseAuth` + admin rolü kontrolü):
- `listCarriers`, `getCarrierStats(id)` — aylık/yıllık aggregate
- `listCustomers`, `getCustomerStats(id)`
- `listInvoices(filter)`, `createManualInvoice(data)`
- `listLedger(filter)`, `getLedgerTotals()`

## 5. Navigasyon
`Navbar`'a admin için "Admin" linki eklenir (sadece `role==='admin'` görür).

## Teknik notlar
- Tüm yeni public tablolara GRANT + RLS + admin politikası eklenir.
- Trigger SECURITY DEFINER, search_path=public.
- Aggregate'ler SQL tarafında (`date_trunc`) yapılır, client'ta toplama yapılmaz.
- Mevcut hidrasyon hatası kapsam dışı (auth sayfasındaki ayrı problem).