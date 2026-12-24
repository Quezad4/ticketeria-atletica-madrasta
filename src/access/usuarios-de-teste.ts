import type { Access } from 'payload'

// Usuários de mentira para os testes unitários das regras de acesso (issue #59).
// Fica fora dos *.test.ts para ser reaproveitado por eles.

type AccessArgs = Parameters<Access>[0]

export const USUARIO_ADMIN = { id: 1, email: 'admin@example.com', collection: 'users', papel: 'admin' }
export const USUARIO_PORTARIA = { id: 2, email: 'portaria@example.com', collection: 'users', papel: 'portaria' }
/** Usuário de antes da #59, sem papel: não pode valer como admin. */
export const USUARIO_SEM_PAPEL = { id: 3, email: 'antigo@example.com', collection: 'users' }

const comUsuario = (user: unknown) => ({ req: { user } }) as unknown as AccessArgs

export const visitante = comUsuario(null)
export const admin = comUsuario(USUARIO_ADMIN)
export const portaria = comUsuario(USUARIO_PORTARIA)
export const semPapel = comUsuario(USUARIO_SEM_PAPEL)
