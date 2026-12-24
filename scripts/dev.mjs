// Inicia o `next dev` na porta definida no .env (PORT), escutando só na
// própria máquina (127.0.0.1).
//
// Porta: o Next só lê o .env depois de escolher a porta, então carregamos
// antes, com a mesma regra do Next (@next/env). Variáveis já definidas no
// ambiente têm prioridade sobre o .env.
//
// Host: sem --hostname, o `next dev` escuta em todas as interfaces e qualquer
// pessoa na mesma rede poderia abrir o /admin e, com o banco vazio, criar o
// primeiro administrador (issue #19). Usamos 127.0.0.1 em vez de "localhost"
// porque "localhost" pode resolver só para IPv6 (::1) em algumas máquinas.
// O mesmo host está em DEV_HOSTNAME (src/lib/env.ts), usado pelos testes e2e.
import nextEnv from '@next/env'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'

const DEV_HOSTNAME = '127.0.0.1'

nextEnv.loadEnvConfig(process.cwd(), true)

const require = createRequire(import.meta.url)
const nextBin = require.resolve('next/dist/bin/next')

const child = spawn(
  process.execPath,
  [nextBin, 'dev', '--hostname', DEV_HOSTNAME, ...process.argv.slice(2)],
  {
    stdio: 'inherit',
    env: process.env,
  },
)

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal))
}

child.on('exit', (code, signal) => {
  process.exit(code ?? (signal ? 1 : 0))
})
