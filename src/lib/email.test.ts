import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  CATEGORIA_EMAIL_ENVIADO,
  CATEGORIA_EMAIL_FALHOU,
  CATEGORIA_EMAIL_SEM_CONFIGURACAO,
  destinoLocalLiberado,
  enviarEmail,
  ErroConfiguracaoDeEmail,
  lerEmailsLocais,
  limparPastaLocal,
  MAXIMO_DE_BYTES_POR_EMAIL,
  PASTA_BASE_PADRAO,
  pastaLocalPadrao,
  REMETENTE_LOCAL_PADRAO,
  resolverConfigDeEmail,
  resolverPastaLocal,
  separarRemetente,
} from './email'

const REMETENTE = 'Atlética Madrasta <nao-responda@example.com>'
const DESTINATARIO = 'comprador.secreto@example.com'
const CODIGO = '482913'
const MENSAGEM = {
  para: DESTINATARIO,
  assunto: 'Seu código de acesso',
  texto: `Seu código é ${CODIGO}.`,
  html: `<p>Seu código é <strong>${CODIGO}</strong>.</p>`,
}

let pasta: string
let logs: string[]
let erros: string[]

beforeEach(async () => {
  pasta = await mkdtemp(path.join(tmpdir(), 'madrasta-email-'))
  logs = []
  erros = []
})

afterEach(async () => {
  await rm(pasta, { recursive: true, force: true })
})

function opcoes(env: Record<string, string | undefined>) {
  return {
    env,
    registrar: (linha: string) => logs.push(linha),
    registrarErro: (linha: string) => erros.push(linha),
    agora: () => new Date('2026-12-24T12:34:56.789Z'),
    novoIdentificador: () => 'id-fixo',
  }
}

const RAIZ = path.resolve('/projeto/madrasta')
const HOME = path.resolve('/home/fulano')
const PRODUCAO_NO_CI = { NODE_ENV: 'production', CI: 'true', EMAIL_LOCAL_NO_BUILD_DE_CI: '1', EMAIL_REMETENTE: REMETENTE }

describe('destinoLocalLiberado', () => {
  it.each([
    ['desenvolvimento', { NODE_ENV: 'development' }, true],
    ['testes', { NODE_ENV: 'test' }, true],
    ['sem NODE_ENV', {}, true],
    ['build do CI com a liberação', { NODE_ENV: 'production', CI: 'true', EMAIL_LOCAL_NO_BUILD_DE_CI: '1' }, true],
    ['CI=1 com a liberação', { NODE_ENV: 'production', CI: '1', EMAIL_LOCAL_NO_BUILD_DE_CI: '1' }, true],
    ['produção sem nada', { NODE_ENV: 'production' }, false],
    ['produção só com EMAIL_PASTA_LOCAL', { NODE_ENV: 'production', EMAIL_PASTA_LOCAL: '/tmp/x' }, false],
    ['produção com a liberação mas sem CI', { NODE_ENV: 'production', EMAIL_LOCAL_NO_BUILD_DE_CI: '1' }, false],
    ['produção no CI sem a liberação', { NODE_ENV: 'production', CI: 'true' }, false],
    ['liberação com outro valor', { NODE_ENV: 'production', CI: 'true', EMAIL_LOCAL_NO_BUILD_DE_CI: 'true' }, false],
    ['CI=false', { NODE_ENV: 'production', CI: 'false', EMAIL_LOCAL_NO_BUILD_DE_CI: '1' }, false],
  ])('%s: %s', (_caso, env, esperado) => {
    expect(destinoLocalLiberado(env)).toBe(esperado)
  })
})

