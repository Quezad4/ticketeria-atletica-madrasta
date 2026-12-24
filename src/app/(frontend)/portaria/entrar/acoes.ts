'use server'

import config from '@payload-config'
import { login } from '@payloadcms/next/auth'
import { redirect } from 'next/navigation'

import { COLECAO_USUARIOS } from '@/access'
import {
  type EstadoDoLogin,
  lerCredenciais,
  MENSAGEM_LOGIN_FALHOU,
  MENSAGEM_LOGIN_INCOMPLETO,
  mensagemDoErroDeLogin,
  ROTA_PORTARIA,
} from '@/lib/portaria'

/**
 * Login da portaria (issue #60). Usa o login do Payload na coleção users, o
 * mesmo do painel: conta as senhas erradas, bloqueia depois de 5 e grava o
 * cookie de sessão. Toda recusa volta com a mesma mensagem em português, sem
 * dizer se o e-mail existe. Quem entra vai para /portaria, que confere o papel.
 */
export async function entrarNaPortaria(_anterior: EstadoDoLogin, dados: FormData): Promise<EstadoDoLogin> {
  const { email, password } = lerCredenciais(dados)
  if (!email || !password) return { erro: MENSAGEM_LOGIN_INCOMPLETO, email }

  try {
    await login({ collection: COLECAO_USUARIOS, config, email, password })
  } catch (erro) {
    const mensagem = mensagemDoErroDeLogin(erro)
    if (mensagem === MENSAGEM_LOGIN_FALHOU) console.error('Falha no login da portaria:', erro)
    return { erro: mensagem, email }
  }

  redirect(ROTA_PORTARIA)
}
