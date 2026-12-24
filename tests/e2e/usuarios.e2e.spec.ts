import { expect, type Page, type Response, test } from '@playwright/test'
import { pbkdf2Sync, randomBytes } from 'crypto'
import { getPayload, type Payload } from 'payload'

import { LOGIN_TEMPO_DE_BLOQUEIO_MS } from '../../src/collections/Users'
import { MENSAGEM_SENHA_CURTA, MENSAGEM_SENHA_NAO_TEXTO, MENSAGEM_SENHA_SO_ESPACOS } from '../../src/lib/senha'
import config from '../../src/payload.config'

// Senha mínima e bloqueio de login dos usuários do painel (issue #20).
//
// Cada teste usa os próprios usuários temporários (criados pela Local API do
// Payload, no banco do seu .env) e apaga todos no fim. O bloqueio vale por
// usuário, então não afeta os outros specs que rodam em paralelo.

const SLUG = 'users'
const suffix = randomBytes(4).toString('hex')

/** Senha aleatória de 24 caracteres. */
const senhaForte = () => randomBytes(18).toString('base64url')
const SENHA_DE_11 = 'abcdefghijk'
const SENHA_DE_12 = 'abcdefghijkl'

const admin = { email: `e2e-usuarios-${suffix}@example.com`, password: senhaForte() }

let payload: Payload
const criados: (number | string)[] = []

test.beforeAll(async ({ request }) => {
  // Faz o servidor de dev subir o Payload antes da Local API deste processo.
  expect((await request.get('/api/users')).status()).toBe(403)

  process.env.DISABLE_PAYLOAD_HMR = 'true'
  payload = await getPayload({ config, key: 'e2e-usuarios' })
  criados.push((await payload.create({ collection: SLUG, data: { ...admin, papel: 'admin' } })).id)
})

test.afterAll(async () => {
  if (criados.length === 0) return
  // Os testes do painel abrem usuários para edição, e o Payload guarda uma
  // trava de edição em nome de quem abriu. Apaga as travas antes dos usuários.
  await payload.delete({
    collection: 'payload-locked-documents',
    where: { 'user.value': { in: criados } },
    overrideAccess: true,
  })
  await payload.delete({ collection: SLUG, where: { id: { in: criados } } })
})

async function novoUsuario(nome: string, password = senhaForte()) {
  const email = `e2e-usuarios-${nome}-${suffix}@example.com`
  const { id } = await payload.create({ collection: SLUG, data: { email, password, papel: 'admin' } })
  criados.push(id)
  return { id, email, password }
}

async function quantos(email: string) {
  return (await payload.find({ collection: SLUG, where: { email: { equals: email } } })).totalDocs
}

/** Contagem de erros e fim do bloqueio (campos ocultos do Payload). */
async function bloqueio(id: number | string) {
  const usuario = await payload.findByID({ collection: SLUG, id, showHiddenFields: true })
  return { lockUntil: usuario.lockUntil ?? null, loginAttempts: usuario.loginAttempts ?? null }
}

/**
 * Espera os campos de senha saírem do estado de erro. Depois de um 400, o
 * Payload marca a senha e a confirmação como inválidas e só as libera quando
 * a sincronização do formulário volta. Um clique antes disso é barrado no
 * navegador ("Please correct invalid fields.") e não envia nada (issue #50).
 */
async function esperarSenhasSemErro(page: Page) {
  for (const classe of ['password', 'confirm-password']) {
    const campo = page.locator(`.field-type.${classe}`).first()
    await expect(campo).toBeVisible()
    await expect(campo).not.toHaveClass(/\berror\b/)
  }
}

async function entrarNoPainel(page: Page, email: string, password: string) {
  await page.goto('/admin/login')
  await page.locator('input[name="email"]').fill(email)
  await page.locator('input[name="password"]').fill(password)
  await page.locator('button[type="submit"]').click()
  await expect(page).not.toHaveURL(/\/admin\/login/, { timeout: 15_000 })
}