describe('resolverConfigDeEmail', () => {
  it('fora de produção, sem variáveis, usa a pasta padrão na home e o remetente local', () => {
    expect(resolverConfigDeEmail({}, RAIZ, HOME)).toEqual({
      destino: 'pasta-local',
      pasta: pastaLocalPadrao(RAIZ, HOME),
      remetente: REMETENTE_LOCAL_PADRAO,
    })
  })

  it('usa EMAIL_PASTA_LOCAL (absoluta, fora do projeto) e EMAIL_REMETENTE', () => {
    const fora = path.resolve('/var/emails-madrasta')
    const env = { NODE_ENV: 'test', EMAIL_PASTA_LOCAL: ` ${fora} `, EMAIL_REMETENTE: REMETENTE }
    expect(resolverConfigDeEmail(env, RAIZ, HOME)).toEqual({ destino: 'pasta-local', pasta: fora, remetente: REMETENTE })
  })

  it('no build do CI, com a liberação explícita, usa a pasta local', () => {
    expect(resolverConfigDeEmail(PRODUCAO_NO_CI, RAIZ, HOME).destino).toBe('pasta-local')
  })

  it('em produção, sem configuração, lança erro claro que cita só os nomes das variáveis', () => {
    const tentar = () => resolverConfigDeEmail({ NODE_ENV: 'production' }, RAIZ, HOME)
    expect(tentar).toThrow(ErroConfiguracaoDeEmail)
    expect(tentar).toThrow(/falta EMAIL_REMETENTE/)
    expect(tentar).toThrow(/falta o serviço de e-mail de produção/)
  })

  it('num deploy de produção, EMAIL_PASTA_LOCAL e EMAIL_REMETENTE não ligam o destino local', () => {
    const env = { NODE_ENV: 'production', EMAIL_PASTA_LOCAL: path.resolve('/var/emails'), EMAIL_REMETENTE: REMETENTE }
    expect(() => resolverConfigDeEmail(env, RAIZ, HOME)).toThrow(/serviço de e-mail de produção/)
  })

  it.each([
    ['relativa', 'emails', /caminho absoluto/],
    ['na raiz do projeto', RAIZ, /fora da pasta do projeto/],
    ['dentro do projeto', path.join(RAIZ, '.emails'), /fora da pasta do projeto/],
    ['na pasta servida do projeto', path.join(RAIZ, 'public', 'emails'), /fora da pasta do projeto/],
  ])('recusa EMAIL_PASTA_LOCAL %s sem mostrar o valor', (_caso, valor, motivo) => {
    try {
      resolverConfigDeEmail({ EMAIL_PASTA_LOCAL: valor }, RAIZ, HOME)
      expect.unreachable()
    } catch (erro) {
      expect(erro).toBeInstanceOf(ErroConfiguracaoDeEmail)
      expect((erro as Error).message).toMatch(motivo)
      expect((erro as Error).message).not.toContain(valor)
    }
  })

  it('aceita uma pasta irmã com nome parecido (não está dentro do projeto)', () => {
    const irma = `${RAIZ}-emails`
    expect(resolverConfigDeEmail({ EMAIL_PASTA_LOCAL: irma }, RAIZ, HOME).pasta).toBe(irma)
  })

  it.each(['sem-arroba', 'Nome <sem-arroba>', 'Nome <a@b.com>\nBcc: x@y.com', 'a@b.com, c@d.com'])(
    'recusa EMAIL_REMETENTE inválida (%j) sem mostrar o valor',
    (valor) => {
      try {
        resolverConfigDeEmail({ EMAIL_REMETENTE: valor }, RAIZ, HOME)
        expect.unreachable()
      } catch (erro) {
        expect(erro).toBeInstanceOf(ErroConfiguracaoDeEmail)
        expect((erro as Error).message).toMatch(/EMAIL_REMETENTE inválida/)
        expect((erro as Error).message).not.toContain(valor)
      }
    },
  )
})

describe('pastaLocalPadrao e resolverPastaLocal', () => {
  it('a pasta padrão fica na home, fora do projeto, e é separada por clone', () => {
    const dev = pastaLocalPadrao(RAIZ, HOME)
    const qa = pastaLocalPadrao(path.resolve('/projeto/clone-do-qa'), HOME)
    expect(path.dirname(dev)).toBe(path.join(HOME, PASTA_BASE_PADRAO))
    expect(path.basename(dev)).toMatch(/^madrasta-[0-9a-f]{8}$/)
    expect(qa).not.toBe(dev)
    expect(pastaLocalPadrao(RAIZ, HOME)).toBe(dev)
  })

  it('cai na pasta padrão quando a variável está vazia', () => {
    expect(resolverPastaLocal({ EMAIL_PASTA_LOCAL: '  ' }, RAIZ, HOME)).toBe(pastaLocalPadrao(RAIZ, HOME))
  })

  it('a pasta do projeto atual não fica dentro dele', () => {
    const pastaReal = resolverPastaLocal({}, process.cwd())
    expect(path.relative(process.cwd(), pastaReal).split(path.sep)[0]).toBe('..')
  })
})

