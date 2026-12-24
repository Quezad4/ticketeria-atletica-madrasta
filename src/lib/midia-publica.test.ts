import { readFileSync } from 'fs'
import type { CollectionConfig, Field, GlobalConfig } from 'payload'
import { describe, expect, it } from 'vitest'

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
  CAMPO_FOTO_DA_DIRETORIA,
  DIRETORIA,
  USOS_PUBLICOS_DE_MIDIA,
  idsSalvosNoCampo,
  juntarIds,
  selectDoCampo,
  valorDoCampo,
} from './midia-publica'

describe('idsSalvosNoCampo', () => {
  it('lê o id de campo simples, populado ou não', () => {
    expect(idsSalvosNoCampo(7)).toEqual([7])
    expect(idsSalvosNoCampo({ id: 7, url: '/api/media/file/a.png' })).toEqual([7])
  })

  it('lê todos os ids de campo com várias imagens', () => {
    expect(idsSalvosNoCampo([3, { id: 5 }, 9])).toEqual([3, 5, 9])
  })

  it('ignora vazio e formatos inesperados', () => {
    for (const valor of [null, undefined, '', '7', 0, -1, 1.5, 2_147_483_648, Number.NaN, {}, { id: '7' }, [null, 'x']]) {
      expect(idsSalvosNoCampo(valor), String(valor)).toEqual([])
    }
  })
})

describe('juntarIds', () => {
  it('junta sem repetir, em ordem crescente', () => {
    expect(juntarIds([[5, 1], [1, 3], []])).toEqual([1, 3, 5])
  })
})

describe('campo dentro de grupo', () => {
  it('monta o select do Payload só com o campo', () => {
    expect(selectDoCampo('logo')).toEqual({ logo: true })
    expect(selectDoCampo('destaque.imagem')).toEqual({ destaque: { imagem: true } })
  })

  it('lê o valor seguindo o caminho', () => {
    expect(valorDoCampo({ logo: 7 }, 'logo')).toBe(7)
    expect(valorDoCampo({ destaque: { imagem: 7, titulo: 'x' } }, 'destaque.imagem')).toBe(7)
    expect(valorDoCampo({ quemSomos: { imagem: { id: 9 } } }, 'quemSomos.imagem')).toEqual({ id: 9 })
  })

  it('caminho que não existe ou grupo vazio devolve undefined', () => {
    for (const doc of [null, undefined, 7, {}, { destaque: null }, { destaque: 7 }, { destaque: [{ imagem: 7 }] }, { outro: { imagem: 7 } }]) {
      expect(valorDoCampo(doc, 'destaque.imagem'), JSON.stringify(doc)).toBeUndefined()
    }
  })

  it('todo uso público é lido pelo mesmo caminho que o teste de guarda encontra', () => {
    for (const uso of USOS_PUBLICOS_DE_MIDIA) {
      const doc = selectDoCampo(uso.campo)
      expect(valorDoCampo(doc, uso.campo), `${uso.slug}.${uso.campo}`).toBe(true)
    }
  })
})

// Toda imagem nova no site precisa de uma decisão: é sempre pública (entra em
// USOS_PUBLICOS_DE_MIDIA) ou não. Sem isso, ou ela some para o visitante, ou
// uma foto que devia ser restrita fica pública. Este teste acha os campos de
// imagem de todas as coleções e globais do payload.config.ts e compara.
function camposDeImagem(fields: Field[], prefixo = ''): string[] {
  return fields.flatMap((field): string[] => {
    const nome = 'name' in field && field.name ? `${prefixo}${field.name}` : null
    if (field.type === 'upload') return nome ? [nome] : []
    if (field.type === 'tabs') return field.tabs.flatMap((tab) => camposDeImagem(tab.fields, 'name' in tab && tab.name ? `${prefixo}${tab.name}.` : prefixo))
    if (field.type === 'blocks') return (field.blocks ?? []).flatMap((block) => camposDeImagem(block.fields, `${nome}.${block.slug}.`))
    if ('fields' in field) return camposDeImagem(field.fields, nome ? `${nome}.` : prefixo)
    return []
  })
}

describe('imagens públicas', () => {
  const colecoes: Record<string, CollectionConfig> = {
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
  const globais: Record<string, GlobalConfig> = { ConfiguracoesDoSite, PaginaInicial }

  function nomesNoConfig(chave: 'collections' | 'globals'): string[] {
    const fonte = readFileSync(new URL('../payload.config.ts', import.meta.url), 'utf8')
    const lista = fonte.match(new RegExp(`^\\s*${chave}: \\[([^\\]]*)\\]`, 'm'))?.[1]
    if (!lista) throw new Error(`não achei ${chave} no payload.config.ts`)
    return lista.split(',').map((nome) => nome.trim()).filter(Boolean)
  }

  it('o teste conhece todas as coleções e globais do payload.config.ts', () => {
    expect(nomesNoConfig('collections')).toEqual(Object.keys(colecoes))
    expect(nomesNoConfig('globals')).toEqual(Object.keys(globais))
  })

  it('todo campo de imagem é uso público ou a foto da Diretoria (pública só na gestão atual)', () => {
    const encontrados = [
      ...Object.values(colecoes).flatMap((c) => camposDeImagem(c.fields).map((campo) => `${c.slug}.${campo}`)),
      ...Object.values(globais).flatMap((g) => camposDeImagem(g.fields).map((campo) => `${g.slug}.${campo}`)),
    ].sort()
    const decididos = [
      `${DIRETORIA}.${CAMPO_FOTO_DA_DIRETORIA}`,
      ...USOS_PUBLICOS_DE_MIDIA.map((uso) => `${uso.slug}.${uso.campo}`),
    ].sort()
    expect(encontrados).toEqual(decididos)
  })

  it('a foto da Diretoria é o campo foto da coleção diretoria', () => {
    expect(Diretoria.slug).toBe(DIRETORIA)
    expect(Diretoria.fields.find((f) => 'name' in f && f.name === CAMPO_FOTO_DA_DIRETORIA)).toMatchObject({
      type: 'upload',
      relationTo: 'media',
    })
  })
})
