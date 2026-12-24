import type { Metadata } from 'next'
import React from 'react'

// Páginas da portaria (issue #60): fora dos buscadores. Não ficam no
// robots.txt de propósito, porque o buscador precisa abrir a página para ver
// o noindex. O site também não tem link para elas.
export const metadata: Metadata = {
  robots: { index: false, follow: false },
}

export default function PortariaLayout({ children }: { children: React.ReactNode }) {
  return children
}
