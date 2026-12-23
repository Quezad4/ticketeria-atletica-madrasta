// Cria (ou atualiza) as tabelas do banco do .env a partir da config do Payload
// e encerra. Faz o mesmo que o `npm run dev` faz ao subir: fora de produção, o
// Payload compara a config com o banco e aplica a diferença (push do schema).
//
// O `next start` não faz isso, porque roda em produção. Por isso os testes e2e
// contra o build de produção (scripts/e2e-server.mjs, issue #50) rodam este
// script antes, para o banco vazio do CI ganhar as tabelas.
//
//   npm run payload -- run scripts/criar-schema.ts
import { getPayload } from 'payload'

import config from '../src/payload.config'

if (process.env.NODE_ENV === 'production') {
  // Em produção o Payload não faz o push, e o script terminaria sem criar nada.
  throw new Error('criar-schema: rode sem NODE_ENV=production. O push do schema é só para bancos de teste.')
}

const payload = await getPayload({ config })
await payload.destroy()
console.log('Schema do banco pronto.')
