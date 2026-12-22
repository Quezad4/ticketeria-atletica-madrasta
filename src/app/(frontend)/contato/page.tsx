import type { Metadata } from 'next'

import { ContatoContent } from '@/components/paginas/Paginas'
import { getPagina } from '@/lib/get-paginas'
import { getSiteSettings } from '@/lib/get-site-settings'
import { CONTATO_SLUG } from '@/lib/paginas'

// Contato (issue #15): e-mail, WhatsApp/telefone e redes das Configurações do
// site e, se existir, o texto da Página de slug "contato". Sem formulário
// (decisão do Mateus). Lê o banco a cada acesso.
export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Contato | Atlética Madrasta',
}

export default async function ContatoPage() {
  const [settings, pagina] = await Promise.all([getSiteSettings(), getPagina(CONTATO_SLUG)])
  return <ContatoContent settings={settings} pagina={pagina} />
}
