// Cria as 5 competições do menu (Jim, Maior Inter, Interbixos, Intermed e
// Copinha) no banco do .env, se ainda não existirem. Pode rodar de novo sem
// duplicar nada.
//
//   npm run payload -- run scripts/seed-competicoes.ts
import { getPayload } from 'payload'

import config from '../src/payload.config'
import { seedCompeticoes } from '../src/lib/seed-competicoes'

const payload = await getPayload({ config })

try {
  const { criadas, existentes } = await seedCompeticoes(payload)
  console.log(`Competições criadas: ${criadas.length ? criadas.join(', ') : 'nenhuma'}`)
  console.log(`Já existiam: ${existentes.length ? existentes.join(', ') : 'nenhuma'}`)
} finally {
  await payload.destroy()
}
