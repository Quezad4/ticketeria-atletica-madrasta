import { readFileSync } from 'fs'
import type { Field } from 'payload'
import { fileURLToPath } from 'url'
import { describe, expect, it, vi } from 'vitest'

import { Competicoes } from '../collections/Competicoes'
import { Compradores } from '../collections/Compradores'
import { Diretoria } from '../collections/Diretoria'
import { CodigosDeEntrada, PedidosDeCodigo, SessoesDeComprador } from '../collections/EntradaDoComprador'
import { Media } from '../collections/Media'
import { Modalidades } from '../collections/Modalidades'
import { Paginas } from '../collections/Paginas'
import { Patrocinadores } from '../collections/Patrocinadores'
import { Users } from '../collections/Users'
import { ConfiguracoesDoSite } from '../globals/ConfiguracoesDoSite'
import { PaginaInicial } from '../globals/PaginaInicial'

import {
  idPodeExistir,
  idsDoCampo,
  MAIOR_ID_DE_MIDIA,
  mensagemMidiaInexistente,
  MIDIA_SLUG,
  validateMidiaExistente,
} from './midia'

type Options = Parameters<typeof validateMidiaExistente>[1]

/** Opções mínimas do `validate`, com a Mídia contendo só `existentes`. */
function opcoes(existentes: (number | string)[], extra: Partial<Record<string, unknown>> = {}) {
  const find = vi.fn(async ({ where }: { where: { id: { in: (number | string)[] } } }) => ({
    docs: existentes.filter((id) => where.id.in.map(String).includes(String(id))).map((id) => ({ id })),
  }))
  const options = {
    event: 'submit',
    relationTo: MIDIA_SLUG,
    required: false,
    req: {
      payload: { find, collections: { [MIDIA_SLUG]: {} }, db: { defaultIDType: 'number' } },
      t: (key: string) => key,
    },
    ...extra,
  } as unknown as Options
  return { options, find }
}

describe('mensagemMidiaInexistente', () => {
  it('cita o id que não existe e diz o que fazer', () => {
    expect(mensagemMidiaInexistente([42])).toBe(
      'A imagem 42 não existe na Mídia. Escolha uma imagem cadastrada ou envie uma nova.',
    )
  })

  it('no plural, cita todos', () => {
    expect(mensagemMidiaInexistente([7, 9])).toBe(
      'As imagens 7, 9 não existem na Mídia. Escolha imagens cadastradas ou envie novas.',
    )
  })
})

describe('idsDoCampo', () => {
  it('vazio ou null não tem id', () => {
    expect(idsDoCampo(undefined)).toEqual([])
    expect(idsDoCampo(null)).toEqual([])
    expect(idsDoCampo([])).toEqual([])
    expect(idsDoCampo('')).toEqual([])
  })

  it('um id ou uma lista, sem repetir', () => {
    expect(idsDoCampo(5)).toEqual([5])
    expect(idsDoCampo([3, 4, 3])).toEqual([3, 4])
  })
})

describe('idPodeExistir', () => {
  it('inteiro entre 1 e o maior int4 do Postgres, em número ou texto', () => {
    expect(MAIOR_ID_DE_MIDIA).toBe(2_147_483_647)
    for (const id of [1, 485, 2_147_483_647, '1', '485', '2147483647']) expect(idPodeExistir(id), String(id)).toBe(true)
  })

  it('fora do inteiro, com casas decimais, zero, negativo ou texto qualquer não pode existir', () => {
    for (const id of [0, -1, 1.5, 2_147_483_648, 1e20, Infinity, NaN, '0', '-1', '1.5', '2147483648', '1e20', 'abc', ' 1'])
      expect(idPodeExistir(id), String(id)).toBe(false)
  })
})

