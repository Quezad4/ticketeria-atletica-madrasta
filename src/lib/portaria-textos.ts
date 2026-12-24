// Textos e rotas da portaria (issue #60), sem dependências do servidor: o
// formulário de login, que roda no navegador, também usa este arquivo.

export const ROTA_PORTARIA = '/portaria'
export const ROTA_PORTARIA_ENTRAR = '/portaria/entrar'
export const ROTA_PORTARIA_SAIR = '/portaria/sair'

export const TEXTOS_PORTARIA = {
  tituloEntrar: 'Entrar na portaria',
  introEntrar: 'Acesso da equipe da portaria. Use o e-mail e a senha que o admin cadastrou para você.',
  rotuloEmail: 'E-mail',
  rotuloSenha: 'Senha',
  botaoEntrar: 'Entrar',
  botaoEntrando: 'Entrando…',
  ajudaSenha: 'Esqueceu a senha? Peça ao admin para trocar no painel.',
  titulo: 'Portaria',
  logadoComo: 'Você entrou como',
  checkinEmBreve: 'Check-in disponível na Fase 5',
  botaoSair: 'Sair',
} as const

/** Estado do formulário de login entre um envio e outro. */
export type EstadoDoLogin = { erro: string | null; email: string }

export const ESTADO_INICIAL_DO_LOGIN: EstadoDoLogin = { erro: null, email: '' }

/** Falha do servidor no login (não é recusa de e-mail ou senha). */
export const MENSAGEM_LOGIN_FALHOU = 'Não foi possível entrar agora. Tente de novo em instantes.'

/** O pedido de login não chegou ao servidor (sem internet ou conexão caiu). */
export const MENSAGEM_SEM_CONEXAO = 'Sem conexão. Confira a internet e tente de novo.'
