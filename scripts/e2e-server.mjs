// Sobe o site para os testes e2e contra o build de produção (issue #50). O
// playwright.config.ts usa este script no CI; fora do CI, segue o `npm run dev`.
//
// Por que o build de produção: o `next dev` compila cada rota na primeira
// visita. No runner do CI (4 CPUs), os testes do painel estouravam o limite
// de tempo enquanto o /admin compilava.
//
// Passos:
// 1. Cria as tabelas no banco (scripts/criar-schema.ts). O `next start` roda em
//    produção e, em produção, o Payload não cria o schema sozinho.
// 2. Inicia o `next start` do build que já existe em .next (o CI roda
//    `npm run build` antes), na PORT do .env e só em 127.0.0.1 (issue #19).
//
// keepAliveTimeout: o cliente HTTP do Playwright (`request`) reaproveita
// conexões sem prazo, e o Node fecha conexões paradas depois de 5 s (no Node
// 24, 5 s mais 1 s de folga). Uma requisição enviada bem quando o servidor
// fecha a conexão cai com ECONNRESET (usuarios, issue #50; reproduzido com
// pausas de 5,98 a 6,0 s entre duas requisições). Com o prazo maior que o
// teste mais longo (120 s), o servidor não fecha uma conexão que um teste
// ainda pode usar; o Playwright fecha as dele quando o teste acaba.
import nextEnv from '@next/env'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HOSTNAME = '127.0.0.1'
const KEEP_ALIVE_TIMEOUT_MS = 300_000

nextEnv.loadEnvConfig(process.cwd())

if (!existsSync(path.join(process.cwd(), '.next', 'BUILD_ID'))) {
  console.error('e2e-server: não há build de produção em .next. Rode `npm run build` antes.')
  process.exit(1)
}

const require = createRequire(import.meta.url)
// O pacote payload não exporta o bin.js; ele fica na raiz do pacote, um nível
// acima de dist/index.js.
const payloadBin = path.join(path.dirname(fileURLToPath(import.meta.resolve('payload'))), '..', 'bin.js')
const nextBin = require.resolve('next/dist/bin/next')

/** Roda um processo Node e espera terminar; falha se ele falhar. */
function run(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--no-deprecation', ...args], { stdio: 'inherit', env: process.env })
    child.on('error', reject)
    child.on('exit', (code, signal) =>
      code === 0 ? resolve() : reject(new Error(`${args.join(' ')} terminou com ${signal ?? `código ${code}`}`)),
    )
  })
}

try {
  await run([payloadBin, 'run', 'scripts/criar-schema.ts'])
} catch (error) {
  console.error(`e2e-server: não foi possível criar o schema do banco. ${error.message}`)
  process.exit(1)
}

const server = spawn(
  process.execPath,
  [nextBin, 'start', '--hostname', HOSTNAME, '--keepAliveTimeout', String(KEEP_ALIVE_TIMEOUT_MS)],
  { stdio: 'inherit', env: process.env },
)

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.kill(signal))
}

server.on('exit', (code, signal) => {
  process.exit(code ?? (signal ? 1 : 0))
})
