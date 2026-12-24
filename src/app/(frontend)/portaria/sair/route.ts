import config from '@payload-config'
import { logout } from '@payloadcms/next/auth'

import { ROTA_PORTARIA_ENTRAR } from '@/lib/portaria'

// Sair da portaria (issue #60). Encerra a sessão no Payload (a sessão some do
// usuário, então o token antigo deixa de valer) e apaga o cookie. Responde
// com 303 para o login: o navegador carrega a página inteira de novo, sem o
// cache do roteador do Next, e voltar para /portaria confere a sessão outra
// vez. Só aceita POST (o botão Sair é um formulário), para um link ou uma
// imagem de outro site não deslogar ninguém.
export async function POST() {
  await logout({ config })
  return new Response(null, {
    status: 303,
    headers: { Location: ROTA_PORTARIA_ENTRAR, 'Cache-Control': 'no-store' },
  })
}