describe('separarRemetente', () => {
  it('separa nome e endereço', () => {
    expect(separarRemetente(REMETENTE)).toEqual({ nome: 'Atlética Madrasta', endereco: 'nao-responda@example.com' })
    expect(separarRemetente('"Madrasta" <a@b.com>')).toEqual({ nome: 'Madrasta', endereco: 'a@b.com' })
    expect(separarRemetente('a@b.com')).toEqual({ nome: '', endereco: 'a@b.com' })
  })
})

describe('enviarEmail', () => {
  it('grava o e-mail na pasta local, sem sair do computador, e os e2e conseguem ler', async () => {
    const env = { EMAIL_PASTA_LOCAL: pasta, EMAIL_REMETENTE: REMETENTE }

    await expect(enviarEmail(MENSAGEM, opcoes(env))).resolves.toEqual({ id: 'id-fixo' })

    expect(await readdir(pasta)).toEqual(['2026-12-24T12-34-56-789Z-id-fixo.json'])
    expect(await lerEmailsLocais(pasta)).toEqual([
      {
        id: 'id-fixo',
        enviadoEm: '2026-12-24T12:34:56.789Z',
        de: REMETENTE,
        para: DESTINATARIO,
        assunto: MENSAGEM.assunto,
        texto: MENSAGEM.texto,
        html: MENSAGEM.html,
      },
    ])
  })

  it('o log guarda só o fato do envio: sem destinatário, assunto, conteúdo ou código', async () => {
    await enviarEmail(MENSAGEM, opcoes({ EMAIL_PASTA_LOCAL: pasta, EMAIL_REMETENTE: REMETENTE }))

    expect(erros).toEqual([])
    expect(logs).toHaveLength(1)
    expect(JSON.parse(logs[0])).toEqual({ categoria: CATEGORIA_EMAIL_ENVIADO, id: 'id-fixo', destino: 'pasta-local' })
    for (const dado of [DESTINATARIO, MENSAGEM.assunto, CODIGO, REMETENTE]) expect(logs[0]).not.toContain(dado)
  })

  it('aceita só texto ou só html', async () => {
    const env = { EMAIL_PASTA_LOCAL: pasta }
    let n = 0
    const comId = { ...opcoes(env), novoIdentificador: () => `id-${++n}` }
    await enviarEmail({ para: DESTINATARIO, assunto: 'A', texto: 'só texto' }, comId)
    await enviarEmail({ para: DESTINATARIO, assunto: 'B', html: '<p>só html</p>' }, comId)

    const [a, b] = await lerEmailsLocais(pasta)
    expect(a).toMatchObject({ id: 'id-1', texto: 'só texto' })
    expect(a).not.toHaveProperty('html')
    expect(b).toMatchObject({ id: 'id-2', html: '<p>só html</p>' })
    expect(b).not.toHaveProperty('texto')
  })

  it('sem a configuração de produção, falha com erro claro no log, sem expor configuração nem destinatário', async () => {
    const env = { NODE_ENV: 'production', DATABASE_URI: 'postgres://usuario:senha-secreta@banco/x' }

    const envio = enviarEmail(MENSAGEM, opcoes(env))
    await expect(envio).rejects.toBeInstanceOf(ErroConfiguracaoDeEmail)
    await expect(envio).rejects.toThrow(/Envio de e-mail não configurado/)

    expect(logs).toEqual([])
    expect(erros).toHaveLength(1)
    const registro = JSON.parse(erros[0])
    expect(registro.categoria).toBe(CATEGORIA_EMAIL_SEM_CONFIGURACAO)
    expect(registro.mensagem).toMatch(/falta EMAIL_REMETENTE/)
    for (const dado of [DESTINATARIO, CODIGO, MENSAGEM.assunto, 'senha-secreta']) expect(erros[0]).not.toContain(dado)
    expect(await readdir(pasta)).toEqual([])
  })

  it('com EMAIL_REMETENTE inválida, falha sem mostrar o valor', async () => {
    const valor = 'remetente-sem-arroba'
    await expect(enviarEmail(MENSAGEM, opcoes({ EMAIL_PASTA_LOCAL: pasta, EMAIL_REMETENTE: valor }))).rejects.toThrow(
      ErroConfiguracaoDeEmail,
    )
    expect(erros[0]).not.toContain(valor)
    expect(await readdir(pasta)).toEqual([])
  })

  it.each([
    ['sem destinatário', { ...MENSAGEM, para: ' ' }],
    ['destinatário com quebra de linha', { ...MENSAGEM, para: `${DESTINATARIO}\nBcc: outro@example.com` }],
    ['sem assunto', { ...MENSAGEM, assunto: '' }],
    ['assunto com quebra de linha', { ...MENSAGEM, assunto: 'Oi\nBcc: outro@example.com' }],
    ['sem conteúdo', { para: DESTINATARIO, assunto: 'Oi', texto: ' ' }],
  ])('recusa mensagem %s e registra só a categoria e o identificador', async (_caso, mensagem) => {
    await expect(enviarEmail(mensagem, opcoes({ EMAIL_PASTA_LOCAL: pasta }))).rejects.toThrow()

    expect(logs).toEqual([])
    expect(erros.map((linha) => JSON.parse(linha))).toEqual([{ categoria: CATEGORIA_EMAIL_FALHOU, id: 'id-fixo' }])
    expect(await readdir(pasta)).toEqual([])
  })

  it('se a pasta não puder ser criada, registra a falha sem dados do e-mail e repassa o erro', async () => {
    const arquivo = path.join(pasta, 'um-arquivo')
    await writeFile(arquivo, '')

    await expect(enviarEmail(MENSAGEM, opcoes({ EMAIL_PASTA_LOCAL: path.join(arquivo, 'sub') }))).rejects.toThrow()

    expect(logs).toEqual([])
    expect(erros.map((linha) => JSON.parse(linha))).toEqual([{ categoria: CATEGORIA_EMAIL_FALHOU, id: 'id-fixo' }])
  })
})

