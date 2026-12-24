import { describe, expect, it } from 'vitest'

import {
  CATEGORIA_ENTRADA_INDISPONIVEL,
  CATEGORIA_FALHA_AO_SAIR,
  CATEGORIA_FALHA_NA_CONFIRMACAO,
  CATEGORIA_FALHA_NO_PEDIDO,
  registrarEntradaIndisponivel,
  registrarFalhaAoSair,
  registrarFalhaNaConfirmacao,
  registrarFalhaNoPedido,
} from './registro-da-entrada'

describe('registrarFalhaNoPedido (issue #62)', () => {
  it('registra só a categoria fixa e uma correlação nova', () => {
    const linhas: string[] = []
    const correlacao = registrarFalhaNoPedido((linha) => linhas.push(linha), () => 'id-fixo')
    expect(correlacao).toBe('id-fixo')
    expect(linhas.map((linha) => JSON.parse(linha))).toEqual([{ categoria: CATEGORIA_FALHA_NO_PEDIDO, correlacao: 'id-fixo' }])
  })
})

describe('registrarEntradaIndisponivel (produção sem proxy confiável)', () => {
  it('registra só a categoria fixa', () => {
    const linhas: string[] = []
    registrarEntradaIndisponivel((linha) => linhas.push(linha))
    expect(linhas.map((linha) => JSON.parse(linha))).toEqual([{ categoria: CATEGORIA_ENTRADA_INDISPONIVEL }])
  })
})

describe('falhas na confirmação do código e no Sair (issue #63)', () => {
  it('registram só a categoria fixa e uma correlação nova', () => {
    const linhas: string[] = []
    expect(registrarFalhaNaConfirmacao((linha) => linhas.push(linha), () => 'id-1')).toBe('id-1')
    expect(registrarFalhaAoSair((linha) => linhas.push(linha), () => 'id-2')).toBe('id-2')
    expect(linhas.map((linha) => JSON.parse(linha))).toEqual([
      { categoria: CATEGORIA_FALHA_NA_CONFIRMACAO, correlacao: 'id-1' },
      { categoria: CATEGORIA_FALHA_AO_SAIR, correlacao: 'id-2' },
    ])
  })
})
