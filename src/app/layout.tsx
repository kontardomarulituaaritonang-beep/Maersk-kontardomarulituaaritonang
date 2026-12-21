import './globals.css';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Maersk ICTDPS — Intelligent Container Tracking',
  description:
    'Intelligent Container Tracking & Delay Prediction System (academic Maersk prototype).',
  icons: {
    icon: '/maersk-banner.jpg',
    apple: '/maersk-banner.jpg',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-surface antialiased">
        <link rel="preconnect" href="https://unpkg.com" />
        <link
          rel="stylesheet"
          href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"
          integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY="
          crossOrigin=""
        />
        {children}
      </body>
    </html>
  );
}