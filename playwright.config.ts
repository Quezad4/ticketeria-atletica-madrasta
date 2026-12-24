import nextEnv from '@next/env'
import { defineConfig, devices } from '@playwright/test'

import { resolveBaseUrl } from './src/lib/env'

// Carrega o .env do mesmo jeito que o Next.js, para usar a PORT e a
// E2E_BASE_URL de cada agente (DEV 3000, QA 3001, Security 3002, Reviewer 3003).
nextEnv.loadEnvConfig(process.cwd())

const baseURL = resolveBaseUrl(process.env)

export default defineConfig({
  testDir: './tests/e2e',
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      testIgnore: /(configuracoes|contato|pagina-inicial|entrar|minha-conta)\.e2e\.spec\.ts/,
    },
    {
      // Pedido do código de entrada (issue #62): envia e-mails. Roda depois do
      // projeto chromium, nunca junto com o email.e2e.spec.ts, que troca a
      // pasta de e-mails por um arquivo durante um dos testes.
      name: 'chromium-entrar',
      use: { ...devices['Desktop Chrome'] },
      testMatch: /entrar\.e2e\.spec\.ts/,
      dependencies: ['chromium'],
    },
    {
      // Confirmação do código e conta do comprador (issue #63): também envia
      // e-mails. Roda depois do chromium-entrar, pelo mesmo motivo dele.
      name: 'chromium-minha-conta',
      use: { ...devices['Desktop Chrome'] },
      testMatch: /minha-conta\.e2e\.spec\.ts/,
      dependencies: ['chromium-entrar'],
    },
    {
      // Estes testes mudam as Configurações do site (logo, rodapé), que
      // aparecem em todas as páginas. Rodam depois dos demais, e não em
      // paralelo com eles, para um não ver o estado temporário do outro.
      name: 'chromium-configuracoes',
      use: { ...devices['Desktop Chrome'] },
      testMatch: /configuracoes\.e2e\.spec\.ts/,
      dependencies: ['chromium'],
    },
    {
      // A /contato também muda as Configurações do site (e-mail, telefone,
      // redes). Roda depois do projeto acima, nunca junto com ele.
      name: 'chromium-contato',
      use: { ...devices['Desktop Chrome'] },
      testMatch: /contato\.e2e\.spec\.ts/,
      dependencies: ['chromium-configuracoes'],
    },
    {
      // A Página inicial muda o conteúdo da home, que outros testes também
      // abrem. Roda por último, sozinha.
      name: 'chromium-pagina-inicial',
      use: { ...devices['Desktop Chrome'] },
      testMatch: /pagina-inicial\.e2e\.spec\.ts/,
      dependencies: ['chromium-contato'],
    },
  ],
  webServer: {
    // No CI, contra o build de produção (issue #50): o `next dev` compila cada
    // rota na primeira visita e, no runner de 4 CPUs, os testes do painel
    // estouravam o tempo. O scripts/e2e-server.mjs cria as tabelas no banco
    // vazio e sobe o `next start` do build que o CI já fez.
    // Fora do CI, segue o servidor de desenvolvimento.
    command: process.env.CI ? 'node scripts/e2e-server.mjs' : 'npm run dev',
    url: baseURL,
    reuseExistingServer: !process.env.CI,
    // A primeira compilação do /admin no modo dev pode demorar.
    timeout: 180_000,
  },
})
