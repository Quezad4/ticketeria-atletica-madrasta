// Inicia o `next dev` na porta definida no .env (PORT).
// O Next só lê o .env depois de escolher a porta, então carregamos antes,
// com a mesma regra do Next (@next/env). Variáveis já definidas no
// ambiente têm prioridade sobre o .env.
import nextEnv from '@next/env'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'

nextEnv.loadEnvConfig(process.cwd(), true)

const require = createRequire(import.meta.url)
const nextBin = require.resolve('next/dist/bin/next')

const child = spawn(process.execPath, [nextBin, 'dev', ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: process.env,
})

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => child.kill(signal))
}

child.on('exit', (code, signal) => {
  process.exit(code ?? (signal ? 1 : 0))
})
