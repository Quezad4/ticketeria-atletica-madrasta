import { isSafeHttpsUrl, isValidPhone, phoneHref } from './validators'

// Converte o documento das Configurações do site (como vem do Payload) no que
// o header e o footer mostram. Campos vazios ou inválidos simplesmente não
// aparecem. Funções puras, sem acesso ao banco, para os testes unitários.

export type SiteLink = { label: string; href: string }

export type SiteLogo = { url: string; alt: string; width?: number; height?: number }

export type SiteSettings = {
  logo: SiteLogo | null
  contato: { email: string | null; telefone: { label: string; href: string } | null }
  redes: SiteLink[]
  frase: string | null
  copyright: string | null
}

type MaybeString = string | null | undefined

/** Formato do global como o Payload devolve com `depth: 1`. */
export type ConfiguracoesDoc = {
  logo?: number | string | { url?: MaybeString; alt?: MaybeString; width?: number | null; height?: number | null } | null
  contato?: { email?: MaybeString; telefone?: MaybeString } | null
  redes?: {
    instagram?: MaybeString
    facebook?: MaybeString
    youtube?: MaybeString
    outras?: { nome?: MaybeString; link?: MaybeString }[] | null
  } | null
  rodape?: { frase?: MaybeString; copyright?: MaybeString } | null
}

export const EMPTY_SITE_SETTINGS: SiteSettings = {
  logo: null,
  contato: { email: null, telefone: null },
  redes: [],
  frase: null,
  copyright: null,
}

function text(value: MaybeString): string | null {
  const trimmed = typeof value === 'string' ? value.trim() : ''
  return trimmed === '' ? null : trimmed
}

/** Troca `{ano}` pelo ano informado. */
export function formatCopyright(value: string, year: number): string {
  return value.replaceAll('{ano}', String(year))
}

function toLogo(logo: ConfiguracoesDoc['logo']): SiteLogo | null {
  // Com depth 0 o Payload devolve só o id: sem URL não há o que mostrar.
  if (!logo || typeof logo !== 'object') return null
  const url = text(logo.url)
  const alt = text(logo.alt)
  if (!url || !alt) return null
  return {
    url,
    alt,
    width: logo.width ?? undefined,
    height: logo.height ?? undefined,
  }
}

function toRedes(redes: ConfiguracoesDoc['redes']): SiteLink[] {
  if (!redes) return []
  const fixas: SiteLink[] = [
    { label: 'Instagram', href: text(redes.instagram) ?? '' },
    { label: 'Facebook', href: text(redes.facebook) ?? '' },
    { label: 'YouTube', href: text(redes.youtube) ?? '' },
  ]
  const outras: SiteLink[] = (redes.outras ?? []).map((rede) => ({
    label: text(rede.nome) ?? '',
    href: text(rede.link) ?? '',
  }))
  return [...fixas, ...outras].filter((rede) => rede.label !== '' && isSafeHttpsUrl(rede.href))
}

export function toSiteSettings(doc: ConfiguracoesDoc | null | undefined, year: number): SiteSettings {
  if (!doc) return EMPTY_SITE_SETTINGS

  const email = text(doc.contato?.email)
  const telefone = text(doc.contato?.telefone)
  const copyright = text(doc.rodape?.copyright)

  return {
    logo: toLogo(doc.logo),
    contato: {
      email,
      telefone: telefone && isValidPhone(telefone) ? { label: telefone, href: phoneHref(telefone) } : null,
    },
    redes: toRedes(doc.redes),
    frase: text(doc.rodape?.frase),
    copyright: copyright ? formatCopyright(copyright, year) : null,
  }
}
