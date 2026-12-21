import {
  BlockquoteFeature,
  BoldFeature,
  FixedToolbarFeature,
  HeadingFeature,
  InlineToolbarFeature,
  ItalicFeature,
  LinkFeature,
  OrderedListFeature,
  ParagraphFeature,
  UnderlineFeature,
  UnorderedListFeature,
  lexicalEditor,
} from '@payloadcms/richtext-lexical'
import type { CollectionConfig } from 'payload'

import { anyone, authenticated } from '../access'
import { COMPETICOES_SLUG, SLUG_MAX_LENGTH, validateSlug } from '../lib/competicoes'
import { validateMidiaExistente } from '../lib/midia'
import { trimText } from '../lib/trim-text'
import { validateOptionalOrder } from '../lib/validators'

/**
 * Editor do texto: só formatação de texto, títulos, listas, citação e links
 * para endereços externos. Sem imagens, blocos ou links para outros
 * documentos do Payload: as imagens ficam na galeria, e assim o texto não
 * consegue puxar dados de outras coleções (como usuários) para a página.
 */
export const textoEditor = lexicalEditor({
  features: [
    ParagraphFeature(),
    HeadingFeature({ enabledHeadingSizes: ['h2', 'h3'] }),
    BoldFeature(),
    ItalicFeature(),
    UnderlineFeature(),
    UnorderedListFeature(),
    OrderedListFeature(),
    BlockquoteFeature(),
    LinkFeature({ enabledCollections: [] }),
    FixedToolbarFeature(),
    InlineToolbarFeature(),
  ],
})

// Competições da Atlética (Jim, Maior Inter, Interbixos, Intermed, Copinha).
// As 5 de fábrica são criadas pelo seed (scripts/seed-competicoes.ts).
// Acesso: leitura pública, porque o conteúdo aparece no site; criar, editar e
// excluir só com login no /admin.
export const Competicoes: CollectionConfig = {
  slug: COMPETICOES_SLUG,
  labels: {
    singular: 'Competição',
    plural: 'Competições',
  },
  typescript: {
    interface: 'Competicao',
  },
  admin: {
    useAsTitle: 'nome',
    defaultColumns: ['nome', 'slug', 'ordem', 'updatedAt'],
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
      // Tira os espaços das pontas antes de validar: nome só com espaços cai
      // no "obrigatório" (mesma regra do #25 e do #28).
      hooks: { beforeValidate: [trimText] },
    },
    {
      name: 'slug',
      label: 'Slug (endereço)',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      maxLength: SLUG_MAX_LENGTH,
      hooks: { beforeValidate: [trimText] },
      validate: validateSlug,
      admin: {
        description:
          'Parte final do endereço: /competicoes/<slug>. Ex.: maior-inter. Mudar o slug de Jim, Maior Inter, Interbixos, Intermed ou Copinha quebra o link do menu.',
      },
    },
    {
      name: 'resumo',
      label: 'Resumo',
      type: 'textarea',
      maxLength: 300,
      hooks: { beforeValidate: [trimText] },
      admin: {
        description: 'Uma ou duas frases para o card na página Competições.',
      },
    },
    {
      name: 'texto',
      label: 'Texto',
      type: 'richText',
      editor: textoEditor,
    },
    {
      name: 'imagens',
      label: 'Imagens (galeria)',
      type: 'upload',
      relationTo: 'media',
      validate: validateMidiaExistente,
      hasMany: true,
      maxRows: 30,
      admin: {
        description: 'A primeira imagem também aparece no card da página Competições.',
      },
    },
    {
      name: 'datas',
      label: 'Datas',
      type: 'array',
      maxRows: 30,
      labels: {
        singular: 'Data',
        plural: 'Datas',
      },
      fields: [
        {
          name: 'data',
          label: 'Data',
          type: 'date',
          required: true,
          admin: {
            date: { pickerAppearance: 'dayOnly', displayFormat: 'dd/MM/yyyy' },
          },
        },
        {
          name: 'descricao',
          label: 'Descrição',
          type: 'text',
          required: true,
          maxLength: 200,
          hooks: { beforeValidate: [trimText] },
        },
      ],
    },
    {
      name: 'ordem',
      label: 'Ordem',
      type: 'number',
      min: 0,
      max: 999,
      validate: validateOptionalOrder,
      admin: {
        description: 'Posição na página Competições: menor aparece primeiro. Vazio vai para o fim.',
      },
    },
  ],
}
