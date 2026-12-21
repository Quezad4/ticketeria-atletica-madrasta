import type { CollectionConfig } from 'payload'

import { anyone, authenticated } from '../access'
import { trimText } from '../lib/trim-text'
import { validateOptionalHttpUrl, validateOptionalOrder } from '../lib/validators'

export const PATROCINADORES_SLUG = 'patrocinadores'

// Patrocinadores da faixa de logos da página inicial (issue #14).
// Leitura pública: nome, logo e link já aparecem no site. Criar, editar e
// excluir só com login no /admin. Nenhum dado pessoal: o cadastro é da empresa.
export const Patrocinadores: CollectionConfig = {
  slug: PATROCINADORES_SLUG,
  labels: {
    singular: 'Patrocinador',
    plural: 'Patrocinadores',
  },
  typescript: { interface: 'Patrocinador' },
  admin: {
    useAsTitle: 'nome',
    defaultColumns: ['nome', 'ativo', 'ordem', 'link'],
    description: 'Só os patrocinadores ativos aparecem na faixa de logos da página inicial.',
  },
  defaultSort: 'ordem',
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
      admin: {
        description: 'Também é o texto alternativo do logo no site.',
      },
    },
    {
      name: 'logo',
      label: 'Logo',
      type: 'upload',
      relationTo: 'media',
      required: true,
    },
    {
      name: 'link',
      label: 'Link',
      type: 'text',
      maxLength: 500,
      hooks: { beforeValidate: [trimText] },
      validate: validateOptionalHttpUrl,
      admin: {
        description: 'Opcional. Site do patrocinador, começando com http:// ou https://. Abre em nova aba.',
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
        description: 'Posição na faixa: o menor número aparece primeiro.',
        step: 1,
      },
    },
    {
      name: 'ativo',
      label: 'Ativo',
      type: 'checkbox',
      defaultValue: true,
      admin: {
        description: 'Desmarque para tirar o patrocinador do site sem apagar o cadastro.',
      },
    },
  ],
}
