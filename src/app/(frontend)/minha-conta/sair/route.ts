import config from '@payload-config'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { getPayload } from 'payload'

import { armazemDaSessao } from '@/lib/armazem-da-sessao'
import { ROTA_ENTRAR, ROTA_MINHA_CONTA_SAIR_FALHOU } from '@/lib/entrar-textos'
import { registrarFalhaAoSair } from '@/lib/registro-da-entrada'
import { encerrarSessao, NOME_DO_COOKIE_DO_COMPRADOR, opcoesParaApagarOCookie } from '@/lib/sessao-do-comprador'

// Sair da conta do comprador (issue #63). Apaga a sessão no banco (o token
// antigo deixa de valer, mesmo que alguém o tenha copiado) e só depois o
// cookie no navegador. Responde com 303 para /entrar: o navegador carrega a
// página inteira de novo, e voltar para /minha-conta confere a sessão outra
// vez. Só aceita POST (o botão Sair é um formulário): um link ou uma imagem de
// outro site não desloga ninguém, e o cookie SameSite=Lax nem vai num POST
// vindo de outro site.
//
// Se a sessão não sai do banco, o Sair não finge que deu certo: o cookie fica
// no navegador (sem ele, a pessoa não teria como encerrar a sessão, que
// continuaria valendo no servidor) e a resposta volta para /minha-conta com o
// aviso em português e o botão Sair, para tentar de novo.
export async function POST() {
  const token = (await cookies()).get(NOME_DO_COOKIE_DO_COMPRADOR)?.value
  try {
    const payload = await getPayload({ config })
    await encerrarSessao(token, { armazem: armazemDaSessao(payload) })
  } catch {
    // Sem dados da requisição no log, só a categoria e a correlação.
    registrarFalhaAoSair()
    return new NextResponse(null, {
      status: 303,
      headers: { Location: ROTA_MINHA_CONTA_SAIR_FALHOU, 'Cache-Control': 'no-store' },
    })
  }
  const resposta = new NextResponse(null, {
    status: 303,
    headers: { Location: ROTA_ENTRAR, 'Cache-Control': 'no-store' },
  })
  resposta.cookies.set(NOME_DO_COOKIE_DO_COMPRADOR, '', opcoesParaApagarOCookie())
  return resposta
}
