import { describe, expect, it } from 'vitest'

import {
  candidatosDaCopia,
  isValidSlug,
  mensagemSlugEmUso,
  SLUG_MAX_LENGTH,
  slugDaCopia,
  sufixoDaCopia,
} from './slug'

describe('slug da cópia (#41)', () => {
  it('a 1ª cópia termina em -copia; as seguintes, em -copia-2, -copia-3...', () => {
    expect(sufixoDaCopia(1)).toBe('-copia')
    expect(sufixoDaCopia(2)).toBe('-copia-2')
    expect(slugDaCopia('maior-inter')).toBe('maior-inter-copia')
    expect(slugDaCopia('maior-inter', 2)).toBe('maior-inter-copia-2')
    expect(slugDaCopia('jim', 10)).toBe('jim-copia-10')
  })

  it('lista os candidatos em ordem, a partir de onde pedir', () => {
    expect(candidatosDaCopia('jim', 1, 3)).toEqual(['jim-copia', 'jim-copia-2', 'jim-copia-3'])
    expect(candidatosDaCopia('jim', 21, 2)).toEqual(['jim-copia-21', 'jim-copia-22'])
  })

  it('slug de 60 caracteres: corta o original para a cópia caber nos 60', () => {
    const longo = 'a'.repeat(SLUG_MAX_LENGTH)
    expect(slugDaCopia(longo)).toBe(`${'a'.repeat(54)}-copia`)
    expect(slugDaCopia(longo, 2)).toBe(`${'a'.repeat(52)}-copia-2`)
    expect(slugDaCopia(longo, 123)).toBe(`${'a'.repeat(50)}-copia-123`)
  })

  it('o corte não deixa hífen sobrando antes do -copia', () => {
    // O 54º caractere é um hífen: sem o ajuste, ficaria "...--copia".
    const original = `${'a'.repeat(53)}-${'b'.repeat(6)}`
    expect(original).toHaveLength(SLUG_MAX_LENGTH)
    expect(slugDaCopia(original)).toBe(`${'a'.repeat(53)}-copia`)
  })

  it('a cópia de qualquer slug válido também é válida e diferente das outras cópias', () => {
    const originais = [
      'a',
      'jim',
      'maior-inter',
      'x'.repeat(SLUG_MAX_LENGTH),
      'ab-'.repeat(19) + 'abc',
      'a-b-c-d-e-f-g-h-i-j-k-l-m-n-o-p-q-r-s-t-u-v-w-x-y-z-0-1-2-3',
      'competicao-copia',
    ]
    for (const original of originais) {
      expect(isValidSlug(original), original).toBe(true)
      const candidatos = candidatosDaCopia(original, 1, 120)
      for (const candidato of candidatos) {
        expect(isValidSlug(candidato), candidato).toBe(true)
        expect(candidato.length).toBeLessThanOrEqual(SLUG_MAX_LENGTH)
      }
      expect(new Set(candidatos).size).toBe(candidatos.length)
    }
  })
})

describe('slug repetido (#53)', () => {
  it('mensagem em português com o slug e o pedido de outro', () => {
    expect(mensagemSlugEmUso('jim')).toBe('O slug "jim" já está em uso. Escolha outro.')
  })
})
