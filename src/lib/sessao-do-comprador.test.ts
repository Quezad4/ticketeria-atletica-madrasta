import { describe, expect, it } from 'vitest'

import { hashDoCodigo, hashDoEmail } from './codigo-de-entrada'
import { DURACAO_DA_SESSAO_MS, TENTATIVAS_POR_CODIGO, VALIDADE_DO_CODIGO_MS } from './entrar-textos'
import {
  type ArmazemDaSessao,
  type CodigoEmTentativa,
  compradorDaSessao,
  confirmarCodigoDeEntrada,
  encerrarSessao,
  gerarTokenDeSessao,
  hashDoToken,
  limparCodigoDigitado,
  NOME_DO_COOKIE_DO_COMPRADOR,
  opcoesDoCookieDoComprador,
  opcoesParaApagarOCookie,
  tokenTemFormato,
} from './sessao-do-comprador'

const chave = Buffer.alloc(32, 7)
const outraChave = Buffer.alloc(32, 8)
const EMAIL = 'fulana@exemplo.com'
const CODIGO = '042137'
const inicio = new Date('2026-12-24T12:00:00Z')

/** Armazém em memória com o mesmo comportamento das operações do banco. */
function armazemEmMemoria() {
  let proximoId = 1
  const codigos = new Map<number | string, CodigoEmTentativa & { usadoEm: Date | null }>()
  const compradores = new Map<number | string, { email: string; ultimoAcesso: Date }>()
  const sessoes = new Map<string, { comprador: number | string; expiraEm: Date }>()

  const armazem: ArmazemDaSessao = {
    async tentarCodigo(emailHash, agora, maximo) {
      const registro = [...codigos.values()].find(
        (c) => c.emailHash === emailHash && c.tentativas < maximo && c.expiraEm > agora && !c.usadoEm,
      )
      if (!registro) return null
      registro.tentativas++
      return { ...registro }
    },
    async usarCodigo(id, agora) {
      const registro = codigos.get(id)
      if (!registro || registro.usadoEm) return false
      registro.usadoEm = agora
      return true
    },
    async apagarCodigo(id) {
      codigos.delete(id)
    },
    async salvarComprador(email, agora) {
      for (const [id, comprador] of compradores) {
        if (comprador.email === email) {
          comprador.ultimoAcesso = agora
          return id
        }
      }
      const id = proximoId++
      compradores.set(id, { email, ultimoAcesso: agora })
      return id
    },
    async criarSessao({ tokenHash, comprador, expiraEm }) {
      sessoes.set(tokenHash, { comprador, expiraEm })
    },
    async limparSessoesVencidas(agora) {
      for (const [hash, sessao] of sessoes) if (sessao.expiraEm <= agora) sessoes.delete(hash)
    },
    async buscarSessao(tokenHash, agora) {
      const sessao = sessoes.get(tokenHash)
      if (!sessao || sessao.expiraEm <= agora) return null
      const comprador = compradores.get(sessao.comprador)
      return comprador ? { id: sessao.comprador, email: comprador.email } : null
    },
    async apagarSessao(tokenHash) {
      sessoes.delete(tokenHash)
    },
  }

  /** Grava o código como o pedido da #62 grava. */
  function guardarCodigo(email = EMAIL, codigo = CODIGO, expiraEm = new Date(inicio.getTime() + VALIDADE_DO_CODIGO_MS)) {
    const emailHash = hashDoEmail(email, chave)
    const id = proximoId++
    codigos.set(id, { id, emailHash, codigoHash: hashDoCodigo(codigo, emailHash, chave), expiraEm, tentativas: 0, usadoEm: null })
    return id
  }

  return { armazem, codigos, compradores, sessoes, guardarCodigo }
}

let tokens = 0
const dependencias = (armazem: ArmazemDaSessao, agora = inicio) => ({
  armazem,
  chave,
  agora: () => agora,
  gerarToken: () => `token-${++tokens}`.padEnd(43, 'x'),
})