test('API: senha com menos de 12 caracteres é recusada na criação, com mensagem em português', async ({
  request,
}) => {
  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)

  for (const password of ['abc', SENHA_DE_11]) {
    const email = `e2e-usuarios-curta-${password.length}-${suffix}@example.com`
    const res = await request.post(`/api/${SLUG}`, { data: { email, password } })
    if (res.status() === 201) criados.push((await res.json()).doc.id)
    expect(res.status(), password).toBe(400)
    const corpo = await res.json()
    expect(corpo.errors[0].data.errors).toEqual([expect.objectContaining({ message: MENSAGEM_SENHA_CURTA, path: 'password' })])
    expect(await quantos(email)).toBe(0)
  }

  // Pela Local API (o caminho que o primeiro usuário usa por dentro) também.
  const email = `e2e-usuarios-local-${suffix}@example.com`
  const erro = await payload.create({ collection: SLUG, data: { email, password: SENHA_DE_11, papel: 'admin' } }).catch((e: unknown) => e)
  expect(erro).toMatchObject({ status: 400, data: { errors: [{ message: MENSAGEM_SENHA_CURTA, path: 'password' }] } })
  expect(await quantos(email)).toBe(0)
})

test('API: senha de 12 caracteres é aceita e entra no login', async ({ request }) => {
  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)

  const email = `e2e-usuarios-doze-${suffix}@example.com`
  const res = await request.post(`/api/${SLUG}`, { data: { email, password: SENHA_DE_12 } })
  expect(res.status()).toBe(201)
  criados.push((await res.json()).doc.id)

  const login = await request.post('/api/users/login', { data: { email, password: SENHA_DE_12 } })
  expect(login.status()).toBe(200)
})

test('API: troca para senha curta é recusada e a senha antiga continua valendo', async ({ request }) => {
  const usuario = await novoUsuario('troca')
  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)

  const curta = await request.patch(`/api/${SLUG}/${usuario.id}`, { data: { password: SENHA_DE_11 } })
  expect(curta.status()).toBe(400)
  expect(JSON.stringify(await curta.json())).toContain(MENSAGEM_SENHA_CURTA)

  // Em lote (where) também.
  const emLote = await request.patch(`/api/${SLUG}?where[id][equals]=${usuario.id}`, {
    data: { password: SENHA_DE_11 },
  })
  expect(emLote.status()).toBe(400)

  const comCurta = await request.post('/api/users/login', { data: { email: usuario.email, password: SENHA_DE_11 } })
  expect(comCurta.status()).toBe(401)
  const comAntiga = await request.post('/api/users/login', { data: usuario })
  expect(comAntiga.status()).toBe(200)

  // Trocar para uma de 12+ funciona.
  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)
  const nova = senhaForte()
  expect((await request.patch(`/api/${SLUG}/${usuario.id}`, { data: { password: nova } })).status()).toBe(200)
  expect((await request.post('/api/users/login', { data: { email: usuario.email, password: nova } })).status()).toBe(
    200,
  )
})

// Achado do QA no #40: senha que não é texto dava 500 na criação e era
// ignorada calada na edição. Agora é 400 com mensagem clara nos dois casos.
test('API: senha que não é texto é recusada com 400, na criação e na edição', async ({ request }) => {
  const usuario = await novoUsuario('nao-texto')
  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)

  const email = `e2e-usuarios-nao-texto-novo-${suffix}@example.com`
  for (const password of [123456789012, 123, true, { senha: SENHA_DE_12 }]) {
    const rotulo = JSON.stringify(password)
    const criar = await request.post(`/api/${SLUG}`, { data: { email, password } })
    if (criar.status() === 201) criados.push((await criar.json()).doc.id)
    expect(criar.status(), rotulo).toBe(400)
    expect(JSON.stringify(await criar.json()), rotulo).toContain(MENSAGEM_SENHA_NAO_TEXTO)

    const editar = await request.patch(`/api/${SLUG}/${usuario.id}`, { data: { password } })
    expect(editar.status(), `${rotulo} na edição`).toBe(400)
    expect(JSON.stringify(await editar.json()), `${rotulo} na edição`).toContain(MENSAGEM_SENHA_NAO_TEXTO)
  }
  expect(await quantos(email)).toBe(0)
  expect((await request.post('/api/users/login', { data: usuario })).status()).toBe(200)
})

