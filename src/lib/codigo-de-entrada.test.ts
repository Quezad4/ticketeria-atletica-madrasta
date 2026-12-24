import { describe, expect, it, vi } from 'vitest'

import {
  type ArmazemDeCodigos,
  chaveDaEntrada,
  chaveDoLimiteDoEmail,
  chaveDoLimiteDoIp,
  codigoConfere,
  emailDoCodigo,
  emailDoLimite,
  emailValido,
  entradaLiberada,
  esperaParaNovoPedido,
  gerarCodigo,
  hashDoCodigo,
  hashDoEmail,
  INTERVALO_ENTRE_PEDIDOS_MS,
  ipDoPedido,
  JANELA_DO_LIMITE_MS,
  mensagemDeCodigoEnviado,
  mensagemDeEspera,
  normalizarEmail,
  PEDIDOS_POR_JANELA,
  pedirCodigoDeEntrada,
  type RegistroDeCodigo,
  type RegistroDePedido,
  textoDaEspera,
  VALIDADE_DO_CODIGO_MS,
} from './codigo-de-entrada'

const chave = chaveDaEntrada({ PAYLOAD_SECRET: 'segredo-so-de-teste' })
const T0 = new Date('2026-12-24T12:00:00.000Z')
const depois = (ms: number) => new Date(T0.getTime() + ms)

/** Armazém em memória, com as mesmas regras do real (src/lib/armazem-de-codigos.ts). */
function armazemEmMemoria() {
  let proximoId = 1
  const pedidos: RegistroDePedido[] = []
  const codigos: (RegistroDeCodigo & { id: number })[] = []
  const armazem: ArmazemDeCodigos = {
    async limparVencidos(agora) {
      const limite = agora.getTime() - JANELA_DO_LIMITE_MS
      pedidos.splice(0, pedidos.length, ...pedidos.filter((p) => p.pedidoEm.getTime() > limite))
      codigos.splice(0, codigos.length, ...codigos.filter((c) => c.expiraEm.getTime() > agora.getTime()))
    },
    async registrarPedido(chavePedido, pedidoEm) {
      const registro = { id: proximoId++, chave: chavePedido, pedidoEm }
      pedidos.push(registro)
      return registro
    },
    async pedidosDesde(chaves, desde) {
      return pedidos.filter((p) => chaves.includes(p.chave) && p.pedidoEm.getTime() > desde.getTime())
    },
    async apagarPedidos(ids) {
      pedidos.splice(0, pedidos.length, ...pedidos.filter((p) => !ids.includes(p.id)))
    },
    async trocarCodigo(registro) {
      codigos.splice(0, codigos.length, ...codigos.filter((c) => c.emailHash !== registro.emailHash))
      const id = proximoId++
      codigos.push({ ...registro, id })
      return id
    },
    async apagarCodigo(id) {
      codigos.splice(0, codigos.length, ...codigos.filter((c) => c.id !== id))
    },
  }
  return { armazem, pedidos, codigos }
}

/** Ambiente de pedido: relógio controlado, códigos previsíveis e e-mails guardados. */
function ambiente() {
  const memoria = armazemEmMemoria()
  const enviados: { para: string; assunto: string; texto: string }[] = []
  let agora = T0
  let sequencia = 0
  const enviar = vi.fn(async (mensagem: { para: string; assunto: string; texto: string }) => {
    enviados.push(mensagem)
  })
  const pedir = (email: string, ip = '203.0.113.10') =>
    pedirCodigoDeEntrada(
      { email, ip },
      {
        armazem: memoria.armazem,
        enviar,
        chave,
        agora: () => agora,
        gerar: () => String(++sequencia).padStart(6, '0'),
      },
    )
  return {
    ...memoria,
    enviados,
    enviar,
    pedir,
    avancar: (ms: number) => {
      agora = new Date(agora.getTime() + ms)
    },
    agora: () => agora,
  }
}

