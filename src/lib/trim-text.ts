import type { FieldHook } from 'payload'

/**
 * Hook `beforeValidate` de campo de texto: tira os espaços das pontas antes de
 * validar e gravar. Assim um nome só com espaços ("   ") vira vazio e cai na
 * mesma recusa do campo obrigatório vazio.
 */
export const trimText: FieldHook = ({ value }) => (typeof value === 'string' ? value.trim() : value)
