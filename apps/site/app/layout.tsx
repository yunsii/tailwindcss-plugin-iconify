import { RootProvider } from 'fumadocs-ui/provider/next'
import { Inter, Noto_Sans_SC, Roboto_Mono } from 'next/font/google'

import './iconcat-icons.css'
import './styles.css'

const inter = Inter({
  display: 'swap',
  subsets: ['latin'],
  variable: '--iconcat-font-sans',
})

const notoSansSC = Noto_Sans_SC({
  display: 'swap',
  preload: false,
  variable: '--iconcat-font-cjk',
})

const robotoMono = Roboto_Mono({
  display: 'swap',
  subsets: ['latin'],
  variable: '--iconcat-font-mono',
})

export const metadata = {
  title: 'Iconcat',
  description: 'Entry-driven icon catalog extractor.',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      className={`${inter.variable} ${notoSansSC.variable} ${robotoMono.variable}`}
      lang='en'
      suppressHydrationWarning
    >
      <head />
      <body>
        <RootProvider search={{ options: { api: '/api/search' } }}>{children}</RootProvider>
      </body>
    </html>
  )
}
