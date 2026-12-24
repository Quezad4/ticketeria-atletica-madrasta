# AGENTS.md

Regras do projeto para todos os agentes. Em conflito com a sua instrução
de papel, este arquivo vale para regras do projeto; a instrução vale para
o seu papel.

Escopo, papéis de usuário e regras de negócio: leia docs/PRODUTO.md.

## Stack
- Next.js (App Router) + TypeScript em modo strict
- Payload CMS 3, rodando dentro do Next.js; painel em /admin
- PostgreSQL (adapter @payloadcms/db-postgres)
- Tailwind CSS
- Vitest (testes unitários) e Playwright (testes e2e)
- Mercado Pago Checkout Pro (a partir da fase 4)
- Gerenciador de pacotes: npm

## Ambiente local
- Postgres: existe UM container compartilhado na máquina, chamado
  madrasta-postgres, na porta 5432, iniciado pelo Mateus. Não suba outro.
- Cada agente usa o próprio banco: madrasta_<papel>
  (madrasta_dev, madrasta_qa, madrasta_security, madrasta_reviewer).
  Se o seu não existir: docker exec madrasta-postgres createdb -U postgres madrasta_<papel>
- Cada agente usa a própria porta para o servidor local:
  DEV 3000, QA 3001, Security 3002, Reviewer 3003.
- Configuração local em .env (nunca commitado), copiado de .env.example.
  Gere um PAYLOAD_SECRET aleatório só para o seu ambiente.

## Comandos
- instalar: npm ci
- rodar local: npm run dev
- lint: npm run lint
- testes unitários: npm test
- testes e2e: npm run test:e2e
- build: npm run build

## Sincronização (obrigatório)
Seu clone fica desatualizado sempre que outro agente ou o Mateus faz merge.
Inclusive este arquivo: regras velhas no seu clone = regras erradas.
- Antes de começar uma tarefa nova:
  git fetch origin && git switch develop && git pull --ff-only
  e só então crie a sua branch.
- Antes de revisar ou testar um PR: gh pr checkout <número>
  (se já estiver na branch, git pull).
- Antes de commitar numa branch que outro agente também usa
  (ex.: QA adicionando testes na branch do DEV): git pull primeiro.
- Se a develop avançou enquanto o seu PR está aberto, atualize com
  git merge origin/develop (não use rebase).
- Nunca use git push --force em branch que outro agente usa.

## Branches e PRs
- main: produção. Só o Mateus faz merge.
- develop: integração. Só o Reviewer faz merge (squash).
- Trabalho em branches a partir da develop:
  feature/<issue>-<descricao-curta> ou fix/<issue>-<descricao-curta>
- Todo PR aponta para a develop e referencia a issue (Closes #N).
- Commits no padrão: feat:, fix:, test:, docs:, chore:

## Aprovação
Um PR só entra na develop com as labels qa-ok, security-ok e pm-ok,
CI verde e review do Reviewer sem pendências.
Se houver commit novo depois de uma aprovação, quem aprovou precisa
conferir de novo. O Reviewer confere na timeline do PR se cada label
foi aplicada depois do último commit; se não foi, não faz o merge.

## Atenção redobrada (Reviewer e Security)
Mudanças nestes pontos exigem justificativa no PR e revisão cuidadosa:
- scripts do package.json (lint, test, build);
- controle de acesso (access) das coleções do Payload;
- qualquer código de pagamento, webhook, emissão ou check-in de ingresso;
- qualquer campo que armazene dados pessoais.

## Proibido
- Push direto em main ou develop.
- Commitar .env, tokens, senhas ou chaves (use .env.example).
- Usar credenciais de produção do Mercado Pago.
- Desativar, pular ou afrouxar testes para o CI passar.
- Aplicar label de aprovação que não é do seu papel.
- Mais de 3 rodadas de revisão no mesmo PR sem escalar para o PM.