describe('e-mail', () => {
  it('normaliza: sem espaços nas pontas e em minúsculas', () => {
    expect(normalizarEmail('  Fulana@Exemplo.COM ')).toBe('fulana@exemplo.com')
    expect(normalizarEmail(undefined)).toBe('')
    expect(normalizarEmail(42)).toBe('')
  })

  it('aceita nome@dominio.tld e recusa o resto', () => {
    expect(emailValido('fulana@exemplo.com')).toBe(true)
    for (const invalido of ['', 'fulana', 'fulana@', '@exemplo.com', 'fulana@exemplo', 'ful ana@exemplo.com', 'a@b@c.com']) {
      expect(emailValido(invalido), invalido).toBe(false)
    }
    expect(emailValido(`${'a'.repeat(250)}@x.co`)).toBe(false)
  })

  // Casos da tabela da issue #76: passavam e recebiam o código.
  it.each([
    ['nome e endereço com < e >', 'a<fulana@example.com>'],
    ['< sozinho', 'a<fulana@example.com'],
    ['> sozinho', 'fulana>@example.com'],
    ['vírgula (lista de endereços)', 'fulana,beltrana@example.com'],
    ['vírgula no domínio', 'fulana@example.com,beltrana@example.com'],
    ['aspas', '"x"@example.com'],
    ['aspas simples', "o'neil@example.com"],
    ['ponto no fim do domínio', 'fulana@example.com.'],
    ['acento na parte local', 'ção@exemplo.com'],
    ['acento no domínio', 'fulana@exemplo-ção.com'],
  ])('recusa %s: %s', (_caso, email) => {
    expect(emailValido(normalizarEmail(email))).toBe(false)
  })

  it.each([
    ['ponto no começo da parte local', '.fulana@example.com'],
    ['ponto no fim da parte local', 'fulana.@example.com'],
    ['dois pontos seguidos na parte local', 'ful..ana@example.com'],
    ['ponto no começo do domínio', 'fulana@.example.com'],
    ['dois pontos seguidos no domínio', 'fulana@example..com'],
    ['hífen no começo de um rótulo', 'fulana@-example.com'],
    ['hífen no fim de um rótulo', 'fulana@example-.com'],
    ['sublinhado no domínio', 'fulana@exa_mple.com'],
    ['domínio que é só um IP', 'fulana@192.168.0.1'],
    ['IP entre colchetes', 'fulana@[192.168.0.1]'],
    ['domínio sem ponto', 'fulana@localhost'],
    ['espaço no meio', 'ful ana@example.com'],
    ['tabulação', 'ful\tana@example.com'],
    ['quebra de linha (cabeçalho a mais)', 'fulana@example.com\nbcc:outra@example.com'],
    ['ponto e vírgula', 'fulana;beltrana@example.com'],
    ['dois-pontos', 'fulana:beltrana@example.com'],
    ['parênteses (comentário)', 'fulana(x)@example.com'],
    ['barra invertida', 'ful\\ana@example.com'],
    ['parte local com mais de 64 caracteres', `${'a'.repeat(65)}@example.com`],
    ['rótulo do domínio com mais de 63 caracteres', `fulana@${'a'.repeat(64)}.com`],
  ])('recusa %s', (_caso, email) => {
    expect(emailValido(normalizarEmail(email))).toBe(false)
  })

  it.each([
    'fulana@example.com',
    'Fulana@Example.COM',
    'fulana+ingressos@example.com',
    'fulana+1@example.com',
    'ful.ana@example.com',
    'fulana.de.tal@example.com',
    'fulana-de-tal@example.com',
    'fulana_de_tal@example.com',
    'fulana%x@example.com',
    'fulana2026@example.com',
    'f@example.com',
    'fulana@aluno.ufexemplo.edu.br',
    'fulana@meu-dominio.com.br',
    'fulana@123.example.com',
    'fulana@example.xn--p1ai',
    `${'a'.repeat(64)}@example.com`,
  ])('aceita o endereço comum %s', (email) => {
    expect(emailValido(normalizarEmail(email))).toBe(true)
  })

  it('o limite por e-mail ignora a parte depois do "+"', () => {
    expect(emailDoLimite('fulana+1@example.com')).toBe('fulana@example.com')
    expect(emailDoLimite(' Fulana+Ingressos@Example.com ')).toBe('fulana@example.com')
    expect(emailDoLimite('fulana+a+b@example.com')).toBe('fulana@example.com')
    expect(emailDoLimite('fulana@example.com')).toBe('fulana@example.com')
    // Os pontos não mudam nada (fora de escopo).
    expect(emailDoLimite('ful.ana@example.com')).toBe('ful.ana@example.com')
    expect(chaveDoLimiteDoEmail('fulana+1@example.com', chave)).toBe(chaveDoLimiteDoEmail('fulana@example.com', chave))
    expect(chaveDoLimiteDoEmail('fulana+2@example.com', chave)).toBe(chaveDoLimiteDoEmail('fulana+1@example.com', chave))
    expect(chaveDoLimiteDoEmail('beltrana+1@example.com', chave)).not.toBe(chaveDoLimiteDoEmail('fulana+1@example.com', chave))
    expect(chaveDoLimiteDoEmail('fulana+1@example.org', chave)).not.toBe(chaveDoLimiteDoEmail('fulana+1@example.com', chave))
  })

  it('o código continua preso ao e-mail como foi digitado, com o "+"', () => {
    expect(hashDoEmail('fulana+1@example.com', chave)).not.toBe(hashDoEmail('fulana@example.com', chave))
  })
})

