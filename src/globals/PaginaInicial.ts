import type { GlobalConfig } from 'payload'

import { anyone, authenticated } from '../access'
import { textoEditor } from '../collections/texto-editor'
import { validateMidiaExistente } from '../lib/midia'
import { PAGINA_INICIAL_SLUG, validateLinkDoBotao, validateTextoDoBotao } from '../lib/pagina-inicial'
import { trimText } from '../lib/trim-text'

// Conteúdo da página inicial (issue #16): o destaque do topo e o "Quem
// somos". As chamadas, os cards das competições e a faixa de patrocinadores
// vêm das próprias coleções. Seção vazia não aparece na home.
// Acesso: leitura pública (o site mostra esse conteúdo para qualquer
// visitante); editar só com login no /admin.
export const PaginaInicial: GlobalConfig = {
  slug: PAGINA_INICIAL_SLUG,
  label: 'Página inicial',
  access: {
    read: anyone,
    update: authenticated,
  },
  fields: [
    {
      name: 'destaque',
      label: 'Destaque',
      type: 'group',
      admin: {
        description: 'Topo da página inicial. Sem nada preenchido, o topo mostra só o nome "Atlética Madrasta".',
      },
      fields: [
        { name: 'titulo', label: 'Título', type: 'text', maxLength: 120, hooks: { beforeValidate: [trimText] } },
        {
          name: 'subtitulo',
          label: 'Subtítulo',
          type: 'textarea',
          maxLength: 300,
          hooks: { beforeValidate: [trimText] },
        },
        {
          name: 'imagem',
          label: 'Imagem',
          type: 'upload',
          relationTo: 'media',
          validate: validateMidiaExistente,
        },
        {
          type: 'row',
          fields: [
            {
              name: 'textoBotao',
              label: 'Texto do botão',
              type: 'text',
              maxLength: 40,
              hooks: { beforeValidate: [trimText] },
              validate: validateTextoDoBotao,
            },
            {
              name: 'linkBotao',
              label: 'Link do botão',
              type: 'text',
              maxLength: 300,
              hooks: { beforeValidate: [trimText] },
              validate: validateLinkDoBotao,
              admin: {
                description:
                  'Endereço do site, como /modalidades ou /associacao, ou link completo com https://. O botão só aparece com texto e link.',
              },
            },
          ],
        },
      ],
    },
    {
      name: 'quemSomos',
      label: 'Quem somos',
      type: 'group',
      admin: {
        description: 'Aparece abaixo do destaque quando tem texto ou imagem.',
      },
      fields: [
        {
          name: 'titulo',
          label: 'Título',
          type: 'text',
          maxLength: 120,
          hooks: { beforeValidate: [trimText] },
          admin: { placeholder: 'Quem somos' },
        },
        { name: 'texto', label: 'Texto', type: 'richText', editor: textoEditor },
        {
          name: 'imagem',
          label: 'Imagem',
          type: 'upload',
          relationTo: 'media',
          validate: validateMidiaExistente,
        },
      ],
    },
  ],
}