// Issue #42: senha só de espaços era aceita, mas o login do Payload a recusa.
// Os outros caracteres em branco (tab, quebra de linha, espaços Unicode) estão
// no teste unitário; aqui ficam dois casos, para o teste caber no tempo.
const SENHAS_SO_DE_ESPACOS = [' '.repeat(12), ' \t\u00a0'.repeat(4)]

/** Token de redefinição de senha, pedido pela Local API sem mandar e-mail. */
async function tokenDeRedefinicao(email: string) {
  const token = await payload.forgotPassword({ collection: SLUG, data: { email }, disableEmail: true })
  expect(typeof token).toBe('string')
  return token as string
}

test('API: senha só de espaços é recusada na criação e na edição', async ({ request }) => {
  const usuario = await novoUsuario('espacos')
  const email = `e2e-usuarios-espacos-novo-${suffix}@example.com`
  expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)

  for (const password of SENHAS_SO_DE_ESPACOS) {
    const rotulo = JSON.stringify(password)
    const criar = await request.post(`/api/${SLUG}`, { data: { email, password } })
    if (criar.status() === 201) criados.push((await criar.json()).doc.id)
    expect(criar.status(), rotulo).toBe(400)
    expect((await criar.json()).errors[0].data.errors, rotulo).toEqual([
      expect.objectContaining({ message: MENSAGEM_SENHA_SO_ESPACOS, path: 'password' }),
    ])

    const editar = await request.patch(`/api/${SLUG}/${usuario.id}`, { data: { password } })
    expect(editar.status(), `${rotulo} na edição`).toBe(400)
    expect(JSON.stringify(await editar.json()), `${rotulo} na edição`).toContain(MENSAGEM_SENHA_SO_ESPACOS)

    // Pela Local API (o caminho que o primeiro usuário usa por dentro) também.
    const erro = await payload.create({ collection: SLUG, data: { email, password, papel: 'admin' } }).catch((e: unknown) => e)
    expect(erro, `${rotulo} pela Local API`).toMatchObject({ status: 400, data: { errors: [{ message: MENSAGEM_SENHA_SO_ESPACOS }] } })
  }
  expect(await quantos(email)).toBe(0)
  expect((await request.post('/api/users/login', { data: usuario })).status()).toBe(200)
})

test('API: senha só de espaços é recusada na redefinição, e o token continua valendo', async ({ request }) => {
  const usuario = await novoUsuario('espacos-redefinir')
  const token = await tokenDeRedefinicao(usuario.email)

  for (const password of SENHAS_SO_DE_ESPACOS) {
    const redefinir = await request.post(`/api/${SLUG}/reset-password`, { data: { token, password } })
    expect(redefinir.status(), JSON.stringify(password)).toBe(400)
    expect(JSON.stringify(await redefinir.json()), JSON.stringify(password)).toContain(MENSAGEM_SENHA_SO_ESPACOS)
  }
  expect((await request.post('/api/users/login', { data: usuario })).status()).toBe(200)
  const nova = senhaForte()
  expect((await request.post(`/api/${SLUG}/reset-password`, { data: { token, password: nova } })).status()).toBe(200)
  expect((await request.post('/api/users/login', { data: { email: usuario.email, password: nova } })).status()).toBe(200)
})

test('API: senha com espaços e outro caractere é aceita e entra no login', async ({ request }) => {
  const senhas = [' '.repeat(11) + 'a', 'a' + ' '.repeat(11), ' '.repeat(5) + 'a' + ' '.repeat(6)]
  for (const [i, password] of senhas.entries()) {
    // O login do usuário novo troca o cookie; volta para o admin antes de criar o próximo.
    expect((await request.post('/api/users/login', { data: admin })).status()).toBe(200)
    const email = `e2e-usuarios-espaco-e-letra-${i}-${suffix}@example.com`
    const criar = await request.post(`/api/${SLUG}`, { data: { email, password } })
    expect(criar.status(), JSON.stringify(password)).toBe(201)
    criados.push((await criar.json()).doc.id)
    const login = await request.post('/api/users/login', { data: { email, password } })
    expect(login.status(), JSON.stringify(password)).toBe(200)
  }
})