describe('gerarCodigo', () => {
  it('tem sempre 6 dígitos, com zeros à esquerda', () => {
    expect(gerarCodigo(() => 0)).toBe('000000')
    expect(gerarCodigo(() => 42)).toBe('000042')
    expect(gerarCodigo(() => 999_999)).toBe('999999')
  })

  it('pede ao gerador um número de 0 a 999999', () => {
    const aleatorio = vi.fn(() => 123_456)
    gerarCodigo(aleatorio)
    expect(aleatorio).toHaveBeenCalledWith(1_000_000)
  })

  it('usa o gerador seguro por padrão: 6 dígitos e códigos variados', () => {
    const codigos = Array.from({ length: 200 }, () => gerarCodigo())
    for (const codigo of codigos) expect(codigo).toMatch(/^\d{6}$/)
    expect(new Set(codigos).size).toBeGreaterThan(190)
  })
})

describe('hashes', () => {
  it('exigem o PAYLOAD_SECRET', () => {
    expect(() => chaveDaEntrada({})).toThrow('PAYLOAD_SECRET')
  })

  it('o hash do código não contém o código e muda com o e-mail e com o segredo', () => {
    const emailHash = hashDoEmail('fulana@exemplo.com', chave)
    const hash = hashDoCodigo('123456', emailHash, chave)
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(hash).not.toContain('123456')
    expect(hashDoCodigo('123456', hashDoEmail('outra@exemplo.com', chave), chave)).not.toBe(hash)
    const outraChave = chaveDaEntrada({ PAYLOAD_SECRET: 'outro-segredo' })
    expect(hashDoCodigo('123456', emailHash, outraChave)).not.toBe(hash)
  })

  it('o e-mail entra normalizado e nunca em texto', () => {
    expect(hashDoEmail(' Fulana@Exemplo.com', chave)).toBe(hashDoEmail('fulana@exemplo.com', chave))
    expect(hashDoEmail('fulana@exemplo.com', chave)).not.toContain('fulana')
    expect(chaveDoLimiteDoEmail('fulana@exemplo.com', chave)).not.toContain('fulana')
  })

  it('as chaves de limite do e-mail, do IP e o hash do e-mail não se confundem', () => {
    const valor = '203.0.113.10'
    expect(chaveDoLimiteDoEmail(valor, chave)).not.toBe(chaveDoLimiteDoIp(valor, chave))
    expect(chaveDoLimiteDoEmail('a@b.co', chave)).not.toBe(hashDoEmail('a@b.co', chave))
  })
})

