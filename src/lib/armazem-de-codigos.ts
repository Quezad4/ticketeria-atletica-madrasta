import type { Payload } from 'payload'

import { COLECAO_CODIGOS_DE_ENTRADA, COLECAO_PEDIDOS_DE_CODIGO } from '../collections/EntradaDoComprador'
import { JANELA_DO_LIMITE_MS } from './entrar-textos'
import type { ArmazemDeCodigos, RegistroDePedido } from './codigo-de-entrada'

// Pedidos e códigos de entrada nas coleções internas do Payload (issue #62).
// Todas as operações passam por cima do access (overrideAccess), porque as
// coleções recusam tudo pela API: só o servidor mexe nelas. As exclusões vão
// direto ao banco (payload.db.deleteMany), num único DELETE: as coleções não
// têm hooks, e o payload.delete buscaria e apagaria registro por registro.

function paraRegistro(doc: { id: number | string; chave: string; pedidoEm: string }): RegistroDePedido {
  return { id: doc.id, chave: doc.chave, pedidoEm: new Date(doc.pedidoEm) }
}

export function armazemDoPayload(payload: Payload): ArmazemDeCodigos {
  return {
    async limparVencidos(agora) {
      await payload.db.deleteMany({
        collection: COLECAO_PEDIDOS_DE_CODIGO,
        where: { pedidoEm: { less_than_equal: new Date(agora.getTime() - JANELA_DO_LIMITE_MS).toISOString() } },
      })
      await payload.db.deleteMany({
        collection: COLECAO_CODIGOS_DE_ENTRADA,
        where: { expiraEm: { less_than_equal: agora.toISOString() } },
      })
    },

    async registrarPedido(chave, pedidoEm) {
      const doc = await payload.create({
        collection: COLECAO_PEDIDOS_DE_CODIGO,
        data: { chave, pedidoEm: pedidoEm.toISOString() },
        overrideAccess: true,
      })
      return paraRegistro(doc)
    },

    async pedidosDesde(chaves, desde) {
      const { docs } = await payload.find({
        collection: COLECAO_PEDIDOS_DE_CODIGO,
        where: { and: [{ chave: { in: [...chaves] } }, { pedidoEm: { greater_than: desde.toISOString() } }] },
        pagination: false,
        depth: 0,
        overrideAccess: true,
      })
      return docs.map(paraRegistro)
    },

    async apagarPedidos(ids) {
      await payload.db.deleteMany({
        collection: COLECAO_PEDIDOS_DE_CODIGO,
        where: { id: { in: [...ids] } },
      })
    },

    async trocarCodigo({ emailHash, codigoHash, expiraEm }) {
      await payload.db.deleteMany({
        collection: COLECAO_CODIGOS_DE_ENTRADA,
        where: { emailHash: { equals: emailHash } },
      })
      const doc = await payload.create({
        collection: COLECAO_CODIGOS_DE_ENTRADA,
        data: { emailHash, codigoHash, expiraEm: expiraEm.toISOString(), tentativas: 0 },
        overrideAccess: true,
      })
      return doc.id
    },

    async apagarCodigo(id) {
      await payload.db.deleteMany({ collection: COLECAO_CODIGOS_DE_ENTRADA, where: { id: { equals: id } } })
    },
  }
}
