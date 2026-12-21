import { describe, expect, it } from 'vitest'

import { isActivePath, isGroupActive, isNavGroup, MAIN_NAV, type NavGroup } from './navigation'

describe('MAIN_NAV', () => {
  it('tem os itens do menu na ordem pedida', () => {
    expect(MAIN_NAV.map((item) => item.label)).toEqual([
      'Início',
      'Associação',
      'Modalidades',
      'Competições',
      'Diretoria',
      'Contato',
    ])
  })

  it('aponta cada link para a rota certa', () => {
    const links = MAIN_NAV.filter((item) => !isNavGroup(item)).map((item) => [item.label, 'href' in item && item.href])
    expect(links).toEqual([
      ['Início', '/'],
      ['Associação', '/associacao'],
      ['Modalidades', '/modalidades'],
      ['Diretoria', '/diretoria'],
      ['Contato', '/contato'],
    ])
  })

  it('tem o submenu de Competições com as cinco competições', () => {
    const competicoes = MAIN_NAV.find(isNavGroup)
    expect(competicoes?.label).toBe('Competições')
    expect(competicoes?.children).toEqual([
      { label: 'Jim', href: '/competicoes/jim' },
      { label: 'Maior Inter', href: '/competicoes/maior-inter' },
      { label: 'Interbixos', href: '/competicoes/interbixos' },
      { label: 'Intermed', href: '/competicoes/intermed' },
      { label: 'Copinha', href: '/competicoes/copinha' },
    ])
  })

  it('não tem itens de fases futuras (bazar, eventos, login, carrinho, ingressos)', () => {
    const labels = MAIN_NAV.flatMap((item) =>
      isNavGroup(item) ? [item.label, ...item.children.map((child) => child.label)] : [item.label],
    ).map((label) => label.toLowerCase())

    for (const futuro of ['bazar', 'eventos', 'login', 'entrar', 'carrinho', 'ingressos']) {
      expect(labels).not.toContain(futuro)
    }
  })

  it('usa ids únicos nos grupos', () => {
    const ids = MAIN_NAV.filter(isNavGroup).map((group) => group.id)
    expect(new Set(ids).size).toBe(ids.length)
  })
})

describe('isActivePath', () => {
  it('marca a raiz só quando a página atual é a raiz', () => {
    expect(isActivePath('/', '/')).toBe(true)
    expect(isActivePath('/contato', '/')).toBe(false)
  })

  it('marca o link da página atual', () => {
    expect(isActivePath('/contato', '/contato')).toBe(true)
    expect(isActivePath('/diretoria', '/contato')).toBe(false)
  })

  it('ignora a barra final', () => {
    expect(isActivePath('/contato/', '/contato')).toBe(true)
    expect(isActivePath('/contato', '/contato/')).toBe(true)
  })

  it('marca o link quando a página atual está dentro dele', () => {
    expect(isActivePath('/competicoes/jim', '/competicoes/jim')).toBe(true)
    expect(isActivePath('/modalidades/futsal', '/modalidades')).toBe(true)
  })

  it('não confunde rotas que só começam com o mesmo texto', () => {
    expect(isActivePath('/contatos', '/contato')).toBe(false)
    expect(isActivePath('/competicoes/intermed', '/competicoes/inter')).toBe(false)
  })
})

describe('isGroupActive', () => {
  const competicoes = MAIN_NAV.find(isNavGroup) as NavGroup

  it('marca o grupo quando a página atual é uma das competições', () => {
    expect(isGroupActive('/competicoes/copinha', competicoes)).toBe(true)
  })

  it('não marca o grupo em outras páginas', () => {
    expect(isGroupActive('/', competicoes)).toBe(false)
    expect(isGroupActive('/contato', competicoes)).toBe(false)
  })
})
