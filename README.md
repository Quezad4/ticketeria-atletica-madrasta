# ticketeria-atletica-madrasta

## Como rodar o projeto

Stack: Next.js (App Router) + TypeScript + Payload CMS 3 (painel em `/admin`) +
PostgreSQL + Tailwind CSS, com Vitest e Playwright. Detalhes e regras no
[AGENTS.md](AGENTS.md); escopo do produto em [docs/PRODUTO.md](docs/PRODUTO.md).

### Pré-requisitos

- Node.js 22.23.5+, 24.22.3+ ou 26.13.1+ (o CI usa a LTS atual) e npm
- Docker com o container compartilhado `madrasta-postgres` rodando na porta 5432
  (iniciado pelo Mateus; não suba outro)

### 1. Criar o seu banco

Cada papel usa o próprio banco: `madrasta_dev`, `madrasta_qa`,
`madrasta_security` ou `madrasta_reviewer`. Se o seu ainda não existir:

```bash
docker exec madrasta-postgres createdb -U postgres madrasta_<papel>
```

### 2. Configurar o `.env`

```bash
cp .env.example .env
```

Preencha o `.env` (ele nunca vai para o Git):

| Variável | O que colocar |
|---|---|
| `DATABASE_URI` | `postgres://<usuario>:<senha>@localhost:5432/madrasta_<papel>` |
| `PAYLOAD_SECRET` | Um valor aleatório só seu: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `PORT` | A porta do seu papel: DEV 3000, QA 3001, Security 3002, Reviewer 3003 |
| `E2E_BASE_URL` | Opcional. Vazio = `http://localhost:<PORT>` |
| `EMAIL_REMETENTE` | Opcional fora de produção. Remetente dos e-mails: `Nome <endereco@dominio>` |
| `EMAIL_PASTA_LOCAL` | Opcional. Pasta dos e-mails locais: caminho absoluto, fora do projeto. Vazia = `<sua pasta pessoal>/.madrasta-emails/<clone>` |
| `EMAIL_LOCAL_NO_BUILD_DE_CI` | Deixe vazia. Só o CI usa |
| `ENTRAR_PROXY_CONFIAVEL` | Deixe vazia. Só vale em produção: `1` liga o `/entrar` atrás de um proxy confiável (veja abaixo) |

### 3. Instalar

```bash
npm ci
npx playwright install chromium   # só na primeira vez, para os testes e2e
```

### 4. Rodar

```bash
npm run dev
```

- Site: `http://localhost:<PORT>`
- Painel: `http://localhost:<PORT>/admin`. Com o banco vazio, ele pede para
  criar o primeiro usuário; depois disso, só com login.

O servidor escuta só na própria máquina (`127.0.0.1`): `localhost` e
`127.0.0.1` funcionam, mas outros computadores da rede não conseguem abrir
o site nem o painel.

No modo dev, o Payload cria e atualiza as tabelas do banco sozinho.

Logo, contato, redes sociais e textos do rodapé ficam em **Configurações do
site** no painel. As imagens enviadas ao painel (coleção Mídia) ficam na pasta
`media/` do projeto, que o git ignora.

A **Diretoria** é cadastrada no painel, um registro por pessoa em cada gestão
(ano). A página `/diretoria` mostra só a gestão mais recente.

Visitante sem login vê só o que aparece no site, também pela API e pelo
endereço dos arquivos:
- da Diretoria, só os membros da gestão mais recente. Ao cadastrar uma gestão
  nova, a anterior deixa de ser pública sozinha;
- da Mídia, só as imagens em uso: logo do site, logos de patrocinadores,
  imagens de Modalidades, Competições e Páginas e fotos da gestão atual.
  Foto usada só por gestões anteriores, de membro excluído ou ainda não
  usada fica visível só no painel.

Campo de imagem novo numa coleção ou global precisa entrar em
`src/lib/midia-publica.ts`; o teste `midia-publica.test.ts` avisa se faltar.

As **Modalidades** são cadastradas no painel e aparecem em `/modalidades`,
na ordem do campo ordem.

As 5 competições do menu (Jim, Maior Inter, Interbixos, Intermed e Copinha)
são criadas pelo seed. Rode uma vez em cada banco novo:

```bash
npm run payload -- run scripts/seed-competicoes.ts
```

