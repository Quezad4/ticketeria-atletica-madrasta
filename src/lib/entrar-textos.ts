// Textos e rotas da entrada do comprador (issue #62), sem dependências do
// servidor: o formulário de /entrar, que roda no navegador, também usa este
// arquivo.

export const ROTA_ENTRAR = '/entrar'

/** Página do comprador logado (issue #63). */
export const ROTA_MINHA_CONTA = '/minha-conta'

/** Sair da conta do comprador: só POST (issue #63). */
export const ROTA_MINHA_CONTA_SAIR = '/minha-conta/sair'

/** Parâmetro de /minha-conta que mostra o aviso de falha ao sair (veja MENSAGEM_SAIR_FALHOU). */
export const PARAMETRO_SAIR_FALHOU = { nome: 'sair', valor: 'falhou' } as const

/** Para onde o Sair volta quando não conseguiu apagar a sessão no banco: a conta, com o aviso. */
export const ROTA_MINHA_CONTA_SAIR_FALHOU = `${ROTA_MINHA_CONTA}?${PARAMETRO_SAIR_FALHOU.nome}=${PARAMETRO_SAIR_FALHOU.valor}`

/**
 * O Sair não conseguiu apagar a sessão no banco. O cookie fica no navegador,
 * para a pessoa tentar de novo pelo mesmo botão.
 */
export const MENSAGEM_SAIR_FALHOU = 'Não conseguimos sair agora. Tente de novo.'

/** Tentativas de digitar cada código. Na 5ª errada, o código deixa de valer (issue #63). */
export const TENTATIVAS_POR_CODIGO = 5

/** Duração da sessão do comprador: 30 dias a partir da confirmação do código (issue #63). */
export const DURACAO_DA_SESSAO_MS = 30 * 24 * 60 * 60 * 1000

/** Por quanto tempo o código de entrada vale. */
export const VALIDADE_DO_CODIGO_MS = 10 * 60 * 1000

/** Intervalo mínimo entre dois pedidos de código para o mesmo e-mail. */
export const INTERVALO_ENTRE_PEDIDOS_MS = 60 * 1000

/** Janela do limite de pedidos por e-mail e por IP. */
export const JANELA_DO_LIMITE_MS = 60 * 60 * 1000

/** Pedidos de código aceitos por janela, para o mesmo e-mail e para o mesmo IP. */
export const PEDIDOS_POR_JANELA = 5

export const TEXTOS_ENTRAR = {
  titulo: 'Entrar',
  intro: 'Informe o seu e-mail para comprar ingressos. Enviamos um código de 6 dígitos para você entrar, sem senha.',
  rotuloEmail: 'E-mail',
  botaoPedir: 'Receber código',
  botaoPedindo: 'Enviando…',
  privacidade: 'Guardamos só o seu e-mail, para enviar o código e os seus ingressos.',
  rotuloCodigo: 'Código de 6 dígitos',
  botaoConfirmar: 'Entrar',
  botaoConfirmando: 'Entrando…',
  botaoOutroEmail: 'Usar outro e-mail ou pedir novo código',
} as const

export const TEXTOS_MINHA_CONTA = {
  titulo: 'Minha conta',
  logadoComo: 'Você entrou como',
  ingressosEmBreve: 'Seus ingressos aparecem aqui a partir da Fase 4',
  botaoSair: 'Sair',
} as const

/** Link do topo do site: Entrar para visitantes e Minha conta para o comprador logado. */
export const LINK_DA_CONTA = {
  visitante: { label: 'Entrar', href: ROTA_ENTRAR },
  comprador: { label: 'Minha conta', href: ROTA_MINHA_CONTA },
} as const

/** Estado do formulário do código de 6 dígitos entre um envio e outro. */
export type EstadoDaConfirmacao = { mensagem: string | null; tentativa: number }

export const ESTADO_INICIAL_DA_CONFIRMACAO: EstadoDaConfirmacao = { mensagem: null, tentativa: 0 }

/**
 * Recusa de qualquer código que não serve: errado, vencido, já usado, de
 * outro e-mail ou invalidado depois de 5 tentativas erradas. É sempre a
 * mesma, para não revelar qual foi o caso.
 */
export const MENSAGEM_CODIGO_RECUSADO =
  'Código inválido ou vencido. Confira o último código que enviamos ou peça um novo.'

/** O que foi digitado não tem 6 dígitos (nada foi conferido). */
export const MENSAGEM_CODIGO_INCOMPLETO = 'Digite os 6 dígitos do código que enviamos por e-mail.'

/** Falha do servidor ao conferir o código ou abrir a sessão. */
export const MENSAGEM_CONFIRMACAO_FALHOU = 'Não foi possível entrar agora. Tente de novo em instantes.'

/** Estado do formulário de /entrar entre um envio e outro. */
export type EstadoDoPedido = {
  situacao: 'inicial' | 'enviado' | 'erro'
  mensagem: string | null
  email: string
}

export const ESTADO_INICIAL_DO_PEDIDO: EstadoDoPedido = { situacao: 'inicial', mensagem: null, email: '' }

/** Em produção sem a configuração do proxy confiável, a entrada fica desligada. */
export const MENSAGEM_ENTRADA_INDISPONIVEL = 'A entrada está indisponível no momento. Tente de novo mais tarde.'

export const MENSAGEM_EMAIL_INVALIDO = 'Informe um e-mail válido, como nome@exemplo.com.'

/** Falha do servidor ao gerar ou enviar o código. */
export const MENSAGEM_PEDIDO_FALHOU = 'Não foi possível enviar o código agora. Tente de novo em instantes.'

/** O pedido não chegou ao servidor (sem internet ou conexão caiu). */
export const MENSAGEM_PEDIDO_SEM_CONEXAO = 'Sem conexão. Confira a internet e tente de novo.'

const MINUTOS_DE_VALIDADE = Math.round(VALIDADE_DO_CODIGO_MS / 60_000)

/**
 * Resposta de todo pedido aceito. É a mesma para qualquer e-mail válido, já
 * cadastrado ou não: só repete o e-mail que a pessoa digitou.
 */
export function mensagemDeCodigoEnviado(email: string): string {
  return (
    `Enviamos um código de 6 dígitos para ${email}. Ele vale por ${MINUTOS_DE_VALIDADE} minutos. ` +
    'Se não chegar, confira a caixa de spam.'
  )
}

/** Tempo de espera em português: segundos abaixo de 1 minuto, minutos a partir daí (sempre arredondado para cima). */
export function textoDaEspera(esperaMs: number): string {
  const segundos = Math.max(1, Math.ceil(esperaMs / 1000))
  if (segundos < 60) return segundos === 1 ? '1 segundo' : `${segundos} segundos`
  const minutos = Math.ceil(segundos / 60)
  return minutos === 1 ? '1 minuto' : `${minutos} minutos`
}

/** Aviso de limite de pedidos, com o tempo de espera. */
export function mensagemDeEspera(esperaMs: number): string {
  return `Você pediu códigos demais em pouco tempo. Aguarde ${textoDaEspera(esperaMs)} para pedir um novo código.`
}
