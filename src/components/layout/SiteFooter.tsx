// Conteúdo provisório do rodapé. Contato, redes sociais e o texto final
// passam a vir das Configurações do site no admin (issue #10).
const FOOTER_TEXT = 'Atlética Madrasta (AAAJMR) · Faculdade de Medicina da UFG · Goiânia'

export function SiteFooter() {
  const year = new Date().getFullYear()

  return (
    <footer className="border-t-4 border-preto bg-cinza-100 text-cinza-800">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 desktop:grid-cols-3">
        <section aria-labelledby="rodape-contato">
          <h2 id="rodape-contato" className="font-display text-lg uppercase tracking-wide text-preto">
            Contato
          </h2>
          <p className="mt-2 text-sm">Em breve: e-mail e telefone da Atlética.</p>
        </section>

        <section aria-labelledby="rodape-redes">
          <h2 id="rodape-redes" className="font-display text-lg uppercase tracking-wide text-preto">
            Redes sociais
          </h2>
          <p className="mt-2 text-sm">Em breve: links das redes sociais.</p>
        </section>

        <section aria-labelledby="rodape-sobre">
          <h2 id="rodape-sobre" className="font-display text-lg uppercase tracking-wide text-preto">
            Atlética Madrasta
          </h2>
          <p className="mt-2 text-sm">{FOOTER_TEXT}</p>
        </section>
      </div>
      <p className="border-t border-cinza-300 px-4 py-4 text-center text-xs text-cinza-600">
        © {year} Atlética Madrasta. Todos os direitos reservados.
      </p>
    </footer>
  )
}
