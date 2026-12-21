import type { CollectionConfig } from 'payload'

// Usuários do painel /admin (coleção padrão do Payload).
// Sem `access` customizado: o padrão do Payload só permite ler, criar, editar
// e apagar com usuário logado. Não há cadastro público; o único caminho sem
// login é a tela de criação do primeiro usuário, que o Payload só mostra
// enquanto a coleção está vazia. Papéis (admin, portaria, comprador) ficam
// para a Fase 2.
export const Users: CollectionConfig = {
  slug: 'users',
  admin: {
    useAsTitle: 'email',
  },
  auth: true,
  fields: [],
}