describe('confirmarCodigoDeEntrada (issue #63)', () => {
  it('código certo: cria o comprador com o último acesso e abre uma sessão de 30 dias', async () => {
    const { armazem, codigos, compradores, sessoes, guardarCodigo } = armazemEmMemoria()
    guardarCodigo()

    const resultado = await confirmarCodigoDeEntrada({ email: EMAIL, codigo: CODIGO }, dependencias(armazem))
    expect(resultado.situacao).toBe('entrou')
    if (resultado.situacao !== 'entrou') return
    expect(resultado.expiraEm.getTime()).toBe(inicio.getTime() + DURACAO_DA_SESSAO_MS)
    expect(DURACAO_DA_SESSAO_MS).toBe(30 * 24 * 60 * 60 * 1000)

    expect([...compradores.values()]).toEqual([{ email: EMAIL, ultimoAcesso: inicio }])
    // O banco guarda só o hash do token.
    expect([...sessoes.keys()]).toEqual([hashDoToken(resultado.token, chave)])
    expect(JSON.stringify([...sessoes.entries()])).not.toContain(resultado.token)
    // O código sai depois de usado.
    expect(codigos.size).toBe(0)

    expect(await compradorDaSessao(resultado.token, { armazem, chave, agora: () => inicio })).toEqual({ id: 2, email: EMAIL })
  })

  it('e-mail com maiúsculas e espaços e código com espaços valem como digitados no pedido', async () => {
    const { armazem, guardarCodigo } = armazemEmMemoria()
    guardarCodigo()
    const resultado = await confirmarCodigoDeEntrada({ email: '  Fulana@Exemplo.COM ', codigo: ' 042 137 ' }, dependencias(armazem))
    expect(resultado.situacao).toBe('entrou')
  })

  it('comprador que já existe: não cria outro e atualiza o último acesso', async () => {
    const { armazem, compradores, guardarCodigo } = armazemEmMemoria()
    const id = await armazem.salvarComprador(EMAIL, new Date('2026-01-01T00:00:00Z'))
    guardarCodigo()
    await confirmarCodigoDeEntrada({ email: EMAIL, codigo: CODIGO }, dependencias(armazem))
    expect(compradores.size).toBe(1)
    expect(compradores.get(id)?.ultimoAcesso).toEqual(inicio)
  })

  it('o código vale uma vez só', async () => {
    const { armazem, guardarCodigo } = armazemEmMemoria()
    guardarCodigo()
    expect((await confirmarCodigoDeEntrada({ email: EMAIL, codigo: CODIGO }, dependencias(armazem))).situacao).toBe('entrou')
    expect(await confirmarCodigoDeEntrada({ email: EMAIL, codigo: CODIGO }, dependencias(armazem))).toEqual({ situacao: 'recusado' })
  })

  it('dois envios ao mesmo tempo com o código certo: só um abre sessão', async () => {
    const { armazem, sessoes, guardarCodigo } = armazemEmMemoria()
    guardarCodigo()
    const resultados = await Promise.all(
      [1, 2, 3].map(() => confirmarCodigoDeEntrada({ email: EMAIL, codigo: CODIGO }, dependencias(armazem))),
    )
    expect(resultados.filter((r) => r.situacao === 'entrou')).toHaveLength(1)
    expect(sessoes.size).toBe(1)
  })

  it('código usado por outro envio entre a conferência e o uso: recusado', async () => {
    const { armazem, guardarCodigo } = armazemEmMemoria()
    guardarCodigo()
    const corrida: ArmazemDaSessao = { ...armazem, usarCodigo: async () => false }
    expect(await confirmarCodigoDeEntrada({ email: EMAIL, codigo: CODIGO }, dependencias(corrida))).toEqual({ situacao: 'recusado' })
  })

  it(`depois de ${TENTATIVAS_POR_CODIGO} códigos errados, nem o certo vale`, async () => {
    const { armazem, codigos, sessoes, guardarCodigo } = armazemEmMemoria()
    const id = guardarCodigo()
    for (let i = 1; i <= TENTATIVAS_POR_CODIGO; i++) {
      expect(await confirmarCodigoDeEntrada({ email: EMAIL, codigo: '999999' }, dependencias(armazem))).toEqual({
        situacao: 'recusado',
      })
      // Até a 4ª o código continua guardado, com as tentativas somadas; a 5ª o apaga.
      if (i < TENTATIVAS_POR_CODIGO) expect(codigos.get(id)?.tentativas).toBe(i)
    }
    expect(codigos.size).toBe(0)
    expect(await confirmarCodigoDeEntrada({ email: EMAIL, codigo: CODIGO }, dependencias(armazem))).toEqual({ situacao: 'recusado' })
    expect(sessoes.size).toBe(0)
  })

  it('com 4 erros, o certo ainda entra (as tentativas contam por código)', async () => {
    const { armazem, guardarCodigo } = armazemEmMemoria()
    guardarCodigo()
    for (let i = 1; i < TENTATIVAS_POR_CODIGO; i++) {
      await confirmarCodigoDeEntrada({ email: EMAIL, codigo: '999999' }, dependencias(armazem))
    }
    expect((await confirmarCodigoDeEntrada({ email: EMAIL, codigo: CODIGO }, dependencias(armazem))).situacao).toBe('entrou')
  })

  it('com o código no limite, o armazém nem devolve o registro (6ª tentativa ao mesmo tempo que a 5ª)', async () => {
    const { armazem, codigos, guardarCodigo } = armazemEmMemoria()
    const id = guardarCodigo()
    codigos.get(id)!.tentativas = TENTATIVAS_POR_CODIGO
    expect(await confirmarCodigoDeEntrada({ email: EMAIL, codigo: CODIGO }, dependencias(armazem))).toEqual({ situacao: 'recusado' })
  })

  it('código vencido, de outro e-mail ou sem código pedido: a mesma recusa', async () => {
    const vencido = armazemEmMemoria()
    vencido.guardarCodigo(EMAIL, CODIGO, new Date(inicio.getTime() - 1))
    expect(await confirmarCodigoDeEntrada({ email: EMAIL, codigo: CODIGO }, dependencias(vencido.armazem))).toEqual({
      situacao: 'recusado',
    })

    const outro = armazemEmMemoria()
    outro.guardarCodigo('beltrana@exemplo.com', CODIGO)
    expect(await confirmarCodigoDeEntrada({ email: EMAIL, codigo: CODIGO }, dependencias(outro.armazem))).toEqual({
      situacao: 'recusado',
    })

    const nenhum = armazemEmMemoria()
    expect(await confirmarCodigoDeEntrada({ email: EMAIL, codigo: CODIGO }, dependencias(nenhum.armazem))).toEqual({
      situacao: 'recusado',
    })
  })

  it('sem 6 dígitos: incompleto, sem gastar tentativa', async () => {
    const { armazem, codigos, guardarCodigo } = armazemEmMemoria()
    const id = guardarCodigo()
    for (const codigo of ['', '12345', '1234567', '12a456', null, 123456]) {
      expect(await confirmarCodigoDeEntrada({ email: EMAIL, codigo }, dependencias(armazem)), String(codigo)).toEqual({
        situacao: 'incompleto',
      })
    }
    expect(codigos.get(id)?.tentativas).toBe(0)
  })

  it('e-mail inválido (campo escondido trocado): recusado, sem consultar o código', async () => {
    const { armazem, codigos, guardarCodigo } = armazemEmMemoria()
    const id = guardarCodigo()
    for (const email of ['', 'a<fulana@exemplo.com>', 'fulana@exemplo', undefined]) {
      expect(await confirmarCodigoDeEntrada({ email, codigo: CODIGO }, dependencias(armazem)), String(email)).toEqual({
        situacao: 'recusado',
      })
    }
    expect(codigos.get(id)?.tentativas).toBe(0)
  })

  it('apaga as sessões vencidas ao abrir uma nova', async () => {
    const { armazem, sessoes, guardarCodigo } = armazemEmMemoria()
    await armazem.criarSessao({ tokenHash: 'velha', comprador: 99, expiraEm: new Date(inicio.getTime() - 1) })
    guardarCodigo()
    await confirmarCodigoDeEntrada({ email: EMAIL, codigo: CODIGO }, dependencias(armazem))
    expect(sessoes.has('velha')).toBe(false)
    expect(sessoes.size).toBe(1)
  })
})

