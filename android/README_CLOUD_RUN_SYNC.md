# Android ↔ Cloud Run Backend Bağlantı Rehberi

Bu klasördeki `WebApiModels.kt`, `WebApiService.kt`, `WebApiClient.kt` ve `CloudRunRepository.kt` dosyalarını Android projenizdeki `app/src/main/java/com/example/data/` dizinine kopyalayın.

## 1. Gradle Bağımlılıkları (`app/build.gradle.kts`)
```kotlin
implementation("com.squareup.retrofit2:retrofit:2.11.0")
implementation("com.squareup.retrofit2:converter-gson:2.11.0")
implementation("com.squareup.okhttp3:okhttp:4.12.0")
implementation("org.jetbrains.kotlinx:kotlinx-coroutines-play-services:1.8.1")
```

## 2. Aynı Firebase Projesini (`substantial-entry-x4cnq`) Bağlayın
1. Firebase Console'da **`substantial-entry-x4cnq`** projesini açın.
2. Android uygulamanızı (`applicationId` + **SHA-1 / SHA-256**) ekleyin.
3. Yeni `google-services.json` dosyasını `app/google-services.json` içine koyun.
4. Google Sign-In `serverClientId` (Web Client ID) olarak aşağıdaki kimliği kullanın:
   `618669252148-n56nf9curdkfpqst2npvvcplggbgl1ob.apps.googleusercontent.com`

## 3. Cloud Run URL Ayarı
`WebApiClient.DEFAULT_BASE_URL` varsayılan olarak:
`https://ais-pre-j6tjm6gg6rdcvjwxe2tgze-242339952241.europe-west3.run.app/api/`

Eğer uygulamayı kendi Cloud Run servisinize veya özel alan adınıza yayınladıysanız `WebApiClient.create("https://<sizin-servis-adiniz>.run.app/api/")` şeklinde güncelleyin ve Cloud Run servisinde dış HTTP erişiminin açık olduğundan emin olun (yetkilendirme `FirebaseBearerAuthInterceptor` üzerinden `Authorization: Bearer <token>` ile backend'de yapılır).
