import { notFound } from 'next/navigation'

// Endereço que não bate com nenhuma rota do site (ex.: /a/b/c). O site tem
// dois layouts raiz, (frontend) e (payload), e nesse caso o Next mostraria a
// 404 padrão dele, em inglês e sem o layout do site. Esta rota "pega-tudo"
// leva esses endereços ao not-found.tsx do site, com status 404 (issue #34).
// Rotas mais específicas (páginas do site, /admin e /api/...) têm prioridade.
export default function CaminhoInexistente(): never {
  notFound()
}
