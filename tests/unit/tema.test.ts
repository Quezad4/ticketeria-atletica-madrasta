import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

import { describe, expect, it } from 'vitest'

// Garante a regra da issue #9: as cores do site vêm só do tema do Tailwind
// (src/app/(frontend)/globals.css), nunca soltas nos componentes.

const ROOT = process.cwd()
const THEME_FILE = join(ROOT, 'src/app/(frontend)/globals.css')
const PUBLIC_UI_DIRS = [join(ROOT, 'src/app/(frontend)'), join(ROOT, 'src/components')]

function listFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return listFiles(path)
    return /\.(tsx?|css)$/.test(name) ? [path] : []
  })
}

// Hex (#fff, #0a0a0a, #ffffff80) e funções de cor do CSS.
const COLOR_LITERAL = /#[0-9a-f]{3}(?:[0-9a-f]{3})?(?:[0-9a-f]{2})?\b|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(/i

// Paletas padrão do Tailwind, que o tema desliga (gerariam classe sem efeito).
const DEFAULT_PALETTE_CLASS =
  /\b(?:bg|text|border|ring|outline|fill|stroke|decoration|divide|from|via|to|shadow|accent|caret|placeholder)-(?:white|black|slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)\b/

describe('tema do site', () => {
  const theme = readFileSync(THEME_FILE, 'utf8')

  it('desliga a paleta padrão do Tailwind', () => {
    expect(theme).toContain('--color-*: initial;')
  })

  it('define a paleta preto e branco com tons de cinza', () => {
    expect(theme).toMatch(/--color-preto:/)
    expect(theme).toMatch(/--color-branco:/)
    expect(theme).toMatch(/--color-cinza-\d+:/)
  })

  it('define a tipografia do texto e dos títulos', () => {
    expect(theme).toMatch(/--font-sans:/)
    expect(theme).toMatch(/--font-display:/)
  })

  it('não usa cores soltas nas páginas públicas e nos componentes', () => {
    const offenders = PUBLIC_UI_DIRS.flatMap(listFiles)
      .filter((file) => file !== THEME_FILE)
      .flatMap((file) =>
        readFileSync(file, 'utf8')
          .split('\n')
          .map((line, index) => ({ line, where: `${relative(ROOT, file)}:${index + 1}` }))
          .filter(({ line }) => COLOR_LITERAL.test(line) || DEFAULT_PALETTE_CLASS.test(line))
          .map(({ where, line }) => `${where}: ${line.trim()}`),
      )

    expect(offenders).toEqual([])
  })
})
