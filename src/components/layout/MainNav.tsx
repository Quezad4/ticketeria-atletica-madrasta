'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { type FocusEvent, useEffect, useRef, useState } from 'react'

import { isActivePath, isGroupActive, isNavGroup, MAIN_NAV, MENU_PRONTO_ATTR, type NavLink } from '@/lib/navigation'

const MENU_ID = 'menu-principal'

const groupButtonId = (groupId: string) => `grupo-${groupId}`
const groupMenuId = (groupId: string) => `submenu-${groupId}`

/**
 * Menu principal. No computador fica em linha; até 768 px vira um botão
 * "hambúrguer". Competições abre um submenu por clique, toque ou teclado
 * (Enter/Espaço); Esc fecha e devolve o foco ao botão que abriu.
 */
export function MainNav() {
  const pathname = usePathname()
  const [menuOpen, setMenuOpen] = useState(false)
  const [openGroupId, setOpenGroupId] = useState<string | null>(null)
  const navRef = useRef<HTMLElement>(null)
  const toggleRef = useRef<HTMLButtonElement>(null)
  // A última interação com o menu foi pelo teclado? Só nesse caso perder o
  // foco fecha o submenu (ver onGroupBlur).
  const usingKeyboardRef = useRef(false)

  // Marca o menu como pronto (data-pronto) quando o React assume a página
  // (hidratação). Antes disso, cliques nos botões não fazem nada; os e2e
  // esperam essa marca antes do primeiro clique (issue #31).
  useEffect(() => {
    navRef.current?.setAttribute(MENU_PRONTO_ATTR, '')
  }, [])

  const closeAll = () => {
    setMenuOpen(false)
    setOpenGroupId(null)
  }

  // Fecha ao clicar fora do menu e com Esc, só enquanto algo estiver aberto.
  useEffect(() => {
    if (!menuOpen && openGroupId === null) return

    const onPointerDown = (event: PointerEvent) => {
      if (navRef.current && !navRef.current.contains(event.target as Node)) {
        setMenuOpen(false)
        setOpenGroupId(null)
      }
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (openGroupId !== null) {
        setOpenGroupId(null)
        document.getElementById(groupButtonId(openGroupId))?.focus()
      } else {
        setMenuOpen(false)
        toggleRef.current?.focus()
      }
    }

    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [menuOpen, openGroupId])

  // Fecha o submenu quando o foco sai dele pelo teclado (Tab/Shift+Tab).
  // Com toque ou mouse, não: o foco muda já no início do toque, e fechar ali
  // faria os itens de baixo (Diretoria, Contato) subirem no celular, e o toque
  // cairia fora do link. Nesses casos quem fecha é o clique no link ou fora.
  const onGroupBlur = (event: FocusEvent<HTMLLIElement>) => {
    if (!usingKeyboardRef.current) return
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setOpenGroupId(null)
    }
  }

  const renderLink = (link: NavLink, className: string) => {
    const active = isActivePath(pathname, link.href)
    return (
      <Link
        href={link.href}
        aria-current={active ? 'page' : undefined}
        className={`${className} ${active ? 'underline decoration-2 underline-offset-8' : ''}`}
        onClick={closeAll}
      >
        {link.label}
      </Link>
    )
  }

  // Entre 769 e 1023 px a marca e o menu dividem pouco espaço; no Linux o
  // texto sai uns 14 px mais largo que no Windows (#48). Padding e tracking
  // menores nessa faixa deixam ~28 px de folga em 769 px; do lg em diante
  // volta o espaçamento normal.
  const itemClass =
    'block px-4 py-3 font-display text-lg uppercase tracking-wide hover:bg-cinza-800 desktop:px-1.5 desktop:py-2 desktop:text-base desktop:tracking-normal lg:px-3 lg:tracking-wide'

  return (
    <nav
      ref={navRef}
      aria-label="Menu principal"
      onKeyDown={() => {
        usingKeyboardRef.current = true
      }}
      onPointerDown={() => {
        usingKeyboardRef.current = false
      }}
    >
      <button
        ref={toggleRef}
        type="button"
        className="flex h-11 w-11 items-center justify-center rounded hover:bg-cinza-800 desktop:hidden"
        aria-expanded={menuOpen}
        aria-controls={MENU_ID}
        aria-label="Menu"
        onClick={() => setMenuOpen((open) => !open)}
      >
        <MenuIcon open={menuOpen} />
      </button>

      <ul
        id={MENU_ID}
        className={`${menuOpen ? 'flex' : 'hidden'} absolute inset-x-0 top-full z-20 flex-col border-t border-cinza-700 bg-preto pb-2 desktop:static desktop:flex desktop:flex-row desktop:items-center desktop:border-0 desktop:pb-0`}
      >
        {MAIN_NAV.map((item) => {
          if (!isNavGroup(item)) {
            return <li key={item.href}>{renderLink(item, itemClass)}</li>
          }

          const open = openGroupId === item.id
          const active = isGroupActive(pathname, item)
          return (
            <li key={item.id} className="desktop:relative" onBlur={onGroupBlur}>
              <button
                id={groupButtonId(item.id)}
                type="button"
                className={`${itemClass} flex w-full items-center justify-between gap-2 text-left desktop:w-auto ${active ? 'underline decoration-2 underline-offset-8' : ''}`}
                aria-expanded={open}
                aria-controls={groupMenuId(item.id)}
                onClick={() => setOpenGroupId(open ? null : item.id)}
              >
                {item.label}
                <ChevronIcon open={open} />
              </button>
              <ul
                id={groupMenuId(item.id)}
                className={`${open ? 'block' : 'hidden'} bg-cinza-900 desktop:absolute desktop:left-0 desktop:top-full desktop:min-w-52 desktop:border desktop:border-cinza-700 desktop:bg-preto desktop:py-1`}
              >
                {item.children.map((child) => (
                  <li key={child.href}>
                    {renderLink(
                      child,
                      'block py-3 pl-8 pr-4 text-base hover:bg-cinza-800 desktop:px-4 desktop:py-2',
                    )}
                  </li>
                ))}
              </ul>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

function MenuIcon({ open }: { open: boolean }) {
  return (
    <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      {open ? (
        <path strokeLinecap="round" d="M6 6l12 12M18 6L6 18" />
      ) : (
        <path strokeLinecap="round" d="M4 7h16M4 12h16M4 17h16" />
      )}
    </svg>
  )
}

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      aria-hidden="true"
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      className={open ? 'rotate-180' : ''}
    >
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 9l6 6 6-6" />
    </svg>
  )
}
