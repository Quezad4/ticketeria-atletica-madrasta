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
import { APIError, type CollectionBeforeDeleteHook, type CollectionConfig } from 'payload'

import { anyone, authenticated } from '../access'
import {
  COMPETICOES_SLUG,
  SLUG_MAX_LENGTH,
  isSlugDoMenu,
  mensagemExclusaoDoMenu,
  validateSlugCompeticao,
} from '../lib/competicoes'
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

/**
 * Issue #32: as 5 competições do menu não podem ser excluídas (o link do
 * submenu daria 404). Vale para o painel, a API REST, a GraphQL e a Local
 * API, porque todas passam por este hook. A busca usa overrideAccess só
 * para ler o slug do documento que o usuário já tem permissão de excluir.
 */
export const recusarExclusaoDaCompeticaoDoMenu: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const doc = await req.payload.findByID({
    collection: COMPETICOES_SLUG,
    id,
    depth: 0,
    disableErrors: true,
    overrideAccess: true,
    req,
    select: { nome: true, slug: true },
  })
  if (doc && isSlugDoMenu(doc.slug)) {
    throw new APIError(mensagemExclusaoDoMenu(doc.nome), 400, null, true)
  }
}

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
  hooks: {
    beforeDelete: [recusarExclusaoDaCompeticaoDoMenu],
  },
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
      // Formato do slug e, nas 5 do menu, slug fixo (issue #32).
      validate: validateSlugCompeticao,
      admin: {
        description:
          'Parte final do endereço: /competicoes/<slug>. Ex.: maior-inter. O slug de Jim, Maior Inter, Interbixos, Intermed e Copinha não pode ser alterado, porque o menu do site aponta para eles.',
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