describe('codigoConfere (validade)', () => {
  const email = 'fulana@exemplo.com'
  const emailHash = hashDoEmail(email, chave)
  const registro: RegistroDeCodigo = {
    emailHash,
    codigoHash: hashDoCodigo('482913', emailHash, chave),
    expiraEm: depois(VALIDADE_DO_CODIGO_MS),
  }

  it('aceita o código certo dentro dos 10 minutos', () => {
    expect(codigoConfere(registro, email, '482913', T0, chave)).toBe(true)
    expect(codigoConfere(registro, ' FULANA@exemplo.com ', '482913', depois(VALIDADE_DO_CODIGO_MS - 1), chave)).toBe(true)
  })

  it('recusa depois dos 10 minutos', () => {
    expect(codigoConfere(registro, email, '482913', depois(VALIDADE_DO_CODIGO_MS), chave)).toBe(false)
    expect(codigoConfere(registro, email, '482913', depois(VALIDADE_DO_CODIGO_MS + 60_000), chave)).toBe(false)
  })

  it('recusa código errado, de outro e-mail, fora do formato ou sem registro', () => {
    expect(codigoConfere(registro, email, '482914', T0, chave)).toBe(false)
    expect(codigoConfere(registro, 'outra@exemplo.com', '482913', T0, chave)).toBe(false)
    expect(codigoConfere(registro, email, '48291', T0, chave)).toBe(false)
    expect(codigoConfere(registro, email, '48291a', T0, chave)).toBe(false)
    expect(codigoConfere(null, email, '482913', T0, chave)).toBe(false)
  })
})

describe('entradaLiberada (proxy confiável em produção)', () => {
  it.each([
    ['desenvolvimento', { NODE_ENV: 'development' }, true],
    ['testes', { NODE_ENV: 'test' }, true],
    ['sem NODE_ENV', {}, true],
    ['produção sem a configuração', { NODE_ENV: 'production' }, false],
    ['produção com a configuração vazia', { NODE_ENV: 'production', ENTRAR_PROXY_CONFIAVEL: '' }, false],
    ['produção com outro valor', { NODE_ENV: 'production', ENTRAR_PROXY_CONFIAVEL: 'true' }, false],
    ['produção com 0', { NODE_ENV: 'production', ENTRAR_PROXY_CONFIAVEL: '0' }, false],
    ['produção no CI sem a configuração', { NODE_ENV: 'production', CI: 'true' }, false],
    ['produção com a configuração', { NODE_ENV: 'production', ENTRAR_PROXY_CONFIAVEL: '1' }, true],
    ['produção com a configuração e espaços', { NODE_ENV: 'production', ENTRAR_PROXY_CONFIAVEL: ' 1 ' }, true],
  ])('%s', (_caso, env: Record<string, string>, esperado) => {
    expect(entradaLiberada(env)).toBe(esperado)
  })
})

describe('ipDoPedido', () => {
  it('usa o último endereço do x-forwarded-for (o do proxy mais próximo)', () => {
    expect(ipDoPedido('198.51.100.7')).toBe('198.51.100.7')
    expect(ipDoPedido('1.1.1.1, 10.0.0.2, 198.51.100.7')).toBe('198.51.100.7')
    expect(ipDoPedido(' 198.51.100.7 ')).toBe('198.51.100.7')
  })

  it('tira a porta e converte IPv4 mapeado em IPv6', () => {
    expect(ipDoPedido('198.51.100.7:51234')).toBe('198.51.100.7')
    expect(ipDoPedido('::ffff:127.0.0.1')).toBe('127.0.0.1')
    expect(ipDoPedido('[::ffff:7f00:1]:80')).toBe('127.0.0.1')
  })

  it('agrupa IPv6 pelo prefixo /64', () => {
    expect(ipDoPedido('2001:db8:abcd:12:1::5')).toBe('2001:db8:abcd:12::/64')
    expect(ipDoPedido('2001:0db8:abcd:0012:ffff:ffff:ffff:ffff')).toBe('2001:db8:abcd:12::/64')
    expect(ipDoPedido('::1')).toBe('0:0:0:0::/64')
    expect(ipDoPedido('fe80::1%eth0')).toBe('fe80:0:0:0::/64')
  })

  it('sem endereço válido, todos dividem a mesma chave', () => {
    expect(ipDoPedido(null)).toBe('desconhecido')
    expect(ipDoPedido('')).toBe('desconhecido')
    expect(ipDoPedido('não é ip')).toBe('desconhecido')
  })
})

