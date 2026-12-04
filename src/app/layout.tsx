import type { Metadata, Viewport } from 'next';
import Script from 'next/script';
import './globals.css';

export const metadata: Metadata = {
  title: 'NIKDHARA — The Journey Through Every Landscape of Bharat',
  description: 'NIKDHARA — The Journey Through Every Landscape of Bharat. Personal travel, pilgrimage, itinerary, budget, tickets, and memory manager.',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'NIKDHARA',
  },
  icons: {
    icon: '/icons/icon-192.svg',
    apple: '/icons/icon-512.svg',
  },
};

export const viewport: Viewport = {
  themeColor: '#174b3e',
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <link rel="manifest" href="/manifest.webmanifest" />
      </head>
      <body className="min-h-screen bg-[#f6f7f3] text-[#192722] antialiased selection:bg-[#206352] selection:text-white">
        {children}
        <Script
          id="sw-registration"
          strategy="afterInteractive"
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                var isCapacitorNative = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
                if (isCapacitorNative) {
                  // Never run SW cache inside Capacitor APK so APK updates always load fresh bundled code
                  if ('serviceWorker' in navigator) {
                    navigator.serviceWorker.getRegistrations().then(function(regs) {
                      regs.forEach(function(reg) { reg.unregister(); });
                    }).catch(function() {});
                  }
                  return;
                }
                if ('serviceWorker' in navigator && window.location.protocol.startsWith('http')) {
                  function registerSW() {
                    navigator.serviceWorker.register('/sw.js').then(function(reg) {
                      reg.update();
                    }).catch(function(err) {
                      console.log('SW registration note:', err.message);
                    });
                  }
                  if (document.readyState === 'complete') {
                    registerSW();
                  } else {
                    window.addEventListener('load', registerSW);
                  }
                }
              })();
            `,
          }}
        />
      </body>
    </html>
  );
}
