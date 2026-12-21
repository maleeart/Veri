import './globals.css';
import Providers from './providers';

const APP_TITLE = 'Veri — Smart Facility Inspection & PM';
const APP_DESCRIPTION =
  'ระบบบริหารจัดการงานตรวจสอบอาคาร บริภัณฑ์ไฟฟ้า แผนบำรุงรักษาเชิงป้องกัน (PM) มิเตอร์ไฟฟ้า และใบเสนอแจ้งซ่อม — กฟผ.สำนักงานไทรน้อย';

export const metadata = {
  ...(process.env.NEXTAUTH_URL?.startsWith('http')
    ? { metadataBase: new URL(process.env.NEXTAUTH_URL) }
    : {}),
  title: APP_TITLE,
  description: APP_DESCRIPTION,
  icons: { icon: '/logo.png', apple: '/logo.png' },
  openGraph: {
    title: APP_TITLE,
    description: APP_DESCRIPTION,
    siteName: 'Veri · กฟผ.สำนักงานไทรน้อย',
    locale: 'th_TH',
    type: 'website',
    images: [{ url: '/logo.png', alt: 'Veri Logo' }],
  },
  twitter: {
    card: 'summary',
    title: APP_TITLE,
    description: APP_DESCRIPTION,
    images: ['/logo.png'],
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="th">
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
        <link rel="manifest" href="/manifest.json" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <meta name="apple-mobile-web-app-title" content="Veri" />
        <meta name="theme-color" content="#0c1220" />
        <link rel="apple-touch-icon" href="/logo.png" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link href="https://fonts.googleapis.com/css2?family=Sarabun:ital,wght@0,300;0,400;0,500;0,600;0,700;0,800;1,400;1,700&family=Noto+Sans+Thai:wght@400;500;600;700&display=swap" rel="stylesheet" />
      </head>
      <body><Providers>{children}</Providers></body>
    </html>
  );
}