// Achado do QA no #40: na redefinição, senha que não é texto caía no
// "This field is required." do Payload, em inglês.
test('API: na redefinição, senha que não é texto é recusada com a mensagem em português', async ({ request }) => {
  const usuario = await novoUsuario('redefinir-nao-texto')
  const token = await tokenDeRedefinicao(usuario.email)

  for (const password of [123456789012, true, { senha: SENHA_DE_12 }, [SENHA_DE_12]]) {
    const redefinir = await request.post(`/api/${SLUG}/reset-password`, { data: { token, password } })
    expect(redefinir.status(), JSON.stringify(password)).toBe(400)
    expect(JSON.stringify(await redefinir.json()), JSON.stringify(password)).toContain(MENSAGEM_SENHA_NAO_TEXTO)
  }

  // Nada mudou: a senha antiga entra e o token ainda serve.
  expect((await request.post('/api/users/login', { data: usuario })).status()).toBe(200)
  const nova = senhaForte()
  expect((await request.post(`/api/${SLUG}/reset-password`, { data: { token, password: nova } })).status()).toBe(200)
  expect((await request.post('/api/users/login', { data: { email: usuario.email, password: nova } })).status()).toBe(200)
})

test('usuário que já tinha senha curta continua entrando; a regra vale na próxima troca', async ({ request }) => {
  const usuario = await novoUsuario('antigo')
  // Simula um usuário de antes da regra: grava direto no banco o hash de uma
  // senha curta, no formato antigo do Payload (pbkdf2, 25 mil iterações).
  const salt = randomBytes(32).toString('hex')
  const hash = pbkdf2Sync(SENHA_DE_11, salt, 25_000, 512, 'sha256').toString('hex')
  await payload.db.updateOne({ collection: SLUG, id: usuario.id, data: { hash, salt } })

  const login = await request.post('/api/users/login', { data: { email: usuario.email, password: SENHA_DE_11 } })
  expect(login.status()).toBe(200)

  // Logado como ele mesmo, não consegue trocar para outra senha curta.
  const troca = await request.patch(`/api/${SLUG}/${usuario.id}`, { data: { password: 'outra-curta' } })
  expect(troca.status()).toBe(400)
  expect(JSON.stringify(await troca.json())).toContain(MENSAGEM_SENHA_CURTA)
})

test('bloqueia o login por 10 minutos depois de 5 senhas erradas', async ({ request }) => {
  const usuario = await novoUsuario('bloqueio')
  const errada = { email: usuario.email, password: 'senha-errada-123' }

  // 4 erros e a senha certa: entra e zera a contagem.
  for (let i = 0; i < 4; i++) expect((await request.post('/api/users/login', { data: errada })).status()).toBe(401)
  expect((await request.post('/api/users/login', { data: usuario })).status()).toBe(200)
  expect((await bloqueio(usuario.id)).loginAttempts).toBe(0)

  // 5 erros seguidos: bloqueado, mesmo com a senha certa.
  const antes = Date.now()
  for (let i = 0; i < 5; i++) expect((await request.post('/api/users/login', { data: errada })).status()).toBe(401)
  const bloqueado = await request.post('/api/users/login', { data: usuario })
  expect(bloqueado.status()).toBe(401)
  expect(JSON.stringify(await bloqueado.json())).toContain('locked due to having too many failed login attempts')

  const { lockUntil, loginAttempts } = await bloqueio(usuario.id)
  expect(loginAttempts).toBe(5)
  const fim = new Date(lockUntil ?? 0).getTime()
  // Até 10 minutos a partir do 5º erro (com folga para o tempo do teste).
  expect(fim).toBeGreaterThan(antes + LOGIN_TEMPO_DE_BLOQUEIO_MS - 5_000)
  expect(fim).toBeLessThanOrEqual(Date.now() + LOGIN_TEMPO_DE_BLOQUEIO_MS)

  // Passados os 10 minutos (simulado no banco), a senha certa volta a entrar.
  await payload.db.updateOne({
    collection: SLUG,
    id: usuario.id,
    data: { lockUntil: new Date(Date.now() - 1_000).toISOString() },
  })
  expect((await request.post('/api/users/login', { data: usuario })).status()).toBe(200)
})

