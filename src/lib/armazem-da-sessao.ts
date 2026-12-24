import type { Payload } from 'payload'

import { COLECAO_COMPRADORES } from '../collections/Compradores'
import { COLECAO_CODIGOS_DE_ENTRADA, COLECAO_SESSOES_DE_COMPRADOR } from '../collections/EntradaDoComprador'
import type { ArmazemDaSessao, CodigoEmTentativa } from './sessao-do-comprador'

// Confirmação do código e sessões do comprador nas coleções do Payload
// (issue #63). Tudo pela Local API com overrideAccess: as coleções recusam
// tudo pela REST e pelo GraphQL.
//
// tentarCodigo e usarCodigo são um único UPDATE ... WHERE ... RETURNING no
// banco (payload.db.updateOne com options.atomic, o mesmo recurso que o
// Payload usa no "esqueci a senha"): a condição e a mudança acontecem juntas,
// e dois envios ao mesmo tempo não passam pelos dois.

type DocDoCodigo = { id: number | string; emailHash: string; codigoHash: string; expiraEm: string; tentativas: number }

function paraCodigo(doc: DocDoCodigo): CodigoEmTentativa {
  return {
    id: doc.id,
    emailHash: doc.emailHash,
    codigoHash: doc.codigoHash,
    expiraEm: new Date(doc.expiraEm),
    tentativas: Number(doc.tentativas),
  }
}

export function armazemDaSessao(payload: Payload): ArmazemDaSessao {
  return {
    async tentarCodigo(emailHash, agora, maximo) {
      const doc = await payload.db.updateOne({
        collection: COLECAO_CODIGOS_DE_ENTRADA,
        where: {
          and: [
            { emailHash: { equals: emailHash } },
            { tentativas: { less_than: maximo } },
            { expiraEm: { greater_than: agora.toISOString() } },
            { usadoEm: { exists: false } },
          ],
        },
        data: { tentativas: { $inc: 1 } },
        options: { atomic: true },
      })
      return doc ? paraCodigo(doc as unknown as DocDoCodigo) : null
    },

    async usarCodigo(id, agora) {
      const doc = await payload.db.updateOne({
        collection: COLECAO_CODIGOS_DE_ENTRADA,
        where: { and: [{ id: { equals: id } }, { usadoEm: { exists: false } }] },
        data: { usadoEm: agora.toISOString() },
        options: { atomic: true },
      })
      return Boolean(doc)
    },

    async apagarCodigo(id) {
      await payload.db.deleteMany({ collection: COLECAO_CODIGOS_DE_ENTRADA, where: { id: { equals: id } } })
    },

    async salvarComprador(email, agora) {
      const { docs } = await payload.find({
        collection: COLECAO_COMPRADORES,
        where: { email: { equals: email } },
        limit: 1,
        depth: 0,
        overrideAccess: true,
      })
      if (docs[0]) {
        await payload.update({
          collection: COLECAO_COMPRADORES,
          id: docs[0].id,
          data: { ultimoAcesso: agora.toISOString() },
          overrideAccess: true,
        })
        return docs[0].id
      }
      const criado = await payload.create({
        collection: COLECAO_COMPRADORES,
        data: { email, ultimoAcesso: agora.toISOString() },
        overrideAccess: true,
      })
      return criado.id
    },

    async criarSessao({ tokenHash, comprador, expiraEm }) {
      await payload.create({
        collection: COLECAO_SESSOES_DE_COMPRADOR,
        data: { tokenHash, comprador: Number(comprador), expiraEm: expiraEm.toISOString() },
        overrideAccess: true,
      })
    },

    async limparSessoesVencidas(agora) {
      await payload.db.deleteMany({
        collection: COLECAO_SESSOES_DE_COMPRADOR,
        where: { expiraEm: { less_than_equal: agora.toISOString() } },
      })
    },

    async buscarSessao(tokenHash, agora) {
      const { docs } = await payload.find({
        collection: COLECAO_SESSOES_DE_COMPRADOR,
        where: { and: [{ tokenHash: { equals: tokenHash } }, { expiraEm: { greater_than: agora.toISOString() } }] },
        limit: 1,
        depth: 1,
        overrideAccess: true,
      })
      const comprador = docs[0]?.comprador
      // Sem o comprador (apagado pelo admin), a sessão não vale.
      if (!comprador || typeof comprador !== 'object') return null
      return { id: comprador.id, email: comprador.email }
    },

    async apagarSessao(tokenHash) {
      await payload.db.deleteMany({
        collection: COLECAO_SESSOES_DE_COMPRADOR,
        where: { tokenHash: { equals: tokenHash } },
      })
    },
  }
}