describe('esperaParaNovoPedido (limites)', () => {
  const EMAIL = 'chave-email'
  const IP = 'chave-ip'
  let id = 100
  const registro = (chavePedido: string, ms: number): RegistroDePedido => ({ id: id++, chave: chavePedido, pedidoEm: depois(ms) })
  const proprios = () => ({ email: registro(EMAIL, 0), ip: registro(IP, 0) })

  it('sem outros pedidos, segue', () => {
    const p = proprios()
    expect(esperaParaNovoPedido([p.email, p.ip], p, T0)).toBe(0)
  })

  it('outro pedido do mesmo e-mail há menos de 60 s espera o resto do intervalo', () => {
    const p = proprios()
    expect(esperaParaNovoPedido([registro(EMAIL, -20_000), p.email, p.ip], p, T0)).toBe(40_000)
    expect(esperaParaNovoPedido([registro(EMAIL, -INTERVALO_ENTRE_PEDIDOS_MS), p.email, p.ip], p, T0)).toBe(0)
  })

  it('o intervalo de 60 s é por e-mail: outro e-mail do mesmo IP segue', () => {
    const p = proprios()
    expect(esperaParaNovoPedido([registro(IP, -1_000), p.email, p.ip], p, T0)).toBe(0)
  })

  it('5 pedidos do mesmo e-mail na última hora: espera o quinto mais recente sair da janela', () => {
    const p = proprios()
    const outros = [-50, -40, -30, -20, -10].map((min) => registro(EMAIL, min * 60_000))
    expect(PEDIDOS_POR_JANELA).toBe(5)
    expect(esperaParaNovoPedido([...outros, p.email, p.ip], p, T0)).toBe(10 * 60_000)
    expect(esperaParaNovoPedido([...outros.slice(1), p.email, p.ip], p, T0)).toBe(0)
  })

  it('5 pedidos do mesmo IP na última hora: espera, mesmo com e-mails diferentes', () => {
    const p = proprios()
    const outros = [-59, -30, -3, -2, -1].map((min) => registro(IP, min * 60_000))
    expect(esperaParaNovoPedido([...outros, p.email, p.ip], p, T0)).toBe(60_000)
  })

  it('pedidos com mais de 1 hora não contam', () => {
    const p = proprios()
    const velhos = [-61, -62, -63, -64, -65].map((min) => registro(IP, min * 60_000))
    expect(esperaParaNovoPedido([...velhos, p.email, p.ip], p, T0)).toBe(0)
  })

  it('vale a maior espera entre as regras', () => {
    const p = proprios()
    const doIp = [-50, -4, -3, -2, -1].map((min) => registro(IP, min * 60_000))
    expect(esperaParaNovoPedido([registro(EMAIL, -30_000), ...doIp, p.email, p.ip], p, T0)).toBe(10 * 60_000)
  })
})

describe('textos', () => {
  it('espera em segundos abaixo de 1 minuto e em minutos depois, sempre para cima', () => {
    expect(textoDaEspera(1)).toBe('1 segundo')
    expect(textoDaEspera(40_000)).toBe('40 segundos')
    expect(textoDaEspera(59_001)).toBe('1 minuto')
    expect(textoDaEspera(60_000)).toBe('1 minuto')
    expect(textoDaEspera(60_001)).toBe('2 minutos')
    expect(textoDaEspera(50 * 60_000)).toBe('50 minutos')
    expect(mensagemDeEspera(40_000)).toContain('Aguarde 40 segundos')
  })

  it('a resposta de envio só depende do e-mail digitado', () => {
    expect(mensagemDeCodigoEnviado('a@b.co')).toBe(mensagemDeCodigoEnviado('a@b.co'))
    expect(mensagemDeCodigoEnviado('a@b.co')).toContain('10 minutos')
  })

  it('o e-mail traz o código, a validade e não tem quebra de linha no assunto', () => {
    const { assunto, texto } = emailDoCodigo('004217')
    expect(texto).toContain('\n004217\n')
    expect(texto).toContain('10 minutos')
    expect(assunto).not.toMatch(/[\r\n]/)
    expect(assunto).not.toContain('004217')
  })
})