test('painel: criar usuário com senha curta mostra a mensagem e não cria', async ({ page }) => {
  await entrarNoPainel(page, admin.email, admin.password)

  const email = `e2e-usuarios-painel-${suffix}@example.com`
  await page.goto(`/admin/collections/${SLUG}/create`)
  await page.locator('input[name="email"]').fill(email)
  await page.locator('input[name="password"]').fill(SENHA_DE_11)
  await page.locator('input[name="confirm-password"]').fill(SENHA_DE_11)
  await page.locator('#action-save').click()

  await expect(page.getByText(MENSAGEM_SENHA_CURTA).first()).toBeVisible()
  expect(await quantos(email)).toBe(0)

  // Com 12 caracteres, o mesmo formulário cria o usuário.
  await page.locator('input[name="password"]').fill(SENHA_DE_12)
  await page.locator('input[name="confirm-password"]').fill(SENHA_DE_12)
  await esperarSenhasSemErro(page)
  await page.locator('#action-save').click()
  await expect.poll(() => quantos(email), { timeout: 15_000 }).toBe(1)
  const { docs } = await payload.find({ collection: SLUG, where: { email: { equals: email } } })
  criados.push(docs[0].id)
})

/**
 * Troca a senha pelo painel, na tela de edição do usuário já aberta, e
 * devolve a resposta do PATCH que levou essa senha. Enquanto o Payload
 * sincroniza o formulário, um clique em Salvar pode não enviar nada; então
 * clica de novo até sair o PATCH com a senha.
 * (Esperar o fim da sincronização pelo `finished()` da server action
 * travava com o servidor ocupado: a resposta chegava, mas nunca "terminava".)
 */
async function salvarSenha(page: Page, id: number | string, senha: string) {
  await page.getByRole('button', { name: /change password|alterar senha/i }).click()
  await page.locator('input[name="password"]').fill(senha)
  await page.locator('input[name="confirm-password"]').fill(senha)
  await expect(page.locator('input[name="confirm-password"]')).toHaveValue(senha)

  let troca: Response | undefined
  await expect(async () => {
    const resposta = page.waitForResponse(
      (res) =>
        new URL(res.url()).pathname === `/api/${SLUG}/${id}` &&
        res.request().method() === 'PATCH' &&
        (res.request().postData() ?? '').includes(senha),
      { timeout: 5_000 },
    )
    await page.locator('#action-save').click()
    troca = await resposta
  }).toPass({ timeout: 20_000 })
  return troca!
}

test('painel: trocar para senha curta mostra a mensagem e mantém a senha antiga', async ({ page, request }) => {
  const usuario = await novoUsuario('painel-troca')
  await entrarNoPainel(page, admin.email, admin.password)

  const urlEdicao = `/admin/collections/${SLUG}/${usuario.id}`
  await page.goto(urlEdicao)
  const salvar = (senha: string) => salvarSenha(page, usuario.id, senha)

  expect((await salvar(SENHA_DE_11)).status()).toBe(400)
  await expect(page.getByText(MENSAGEM_SENHA_CURTA).first()).toBeVisible()
  expect((await request.post('/api/users/login', { data: { email: usuario.email, password: SENHA_DE_11 } })).status()).toBe(
    401,
  )
  expect((await request.post('/api/users/login', { data: usuario })).status()).toBe(200)

  await page.goto(urlEdicao)
  expect((await salvar(SENHA_DE_12)).status()).toBe(200)
  expect((await request.post('/api/users/login', { data: { email: usuario.email, password: SENHA_DE_12 } })).status()).toBe(200)
})

// QA do #46 (issue #42): senha só de espaços pelas telas do painel, não só pela API.
const DOZE_ESPACOS = ' '.repeat(12)
// Texto do Payload (en) para campo obrigatório vazio, depois de um envio.
const MENSAGEM_CAMPO_OBRIGATORIO = 'This field is required.'

test('painel: criar usuário com senha só de espaços mostra a mensagem e não cria', async ({ page }) => {
  await entrarNoPainel(page, admin.email, admin.password)

  const email = `e2e-usuarios-painel-espacos-${suffix}@example.com`
  await page.goto(`/admin/collections/${SLUG}/create`)
  await page.locator('input[name="email"]').fill(email)
  await page.locator('input[name="password"]').fill(DOZE_ESPACOS)
  await page.locator('input[name="confirm-password"]').fill(DOZE_ESPACOS)
  await page.locator('#action-save').click()

  await expect(page.getByText(MENSAGEM_SENHA_SO_ESPACOS).first()).toBeVisible()
  expect(await quantos(email)).toBe(0)
})

