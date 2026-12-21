import { describe, expect, it } from 'vitest'

import { mensagemLogoEmUso, type PatrocinadorDoc, toPatrocinadores } from './patrocinadores'
import { isSafeHttpUrl, validateOptionalHttpUrl } from './validators'

// Nomes fictícios: os patrocinadores reais são cadastrados pelo /admin.
const logo = (n: number) => ({ url: `/api/media/file/logo-${n}.png`, width: 300, height: 100 })

describe('link do patrocinador', () => {
  it('aceita http:// e https:// completos', () => {
    expect(isSafeHttpUrl('https://exemplo.com.br')).toBe(true)
    expect(isSafeHttpUrl('http://exemplo.com.br/loja?x=1')).toBe(true)
    expect(isSafeHttpUrl('  https://exemplo.com  ')).toBe(true)
    expect(isSafeHttpUrl('HTTPS://EXEMPLO.COM')).toBe(true)
  })

  it('recusa javascript:, data:, outros esquemas, caminhos e textos soltos', () => {
    for (const value of [
      'javascript:alert(1)',
      ' JavaScript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'ftp://exemplo.com',
      'mailto:contato@exemplo.com',
      '//exemplo.com',
      '/patrocinadores',
      'exemplo.com',
      'https://',
      'http:/exemplo.com/',
      '',
      '   ',
      null,
      undefined,
      42,
    ]) {
      expect(isSafeHttpUrl(value), String(value)).toBe(false)
    }
  })

  it('validate: vazio é permitido; link inválido recebe mensagem clara', () => {
    expect(validateOptionalHttpUrl('')).toBe(true)
    expect(validateOptionalHttpUrl(null)).toBe(true)
    expect(validateOptionalHttpUrl(undefined)).toBe(true)
    expect(validateOptionalHttpUrl('http://exemplo.com')).toBe(true)
    expect(validateOptionalHttpUrl('https://exemplo.com')).toBe(true)
    expect(validateOptionalHttpUrl('javascript:alert(1)')).toBe(
      'Informe um link completo começando com http:// ou https://',
    )
    expect(validateOptionalHttpUrl('exemplo.com')).toBe('Informe um link completo começando com http:// ou https://')
  })
})

describe('faixa de patrocinadores', () => {
  it('mostra só os ativos', () => {
    const docs: PatrocinadorDoc[] = [
      { id: 1, nome: 'Ativo', ativo: true, logo: logo(1) },
      { id: 2, nome: 'Inativo', ativo: false, logo: logo(2) },
      { id: 3, nome: 'Sem marcação', ativo: null, logo: logo(3) },
      { id: 4, nome: 'Sem campo', logo: logo(4) },
    ]
    expect(toPatrocinadores(docs).map((p) => p.nome)).toEqual(['Ativo'])
  })

  it('ordena pelo campo ordem; sem ordem vai para o fim; empate por nome', () => {
    const docs: PatrocinadorDoc[] = [
      { id: 1, nome: 'Zeta', ativo: true, ordem: 2, logo: logo(1) },
      { id: 2, nome: 'Sem ordem B', ativo: true, logo: logo(2) },
      { id: 3, nome: 'Beta', ativo: true, ordem: 1, logo: logo(3) },
      { id: 4, nome: 'Sem ordem A', ativo: true, ordem: null, logo: logo(4) },
      { id: 5, nome: 'Alfa', ativo: true, ordem: 2, logo: logo(5) },
      { id: 6, nome: 'Zero', ativo: true, ordem: 0, logo: logo(6) },
    ]
    expect(toPatrocinadores(docs).map((p) => p.nome)).toEqual([
      'Zero',
      'Beta',
      'Alfa',
      'Zeta',
      'Sem ordem A',
      'Sem ordem B',
    ])
  })

  it('ignora quem não tem nome ou logo carregado', () => {
    const docs: PatrocinadorDoc[] = [
      { id: 1, nome: '   ', ativo: true, logo: logo(1) },
      { id: 2, nome: 'Só o id do logo', ativo: true, logo: 7 },
      { id: 3, nome: 'Logo apagado', ativo: true, logo: null },
      { id: 4, nome: 'Logo sem arquivo', ativo: true, logo: { url: '  ' } },
      { id: 5, nome: '  Válido  ', ativo: true, logo: logo(5) },
    ]
    expect(toPatrocinadores(docs)).toEqual([
      { id: 5, nome: 'Válido', logo: logo(5), link: null },
    ])
  })

  it('mantém link http(s) e descarta qualquer outro, deixando o logo sem link', () => {
    const docs: PatrocinadorDoc[] = [
      { id: 1, nome: 'A', ativo: true, ordem: 1, link: ' https://a.example.com ', logo: logo(1) },
      { id: 2, nome: 'B', ativo: true, ordem: 2, link: 'http://b.example.com', logo: logo(2) },
      { id: 3, nome: 'C', ativo: true, ordem: 3, link: 'javascript:alert(1)', logo: logo(3) },
      { id: 4, nome: 'D', ativo: true, ordem: 4, link: '', logo: logo(4) },
    ]
    expect(toPatrocinadores(docs).map((p) => p.link)).toEqual([
      'https://a.example.com',
      'http://b.example.com',
      null,
      null,
    ])
  })

  it('logo sem dimensões gravadas fica com null (o componente usa a proporção padrão)', () => {
    const [p] = toPatrocinadores([{ id: 1, nome: 'A', ativo: true, logo: { url: '/x.png' } }])
    expect(p?.logo).toEqual({ url: '/x.png', width: null, height: null })
  })

  it('lista vazia quando não há nenhum ativo', () => {
    expect(toPatrocinadores([])).toEqual([])
    expect(toPatrocinadores([{ id: 1, nome: 'A', ativo: false, logo: logo(1) }])).toEqual([])
  })
})

describe('mensagem de logo em uso', () => {
  it('um patrocinador: diz o nome e o que fazer', () => {
    expect(mensagemLogoEmUso(['Padaria Exemplo'])).toBe(
      'Esta imagem é o logo do patrocinador "Padaria Exemplo". Troque o logo ou exclua o patrocinador antes de apagar a imagem.',
    )
  })

  it('vários patrocinadores: lista os nomes no plural', () => {
    expect(mensagemLogoEmUso(['Loja A', ' Loja B '])).toBe(
      'Esta imagem é o logo dos patrocinadores "Loja A" e "Loja B". Troque os logos ou exclua os patrocinadores antes de apagar a imagem.',
    )
    expect(mensagemLogoEmUso(['A', 'B', 'C'])).toContain('"A", "B" e "C".')
  })

  it('muitos patrocinadores: cita três e resume o resto', () => {
    expect(mensagemLogoEmUso(['A', 'B', 'C', 'D', 'E'])).toContain('patrocinadores "A", "B", "C" e mais 2.')
  })

  it('sem nome legível, a mensagem continua clara', () => {
    expect(mensagemLogoEmUso([null])).toBe(
      'Esta imagem é o logo do patrocinador. Troque o logo ou exclua o patrocinador antes de apagar a imagem.',
    )
    expect(mensagemLogoEmUso(['', '  '])).toBe(
      'Esta imagem é o logo dos patrocinadores. Troque os logos ou exclua os patrocinadores antes de apagar a imagem.',
    )
    expect(mensagemLogoEmUso(['Loja A', null])).toContain('"Loja A" e mais 1.')
  })
})
