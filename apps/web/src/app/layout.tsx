import { Manrope, Noto_Sans_Malayalam } from 'next/font/google';
import './globals.css';
import { Providers } from './providers';
import { PersistentFrame } from '@/components/app-frame';

const manrope = Manrope({
  subsets: ['latin'],
  variable: '--font-manrope',
  weight: ['300', '400', '500', '600', '700', '800'],
  display: 'swap',
});

const notoMalayalam = Noto_Sans_Malayalam({
  subsets: ['malayalam'],
  variable: '--font-noto-malayalam',
  weight: ['400', '500', '600', '700', '800'],
  display: 'swap',
});

export const metadata = {
  title: 'Orvyn PMS - Property Management System',
  description: 'Manage your properties, tenants, and automated payments easily with Orvyn PMS',
  icons: {
    icon: [{ url: '/icon.svg?v=2', type: 'image/svg+xml' }],
    shortcut: '/icon.svg?v=2',
    apple: '/icon.svg?v=2',
  },
};

export default function RootLayout({
  children,
}: {
  children: any;
}) {
  return (
    <html lang="en" className={`${manrope.variable} ${notoMalayalam.variable}`}>
      <head>
        <link rel="icon" href="/icon.svg?v=2" type="image/svg+xml" sizes="any" />
        <link rel="shortcut icon" href="/icon.svg?v=2" />
        <link rel="apple-touch-icon" href="/icon.svg?v=2" />
      </head>
      <body className={`${manrope.className} font-sans min-h-screen bg-slate-50/50 text-slate-900 antialiased relative`}>
        {/* Ambient emerald glow. Plain gradients: same look as the old blurred blobs, far cheaper to paint. */}
        <div
          aria-hidden="true"
          className="fixed inset-0 pointer-events-none -z-10"
          style={{
            background:
              'radial-gradient(ellipse 520px 260px at 33% 0%, rgba(16,185,129,0.13), transparent 70%), radial-gradient(circle 340px at 100% 100%, rgba(5,150,105,0.09), transparent 70%)',
          }}
        />
        <Providers>
          <PersistentFrame>{children}</PersistentFrame>
        </Providers>
      </body>
    </html>
  );
}
