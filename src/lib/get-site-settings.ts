import config from '@payload-config'
import { getPayload } from 'payload'

import { CONFIGURACOES_SLUG } from '@/globals/ConfiguracoesDoSite'

import { type ConfiguracoesDoc, type SiteSettings, toSiteSettings } from './site-settings'

/**
 * Lê as Configurações do site no banco a cada requisição. O layout do site é
 * renderizado sob demanda (`dynamic = 'force-dynamic'`), então o que a
 * diretoria salva no /admin aparece na próxima visita, sem novo deploy.
 */
export async function getSiteSettings(): Promise<SiteSettings> {
  const payload = await getPayload({ config })
  // overrideAccess: false aplica as mesmas regras de acesso de um visitante.
  const doc = await payload.findGlobal({ slug: CONFIGURACOES_SLUG, depth: 1, overrideAccess: false })
  return toSiteSettings(doc as ConfiguracoesDoc, new Date().getFullYear())
}
