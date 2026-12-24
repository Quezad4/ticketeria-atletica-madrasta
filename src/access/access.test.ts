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
import { anyone, apenasAdmin, ehAdmin } from './index'
import { USUARIO_ADMIN, USUARIO_PORTARIA, USUARIO_SEM_PAPEL, admin, portaria, semPapel, visitante } from './usuarios-de-teste'

type AccessArgs = Parameters<Access>[0]

function run(access: Access | undefined, args: AccessArgs) {
  if (!access) throw new Error('regra de acesso não definida')
  return access(args)
}

describe('regras de acesso', () => {
  it('anyone libera visitante, portaria e admin', () => {
    expect(anyone(visitante)).toBe(true)
    expect(anyone(portaria)).toBe(true)
    expect(anyone(admin)).toBe(true)
  })

  it('apenasAdmin libera só o papel admin (issue #59)', () => {
    expect(apenasAdmin(admin)).toBe(true)
    expect(apenasAdmin(portaria)).toBe(false)
    expect(apenasAdmin(visitante)).toBe(false)
    expect(apenasAdmin(semPapel)).toBe(false)
  })

  it('ehAdmin exige a coleção users e o papel admin', () => {
    expect(ehAdmin(USUARIO_ADMIN)).toBe(true)
    expect(ehAdmin(USUARIO_PORTARIA)).toBe(false)
    expect(ehAdmin(USUARIO_SEM_PAPEL)).toBe(false)
    expect(ehAdmin({ ...USUARIO_ADMIN, collection: 'compradores' })).toBe(false)
    expect(ehAdmin({ ...USUARIO_ADMIN, papel: 'Admin' })).toBe(false)
    expect(ehAdmin(null)).toBe(false)
    expect(ehAdmin(undefined)).toBe(false)
    expect(ehAdmin('admin')).toBe(false)
  })
})

describe('coleção Mídia', () => {
  it('visitante não envia, não edita e não apaga; lê só imagens em uso público (issue #27)', () => {
    expect(Media.access?.read).toBe(lerMidia)
    expect(run(Media.access?.create, visitante)).toBe(false)
    expect(run(Media.access?.update, visitante)).toBe(false)
    expect(run(Media.access?.delete, visitante)).toBe(false)
  })

  it('admin lê, envia, edita e apaga', async () => {
    expect(await run(Media.access?.read, admin)).toBe(true)
    expect(run(Media.access?.create, admin)).toBe(true)
    expect(run(Media.access?.update, admin)).toBe(true)
    expect(run(Media.access?.delete, admin)).toBe(true)
  })

  it('portaria não envia, não edita e não apaga (issue #59)', () => {
    expect(run(Media.access?.create, portaria)).toBe(false)
    expect(run(Media.access?.update, portaria)).toBe(false)
    expect(run(Media.access?.delete, portaria)).toBe(false)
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

  it('admin edita; portaria só lê (issue #59)', () => {
    expect(run(ConfiguracoesDoSite.access?.update, admin)).toBe(true)
    expect(run(ConfiguracoesDoSite.access?.read, portaria)).toBe(true)
    expect(run(ConfiguracoesDoSite.access?.update, portaria)).toBe(false)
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

  it('admin edita; portaria só lê (issue #59)', () => {
    expect(run(PaginaInicial.access?.update, admin)).toBe(true)
    expect(run(PaginaInicial.access?.read, portaria)).toBe(true)
    expect(run(PaginaInicial.access?.update, portaria)).toBe(false)
  })
})

describe('coleção Diretoria', () => {
  it('visitante não cria, não edita e não exclui; lê só a gestão atual (issue #27)', () => {
    expect(Diretoria.access?.read).toBe(lerDiretoria)
    expect(run(Diretoria.access?.create, visitante)).toBe(false)
    expect(run(Diretoria.access?.update, visitante)).toBe(false)
    expect(run(Diretoria.access?.delete, visitante)).toBe(false)
  })

  it('admin lê, cria, edita e exclui', async () => {
    expect(await run(Diretoria.access?.read, admin)).toBe(true)
    expect(run(Diretoria.access?.create, admin)).toBe(true)
    expect(run(Diretoria.access?.update, admin)).toBe(true)
    expect(run(Diretoria.access?.delete, admin)).toBe(true)
  })

  it('portaria não cria, não edita e não exclui (issue #59)', () => {
    expect(run(Diretoria.access?.create, portaria)).toBe(false)
    expect(run(Diretoria.access?.update, portaria)).toBe(false)
    expect(run(Diretoria.access?.delete, portaria)).toBe(false)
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
