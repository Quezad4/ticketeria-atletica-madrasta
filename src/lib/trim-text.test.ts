import type { FieldHook } from 'payload'
import { describe, expect, it } from 'vitest'

import { trimText } from './trim-text'

const run = (value: unknown) => trimText({ value } as Parameters<FieldHook>[0])

describe('trimText', () => {
  it('tira os espaços das pontas', () => {
    expect(run('  Ana Exemplo  ')).toBe('Ana Exemplo')
  })

  it('só espaços vira vazio (e o campo obrigatório recusa)', () => {
    expect(run('   ')).toBe('')
    expect(run('\t\n ')).toBe('')
  })

  it('mantém espaços do meio e valores que não são texto', () => {
    expect(run('Ana  Exemplo')).toBe('Ana  Exemplo')
    expect(run(null)).toBeNull()
    expect(run(undefined)).toBeUndefined()
  })
})
