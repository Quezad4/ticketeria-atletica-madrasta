import type { Metadata } from 'next'
import { Inter, Oswald } from 'next/font/google'
import React from 'react'

import { SiteFooter } from '@/components/layout/SiteFooter'
import { SiteHeader } from '@/components/layout/SiteHeader'

import './globals.css'

// Layout comum de todas as páginas públicas. O /admin fica no grupo (payload),
// com o layout próprio do Payload, e não usa este.

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' })
const oswald = Oswald({ subsets: ['latin'], variable: '--font-oswald', display: 'swap' })

export const metadata: Metadata = {
  title: 'Atlética Madrasta',
  description: 'Site da Atlética Madrasta (AAAJMR), Medicina UFG.',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${inter.variable} ${oswald.variable}`}>
      <body className="flex min-h-screen flex-col bg-branco font-sans text-preto antialiased">
        <a
          href="#conteudo"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:bg-branco focus:px-4 focus:py-2 focus:text-preto"
        >
          Pular para o conteúdo
        </a>
        <SiteHeader />
        <main id="conteudo" className="flex-1">
          {children}
        </main>
        <SiteFooter />
      </body>
    </html>
  )
}
