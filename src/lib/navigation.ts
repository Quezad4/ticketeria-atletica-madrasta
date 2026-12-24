// Itens do menu principal do site (issue #9). A ordem aqui é a ordem na tela.
// Páginas ainda não criadas (#11 a #16) dão 404 por enquanto.

export type NavLink = {
  label: string
  href: string
}

export type NavGroup = {
  /** Usado para montar ids únicos do botão e do submenu. */
  id: string
  label: string
  children: readonly NavLink[]
}

export type NavItem = NavLink | NavGroup

export const MAIN_NAV: readonly NavItem[] = [
  { label: 'Início', href: '/' },
  { label: 'Associação', href: '/associacao' },
  { label: 'Modalidades', href: '/modalidades' },
  {
    id: 'competicoes',
    label: 'Competições',
    children: [
      { label: 'Jim', href: '/competicoes/jim' },
      { label: 'Maior Inter', href: '/competicoes/maior-inter' },
      { label: 'Interbixos', href: '/competicoes/interbixos' },
      { label: 'Intermed', href: '/competicoes/intermed' },
      { label: 'Copinha', href: '/competicoes/copinha' },
    ],
  },
  { label: 'Diretoria', href: '/diretoria' },
  { label: 'Contato', href: '/contato' },
]

/**
 * Atributo que o menu recebe depois de hidratado, quando os botões já
 * respondem a clique, toque e teclado (issue #31).
 */
export const MENU_PRONTO_ATTR = 'data-pronto'

export function isNavGroup(item: NavItem): item is NavGroup {
  return 'children' in item
}

/** Remove a barra final ("/contato/" vira "/contato"), sem mexer na raiz. */
function normalizePath(path: string): string {
  const trimmed = path.replace(/\/+$/, '')
  return trimmed === '' ? '/' : trimmed
}

/**
 * O link aponta para a página atual (ou para uma página dentro dela)?
 * A raiz "/" só conta quando é exatamente a página atual.
 */
export function isActivePath(pathname: string, href: string): boolean {
  const current = normalizePath(pathname)
  const target = normalizePath(href)

  if (target === '/') return current === '/'
  return current === target || current.startsWith(`${target}/`)
}

/** Algum link do submenu aponta para a página atual? */
export function isGroupActive(pathname: string, group: NavGroup): boolean {
  return group.children.some((child) => isActivePath(pathname, child.href))
}