describe('sessão do comprador (issue #63)', () => {
  async function logado() {
    const memoria = armazemEmMemoria()
    memoria.guardarCodigo()
    const resultado = await confirmarCodigoDeEntrada({ email: EMAIL, codigo: CODIGO }, dependencias(memoria.armazem))
    if (resultado.situacao !== 'entrou') throw new Error('não entrou')
    return { ...memoria, token: resultado.token }
  }

  it('vale por 30 dias e depois não', async () => {
    const { armazem, token } = await logado()
    const antes = new Date(inicio.getTime() + DURACAO_DA_SESSAO_MS - 1)
    const depois = new Date(inicio.getTime() + DURACAO_DA_SESSAO_MS)
    expect(await compradorDaSessao(token, { armazem, chave, agora: () => antes })).not.toBeNull()
    expect(await compradorDaSessao(token, { armazem, chave, agora: () => depois })).toBeNull()
  })

  it('Sair apaga a sessão no banco, e o mesmo token deixa de valer', async () => {
    const { armazem, sessoes, token } = await logado()
    await encerrarSessao(token, { armazem, chave })
    expect(sessoes.size).toBe(0)
    expect(await compradorDaSessao(token, { armazem, chave, agora: () => inicio })).toBeNull()
  })

  it('comprador apagado: a sessão não vale', async () => {
    const { armazem, compradores, token } = await logado()
    compradores.clear()
    expect(await compradorDaSessao(token, { armazem, chave, agora: () => inicio })).toBeNull()
  })

  it('token de outra chave, alterado, ausente ou com outra forma: ninguém logado, sem ir ao banco', async () => {
    const { armazem, token } = await logado()
    expect(await compradorDaSessao(token, { armazem, chave: outraChave, agora: () => inicio })).toBeNull()
    const semBanco = { ...armazem, buscarSessao: () => Promise.reject(new Error('não devia consultar')) }
    for (const valor of [undefined, null, '', 'curto', `${token}a`, `${token.slice(0, 42)}=`, 123]) {
      expect(await compradorDaSessao(valor, { armazem: semBanco, chave, agora: () => inicio }), String(valor)).toBeNull()
    }
    await encerrarSessao('curto', { armazem: semBanco, chave })
  })
})

