import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SplashScreen } from '@capacitor/splash-screen';

export function isCapacitorNative(): boolean {
  try {
    return typeof window !== 'undefined' && Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export async function initCapacitorChrome(): Promise<void> {
  if (!isCapacitorNative()) return;
  try {
    // Purge any legacy Service Worker caches inside Capacitor WebView so APK updates never serve stale bundles
    if (typeof window !== 'undefined' && 'caches' in window) {
      const keys = await window.caches.keys();
      await Promise.all(
        keys.filter((k) => k.startsWith('yatra-')).map((k) => window.caches.delete(k))
      );
    }
  } catch {}
  try {
    await StatusBar.setOverlaysWebView({ overlay: false });
    await StatusBar.setStyle({ style: Style.Light });
    await StatusBar.setBackgroundColor({ color: '#FAF5EA' });
  } catch {}
  try {
    await SplashScreen.hide();
  } catch {}
}

export function registerCapacitorBackHandler(
  canNavigateBack: () => boolean,
  onNavigateBack: () => void,
  onPromptExit: () => void
): () => void {
  if (!isCapacitorNative()) return () => {};

  let lastBackPress = 0;
  let listenerHandle: { remove: () => Promise<void> } | null = null;

  CapApp.addListener('backButton', ({ canGoBack }) => {
    if (canNavigateBack()) {
      onNavigateBack();
      return;
    }
    if (canGoBack && typeof window !== 'undefined' && window.history.length > 1) {
      window.history.back();
      return;
    }
    const now = Date.now();
    if (now - lastBackPress < 2000) {
      CapApp.exitApp();
    } else {
      lastBackPress = now;
      onPromptExit();
    }
  }).then((handle) => {
    listenerHandle = handle;
  }).catch(() => {});

  return () => {
    if (listenerHandle) {
      listenerHandle.remove().catch(() => {});
    }
  };
}

export function registerCapacitorAuthDeepLink(
  onAuthCallbackUrl: (url: string) => void
): () => void {
  if (!isCapacitorNative()) return () => {};
  let listenerHandle: { remove: () => Promise<void> } | null = null;

  CapApp.addListener('appUrlOpen', ({ url }) => {
    if (url && url.startsWith('com.nikdhara.app://auth-callback')) {
      onAuthCallbackUrl(url);
    }
  })
    .then((handle) => {
      listenerHandle = handle;
    })
    .catch(() => {});

  return () => {
    if (listenerHandle) {
      listenerHandle.remove().catch(() => {});
    }
  };
}

export function registerCapacitorDriveDeepLink(
  onDriveCallback: (result: { connected: boolean; email?: string; error?: string }) => void
): () => void {
  if (!isCapacitorNative()) return () => {};
  let listenerHandle: { remove: () => Promise<void> } | null = null;

  CapApp.addListener('appUrlOpen', ({ url }) => {
    if (!url) return;
    if (url.startsWith('com.nikdhara.app://gdrive-callback')) {
      try {
        const parsed = new URL(url);
        const connected = parsed.searchParams.get('gdrive_connected') === '1';
        const email = parsed.searchParams.get('gdrive_email') || undefined;
        const error = parsed.searchParams.get('gdrive_error') || undefined;
        onDriveCallback({ connected, email, error });
      } catch {
        onDriveCallback({ connected: false, error: 'Malformed Google Drive OAuth callback' });
      }
    }
  })
    .then((handle) => {
      listenerHandle = handle;
    })
    .catch(() => {});

  return () => {
    if (listenerHandle) {
      listenerHandle.remove().catch(() => {});
    }
  };
}
