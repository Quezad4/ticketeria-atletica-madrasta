import type { CollectionConfig } from 'payload'

import { ninguem } from '../access'

export const COLECAO_CODIGOS_DE_ENTRADA = 'codigos-de-entrada'
export const COLECAO_PEDIDOS_DE_CODIGO = 'pedidos-de-codigo'

// Coleções internas da entrada do comprador (issue #62). Só o servidor usa,
// pela Local API com overrideAccess (src/lib/armazem-de-codigos.ts).
//
// Ninguém lê, cria, edita ou apaga pela REST, e elas não existem no GraphQL
// nem no painel: nem o admin vê os códigos. Nenhum campo guarda o e-mail, o
// código ou o IP em texto; tudo é HMAC com chave derivada do PAYLOAD_SECRET
// (src/lib/codigo-de-entrada.ts). Os registros vencidos saem a cada pedido.

const SO_O_SERVIDOR = { read: ninguem, create: ninguem, update: ninguem, delete: ninguem } satisfies CollectionConfig['access']

/** Código de entrada válido de cada e-mail: só o último pedido (um por e-mail). */
export const CodigosDeEntrada: CollectionConfig = {
  slug: COLECAO_CODIGOS_DE_ENTRADA,
  labels: { singular: 'Código de entrada', plural: 'Códigos de entrada' },
  typescript: { interface: 'CodigoDeEntrada' },
  admin: { hidden: true },
  graphQL: false,
  access: SO_O_SERVIDOR,
  timestamps: false,
  fields: [
    // HMAC do e-mail. Único: só o último código pedido vale.
    { name: 'emailHash', type: 'text', required: true, unique: true, index: true },
    // HMAC do código, preso ao e-mail.
    { name: 'codigoHash', type: 'text', required: true },
    { name: 'expiraEm', type: 'date', required: true, index: true },
  ],
}

/** Pedidos de código da última hora, para os limites por e-mail e por IP. */
export const PedidosDeCodigo: CollectionConfig = {
  slug: COLECAO_PEDIDOS_DE_CODIGO,
  labels: { singular: 'Pedido de código', plural: 'Pedidos de código' },
  typescript: { interface: 'PedidoDeCodigo' },
  admin: { hidden: true },
  graphQL: false,
  access: SO_O_SERVIDOR,
  timestamps: false,
  fields: [
    // HMAC do e-mail ou do IP, com prefixos diferentes para os dois.
    { name: 'chave', type: 'text', required: true, index: true },
    { name: 'pedidoEm', type: 'date', required: true, index: true },
  ],
}