describe('token e cookie da sessão (issue #63)', () => {
  it('o token tem 32 bytes aleatórios em base64url e é diferente a cada sessão', () => {
    const gerados = new Set(Array.from({ length: 50 }, () => gerarTokenDeSessao()))
    expect(gerados.size).toBe(50)
    for (const token of gerados) {
      expect(tokenTemFormato(token)).toBe(true)
      expect(Buffer.from(token, 'base64url')).toHaveLength(32)
    }
  })

  it('o hash do token depende da chave e não contém o token', () => {
    const token = gerarTokenDeSessao()
    expect(hashDoToken(token, chave)).toMatch(/^[0-9a-f]{64}$/)
    expect(hashDoToken(token, chave)).not.toBe(hashDoToken(token, outraChave))
    expect(hashDoToken(token, chave)).not.toContain(token)
  })

  it('cookie httpOnly, SameSite=Lax, em todo o site, até a sessão vencer; Secure só em produção', () => {
    const expiraEm = new Date(inicio.getTime() + DURACAO_DA_SESSAO_MS)
    expect(opcoesDoCookieDoComprador(expiraEm, { NODE_ENV: 'production' })).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
      expires: expiraEm,
    })
    expect(opcoesDoCookieDoComprador(expiraEm, { NODE_ENV: 'development' }).secure).toBe(false)
    expect(opcoesDoCookieDoComprador(expiraEm, { NODE_ENV: 'test' }).secure).toBe(false)
  })

  it('apagar o cookie usa o mesmo caminho e os mesmos atributos, já vencido', () => {
    expect(opcoesParaApagarOCookie({ NODE_ENV: 'production' })).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
      expires: new Date(0),
      maxAge: 0,
    })
  })

  it('o cookie do comprador não é o do Payload', () => {
    expect(NOME_DO_COOKIE_DO_COMPRADOR).not.toBe('payload-token')
    expect(NOME_DO_COOKIE_DO_COMPRADOR.startsWith('payload')).toBe(false)
  })

  it('limparCodigoDigitado tira espaços e recusa o que não é texto', () => {
    expect(limparCodigoDigitado(' 12 34\t56 ')).toBe('123456')
    expect(limparCodigoDigitado(123456)).toBe('')
    expect(limparCodigoDigitado(null)).toBe('')
  })
})
