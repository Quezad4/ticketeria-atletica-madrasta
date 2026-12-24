import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import {
  CATEGORIA_EMAIL_ENVIADO,
  CATEGORIA_EMAIL_FALHOU,
  CATEGORIA_EMAIL_SEM_CONFIGURACAO,
  enviarEmail,
  ErroConfiguracaoDeEmail,
  lerEmailsLocais,
  PASTA_LOCAL_PADRAO,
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

describe('resolverConfigDeEmail', () => {
  it('fora de produção, sem variáveis, usa a pasta .emails e o remetente local', () => {
    expect(resolverConfigDeEmail({}, '/projeto')).toEqual({
      destino: 'pasta-local',
      pasta: path.resolve('/projeto', PASTA_LOCAL_PADRAO),
      remetente: REMETENTE_LOCAL_PADRAO,
    })
  })

  it('usa EMAIL_PASTA_LOCAL (relativa à raiz) e EMAIL_REMETENTE', () => {
    const env = { NODE_ENV: 'test', EMAIL_PASTA_LOCAL: ' tmp/emails ', EMAIL_REMETENTE: REMETENTE }
    expect(resolverConfigDeEmail(env, '/projeto')).toEqual({
      destino: 'pasta-local',
      pasta: path.resolve('/projeto', 'tmp/emails'),
      remetente: REMETENTE,
    })
  })

  it('em produção, aceita a pasta local só quando EMAIL_PASTA_LOCAL está definida (CI)', () => {
    const env = { NODE_ENV: 'production', EMAIL_PASTA_LOCAL: '.emails', EMAIL_REMETENTE: REMETENTE }
    expect(resolverConfigDeEmail(env, '/projeto').destino).toBe('pasta-local')
  })

  it('em produção, sem configuração, lança erro claro que cita só os nomes das variáveis', () => {
    const tentar = () => resolverConfigDeEmail({ NODE_ENV: 'production' })
    expect(tentar).toThrow(ErroConfiguracaoDeEmail)
    expect(tentar).toThrow(/falta EMAIL_REMETENTE/)
    expect(tentar).toThrow(/falta o serviço de e-mail de produção/)
  })

  it('em produção, com remetente mas sem serviço, ainda falha', () => {
    expect(() => resolverConfigDeEmail({ NODE_ENV: 'production', EMAIL_REMETENTE: REMETENTE })).toThrow(
      /serviço de e-mail de produção/,
    )
  })

  it.each(['sem-arroba', 'Nome <sem-arroba>', 'Nome <a@b.com>\nBcc: x@y.com', 'a@b.com, c@d.com'])(
    'recusa EMAIL_REMETENTE inválida (%j) sem mostrar o valor',
    (valor) => {
      try {
        resolverConfigDeEmail({ EMAIL_REMETENTE: valor })
        expect.unreachable()
      } catch (erro) {
        expect(erro).toBeInstanceOf(ErroConfiguracaoDeEmail)
        expect((erro as Error).message).toMatch(/EMAIL_REMETENTE inválida/)
        expect((erro as Error).message).not.toContain(valor)
      }
    },
  )
})

describe('resolverPastaLocal', () => {
  it('cai na pasta padrão quando a variável está vazia', () => {
    expect(resolverPastaLocal({ EMAIL_PASTA_LOCAL: '  ' }, '/projeto')).toBe(path.resolve('/projeto', '.emails'))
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
