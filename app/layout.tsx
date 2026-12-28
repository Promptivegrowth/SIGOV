import type { Metadata, Viewport } from 'next'
import { Geist, Saira, Geist_Mono } from 'next/font/google'
import { Providers } from '@/components/providers'
import { BootScreen } from '@/components/shared/boot-screen'
import './globals.css'

/**
 * Inter para toda la UI, con su eje óptico (se afina sola en los tamaños
 * grandes). Saira 700 solo para el logotipo «SIGOV».
 */
const saira = Saira({
  variable: '--font-marca',
  subsets: ['latin'],
  weight: ['700'],
  display: 'swap',
})

// Propuesta Enterprise (28/12): Geist en la UI, a juego con Geist Mono de los códigos
const geist = Geist({
  variable: '--font-cuerpo',
  subsets: ['latin'],
  display: 'swap',
})

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
  display: 'swap',
})

export const metadata: Metadata = {
  title: {
    default: 'SIGOV · Gestión Operativa Vial 4.0',
    template: '%s · SIGOV',
  },
  description:
    'Sistema Integral de Gestión Operativa Vial. Programación, ejecución en campo offline, evidencia georreferenciada, PCIs OSITRAN, SSOMA e inventario vial.',
  applicationName: 'SIGOV',
  authors: [{ name: 'Promptive', url: 'https://www.promptivedev.com' }],
  creator: 'Promptive · Luciérnaga & Asociados S.A.C.',
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'SIGOV',
  },
  formatDetection: { telephone: false },
  icons: {
    icon: [
      { url: '/favicon.png', sizes: '48x48', type: 'image/png' },
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180' }],
  },
  openGraph: {
    type: 'website',
    locale: 'es_PE',
    title: 'SIGOV · Gestión Operativa Vial 4.0',
    description: 'Sistema Integral de Gestión Operativa Vial para Grupo Servicon V&D EIRL',
    siteName: 'SIGOV',
  },
  robots: { index: false, follow: false },
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#F5F6F8' },
    { media: '(prefers-color-scheme: dark)', color: '#0C111B' },
  ],
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  viewportFit: 'cover',
}

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es-PE" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href={process.env.NEXT_PUBLIC_SUPABASE_URL} />
        <link rel="dns-prefetch" href="https://tile.openstreetmap.org" />
        <BootScreen />
        {/* Alto visible real para las alturas relativas (var(--vh)): en el WebView de la app
            las unidades vh/dvh valen 0 y los cuadros, tablas y mapas quedaban vacíos (ronda 5). */}
        <script
          dangerouslySetInnerHTML={{
            __html: "(function(){if(/SIGOV-App/.test(navigator.userAgent))document.documentElement.setAttribute('data-en-app','');function f(){var h=window.innerHeight||document.documentElement.clientHeight;if(h>0)document.documentElement.style.setProperty('--vh',h/100+'px')}f();window.addEventListener('resize',f);window.addEventListener('orientationchange',f)})()",
          }}
        />
      </head>
      <body className={`${geist.variable} ${saira.variable} ${geistMono.variable} font-sans`}>
        <Providers>{children}</Providers>
      </body>
    </html>
  )
}
