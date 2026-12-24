import type { CollectionConfig } from 'payload'

import { COLECAO_USUARIOS, PAPEIS, apenasAdmin, ehAdmin, type Papel } from '../access'
import {
  escolherPapelNaCriacao,
  explicarRecusaDoUltimoAdmin,
  lerUsuarios,
  papelAoSalvar,
  protegerUltimoAdmin,
  protegerUltimoAdminEmLote,
  trocarPapel,
} from '../access/usuarios'
import { cookieDeSessaoSeguro } from '../lib/env'
import { exigirSenhaMinima } from '../lib/senha'

// Usuários do painel /admin (coleção padrão do Payload).
//
// Papéis (issue #59, docs/PRODUTO.md):
// - admin: entra no /admin, gerencia o conteúdo e os usuários;
// - portaria: não entra no /admin (vê a página "não autorizado" em português)
//   e não altera nada pela API. Vai usar a tela de check-in (#60).
// Só o admin cria, edita, desbloqueia e apaga usuários e escolhe o papel.
// Ninguém troca o próprio papel, e o último admin não pode virar portaria nem
// ser apagado (src/access/usuarios.ts). A portaria só lê o próprio cadastro.
//
// Não há cadastro público; o único caminho sem login é a tela de criação do
// primeiro usuário, que o Payload só mostra enquanto a coleção está vazia. O
// primeiro usuário sempre vira admin.
//
// Segurança do login (issue #20), igual para os dois papéis:
// - senha com pelo menos 12 caracteres na criação e em toda troca de senha
//   (src/lib/senha.ts), e não pode ser só de espaços (issue #42); quem já
//   tem senha continua entrando;
// - depois de 5 senhas erradas seguidas, o login fica bloqueado por 10
//   minutos. São os padrões atuais do Payload, escritos aqui para não mudarem
//   sem ninguém ver numa atualização;
// - o cookie de sessão sai com Secure no build de produção (ambientes com
//   HTTPS) e continua HttpOnly e SameSite=Lax (src/lib/env.ts, PR #70).
export const LOGIN_TENTATIVAS_MAXIMAS = 5
export const LOGIN_TEMPO_DE_BLOQUEIO_MS = 10 * 60 * 1000

/**
 * Papel de quem não tem um. É o valor padrão do campo e também do banco: ao
 * criar a coluna, o Payload grava esse padrão nos usuários que já existem, e
 * por isso todos viram admin sem perder o login. No painel, o admin vê o
 * campo já preenchido e escolhe o papel antes de salvar.
 */
export const PAPEL_PADRAO: Papel = 'admin'

const ROTULOS_DOS_PAPEIS: Record<Papel, string> = {
  admin: 'Admin',
  portaria: 'Portaria',
}

export const Users: CollectionConfig = {
  slug: COLECAO_USUARIOS,
  admin: {
    useAsTitle: 'email',
    defaultColumns: ['email', 'papel'],
  },
  auth: {
    maxLoginAttempts: LOGIN_TENTATIVAS_MAXIMAS,
    lockTime: LOGIN_TEMPO_DE_BLOQUEIO_MS,
    cookies: { secure: cookieDeSessaoSeguro(), sameSite: 'Lax' },
  },
  access: {
    // Quem pode entrar no /admin. Os demais veem a página "não autorizado".
    admin: ({ req }) => ehAdmin(req.user),
    read: lerUsuarios,
    create: apenasAdmin,
    update: apenasAdmin,
    delete: apenasAdmin,
    unlock: apenasAdmin,
  },
  hooks: {
    afterError: [explicarRecusaDoUltimoAdmin],
    beforeOperation: [exigirSenhaMinima, protegerUltimoAdminEmLote],
    beforeChange: [papelAoSalvar],
    beforeDelete: [protegerUltimoAdmin],
  },
  fields: [
    {
      name: 'papel',
      label: 'Papel',
      type: 'select',
      required: true,
      defaultValue: PAPEL_PADRAO,
      options: PAPEIS.map((value) => ({ value, label: ROTULOS_DOS_PAPEIS[value] })),
      access: {
        create: escolherPapelNaCriacao,
        update: trocarPapel,
      },
      admin: {
        position: 'sidebar',
        description: 'Admin entra no painel e gerencia tudo. Portaria não entra no painel: só vai usar a tela de check-in.',
      },
    },
  ],
}