describe('pedirCodigoDeEntrada', () => {
  it('e-mail inválido não grava nada nem envia', async () => {
    const amb = ambiente()
    expect(await amb.pedir('nao-e-email')).toEqual({ situacao: 'email-invalido' })
    expect(amb.pedidos).toHaveLength(0)
    expect(amb.enviar).not.toHaveBeenCalled()
  })

  it.each([
    'a<fulana@example.com>',
    'fulana,beltrana@example.com',
    '"x"@example.com',
    'fulana@example.com.',
    'ção@exemplo.com',
  ])('caso da issue #76 (%s): e-mail inválido, sem gravar nada e sem enviar', async (email) => {
    const amb = ambiente()
    expect(await amb.pedir(email)).toEqual({ situacao: 'email-invalido' })
    expect(amb.pedidos).toHaveLength(0)
    expect(amb.codigos).toHaveLength(0)
    expect(amb.enviar).not.toHaveBeenCalled()
  })

  it('com "+": o código vai para o endereço digitado, mas o intervalo de 60 s vale para a caixa sem o "+"', async () => {
    const amb = ambiente()
    expect(await amb.pedir(' Fulana+1@Exemplo.com ')).toEqual({ situacao: 'enviado' })
    expect(amb.enviados.map((e) => e.para)).toEqual(['fulana+1@exemplo.com'])
    expect(codigoConfere(amb.codigos[0], 'fulana+1@exemplo.com', '000001', amb.agora(), chave)).toBe(true)

    amb.avancar(10_000)
    // Outro IP: só o limite por e-mail segura.
    expect(await amb.pedir('fulana+2@exemplo.com', '198.51.100.1')).toEqual({ situacao: 'aguarde', esperaMs: 50_000 })
    expect(await amb.pedir('fulana@exemplo.com', '198.51.100.2')).toEqual({ situacao: 'aguarde', esperaMs: 50_000 })
    expect(amb.enviados).toHaveLength(1)
    // Outra pessoa no mesmo domínio não é afetada.
    expect(await amb.pedir('beltrana+1@exemplo.com', '198.51.100.3')).toEqual({ situacao: 'enviado' })
  })

  it('com "+": o limite de 5 por hora soma todos os apelidos da mesma caixa', async () => {
    const amb = ambiente()
    for (let i = 0; i < 5; i++) {
      expect(await amb.pedir(`fulana+${i}@exemplo.com`, `198.51.100.${i}`)).toEqual({ situacao: 'enviado' })
      amb.avancar(INTERVALO_ENTRE_PEDIDOS_MS)
    }
    expect(await amb.pedir('fulana+99@exemplo.com', '198.51.100.99')).toEqual({ situacao: 'aguarde', esperaMs: 55 * 60_000 })
    expect(await amb.pedir('fulana@exemplo.com', '198.51.100.98')).toEqual({ situacao: 'aguarde', esperaMs: 55 * 60_000 })
    expect(amb.enviados.map((e) => e.para)).toEqual([0, 1, 2, 3, 4].map((i) => `fulana+${i}@exemplo.com`))
  })

  it('envia o código de 6 dígitos para o e-mail normalizado e guarda só o hash, com validade de 10 minutos', async () => {
    const amb = ambiente()
    expect(await amb.pedir('  Fulana@Exemplo.com ')).toEqual({ situacao: 'enviado' })

    expect(amb.enviados).toHaveLength(1)
    expect(amb.enviados[0].para).toBe('fulana@exemplo.com')
    const codigo = /\n(\d{6})\n/.exec(amb.enviados[0].texto)?.[1]
    expect(codigo).toBe('000001')

    expect(amb.codigos).toHaveLength(1)
    const [registro] = amb.codigos
    expect(JSON.stringify(registro)).not.toContain(codigo)
    expect(JSON.stringify(registro)).not.toContain('fulana')
    expect(registro.expiraEm).toEqual(depois(VALIDADE_DO_CODIGO_MS))
    expect(codigoConfere(registro, 'fulana@exemplo.com', codigo!, T0, chave)).toBe(true)

    // Os pedidos também não guardam e-mail nem IP em texto.
    expect(JSON.stringify(amb.pedidos)).not.toMatch(/fulana|203\.0\.113/)
  })

  it('segundo pedido do mesmo e-mail antes de 60 s: aguarde, sem novo código, e o pedido recusado não conta', async () => {
    const amb = ambiente()
    await amb.pedir('fulana@exemplo.com')
    amb.avancar(15_000)
    expect(await amb.pedir('fulana@exemplo.com')).toEqual({ situacao: 'aguarde', esperaMs: 45_000 })
    expect(amb.enviados).toHaveLength(1)
    expect(amb.pedidos).toHaveLength(2)

    amb.avancar(45_000)
    expect(await amb.pedir('fulana@exemplo.com')).toEqual({ situacao: 'enviado' })
  })

  it('só o último código vale', async () => {
    const amb = ambiente()
    await amb.pedir('fulana@exemplo.com')
    amb.avancar(INTERVALO_ENTRE_PEDIDOS_MS)
    await amb.pedir('fulana@exemplo.com')

    expect(amb.codigos).toHaveLength(1)
    expect(codigoConfere(amb.codigos[0], 'fulana@exemplo.com', '000001', amb.agora(), chave)).toBe(false)
    expect(codigoConfere(amb.codigos[0], 'fulana@exemplo.com', '000002', amb.agora(), chave)).toBe(true)
  })

  it('no máximo 5 por hora para o mesmo e-mail', async () => {
    const amb = ambiente()
    for (let i = 0; i < 5; i++) {
      expect(await amb.pedir('fulana@exemplo.com', `198.51.100.${i}`)).toEqual({ situacao: 'enviado' })
      amb.avancar(INTERVALO_ENTRE_PEDIDOS_MS)
    }
    // O primeiro foi há 5 minutos: sai da janela daqui a 55.
    expect(await amb.pedir('fulana@exemplo.com', '198.51.100.99')).toEqual({ situacao: 'aguarde', esperaMs: 55 * 60_000 })
    amb.avancar(55 * 60_000)
    expect(await amb.pedir('fulana@exemplo.com', '198.51.100.99')).toEqual({ situacao: 'enviado' })
  })

  it('no máximo 5 por hora para o mesmo IP, com e-mails diferentes', async () => {
    const amb = ambiente()
    for (let i = 0; i < 5; i++) expect(await amb.pedir(`pessoa${i}@exemplo.com`)).toEqual({ situacao: 'enviado' })
    expect(await amb.pedir('pessoa5@exemplo.com')).toEqual({ situacao: 'aguarde', esperaMs: JANELA_DO_LIMITE_MS })
    expect(await amb.pedir('pessoa5@exemplo.com', '198.51.100.1')).toEqual({ situacao: 'enviado' })
    expect(amb.enviados).toHaveLength(6)
  })

  it('apaga os códigos vencidos e os pedidos de mais de 1 hora', async () => {
    const amb = ambiente()
    await amb.pedir('fulana@exemplo.com')
    amb.avancar(JANELA_DO_LIMITE_MS + 1)
    await amb.pedir('outra@exemplo.com', '198.51.100.1')
    expect(amb.codigos).toHaveLength(1)
    expect(amb.pedidos).toHaveLength(2)
  })

  it('se o envio falha, desfaz o código e os pedidos, e a pessoa pode tentar de novo na hora', async () => {
    const amb = ambiente()
    amb.enviar.mockRejectedValueOnce(new Error('sem serviço de e-mail'))
    expect(await amb.pedir('fulana@exemplo.com')).toEqual({ situacao: 'falhou' })
    expect(amb.codigos).toHaveLength(0)
    expect(amb.pedidos).toHaveLength(0)
    expect(await amb.pedir('fulana@exemplo.com')).toEqual({ situacao: 'enviado' })
  })

  it('o caminho é o mesmo para qualquer e-mail válido: as mesmas operações, na mesma ordem', async () => {
    const operacoes = async (email: string) => {
      const { armazem } = armazemEmMemoria()
      const chamadas: string[] = []
      const espiao = Object.fromEntries(
        Object.entries(armazem).map(([nome, fn]) => [
          nome,
          (...args: unknown[]) => {
            chamadas.push(nome)
            return (fn as (...a: unknown[]) => unknown)(...args)
          },
        ]),
      ) as unknown as ArmazemDeCodigos
      const enviar = vi.fn(async () => undefined)
      await pedirCodigoDeEntrada({ email, ip: '203.0.113.10' }, { armazem: espiao, enviar, chave, agora: () => T0 })
      return [...chamadas, `enviar:${enviar.mock.calls.length}`]
    }
    expect(await operacoes('ja-comprou@exemplo.com')).toEqual(await operacoes('nunca-veio@exemplo.com'))
  })
})
