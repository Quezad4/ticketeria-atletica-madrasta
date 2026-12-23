import fs from 'fs'
import path from 'path'
import type { Access } from 'payload'
import { fileURLToPath } from 'url'
import { describe, expect, it } from 'vitest'

import { Diretoria } from '../collections/Diretoria'
import { MEDIA_MIME_TYPES, MEDIA_STATIC_DIR, Media } from '../collections/Media'
import { ConfiguracoesDoSite } from '../globals/ConfiguracoesDoSite'
import { PaginaInicial } from '../globals/PaginaInicial'
import { SETORES } from '../lib/diretoria'
import { trimText } from '../lib/trim-text'

import { lerDiretoria, lerMidia } from './conteudo-publico'
import { anyone, authenticated } from './index'

type AccessArgs = Parameters<Access>[0]

const visitante = { req: { user: null } } as unknown as AccessArgs
const logado = { req: { user: { id: 1, email: 'admin@example.com', collection: 'users' } } } as unknown as AccessArgs

function run(access: Access | undefined, args: AccessArgs) {
  if (!access) throw new Error('regra de acesso não definida')
  return access(args)
}

describe('regras de acesso', () => {
  it('anyone libera visitante e usuário logado', () => {
    expect(anyone(visitante)).toBe(true)
    expect(anyone(logado)).toBe(true)
  })

  it('authenticated recusa visitante e libera usuário logado', () => {
    expect(authenticated(visitante)).toBe(false)
    expect(authenticated(logado)).toBe(true)
  })
})

describe('coleção Mídia', () => {
  it('visitante não envia, não edita e não apaga; lê só imagens em uso público (issue #27)', () => {
    expect(Media.access?.read).toBe(lerMidia)
    expect(run(Media.access?.create, visitante)).toBe(false)
    expect(run(Media.access?.update, visitante)).toBe(false)
    expect(run(Media.access?.delete, visitante)).toBe(false)
  })

  it('usuário logado no /admin lê, envia, edita e apaga', async () => {
    expect(await run(Media.access?.read, logado)).toBe(true)
    expect(run(Media.access?.create, logado)).toBe(true)
    expect(run(Media.access?.update, logado)).toBe(true)
    expect(run(Media.access?.delete, logado)).toBe(true)
  })

  it('exige texto alternativo', () => {
    const alt = Media.fields.find((field) => 'name' in field && field.name === 'alt')
    expect(alt).toMatchObject({ type: 'text', required: true })
  })

  it('aceita só imagens rasterizadas (sem SVG)', () => {
    expect(Media.upload).toMatchObject({ mimeTypes: MEDIA_MIME_TYPES })
    expect(MEDIA_MIME_TYPES.every((type) => type.startsWith('image/'))).toBe(true)
    expect(MEDIA_MIME_TYPES.some((type) => type.includes('svg'))).toBe(false)
  })

  it('não importa imagem por URL, só upload de arquivo', () => {
    expect(Media.upload).toMatchObject({ pasteURL: false })
  })

  it('guarda os uploads locais numa pasta ignorada pelo git', () => {
    const root = path.resolve(fileURLToPath(new URL('../..', import.meta.url)))
    expect(MEDIA_STATIC_DIR).toBe(path.join(root, 'media'))
    expect(Media.upload).toMatchObject({ staticDir: MEDIA_STATIC_DIR })

    const gitignore = fs.readFileSync(path.join(root, '.gitignore'), 'utf8').split(/\r?\n/)
    expect(gitignore).toContain('/media')
  })
})

describe('global Configurações do site', () => {
  it('visitante lê, mas não edita', () => {
    expect(run(ConfiguracoesDoSite.access?.read, visitante)).toBe(true)
    expect(run(ConfiguracoesDoSite.access?.update, visitante)).toBe(false)
  })

  it('usuário logado no /admin edita', () => {
    expect(run(ConfiguracoesDoSite.access?.update, logado)).toBe(true)
  })

  it('tem logo, contato, redes sociais e textos do rodapé', () => {
    const names = ConfiguracoesDoSite.fields.map((field) => ('name' in field ? field.name : null))
    expect(names).toEqual(['logo', 'contato', 'redes', 'rodape'])
    expect(ConfiguracoesDoSite.fields[0]).toMatchObject({ type: 'upload', relationTo: 'media' })
  })
})

describe('global Página inicial', () => {
  it('visitante lê, mas não edita', () => {
    expect(run(PaginaInicial.access?.read, visitante)).toBe(true)
    expect(run(PaginaInicial.access?.update, visitante)).toBe(false)
  })

  it('usuário logado no /admin edita', () => {
    expect(run(PaginaInicial.access?.update, logado)).toBe(true)
  })
})

describe('coleção Diretoria', () => {
  it('visitante não cria, não edita e não exclui; lê só a gestão atual (issue #27)', () => {
    expect(Diretoria.access?.read).toBe(lerDiretoria)
    expect(run(Diretoria.access?.create, visitante)).toBe(false)
    expect(run(Diretoria.access?.update, visitante)).toBe(false)
    expect(run(Diretoria.access?.delete, visitante)).toBe(false)
  })

  it('usuário logado no /admin lê, cria, edita e exclui', async () => {
    expect(await run(Diretoria.access?.read, logado)).toBe(true)
    expect(run(Diretoria.access?.create, logado)).toBe(true)
    expect(run(Diretoria.access?.update, logado)).toBe(true)
    expect(run(Diretoria.access?.delete, logado)).toBe(true)
  })

  // Dado pessoal novo (e-mail, telefone, CPF, redes) precisa de decisão do PM:
  // este teste quebra se alguém acrescentar um campo sem atualizar a lista.
  it('guarda apenas nome, cargo, setor, foto, gestão e ordem', () => {
    const names = Diretoria.fields.map((field) => ('name' in field ? field.name : null))
    expect(names).toEqual(['nome', 'cargo', 'setor', 'foto', 'gestao', 'ordem'])
  })

  it('obrigatórios: nome, setor e gestão; cargo, foto e ordem opcionais', () => {
    const field = (name: string) => Diretoria.fields.find((f) => 'name' in f && f.name === name)
    expect(field('nome')).toMatchObject({ type: 'text', required: true })
    expect(field('setor')).toMatchObject({ type: 'select', required: true })
    expect(field('gestao')).toMatchObject({ type: 'number', required: true })
    expect(field('foto')).toMatchObject({ type: 'upload', relationTo: 'media' })
    for (const name of ['cargo', 'foto', 'ordem']) {
      expect(field(name)).not.toMatchObject({ required: true })
    }
  })

  it('nome e cargo perdem os espaços das pontas antes de validar (nome só com espaços é recusado)', () => {
    for (const name of ['nome', 'cargo']) {
      const field = Diretoria.fields.find((f) => 'name' in f && f.name === name)
      const hooks = field && 'hooks' in field ? field.hooks?.beforeValidate : undefined
      expect(hooks).toContain(trimText)
    }
  })

  it('o setor só aceita as opções da lista', () => {
    const setor = Diretoria.fields.find((f) => 'name' in f && f.name === 'setor')
    const options = setor && 'options' in setor ? setor.options : []
    expect(options).toEqual(SETORES.map(({ value, label }) => ({ value, label })))
  })
})
