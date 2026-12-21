import { NaoEncontrado } from '@/components/nao-encontrado/NaoEncontrado'

// 404 das páginas do site, dentro do layout do site (issue #34). Vale para
// qualquer notFound() do grupo (frontend) e, pela rota [...caminho], para
// endereços que não batem com nenhuma rota. O /admin e o /api têm o 404 deles.
export default function NotFound() {
  return <NaoEncontrado />
}
