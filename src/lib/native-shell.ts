import { Capacitor } from "@capacitor/core";
import { Camera, CameraResultType, CameraSource } from "@capacitor/camera";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Geolocation } from "@capacitor/geolocation";
import { Keyboard, KeyboardResize } from "@capacitor/keyboard";
import { LocalNotifications } from "@capacitor/local-notifications";
import { Network, type ConnectionStatus } from "@capacitor/network";
import {
  PushNotifications,
  type PushNotificationSchema,
} from "@capacitor/push-notifications";
import { Share } from "@capacitor/share";
import { SplashScreen } from "@capacitor/splash-screen";
import { StatusBar, Style } from "@capacitor/status-bar";

export interface NativeGpsPoint {
  latitude: number;
  longitude: number;
  accuracy: number | null;
  speedKmh: number | null;
  timestamp: number;
}

const LOGISTICS_CHANNEL_ID = "yuk_deposu_alerts";

/**
 * Web, iOS ve Android için tek merkezden yönetilen yerel (native) kabuk başlatıcısı.
 * StatusBar, Keyboard, SplashScreen ve Android bildirim kanalını yapılandırır.
 */
export async function initNativeShell(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;

  document.documentElement.classList.add("capacitor-native");

  try {
    await StatusBar.setOverlaysWebView({ overlay: true });
    await StatusBar.setStyle({ style: Style.Light });
    if (Capacitor.getPlatform() === "android") {
      await StatusBar.setBackgroundColor({ color: "#f4f7fb" });
    }
  } catch (error) {
    console.warn("Status bar setup skipped:", error);
  }

  try {
    await Keyboard.setResizeMode({ mode: KeyboardResize.Body });
  } catch (error) {
    console.warn("Keyboard setup skipped:", error);
  }

  if (Capacitor.getPlatform() === "android") {
    try {
      await LocalNotifications.createChannel({
        id: LOGISTICS_CHANNEL_ID,
        name: "İhale, Teklif ve Yük Bildirimleri",
        description: "Yeni yük ilanları, teklif güncellemeleri ve sevkiyat durumu bildirimleri",
        importance: 4,
        visibility: 1,
        vibration: true,
      });
    } catch (error) {
      console.warn("Android notification channel setup skipped:", error);
    }
  }

  try {
    await SplashScreen.hide();
  } catch (error) {
    console.warn("Splash screen hide skipped:", error);
  }
}

/**
 * Hassas GPS konumu alır (iOS/Android: @capacitor/geolocation, Web: navigator.geolocation).
 */
export async function getCurrentGpsPosition(): Promise<NativeGpsPoint> {
  if (Capacitor.isNativePlatform()) {
    const perm = await Geolocation.checkPermissions();
    if (perm.location !== "granted") {
      const requested = await Geolocation.requestPermissions();
      if (requested.location !== "granted" && requested.coarseLocation !== "granted") {
        throw new Error("Konum izni verilmedi. Lütfen cihaz ayarlarından GPS iznini açın.");
      }
    }
    const pos = await Geolocation.getCurrentPosition({
      enableHighAccuracy: true,
      timeout: 15000,
    });
    return {
      latitude: pos.coords.latitude,
      longitude: pos.coords.longitude,
      accuracy: pos.coords.accuracy ?? null,
      speedKmh:
        typeof pos.coords.speed === "number" && pos.coords.speed >= 0
          ? Number((pos.coords.speed * 3.6).toFixed(1))
          : null,
      timestamp: pos.timestamp,
    };
  }

  return new Promise<NativeGpsPoint>((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("Bu cihaz veya tarayıcı GPS konum servisini desteklemiyor."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy ?? null,
          speedKmh:
            typeof pos.coords.speed === "number" && pos.coords.speed >= 0
              ? Number((pos.coords.speed * 3.6).toFixed(1))
              : null,
          timestamp: pos.timestamp,
        }),
      (err) => reject(new Error(err.message || "GPS konumu alınamadı.")),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }
    );
  });
}

/**
 * Canlı sevkiyat GPS takibini başlatır ve durdurma fonksiyonu döndürür.
 */
export async function startGpsTracking(
  onPoint: (point: NativeGpsPoint) => void,
  onError?: (message: string) => void
): Promise<() => Promise<void>> {
  if (Capacitor.isNativePlatform()) {
    const perm = await Geolocation.checkPermissions();
    if (perm.location !== "granted") {
      await Geolocation.requestPermissions();
    }
    const watchId = await Geolocation.watchPosition(
      { enableHighAccuracy: true, timeout: 15000 },
      (pos, err) => {
        if (err) {
          onError?.(err.message || "GPS takibi sırasında hata oluştu.");
          return;
        }
        if (!pos) return;
        onPoint({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: pos.coords.accuracy ?? null,
          speedKmh:
            typeof pos.coords.speed === "number" && pos.coords.speed >= 0
              ? Number((pos.coords.speed * 3.6).toFixed(1))
              : null,
          timestamp: pos.timestamp,
        });
      }
    );
    return async () => {
      await Geolocation.clearWatch({ id: watchId });
    };
  }

  if (typeof navigator === "undefined" || !navigator.geolocation) {
    onError?.("Tarayıcı konum takibini desteklemiyor.");
    return async () => {};
  }

  const webWatchId = navigator.geolocation.watchPosition(
    (pos) =>
      onPoint({
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        accuracy: pos.coords.accuracy ?? null,
        speedKmh:
          typeof pos.coords.speed === "number" && pos.coords.speed >= 0
            ? Number((pos.coords.speed * 3.6).toFixed(1))
            : null,
        timestamp: pos.timestamp,
      }),
    (err) => onError?.(err.message || "Konum alınamadı."),
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }
  );

  return async () => {
    navigator.geolocation.clearWatch(webWatchId);
  };
}

