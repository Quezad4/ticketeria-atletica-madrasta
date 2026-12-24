'use client'

import { useSyncExternalStore } from 'react'

// false no HTML do servidor e true depois que o React assume a página. Os
// botões de envio só ficam ativos quando o formulário já funciona.
const nadaMuda = () => () => {}

export const useHidratado = () =>
  useSyncExternalStore(
    nadaMuda,
    () => true,
    () => false,
  )
