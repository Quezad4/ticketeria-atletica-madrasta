import { RecarregarAoVoltar } from '@/components/portaria/RecarregarAoVoltar'
import { MENSAGEM_SAIR_FALHOU, ROTA_MINHA_CONTA_SAIR, TEXTOS_MINHA_CONTA } from '@/lib/entrar-textos'

// Página /minha-conta do comprador logado (issue #63), no layout do site.
// A lista de ingressos chega na Fase 4. Com `falhaAoSair`, o Sair anterior não
// conseguiu apagar a sessão: o aviso aparece em cima do botão, que continua
// disponível para tentar de novo.

const ID_DO_AVISO_DO_SAIR = 'aviso-do-sair'

export function MinhaConta({ email, falhaAoSair = false }: { email: string; falhaAoSair?: boolean }) {
  return (
    <section className="mx-auto w-full max-w-md px-4 py-12">
      {/* Depois de Sair, o botão voltar não mostra a página da memória. */}
      <RecarregarAoVoltar />
      <h1 className="font-display text-3xl font-bold uppercase tracking-wider desktop:text-5xl">{TEXTOS_MINHA_CONTA.titulo}</h1>
      <p className="mt-4 break-words text-cinza-700">
        {TEXTOS_MINHA_CONTA.logadoComo} <strong className="text-preto">{email}</strong>
      </p>
      <p className="mt-8 border border-cinza-300 bg-cinza-50 px-4 py-6 text-center font-display text-xl font-bold uppercase tracking-wider">
        {TEXTOS_MINHA_CONTA.ingressosEmBreve}
      </p>
      {/* Formulário comum (sem JavaScript): a resposta do Sair carrega a página inteira. */}
      <form
        method="post"
        action={ROTA_MINHA_CONTA_SAIR}
        className="mt-8 space-y-4"
        aria-describedby={falhaAoSair ? ID_DO_AVISO_DO_SAIR : undefined}
      >
        {falhaAoSair ? (
          <p id={ID_DO_AVISO_DO_SAIR} role="alert" className="break-words border-l-4 border-preto bg-cinza-100 px-4 py-3 text-sm">
            {MENSAGEM_SAIR_FALHOU}
          </p>
        ) : null}
        <button
          type="submit"
          className="w-full border-2 border-preto px-4 py-3 font-display text-lg font-bold uppercase tracking-wider hover:bg-preto hover:text-branco"
        >
          {TEXTOS_MINHA_CONTA.botaoSair}
        </button>
      </form>
    </section>
  )
}
