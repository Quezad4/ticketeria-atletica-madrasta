import type { PayloadRequest } from 'payload'
import { describe, expect, it, vi } from 'vitest'

import { mensagemSlugDoMenu } from '../lib/competicoes'
import { mensagemSlugEmUso } from '../lib/slug'

import { validateSlugCompeticaoLivre } from './Competicoes'
import { validateSlugPaginaLivre } from './Paginas'
import { comSlugLivre } from './slug-livre'

type Opcoes = Parameters<typeof validateSlugPaginaLivre>[1]

/** req de mentira: `count` devolve `totalDocs` e guarda os argumentos. */
function fakeReq(totalDocs: number) {
  const count = vi.fn(async () => ({ totalDocs }))
  const req = { payload: { count } } as unknown as PayloadRequest
  return { count, req }
}

function opcoes(extra: Partial<Opcoes> & { req: PayloadRequest }): Opcoes {
  return { collectionSlug: 'paginas', operation: 'create', ...extra } as Opcoes
}

describe('slug repetido (#53)', () => {
  it('slug livre passa; a contagem procura o slug na coleção, sem filtro de id ao criar', async () => {
    const { count, req } = fakeReq(0)
    await expect(validateSlugPaginaLivre('associacao', opcoes({ req }))).resolves.toBe(true)
    expect(count).toHaveBeenCalledWith({
      collection: 'paginas',
      where: { slug: { equals: 'associacao' } },
      overrideAccess: true,
      req,
    })
  })

  it('slug já usado por outro documento é recusado em português', async () => {
    const { req } = fakeReq(1)
    await expect(validateSlugPaginaLivre('associacao', opcoes({ req }))).resolves.toBe(mensagemSlugEmUso('associacao'))
    await expect(
      validateSlugCompeticaoLivre('copinha-2027', opcoes({ req, collectionSlug: 'competicoes' })),
    ).resolves.toBe(mensagemSlugEmUso('copinha-2027'))
  })

  it('ao editar, o próprio documento não conta como repetido', async () => {
    const { count, req } = fakeReq(0)
    await expect(validateSlugPaginaLivre('associacao', opcoes({ req, operation: 'update', id: 7 }))).resolves.toBe(true)
    expect(count).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { and: [{ slug: { equals: 'associacao' } }, { id: { not_equals: 7 } }] },
      }),
    )
  })

  it('as regras de antes vêm primeiro e não consultam o banco', async () => {
    const { count, req } = fakeReq(1)
    await expect(validateSlugPaginaLivre('', opcoes({ req }))).resolves.toBe('Informe o slug.')
    await expect(validateSlugPaginaLivre('Outra Pagina', opcoes({ req }))).resolves.toMatch(/^Use só letras/)
    await expect(validateSlugPaginaLivre('admin', opcoes({ req }))).resolves.toBe(
      'O endereço /admin já é usado pelo site. Escolha outro slug.',
    )
    await expect(
      validateSlugCompeticaoLivre(
        'jim-novo',
        opcoes({ req, collectionSlug: 'competicoes', operation: 'update', id: 1, previousValue: 'jim' }),
      ),
    ).resolves.toBe(mensagemSlugDoMenu('jim'))
    expect(count).not.toHaveBeenCalled()
  })

  it('editar uma das 5 do menu sem trocar o slug continua valendo', async () => {
    const { req } = fakeReq(0)
    await expect(
      validateSlugCompeticaoLivre(
        'jim',
        opcoes({ req, collectionSlug: 'competicoes', operation: 'update', id: 1, previousValue: 'jim' }),
      ),
    ).resolves.toBe(true)
  })

  it('sem coleção ou sem payload no req, fica só a regra de formato', async () => {
    const validar = comSlugLivre(() => true)
    await expect(validar('qualquer', { req: {} } as unknown as Opcoes)).resolves.toBe(true)
    const { count, req } = fakeReq(1)
    await expect(validar('qualquer', { req } as unknown as Opcoes)).resolves.toBe(true)
    expect(count).not.toHaveBeenCalled()
  })
})
