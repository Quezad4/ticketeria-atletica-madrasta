'use client'

import { useEffect } from 'react'

/**
 * Se o navegador mostrar a página de novo a partir da memória (cache de
 * voltar e avançar), recarrega para o servidor conferir a sessão. Assim,
 * depois de Sair, o botão voltar não mostra a página da portaria (issue #60).
 */
export function RecarregarAoVoltar() {
  useEffect(() => {
    const aoMostrar = (evento: PageTransitionEvent) => {
      if (evento.persisted) window.location.reload()
    }
    window.addEventListener('pageshow', aoMostrar)
    return () => window.removeEventListener('pageshow', aoMostrar)
  }, [])
  return null
}