/**
 * iOS ve Android cihazlarda anlık bildirim (FCM / APNs) kaydını başlatır.
 */
export async function registerNativePushNotifications(handlers: {
  onToken?: (token: string) => void;
  onNotificationReceived?: (notification: PushNotificationSchema) => void;
  onError?: (error: string) => void;
}): Promise<() => Promise<void>> {
  if (!Capacitor.isNativePlatform()) {
    return async () => {};
  }

  const permStatus = await PushNotifications.checkPermissions();
  const finalStatus =
    permStatus.receive === "prompt"
      ? await PushNotifications.requestPermissions()
      : permStatus;

  if (finalStatus.receive !== "granted") {
    handlers.onError?.("Bildirim izni verilmedi.");
    return async () => {};
  }

  const regHandle = await PushNotifications.addListener("registration", (token) => {
    handlers.onToken?.(token.value);
  });

  const errHandle = await PushNotifications.addListener("registrationError", (err) => {
    handlers.onError?.(err.error || "Bildirim kaydı başarısız oldu.");
  });

  const recvHandle = await PushNotifications.addListener(
    "pushNotificationReceived",
    (notification) => {
      handlers.onNotificationReceived?.(notification);
      void scheduleNativeLocalNotification({
        title: notification.title || "Yük Deposu Bildirimi",
        body: notification.body || "Yeni bir güncellemeniz var.",
      });
    }
  );

  await PushNotifications.register();

  return async () => {
    await regHandle.remove();
    await errHandle.remove();
    await recvHandle.remove();
  };
}

/**
 * Yerel bildirim gösterir (iOS/Android: @capacitor/local-notifications).
 */
export async function scheduleNativeLocalNotification(params: {
  title: string;
  body: string;
  id?: number;
}): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== "granted") {
      const requested = await LocalNotifications.requestPermissions();
      if (requested.display !== "granted") return;
    }
    await LocalNotifications.schedule({
      notifications: [
        {
          id: params.id ?? Math.floor(Date.now() % 2147483647),
          title: params.title,
          body: params.body,
          channelId: Capacitor.getPlatform() === "android" ? LOGISTICS_CHANNEL_ID : undefined,
        },
      ],
    });
  } catch (error) {
    console.warn("Local notification skipped:", error);
  }
}

/**
 * İrsaliye, teslimat fotoğrafı veya belge çekimi/seçimi (@capacitor/camera).
 */
export async function captureDocumentPhoto(): Promise<string | null> {
  if (!Capacitor.isNativePlatform()) return null;
  const photo = await Camera.getPhoto({
    quality: 82,
    allowEditing: false,
    resultType: CameraResultType.DataUrl,
    source: CameraSource.Prompt,
    promptLabelHeader: "Belge / Fotoğraf Kaynağı",
    promptLabelPhoto: "Galeriden Seç",
    promptLabelPicture: "Kameradan Çek",
    promptLabelCancel: "Vazgeç",
  });
  return photo.dataUrl ?? null;
}

/**
 * PDF veya belgeyi cihazın Belgeler dizinine kaydeder (@capacitor/filesystem).
 */
export async function saveDocumentToDevice(params: {
  fileName: string;
  base64Data: string;
}): Promise<string | null> {
  if (!Capacitor.isNativePlatform()) return null;
  const safeName = params.fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  const result = await Filesystem.writeFile({
    path: safeName,
    data: params.base64Data,
    directory: Directory.Documents,
    recursive: true,
  });
  return result.uri;
}

/**
 * Anlık internet bağlantı durumunu döner ve değişiklikleri dinler (@capacitor/network).
 */
export async function getNetworkStatus(): Promise<ConnectionStatus> {
  if (Capacitor.isNativePlatform()) {
    return Network.getStatus();
  }
  return {
    connected: typeof navigator !== "undefined" ? navigator.onLine : true,
    connectionType: typeof navigator !== "undefined" && navigator.onLine ? "wifi" : "none",
  };
}

export async function subscribeNetworkStatus(
  onChange: (status: ConnectionStatus) => void
): Promise<() => Promise<void>> {
  if (Capacitor.isNativePlatform()) {
    const handle = await Network.addListener("networkStatusChange", onChange);
    return async () => {
      await handle.remove();
    };
  }
  const onOnline = () => onChange({ connected: true, connectionType: "wifi" });
  const onOffline = () => onChange({ connected: false, connectionType: "none" });
  window.addEventListener("online", onOnline);
  window.addEventListener("offline", onOffline);
  return async () => {
    window.removeEventListener("online", onOnline);
    window.removeEventListener("offline", onOffline);
  };
}

/**
 * İlan veya canlı takip bağlantısını yerel paylaşım ekranıyla paylaşır (@capacitor/share).
 */
export async function shareTrackingOrLoadLink(params: {
  title: string;
  text: string;
  url: string;
}): Promise<boolean> {
  if (Capacitor.isNativePlatform()) {
    await Share.share({
      title: params.title,
      text: params.text,
      url: params.url,
      dialogTitle: "Bağlantıyı Paylaş",
    });
    return true;
  }

  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    await navigator.share(params);
    return true;
  }

  if (typeof navigator !== "undefined" && navigator.clipboard) {
    await navigator.clipboard.writeText(params.url);
    return true;
  }

  return false;
}
