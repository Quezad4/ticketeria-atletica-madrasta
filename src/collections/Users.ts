import type { CollectionConfig } from 'payload'

import { exigirSenhaMinima } from '../lib/senha'

// Usuários do painel /admin (coleção padrão do Payload).
// Sem `access` customizado: o padrão do Payload só permite ler, criar, editar
// e apagar com usuário logado. Não há cadastro público; o único caminho sem
// login é a tela de criação do primeiro usuário, que o Payload só mostra
// enquanto a coleção está vazia. Papéis (admin, portaria, comprador) ficam
// para a Fase 2.
//
// Segurança do login (issue #20):
// - senha com pelo menos 12 caracteres na criação e em toda troca de senha
//   (src/lib/senha.ts), e não pode ser só de espaços (issue #42); quem já
//   tem senha continua entrando;
// - depois de 5 senhas erradas seguidas, o login fica bloqueado por 10
//   minutos. São os padrões atuais do Payload, escritos aqui para não mudarem
//   sem ninguém ver numa atualização.
export const LOGIN_TENTATIVAS_MAXIMAS = 5
export const LOGIN_TEMPO_DE_BLOQUEIO_MS = 10 * 60 * 1000

export const Users: CollectionConfig = {
  slug: 'users',
  admin: {
    useAsTitle: 'email',
  },
  auth: {
    maxLoginAttempts: LOGIN_TENTATIVAS_MAXIMAS,
    lockTime: LOGIN_TEMPO_DE_BLOQUEIO_MS,
  },
  hooks: {
    beforeOperation: [exigirSenhaMinima],
  },
  fields: [],
}
