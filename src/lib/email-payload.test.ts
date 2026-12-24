import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import type { Payload } from 'payload'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { CATEGORIA_EMAIL_SEM_CONFIGURACAO, lerEmailsLocais } from './email'
import { adaptadorDeEmailDoPayload, destinatariosEmTexto } from './email-payload'

const REMETENTE = 'Atlética Madrasta <nao-responda@example.com>'
const DESTINATARIO = 'usuario.secreto@example.com'

let pasta: string
let logs: string[]
let erros: string[]

beforeEach(async () => {
  pasta = await mkdtemp(path.join(tmpdir(), 'madrasta-email-payload-'))
  logs = []
  erros = []
})

afterEach(async () => {
  await rm(pasta, { recursive: true, force: true })
})

function iniciar(env: Record<string, string | undefined>) {
  return adaptadorDeEmailDoPayload({
    env,
    registrar: (linha) => logs.push(linha),
    registrarErro: (linha) => erros.push(linha),
  })({ payload: {} as Payload })
}

describe('adaptadorDeEmailDoPayload', () => {
  it('manda os e-mails do Payload para o ponto único de envio, com o remetente da configuração', async () => {
    const adaptador = iniciar({ EMAIL_PASTA_LOCAL: pasta, EMAIL_REMETENTE: REMETENTE })

    await adaptador.sendEmail({
      from: '"Outro" <outro@example.com>',
      to: DESTINATARIO,
      subject: 'Redefinir a senha',
      html: '<a href="http://localhost/admin/reset/abc">link</a>',
    })

    const [email] = await lerEmailsLocais(pasta)
    expect(email).toMatchObject({
      de: REMETENTE,
      para: DESTINATARIO,
      assunto: 'Redefinir a senha',
      html: '<a href="http://localhost/admin/reset/abc">link</a>',
    })
    expect(logs).toHaveLength(1)
    expect(logs[0]).not.toContain(DESTINATARIO)
  })

  it('informa ao Payload o nome e o endereço do remetente configurado', () => {
    const adaptador = iniciar({ EMAIL_REMETENTE: REMETENTE })
    expect(adaptador.name).toBe('madrasta')
    expect(adaptador.defaultFromName).toBe('Atlética Madrasta')
    expect(adaptador.defaultFromAddress).toBe('nao-responda@example.com')
  })

  it('inicia mesmo sem configuração em produção (só o envio falha)', () => {
    expect(() => iniciar({ NODE_ENV: 'production' })).not.toThrow()
  })

  it('sem configuração, registra o erro e não o repassa ao Payload (não revela quem tem conta)', async () => {
    const adaptador = iniciar({ NODE_ENV: 'production' })

    await expect(adaptador.sendEmail({ to: DESTINATARIO, subject: 'Redefinir a senha', html: '<p>x</p>' })).resolves.toBeUndefined()

    expect(erros).toHaveLength(1)
    expect(JSON.parse(erros[0]).categoria).toBe(CATEGORIA_EMAIL_SEM_CONFIGURACAO)
    expect(erros[0]).not.toContain(DESTINATARIO)
    expect(await readdir(pasta)).toEqual([])
  })
})

describe('destinatariosEmTexto', () => {
  it('aceita texto, objeto e lista', () => {
    expect(destinatariosEmTexto(DESTINATARIO)).toBe(DESTINATARIO)
    expect(destinatariosEmTexto({ name: 'Fulano', address: DESTINATARIO })).toBe(DESTINATARIO)
    expect(destinatariosEmTexto(['a@example.com', { name: 'B', address: 'b@example.com' }])).toBe(
      'a@example.com, b@example.com',
    )
    expect(destinatariosEmTexto(undefined)).toBe('')
  })
})