describe('validateMidiaExistente', () => {
  it('imagem que existe passa', async () => {
    const { options } = opcoes([1, 2])
    expect(await validateMidiaExistente(1, options)).toBe(true)
    expect(await validateMidiaExistente([1, 2], options)).toBe(true)
  })

  it('id que não existe é recusado com a mensagem', async () => {
    const { options } = opcoes([1])
    expect(await validateMidiaExistente(999, options)).toBe(mensagemMidiaInexistente([999]))
  })

  it('na galeria, cita só os ids que faltam', async () => {
    const { options } = opcoes([1, 2])
    expect(await validateMidiaExistente([1, 98, 2, 99], options)).toBe(mensagemMidiaInexistente([98, 99]))
  })

  it('id que o banco não guarda (grande demais ou com casas decimais) é recusado sem consultar o banco', async () => {
    const { options, find } = opcoes([1])
    for (const id of [2_147_483_648, 1.5, 1e20]) {
      expect(await validateMidiaExistente(id, options), String(id)).toBe(mensagemMidiaInexistente([id]))
    }
    expect(find).not.toHaveBeenCalled()
  })

  it('na galeria com ids que o banco não guarda, só consulta os outros e cita todos os que faltam', async () => {
    const { options, find } = opcoes([1, 2])
    expect(await validateMidiaExistente([1, 2_147_483_648, 99, 1.5], options)).toBe(
      mensagemMidiaInexistente([2_147_483_648, 99, 1.5]),
    )
    expect(find).toHaveBeenCalledTimes(1)
    expect(find).toHaveBeenCalledWith(expect.objectContaining({ where: { id: { in: [1, 99] } } }))
  })

  it('sem imagem (campo opcional) passa sem consultar o banco', async () => {
    const { options, find } = opcoes([])
    expect(await validateMidiaExistente(null, options)).toBe(true)
    expect(await validateMidiaExistente(undefined, options)).toBe(true)
    expect(await validateMidiaExistente([], options)).toBe(true)
    expect(find).not.toHaveBeenCalled()
  })

  it('consulta a Mídia uma vez, sem regra de acesso e na mesma requisição', async () => {
    const { options, find } = opcoes([1, 2])
    await validateMidiaExistente([1, 2, 1], options)
    expect(find).toHaveBeenCalledTimes(1)
    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({
        collection: MIDIA_SLUG,
        where: { id: { in: [1, 2] } },
        overrideAccess: true,
        req: options.req,
      }),
    )
  })

  it('enquanto edita no painel (onChange), não consulta o banco', async () => {
    const { options, find } = opcoes([], { event: 'onChange' })
    expect(await validateMidiaExistente(999, options)).toBe(true)
    expect(find).not.toHaveBeenCalled()
  })

  it('mantém a validação padrão do Payload: obrigatório, quantidade e formato do id', async () => {
    expect(await validateMidiaExistente(null, opcoes([], { required: true }).options)).toBe('validation:required')
    expect(await validateMidiaExistente([1, 2], opcoes([1, 2], { maxRows: 1 }).options)).toBe(
      'validation:greaterThanMax',
    )
    const { options, find } = opcoes([])
    expect(await validateMidiaExistente('abc', options)).toMatch(/invalid relationships/)
    expect(find).not.toHaveBeenCalled()
  })
})

/** Todos os campos de imagem (upload da Mídia), inclusive dentro de grupos e listas. */
function camposDeImagem(fields: Field[], prefixo = ''): { caminho: string; validate: unknown }[] {
  return fields.flatMap((field) => {
    const nome = 'name' in field ? `${prefixo}${field.name}` : prefixo
    if (field.type === 'upload') return [{ caminho: nome, validate: field.validate }]
    if ('fields' in field) return camposDeImagem(field.fields, nome ? `${nome}.` : '')
    return []
  })
}

describe('campos de imagem', () => {
  const colecoes = {
    Users,
    Media,
    Diretoria,
    Modalidades,
    Competicoes,
    Paginas,
    Patrocinadores,
    Compradores,
    CodigosDeEntrada,
    PedidosDeCodigo,
    SessoesDeComprador,
  }
  const globais = { ConfiguracoesDoSite, PaginaInicial }
  const configs = [...Object.values(colecoes), ...Object.values(globais)]

  // O payload.config exige variáveis de ambiente e não pode ser importado
  // aqui; por isso o teste lê as listas do arquivo. Coleção nova no config
  // sem entrar acima faz este teste falhar, e o de baixo passa a conferi-la.
  it('confere todas as coleções e globals do payload.config', () => {
    const fonte = readFileSync(fileURLToPath(new URL('../payload.config.ts', import.meta.url)), 'utf8')
    const lista = (chave: string) =>
      (fonte.match(new RegExp(`^\\s*${chave}: \\[([^\\]]*)\\]`, 'm'))?.[1] ?? '')
        .split(',')
        .map((nome) => nome.trim())
        .filter(Boolean)
        .sort()
    expect(lista('collections')).toEqual(Object.keys(colecoes).sort())
    expect(lista('globals')).toEqual(Object.keys(globais).sort())
  })

  it('todo campo de imagem confere se a imagem existe', () => {
    const campos = configs.flatMap((c) =>
      camposDeImagem(c.fields).map((campo) => ({ ...campo, caminho: `${c.slug}.${campo.caminho}` })),
    )
    expect(campos.map((c) => c.caminho).sort()).toEqual(
      [
        'competicoes.imagens',
        'configuracoes-do-site.logo',
        'diretoria.foto',
        'modalidades.imagem',
        'pagina-inicial.destaque.imagem',
        'pagina-inicial.quemSomos.imagem',
        'paginas.imagem',
        'patrocinadores.logo',
      ].sort(),
    )
    for (const campo of campos) expect(campo.validate, campo.caminho).toBe(validateMidiaExistente)
  })
})
