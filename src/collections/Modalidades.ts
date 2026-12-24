import type { CollectionConfig } from 'payload'

import { anyone, authenticated } from '../access'
import { validateMidiaExistente } from '../lib/midia'
import { trimText } from '../lib/trim-text'
import { validateOptionalOrder } from '../lib/validators'

export const MODALIDADES_SLUG = 'modalidades'

// Modalidades esportivas da Atlética (issue #12), listadas em /modalidades.
// Acesso: leitura pública, porque tudo aqui aparece no site; criar, editar e
// excluir só com login no /admin.
export const Modalidades: CollectionConfig = {
  slug: MODALIDADES_SLUG,
  labels: {
    singular: 'Modalidade',
    plural: 'Modalidades',
  },
  admin: {
    useAsTitle: 'nome',
    defaultColumns: ['nome', 'ordem', 'updatedAt'],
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
      maxLength: 80,
      // Nome só com espaços vira vazio e é recusado como obrigatório.
      hooks: { beforeValidate: [trimText] },
      admin: {
        description: 'Ex.: Futsal, Vôlei, Handebol.',
      },
    },
    {
      name: 'descricao',
      label: 'Descrição',
      type: 'textarea',
      maxLength: 1000,
      hooks: { beforeValidate: [trimText] },
      admin: {
        description: 'Opcional. Texto curto que aparece no card da modalidade.',
      },
    },
    {
      name: 'imagem',
      label: 'Imagem',
      type: 'upload',
      relationTo: 'media',
      validate: validateMidiaExistente,
      admin: {
        description: 'Opcional. Sem imagem, o site mostra uma imagem padrão.',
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
        description: 'Posição na página: o menor número aparece primeiro.',
        step: 1,
      },
    },
  ],
}