Ele só cria as que faltam (busca pelo slug): rodar de novo não duplica nada e
não mexe no que já foi editado no painel. O texto, as imagens e as datas de
cada competição são preenchidos depois em **Competições** no painel.
O slug dessas 5 não pode ser alterado e elas não podem ser excluídas, porque
o menu do site aponta para elas; nome, texto, datas, imagens e ordem
continuam editáveis.

As **Páginas** são textos editáveis no painel (título, slug, conteúdo e imagem
de destaque). Cada uma abre em `/<slug>`: crie a de slug `associacao` para a
`/associacao` funcionar. Slugs que já são rotas do site (`admin`, `api`,
`competicoes`, `diretoria`, `modalidades`) ou coleções do Payload (`media`,
`patrocinadores`) são recusados; quem criar uma rota nova acrescenta o nome
em `SLUGS_RESERVADOS` (`src/lib/paginas.ts`).

A `/contato` mostra o e-mail, o telefone e as redes das **Configurações do
site** e, se existir a Página de slug `contato`, o texto dela acima. Ela não
tem formulário.

Os **Patrocinadores** são cadastrados no painel (nome, logo, link, ordem e
ativo). A faixa de logos da página inicial mostra só os ativos, na ordem do
campo ordem; sem nenhum ativo, a faixa não aparece.
Uma imagem da Mídia que é logo de algum patrocinador (ativo ou inativo) não
pode ser apagada: troque o logo ou exclua o patrocinador antes.

A **página inicial** mostra, nesta ordem: o destaque e o "Quem somos" do
global **Página inicial** (editado no painel), as chamadas para Diretoria,
Modalidades e Competições, os cards das competições e a faixa de
patrocinadores. Seção sem conteúdo não aparece; sem destaque, o topo mostra só
o nome da Atlética. O botão do destaque só aparece com texto e link, e o link
precisa ser um endereço do site que existe (como `/modalidades` ou
`/associacao`) ou um link completo com `https://`. Se a página do link for
apagada depois, o botão some da home.

### 5. Testar

```bash
npm run lint       # ESLint
npm test           # testes unitários (Vitest)
npm run test:e2e   # testes e2e (Playwright); sobe o npm run dev se a porta estiver livre
npm run build      # build de produção
```

Os e2e de `configuracoes.e2e.spec.ts` usam o banco do seu `.env`: criam um
usuário e uma imagem temporários, mudam as Configurações do site e, no fim,
devolvem tudo como estava. Eles rodam depois dos outros e2e, não em paralelo.
O `contato.e2e.spec.ts` também muda as Configurações (e a Página `contato`)
e devolve tudo no fim; roda por último, depois do `configuracoes`.

O `paginas.e2e.spec.ts` cria páginas temporárias e apaga tudo no fim. Se a
Página `associacao` não existir, ele cria uma e apaga no fim; se existir,
usa a que está lá sem mexer.

Os e2e de `diretoria.e2e.spec.ts` também usam o seu banco: criam membros
fictícios numa gestão mais nova que as cadastradas, uma modalidade e fotos de
teste, e apagam tudo no fim.

Os e2e de `modalidades.e2e.spec.ts` também usam o seu banco: criam
modalidades fictícias, com sufixo aleatório no nome, e apagam tudo no fim.

O `competicoes.e2e.spec.ts` roda o seed antes dos testes e, no fim, apaga os
dados temporários. As 5 competições do menu ficam no banco, como ficariam
rodando o seed à mão.

Os e2e de `patrocinadores.e2e.spec.ts` também usam o seu banco: criam
patrocinadores fictícios, com sufixo aleatório no nome, e apagam tudo no fim.
Por alguns segundos, a faixa da página inicial mostra esses logos de teste.

O `pagina-inicial.e2e.spec.ts` muda a Página inicial e cria um usuário, imagens,
uma Página e uma competição temporários. No fim, devolve a Página inicial como
estava e apaga o resto. Roda por último, depois do `contato`, porque outros
e2e também abrem a home.

### E-mails em desenvolvimento e nos testes

Nenhum e-mail sai do computador fora de produção. Todo envio passa por um
único ponto do código (`src/lib/email.ts`), que grava cada e-mail como um
arquivo `.json` numa pasta privada, fora do projeto (nada servido pelo site
nem versionado): `<sua pasta pessoal>/.madrasta-emails/<clone>-<código>`, ou
a pasta de `EMAIL_PASTA_LOCAL`. Cada clone tem a sua pasta.

