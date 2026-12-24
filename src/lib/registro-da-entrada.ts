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
