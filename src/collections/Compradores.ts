import type { CollectionConfig } from 'payload'

import { apenasAdmin, ninguem } from '../access'
import { COLECAO_SESSOES_DE_COMPRADOR } from './EntradaDoComprador'

export const COLECAO_COMPRADORES = 'compradores'

// Compradores (issue #62, docs/PRODUTO.md): quem compra ingressos. Entram com
// um código enviado por e-mail, sem senha, e ficam fora da coleção users.
//
// - Não é uma coleção de login do Payload: o comprador não tem senha nem
//   sessão do painel, então nunca entra no /admin nem na /portaria (as duas
//   só aceitam contas da coleção users; src/access/index.ts e
//   src/lib/portaria.ts). A sessão do comprador (#63) é própria, num cookie
//   separado (src/lib/sessao-do-comprador.ts), e não vira req.user.
// - LGPD: guarda só o e-mail, a data de criação e a do último acesso. O
//   código de entrada fica em outra coleção, interna, e só como hash
//   (src/collections/EntradaDoComprador.ts).
// - O registro nasce quando o comprador confirma o código (#63), que também
//   atualiza o último acesso. Pedir um
//   código não cria nem consulta comprador nenhum, então quem digita um
//   e-mail errado ou de outra pessoa não deixa esse e-mail guardado aqui.
//
// Acesso: o admin vê a lista e pode apagar um comprador (pedido de exclusão
// de dados). Ninguém cria nem edita pela API ou pelo painel; só o servidor,
// pela Local API. Apagar um comprador apaga antes as sessões dele, e quem
// estava logado sai na próxima página.
export const Compradores: CollectionConfig = {
  slug: COLECAO_COMPRADORES,
  labels: { singular: 'Comprador', plural: 'Compradores' },
  typescript: { interface: 'Comprador' },
  admin: {
    useAsTitle: 'email',
    defaultColumns: ['email', 'createdAt', 'ultimoAcesso'],
    description:
      'Quem compra ingressos. Entra com um código enviado por e-mail, sem senha, e não acessa o painel nem a portaria. Guardamos só o e-mail e as datas (LGPD).',
  },
  access: {
    read: apenasAdmin,
    create: ninguem,
    update: ninguem,
    delete: apenasAdmin,
  },
  hooks: {
    beforeDelete: [
      async ({ id, req }) => {
        await req.payload.db.deleteMany({
          collection: COLECAO_SESSOES_DE_COMPRADOR,
          where: { comprador: { equals: id } },
          req,
        })
      },
    ],
  },
  timestamps: true,
  fields: [
    {
      name: 'email',
      label: 'E-mail',
      type: 'email',
      required: true,
      unique: true,
      index: true,
      admin: { readOnly: true },
    },
    {
      name: 'ultimoAcesso',
      label: 'Último acesso',
      type: 'date',
      admin: { readOnly: true, date: { pickerAppearance: 'dayAndTime' } },
    },
  ],
}