describe('lerEmailsLocais', () => {
  it('pasta inexistente = nenhum e-mail', async () => {
    expect(await lerEmailsLocais(path.join(pasta, 'nao-existe'))).toEqual([])
  })

  it('ignora arquivos temporários e ordena do mais antigo ao mais novo', async () => {
    const env = { EMAIL_PASTA_LOCAL: pasta }
    await enviarEmail({ ...MENSAGEM, assunto: 'Segundo' }, { ...opcoes(env), agora: () => new Date('2026-12-24T10:00:01Z'), novoIdentificador: () => 'b' })
    await enviarEmail({ ...MENSAGEM, assunto: 'Primeiro' }, { ...opcoes(env), agora: () => new Date('2026-12-24T10:00:00Z'), novoIdentificador: () => 'a' })
    await writeFile(path.join(pasta, 'pela-metade.json.tmp'), '{')

    expect((await lerEmailsLocais(pasta)).map((email) => email.assunto)).toEqual(['Primeiro', 'Segundo'])
  })
})

describe('limites da pasta local', () => {
  const HORA = 60 * 60 * 1000
  const inicio = new Date('2026-12-24T10:00:00.000Z').getTime()

  async function enviarEm(ms: number, id: string, extra: Partial<Parameters<typeof enviarEmail>[1]> = {}) {
    return enviarEmail(MENSAGEM, {
      ...opcoes({ EMAIL_PASTA_LOCAL: pasta }),
      agora: () => new Date(ms),
      novoIdentificador: () => id,
      ...extra,
    })
  }

  const ids = async () => (await lerEmailsLocais(pasta)).map((email) => email.id)

  it('apaga os e-mails com mais de 24 horas a cada envio', async () => {
    await enviarEm(inicio, 'velho')
    await enviarEm(inicio + 23 * HORA, 'recente')
    expect(await ids()).toEqual(['velho', 'recente'])

    await enviarEm(inicio + 24 * HORA + 1, 'novo')
    expect(await ids()).toEqual(['recente', 'novo'])
  })

  it('guarda no máximo o limite de e-mails, apagando os mais antigos', async () => {
    const limites = { maximoDeEmails: 3 }
    for (let i = 0; i < 5; i++) await enviarEm(inicio + i * 1000, `e${i}`, { limites })
    expect(await ids()).toEqual(['e2', 'e3', 'e4'])
  })

  it('apaga temporários abandonados há mais de 1 minuto e mantém os recentes', async () => {
    const nome = (ms: number, id: string) => `${new Date(ms).toISOString().replace(/[:.]/g, '-')}-${id}.json.tmp`
    await writeFile(path.join(pasta, nome(inicio, 'abandonado')), '{')
    await writeFile(path.join(pasta, nome(inicio + 50 * 1000, 'gravando')), '{')

    await enviarEm(inicio + 61 * 1000, 'novo')

    expect((await readdir(pasta)).sort()).toEqual([nome(inicio + 50 * 1000, 'gravando'), '2026-12-24T10-01-01-000Z-novo.json'].sort())
  })

  it('não mexe em arquivos da pasta que não são e-mails gravados por ela', async () => {
    await writeFile(path.join(pasta, 'anotacoes.json'), '{}')
    await writeFile(path.join(pasta, 'leia-me.txt'), 'x')

    await enviarEm(inicio + 48 * HORA, 'novo', { limites: { maximoDeEmails: 1 } })

    expect((await readdir(pasta)).sort()).toEqual(['2026-12-26T10-00-00-000Z-novo.json', 'anotacoes.json', 'leia-me.txt'])
  })

  it('recusa e-mail maior que o limite, sem gravar nada', async () => {
    const grande = { ...MENSAGEM, html: 'x'.repeat(MAXIMO_DE_BYTES_POR_EMAIL) }
    await expect(enviarEmail(grande, opcoes({ EMAIL_PASTA_LOCAL: pasta }))).rejects.toThrow(/maior que o limite/)

    expect(erros.map((linha) => JSON.parse(linha))).toEqual([{ categoria: CATEGORIA_EMAIL_FALHOU, id: 'id-fixo' }])
    expect(await readdir(pasta)).toEqual([])
  })

  it('num deploy de produção com EMAIL_PASTA_LOCAL, não grava nada', async () => {
    const env = { NODE_ENV: 'production', EMAIL_PASTA_LOCAL: pasta, EMAIL_REMETENTE: REMETENTE }
    await expect(enviarEmail(MENSAGEM, opcoes(env))).rejects.toBeInstanceOf(ErroConfiguracaoDeEmail)
    expect(await readdir(pasta)).toEqual([])
  })

  it('no build do CI, com a liberação, grava', async () => {
    const env = { ...PRODUCAO_NO_CI, EMAIL_PASTA_LOCAL: pasta }
    await enviarEmail(MENSAGEM, opcoes(env))
    expect(await ids()).toEqual(['id-fixo'])
  })

  it.skipIf(process.platform === 'win32')('cria a pasta só para o usuário atual (0700)', async () => {
    const nova = path.join(pasta, 'nova')
    await enviarEmail(MENSAGEM, opcoes({ EMAIL_PASTA_LOCAL: nova }))
    const { stat } = await import('node:fs/promises')
    expect((await stat(nova)).mode & 0o777).toBe(0o700)
    expect((await stat(path.join(nova, (await readdir(nova))[0]))).mode & 0o777).toBe(0o600)
  })

  it('limparPastaLocal sozinha respeita os limites', async () => {
    await enviarEm(inicio, 'a')
    await enviarEm(inicio + 1000, 'b')
    await limparPastaLocal(pasta, new Date(inicio + 2000), {
      retencaoMs: 24 * HORA,
      maximoDeEmails: 2,
      maximoDeBytesPorEmail: MAXIMO_DE_BYTES_POR_EMAIL,
      vidaMaximaDoTemporarioMs: 60_000,
    })
    expect(await ids()).toEqual(['b'])
  })
})
