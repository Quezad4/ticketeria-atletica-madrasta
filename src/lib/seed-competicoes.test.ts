import { describe, expect, it } from 'vitest'

import { COMPETICOES_PADRAO } from './competicoes'
import { seedCompeticoes } from './seed-competicoes'

type Doc = { nome: string; slug: string; ordem: number }

/** Banco de mentira: guarda os documentos numa lista e busca pelo slug. */
function fakePayload(iniciais: Doc[] = []) {
  const docs = [...iniciais]
  const payload = {
    find: async ({ where }: { where: { slug: { equals: string } } }) => ({
      docs: docs.filter((doc) => doc.slug === where.slug.equals),
    }),
    create: async ({ data }: { data: Doc }) => {
      docs.push(data)
      return data
    },
  }
  return { docs, payload: payload as unknown as Parameters<typeof seedCompeticoes>[0] }
}

const TODOS = COMPETICOES_PADRAO.map((c) => c.slug)

describe('seed das competições', () => {
  it('no banco vazio, cria as 5 com nome, slug e ordem', async () => {
    const { docs, payload } = fakePayload()
    const resultado = await seedCompeticoes(payload)

    expect(resultado).toEqual({ criadas: TODOS, existentes: [] })
    expect(docs).toEqual(COMPETICOES_PADRAO.map(({ nome, slug, ordem }) => ({ nome, slug, ordem })))
  })

  it('rodar de novo não duplica nada', async () => {
    const { docs, payload } = fakePayload()
    await seedCompeticoes(payload)
    const segunda = await seedCompeticoes(payload)

    expect(segunda).toEqual({ criadas: [], existentes: TODOS })
    expect(docs).toHaveLength(5)
  })

  it('só cria as que faltam e não mexe nas que a diretoria já editou', async () => {
    const editada = { nome: 'JIM 2027', slug: 'jim', ordem: 9 }
    const { docs, payload } = fakePayload([editada])
    const resultado = await seedCompeticoes(payload)

    expect(resultado.existentes).toEqual(['jim'])
    expect(resultado.criadas).toEqual(TODOS.filter((slug) => slug !== 'jim'))
    expect(docs.filter((doc) => doc.slug === 'jim')).toEqual([editada])
  })
})
