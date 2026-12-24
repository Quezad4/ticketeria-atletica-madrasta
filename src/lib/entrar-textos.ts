// Textos e rotas da entrada do comprador (issue #62), sem dependências do
// servidor: o formulário de /entrar, que roda no navegador, também usa este
// arquivo.

export const ROTA_ENTRAR = '/entrar'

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
} as const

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