test('painel: trocar para senha só de espaços mostra a mensagem e mantém a senha antiga', async ({ page, request }) => {
  const usuario = await novoUsuario('painel-troca-espacos')
  await entrarNoPainel(page, admin.email, admin.password)
  await page.goto(`/admin/collections/${SLUG}/${usuario.id}`)

  expect((await salvarSenha(page, usuario.id, DOZE_ESPACOS)).status()).toBe(400)
  await expect(page.getByText(MENSAGEM_SENHA_SO_ESPACOS).first()).toBeVisible()
  expect((await request.post('/api/users/login', { data: usuario })).status()).toBe(200)
})

test('painel: redefinir para senha só de espaços mostra a mensagem, e o link continua valendo', async ({
  page,
  request,
}) => {
  const usuario = await novoUsuario('painel-redefinir')
  const token = await tokenDeRedefinicao(usuario.email)
  await page.goto(`/admin/reset/${token}`)

  // No build de produção, a tela chega pronta antes de o React assumir o
  // formulário (hidratação). O que for digitado antes disso fica só na tela:
  // o formulário do Payload continua vazio e o clique é barrado no navegador
  // ("Please correct invalid fields."), sem enviar nada (issue #50). Então
  // apaga e preenche de novo até sair o POST com a senha.
  async function redefinir(senha: string) {
    let envio: Response | undefined
    await expect(async () => {
      for (const campo of ['password', 'confirm-password']) {
        // Apagar antes: o React ignora um preenchimento igual ao que já está na tela.
        await page.locator(`input[name="${campo}"]`).fill('')
        await page.locator(`input[name="${campo}"]`).fill(senha)
      }
      await esperarSenhasSemErro(page)
      const resposta = page.waitForResponse(
        (res) =>
          new URL(res.url()).pathname === `/api/${SLUG}/reset-password` &&
          res.request().method() === 'POST' &&
          (res.request().postData() ?? '').includes(JSON.stringify(senha).slice(1, -1)),
        { timeout: 5_000 },
      )
      await page.locator('button[type="submit"]').click()
      envio = await resposta
    }).toPass({ timeout: 20_000 })
    return envio!
  }

  expect((await redefinir(DOZE_ESPACOS)).status()).toBe(400)
  await expect(page.getByText(MENSAGEM_SENHA_SO_ESPACOS).first()).toBeVisible()
  await expect(page).toHaveURL(/\/admin\/reset\//)
  expect((await request.post('/api/users/login', { data: usuario })).status()).toBe(200)

  // Antes de tentar de novo, os dois campos passam por vazio e a tela tem de
  // mostrar "campo obrigatório" (issue #68). O erro do servidor marca a senha
  // como inválida sem passar pela validação do navegador, que continua
  // lembrando o último resultado dela: válida. O Payload valida 150 ms depois
  // da última digitação e cancela a validação pendente quando o valor muda de
  // novo. Se o vazio de redefinir() for cancelado pela senha nova, a validação
  // da senha nova dá "válida", igual ao que estava lembrado, e o Payload não
  // atualiza o campo: o erro do servidor fica na tela para sempre e o envio
  // nunca sai. Ver "campo obrigatório" prova que o vazio foi validado; aí a
  // senha nova muda o resultado e o campo sai do erro.
  for (const campo of ['password', 'confirm-password']) {
    await page.locator(`input[name="${campo}"]`).fill('')
    await expect(page.locator(`.field-type.${campo} .field-error .tooltip-content`).first()).toHaveText(
      MENSAGEM_CAMPO_OBRIGATORIO,
    )
  }

  // Na mesma tela, uma senha válida redefine e a pessoa entra com ela.
  const nova = senhaForte()
  expect((await redefinir(nova)).status()).toBe(200)
  await expect(page).not.toHaveURL(/\/admin\/reset\//, { timeout: 15_000 })
  expect((await request.post('/api/users/login', { data: { email: usuario.email, password: nova } })).status()).toBe(200)
})
