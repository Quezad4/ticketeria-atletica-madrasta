import { describe, expect, it } from 'vitest'

import { CATEGORIA_FALHA_NO_PEDIDO, registrarFalhaNoPedido } from './registro-da-entrada'

describe('registrarFalhaNoPedido (issue #62)', () => {
  it('registra só a categoria fixa e uma correlação nova', () => {
    const linhas: string[] = []
    const correlacao = registrarFalhaNoPedido((linha) => linhas.push(linha), () => 'id-fixo')
    expect(correlacao).toBe('id-fixo')
    expect(linhas.map((linha) => JSON.parse(linha))).toEqual([{ categoria: CATEGORIA_FALHA_NO_PEDIDO, correlacao: 'id-fixo' }])
  })
})
