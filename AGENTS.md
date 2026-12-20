# AGENTS.md

Regras do projeto para todos os agentes. Em conflito com a sua instrução
de papel, este arquivo vale para regras do projeto; a instrução vale para
o seu papel.

## Stack
A definir. Até lá, não crie código de aplicação; apenas tarefas de
documentação e configuração pedidas pelo PM.

## Comandos
A definir junto com a stack.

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
CI verde só é exigido quando o repositório tiver CI configurado; enquanto
não houver CI, essa exigência não se aplica.
Se houver commit novo depois de uma aprovação, quem aprovou precisa
conferir de novo. O Reviewer confere na timeline do PR se cada label
foi aplicada depois do último commit; se não foi, não faz o merge.

## Proibido
- Push direto em main ou develop.
- Commitar .env, tokens, senhas ou chaves (use .env.example).
- Desativar, pular ou afrouxar testes para o CI passar.
- Aplicar label de aprovação que não é do seu papel.
- Mais de 3 rodadas de revisão no mesmo PR sem escalar para o PM.
