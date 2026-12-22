import type { CollectionConfig } from 'payload'

import { anyone, authenticated } from '../access'
import { GESTAO_MAX, GESTAO_MIN, SETORES } from '../lib/diretoria'
import { validateMidiaExistente } from '../lib/midia'
import { trimText } from '../lib/trim-text'
import { validateOptionalOrder, validateRequiredYear } from '../lib/validators'

export const DIRETORIA_SLUG = 'diretoria'

// Membros da diretoria, um registro por pessoa em cada gestão (issue #11).
// A diretoria troca todo ano: a página /diretoria mostra só a gestão mais recente.
//
// Dados pessoais: de propósito, só nome, cargo e foto, que já aparecem no
// site. Nada de e-mail, telefone, CPF ou redes pessoais. A leitura é pública
// porque tudo aqui é exibido na página; criar, editar e excluir só com login.
export const Diretoria: CollectionConfig = {
  slug: DIRETORIA_SLUG,
  labels: {
    singular: 'Membro da diretoria',
    plural: 'Diretoria',
  },
  admin: {
    useAsTitle: 'nome',
    defaultColumns: ['nome', 'cargo', 'setor', 'gestao', 'ordem'],
    description: 'Cadastre cada membro na gestão do ano. O site mostra só a gestão mais recente.',
  },
  defaultSort: ['-gestao', 'setor', 'ordem'],
  access: {
    read: anyone,
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  fields: [
    {
      name: 'nome',
      label: 'Nome',
      type: 'text',
      required: true,
      maxLength: 120,
      // Nome só com espaços vira vazio e é recusado como obrigatório.
      hooks: { beforeValidate: [trimText] },
    },
    {
      name: 'cargo',
      label: 'Cargo',
      type: 'text',
      maxLength: 120,
      hooks: { beforeValidate: [trimText] },
      admin: {
        description: 'Opcional. Ex.: Presidente, Diretor de Marketing.',
      },
    },
    {
      name: 'setor',
      label: 'Setor',
      type: 'select',
      required: true,
      options: SETORES.map(({ value, label }) => ({ value, label })),
    },
    {
      name: 'foto',
      label: 'Foto',
      type: 'upload',
      relationTo: 'media',
      validate: validateMidiaExistente,
      admin: {
        description: 'Opcional. Sem foto, o site mostra uma imagem padrão.',
      },
    },
    {
      name: 'gestao',
      label: 'Gestão (ano)',
      type: 'number',
      required: true,
      min: GESTAO_MIN,
      max: GESTAO_MAX,
      validate: validateRequiredYear(GESTAO_MIN, GESTAO_MAX),
      admin: {
        description: 'Ano da gestão. Ex.: 2026.',
        step: 1,
      },
    },
    {
      name: 'ordem',
      label: 'Ordem',
      type: 'number',
      min: 0,
      max: 999,
      validate: validateOptionalOrder,
      admin: {
        description: 'Posição dentro do setor: o menor número aparece primeiro.',
        step: 1,
      },
    },
  ],
}
