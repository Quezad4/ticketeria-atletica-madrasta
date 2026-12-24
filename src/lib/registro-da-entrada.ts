// Log da entrada do comprador (issue #62), no mesmo formato do login da
// portaria (src/lib/portaria.ts): só uma categoria fixa e um identificador de
// correlação. Nunca o e-mail, o IP, o código ou o erro, que pode trazer dados
// da requisição ou parâmetros do banco.

/** Categoria fixa de uma falha inesperada no pedido de código. */
export const CATEGORIA_FALHA_NO_PEDIDO = 'entrar.pedido.falha-inesperada'

/** Categoria fixa da entrada desligada em produção, sem a configuração do proxy confiável. */
export const CATEGORIA_ENTRADA_INDISPONIVEL = 'entrar.indisponivel.sem-proxy-confiavel'

/** Registra que a entrada está desligada: só a categoria, nada da requisição. */
export function registrarEntradaIndisponivel(registrar: (linha: string) => void = console.error): void {
  registrar(JSON.stringify({ categoria: CATEGORIA_ENTRADA_INDISPONIVEL }))
}

/** Registra uma falha inesperada no pedido de código e devolve a correlação. */
export function registrarFalhaNoPedido(
  registrar: (linha: string) => void = console.error,
  novoIdentificador: () => string = () => crypto.randomUUID(),
): string {
  const correlacao = novoIdentificador()
  registrar(JSON.stringify({ categoria: CATEGORIA_FALHA_NO_PEDIDO, correlacao }))
  return correlacao
}

/** Categoria fixa de uma falha inesperada ao conferir o código ou abrir a sessão (issue #63). */
export const CATEGORIA_FALHA_NA_CONFIRMACAO = 'entrar.confirmacao.falha-inesperada'

/** Categoria fixa de uma falha ao apagar a sessão no Sair (issue #63). O cookie fica, para tentar de novo. */
export const CATEGORIA_FALHA_AO_SAIR = 'minha-conta.sair.falha-inesperada'

/** Registra uma falha inesperada na confirmação do código e devolve a correlação. */
export function registrarFalhaNaConfirmacao(
  registrar: (linha: string) => void = console.error,
  novoIdentificador: () => string = () => crypto.randomUUID(),
): string {
  const correlacao = novoIdentificador()
  registrar(JSON.stringify({ categoria: CATEGORIA_FALHA_NA_CONFIRMACAO, correlacao }))
  return correlacao
}

/** Registra uma falha ao apagar a sessão no Sair e devolve a correlação. */
export function registrarFalhaAoSair(
  registrar: (linha: string) => void = console.error,
  novoIdentificador: () => string = () => crypto.randomUUID(),
): string {
  const correlacao = novoIdentificador()
  registrar(JSON.stringify({ categoria: CATEGORIA_FALHA_AO_SAIR, correlacao }))
  return correlacao
}
