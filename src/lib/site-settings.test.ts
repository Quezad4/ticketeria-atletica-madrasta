import { describe, expect, it } from 'vitest'

import { DEFAULT_COPYRIGHT } from '../globals/ConfiguracoesDoSite'

import { EMPTY_SITE_SETTINGS, formatCopyright, toSiteSettings } from './site-settings'

describe('formatCopyright', () => {
  it('troca {ano} pelo ano informado', () => {
    expect(formatCopyright(DEFAULT_COPYRIGHT, 2027)).toBe('© 2027 Atlética Madrasta. Todos os direitos reservados.')
    expect(formatCopyright('{ano}–{ano}', 2026)).toBe('2026–2026')
    expect(formatCopyright('Sem ano', 2026)).toBe('Sem ano')
  })
})

describe('toSiteSettings', () => {
  it('sem documento, nada aparece', () => {
    expect(toSiteSettings(null, 2026)).toEqual(EMPTY_SITE_SETTINGS)
    expect(toSiteSettings({}, 2026)).toEqual(EMPTY_SITE_SETTINGS)
  })

  it('monta contato, redes e rodapé preenchidos', () => {
    const settings = toSiteSettings(
      {
        logo: { url: '/api/media/file/logo.png', alt: 'Logo da Atlética', width: 200, height: 80 },
        contato: { email: 'contato@example.com', telefone: '+55 62 99999-9999' },
        redes: {
          instagram: 'https://instagram.com/madrasta',
          facebook: '',
          youtube: 'https://youtube.com/@madrasta',
          outras: [{ nome: 'TikTok', link: 'https://tiktok.com/@madrasta' }],
        },
        rodape: { frase: 'Vai, Madrasta!', copyright: '© {ano} Madrasta' },
      },
      2026,
    )

    expect(settings).toEqual({
      logo: { url: '/api/media/file/logo.png', alt: 'Logo da Atlética', width: 200, height: 80 },
      contato: {
        email: 'contato@example.com',
        telefone: { label: '+55 62 99999-9999', href: 'tel:+5562999999999' },
      },
      redes: [
        { label: 'Instagram', href: 'https://instagram.com/madrasta' },
        { label: 'YouTube', href: 'https://youtube.com/@madrasta' },
        { label: 'TikTok', href: 'https://tiktok.com/@madrasta' },
      ],
      frase: 'Vai, Madrasta!',
      copyright: '© 2026 Madrasta',
    })
  })

  it('campos vazios ou só com espaços não aparecem', () => {
    const settings = toSiteSettings(
      {
        contato: { email: '  ', telefone: null },
        redes: { instagram: ' ', outras: [] },
        rodape: { frase: '', copyright: '   ' },
      },
      2026,
    )
    expect(settings).toEqual(EMPTY_SITE_SETTINGS)
  })

  it('descarta links inseguros e redes sem nome', () => {
    const settings = toSiteSettings(
      {
        redes: {
          instagram: 'javascript:alert(1)',
          outras: [
            { nome: 'Sem link', link: '' },
            { nome: '', link: 'https://example.com' },
            { nome: 'Data', link: 'data:text/html,oi' },
          ],
        },
      },
      2026,
    )
    expect(settings.redes).toEqual([])
  })

  it('descarta telefone inválido', () => {
    expect(toSiteSettings({ contato: { telefone: 'ligue já' } }, 2026).contato.telefone).toBeNull()
  })

  it('logo só aparece com URL e texto alternativo', () => {
    expect(toSiteSettings({ logo: 7 }, 2026).logo).toBeNull()
    expect(toSiteSettings({ logo: { url: '/x.png', alt: '' } }, 2026).logo).toBeNull()
    expect(toSiteSettings({ logo: { url: null, alt: 'Logo' } }, 2026).logo).toBeNull()
    expect(toSiteSettings({ logo: { url: '/x.png', alt: 'Logo', width: null, height: null } }, 2026).logo).toEqual({
      url: '/x.png',
      alt: 'Logo',
      width: undefined,
      height: undefined,
    })
  })
})
