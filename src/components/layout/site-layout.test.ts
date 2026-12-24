import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

import { MENU_PRONTO_ATTR } from '@/lib/navigation'
import { EMPTY_SITE_SETTINGS, type SiteSettings } from '@/lib/site-settings'

import { MainNav } from './MainNav'
import { SiteFooter } from './SiteFooter'
import { BRAND_NAME, Brand, LinkDaConta } from './SiteHeader'

vi.mock('next/navigation', () => ({ usePathname: () => '/' }))

function footer(settings: SiteSettings) {
  return renderToStaticMarkup(createElement(SiteFooter, { settings }))
}

const completo: SiteSettings = {
  logo: null,
  contato: {
    email: 'contato@example.com',
    telefone: { label: '+55 62 99999-9999', href: 'tel:+5562999999999' },
  },
  redes: [
    { label: 'Instagram', href: 'https://instagram.com/madrasta' },
    { label: 'TikTok', href: 'https://tiktok.com/@madrasta' },
  ],
  frase: 'Vai, Madrasta!',
  copyright: '© 2026 Atlética Madrasta',
}

describe('marca do header', () => {
  it('sem logo, mostra o nome em texto com link para o início', () => {
    const html = renderToStaticMarkup(createElement(Brand, { logo: null }))
    expect(html).toContain('href="/"')
    expect(html).toContain(BRAND_NAME)
    expect(html).not.toContain('<img')
  })

  it('com logo, mostra a imagem com o texto alternativo', () => {
    const html = renderToStaticMarkup(
      createElement(Brand, { logo: { url: '/api/media/file/logo.png', alt: 'Logo da Atlética Madrasta', width: 200, height: 80 } }),
    )
    expect(html).toContain('href="/"')
    expect(html).toMatch(/<img[^>]+alt="Logo da Atlética Madrasta"/)
    expect(html).toContain('src="/api/media/file/logo.png"')
    expect(html).not.toContain(`>${BRAND_NAME}<`)
  })
})

describe('footer', () => {
  it('mostra contato, redes e textos do rodapé', () => {
    const html = footer(completo)
    expect(html).toContain('href="mailto:contato@example.com"')
    expect(html).toContain('href="tel:+5562999999999"')
    expect(html).toContain('Vai, Madrasta!')
    expect(html).toContain('© 2026 Atlética Madrasta')
  })

  it('redes sociais abrem em nova aba com rel="noopener noreferrer"', () => {
    const html = footer(completo)
    const links = html.match(/<a [^>]*href="https:[^>]*>/g) ?? []
    expect(links).toHaveLength(2)
    for (const link of links) {
      expect(link).toContain('target="_blank"')
      expect(link).toContain('rel="noopener noreferrer"')
    }
  })

  it('sem dados, nenhuma seção nem copyright aparece', () => {
    const html = footer(EMPTY_SITE_SETTINGS)
    expect(html).toContain('<footer')
    expect(html).not.toContain('Contato')
    expect(html).not.toContain('Redes sociais')
    expect(html).not.toContain('<h2')
    expect(html).not.toContain('<p')
  })

  it('mostra só o que foi preenchido', () => {
    const html = footer({ ...EMPTY_SITE_SETTINGS, contato: { email: 'a@example.com', telefone: null } })
    expect(html).toContain('Contato')
    expect(html).toContain('mailto:a@example.com')
    expect(html).not.toContain('tel:')
    expect(html).not.toContain('Redes sociais')
  })

  // Issue #24: palavra enorme sem espaço não pode gerar rolagem lateral. O
  // efeito real (largura e palavras inteiras) é medido no e2e de Configurações.
  it('todo o texto do rodapé quebra palavra longa só quando ela não cabe (wrap-anywhere)', () => {
    const footerTag = footer(completo).match(/<footer [^>]*>/)?.[0] ?? ''
    expect(footerTag.match(/class="([^"]*)"/)?.[1].split(' ')).toContain('wrap-anywhere')
    // break-all quebraria também palavras curtas no fim da linha.
    expect(footerTag).not.toContain('break-all')
  })
})

describe('menu principal antes da hidratação (issue #31)', () => {
  // Os e2e esperam o atributo para saber que o menu já responde a cliques.
  // Se ele viesse no HTML do servidor, a espera não serviria para nada.
  it('o HTML do servidor não traz a marca de menu pronto', () => {
    const html = renderToStaticMarkup(createElement(MainNav))
    expect(html).toContain('aria-label="Menu principal"')
    expect(html).not.toContain(MENU_PRONTO_ATTR)
  })
})

describe('link da conta no topo (issue #63)', () => {
  it('visitante vê Entrar, com link para /entrar', () => {
    const html = renderToStaticMarkup(createElement(LinkDaConta, { logado: false }))
    expect(html).toContain('aria-label="Conta"')
    expect(html).toContain('href="/entrar"')
    expect(html).toContain('>Entrar<')
    expect(html).not.toContain('Minha conta')
  })

  it('comprador logado vê Minha conta, com link para /minha-conta', () => {
    const html = renderToStaticMarkup(createElement(LinkDaConta, { logado: true }))
    expect(html).toContain('href="/minha-conta"')
    expect(html).toContain('>Minha conta<')
    expect(html).not.toContain('>Entrar<')
  })
})
