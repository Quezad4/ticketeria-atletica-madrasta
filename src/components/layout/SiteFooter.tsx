import type { SiteSettings } from '@/lib/site-settings'

const headingClass = 'font-display text-lg uppercase tracking-wide text-preto'
const linkClass = 'underline underline-offset-4 hover:text-preto'

// Rodapé com os dados das Configurações do site. Seção sem dado não aparece.
//
// wrap-anywhere (overflow-wrap: anywhere) vale para todo o texto do rodapé:
// uma palavra enorme sem espaço, digitada no painel, quebra onde precisar em
// vez de empurrar a página para o lado (issue #24). Palavras que cabem na
// linha não são quebradas, então textos comuns ficam iguais. Diferente de
// break-words, ele também encolhe a largura mínima da coluna do grid.
export function SiteFooter({ settings }: { settings: SiteSettings }) {
  const { contato, redes, frase, copyright } = settings
  const temContato = Boolean(contato.email || contato.telefone)

  return (
    <footer className="border-t-4 border-preto bg-cinza-100 text-cinza-800 wrap-anywhere">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 desktop:grid-cols-3">
        {temContato && (
          <section aria-labelledby="rodape-contato">
            <h2 id="rodape-contato" className={headingClass}>
              Contato
            </h2>
            <ul className="mt-2 space-y-1 text-sm">
              {contato.email && (
                <li>
                  <a href={`mailto:${contato.email}`} className={`${linkClass} break-all`}>
                    {contato.email}
                  </a>
                </li>
              )}
              {contato.telefone && (
                <li>
                  <a href={contato.telefone.href} className={linkClass}>
                    {contato.telefone.label}
                  </a>
                </li>
              )}
            </ul>
          </section>
        )}

        {redes.length > 0 && (
          <section aria-labelledby="rodape-redes">
            <h2 id="rodape-redes" className={headingClass}>
              Redes sociais
            </h2>
            <ul className="mt-2 space-y-1 text-sm">
              {redes.map((rede) => (
                <li key={`${rede.label}-${rede.href}`}>
                  <a href={rede.href} target="_blank" rel="noopener noreferrer" className={linkClass}>
                    {rede.label}
                    <span className="sr-only"> (abre em nova aba)</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}

        {frase && (
          <section aria-labelledby="rodape-sobre">
            <h2 id="rodape-sobre" className={headingClass}>
              Atlética Madrasta
            </h2>
            <p className="mt-2 whitespace-pre-line text-sm">{frase}</p>
          </section>
        )}
      </div>
      {copyright && (
        <p className="border-t border-cinza-300 px-4 py-4 text-center text-xs text-cinza-600">{copyright}</p>
      )}
    </footer>
  )
}
