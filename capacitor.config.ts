import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.nikdhara.app',
  appName: 'NIKDHARA',
  webDir: 'out',
  server: {
    androidScheme: 'http',
  },
  android: {
    backgroundColor: '#FAF5EA',
    allowMixedContent: true,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 0,
      launchAutoHide: true,
      backgroundColor: '#FAF5EA',
      androidScaleType: 'CENTER_CROP',
      showSpinner: false,
    },
    StatusBar: {
      style: 'LIGHT',
      backgroundColor: '#FAF5EA',
      overlaysWebView: false,
    },
  },
};

export default config;