Para ver os e-mails enviados (DEV, QA, Mateus):

```bash
npm run payload -- run scripts/emails-locais.ts
```

O comando mostra o caminho da pasta e lista os e-mails (data, destinatário,
assunto e arquivo). Abra o arquivo para ler o e-mail inteiro: `de`, `para`,
`assunto`, `texto` e/ou `html`.

Limites da pasta: a cada envio, saem os e-mails com mais de 24 horas e, se
passar de 200, os mais antigos; cada e-mail tem até 256 KB. Temporários
abandonados (mais de 1 minuto) também saem. A limpeza só mexe nos arquivos
que ela mesma grava.

O log do servidor registra só que um e-mail foi enviado
(`{"categoria":"email.enviado","id":"...","destino":"pasta-local"}`), nunca o
destinatário, o assunto ou o conteúdo. O `id` é o mesmo do nome do arquivo.

Os e2e leem os e-mails com `tests/e2e/emails.ts` (`emailsPara(email)`).

Em produção (`NODE_ENV=production`, ou seja, `next build` + `next start`), o
destino local fica desligado e o envio falha com um erro no log
(`email.sem-configuracao`) até o serviço de e-mail de produção ser
configurado. A única exceção é o build do CI: com `CI=true` e
`EMAIL_LOCAL_NO_BUILD_DE_CI=1`. Para rodar os e2e contra o build de produção
na sua máquina, como no CI:

```bash
CI=1 EMAIL_LOCAL_NO_BUILD_DE_CI=1 ENTRAR_PROXY_CONFIAVEL=1 EMAIL_REMETENTE="Atlética Madrasta CI <nao-responda@example.com>" npm run test:e2e
```

### Entrada do comprador por código (`/entrar`)

O comprador informa o e-mail em `/entrar` e recebe um código de 6 dígitos
(issue #62). Para testar na sua máquina: abra `http://localhost:<PORT>/entrar`,
peça o código e leia o e-mail com o comando da seção acima.

- O código vale por 10 minutos, e só o último pedido vale. No banco, fica só
  o hash (coleção interna `codigos-de-entrada`, que nem o admin vê).
- Limites: um novo código para o mesmo e-mail só depois de 60 segundos, e no
  máximo 5 pedidos por hora para o mesmo e-mail e para o mesmo IP. Para
  liberar o seu e-mail durante o desenvolvimento, apague os registros da
  coleção interna `pedidos-de-codigo` no seu banco.
- O servidor aceita só endereços comuns (issue #76): antes do @, letras sem
  acento, números e `.`, `_`, `%`, `+`, `-`; o domínio com rótulos válidos e
  sem ponto no fim. Endereços com `<`, `>`, vírgula, aspas ou acentos recebem
  a mensagem de e-mail inválido. Com `+`, o código vai para o endereço
  digitado, mas os limites por e-mail contam a caixa sem o `+`:
  `fulana+1@` e `fulana+2@` dividem o limite de `fulana@`.
- O IP vem do último endereço do cabeçalho `x-forwarded-for`. Em produção, o
  site precisa ficar atrás de um proxy que acrescente ou reescreva esse
  cabeçalho (a Vercel e o nginx com `proxy_add_x_forwarded_for` fazem isso);
  sem proxy, quem envia o cabeçalho escolhe o IP, e só o limite por e-mail
  continua valendo.
- Por isso, em produção (`NODE_ENV=production`), o `/entrar` fica desligado
  até `ENTRAR_PROXY_CONFIAVEL=1`, que quem faz o deploy só deve usar com esse
  proxy no lugar (a escolha do proxy fica na issue #75). Sem ela, a tela avisa
  que a entrada está indisponível no momento, nenhum código é gerado, nada é
  gravado e o log registra só a categoria
  `entrar.indisponivel.sem-proxy-confiavel`. Em desenvolvimento e nos testes,
  nada muda. O CI liga a variável para os e2e no build de produção, que enviam
  o próprio `x-forwarded-for`.

### Outros comandos

- `npm run generate:types`: atualiza `src/payload-types.ts` depois de mudar coleções.
- `npm run generate:importmap`: atualiza o mapa de componentes do painel.
