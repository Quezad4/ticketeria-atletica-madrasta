import type { CollectionConfig } from 'payload'

import { anyone, authenticated } from '../access'
import { validateMidiaExistente } from '../lib/midia'
import { PAGINAS_SLUG, SLUGS_RESERVADOS, validateSlugPagina } from '../lib/paginas'
import { SLUG_MAX_LENGTH } from '../lib/slug'
import { trimText } from '../lib/trim-text'
import { slugDaCopiaLivre } from './slug-da-copia'
import { comSlugLivre } from './slug-livre'
import { textoEditor } from './texto-editor'

/** `validate` do slug: formato, slugs reservados e slug não repetido (#53). */
export const validateSlugPaginaLivre = comSlugLivre(validateSlugPagina)

// Páginas de texto editáveis (issue #15), como Associação e o texto da
// Contato. Cada uma abre em /<slug>; a de slug "contato" aparece no topo da
// /contato. Acesso: leitura pública, porque o conteúdo aparece no site;
// criar, editar e excluir só com login no /admin.
export const Paginas: CollectionConfig = {
  slug: PAGINAS_SLUG,
  labels: {
    singular: 'Página',
    plural: 'Páginas',
  },
  typescript: {
    interface: 'Pagina',
  },
  admin: {
    useAsTitle: 'titulo',
    defaultColumns: ['titulo', 'slug', 'updatedAt'],
    description: 'Páginas de texto do site. A de slug "associacao" abre em /associacao; a de slug "contato" é o texto do topo da /contato.',
  },
  defaultSort: 'titulo',
  access: {
    read: anyone,
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  fields: [
    {
      name: 'titulo',
      label: 'Título',
      type: 'text',
      required: true,
      maxLength: 120,
      // Título só com espaços vira vazio e é recusado como obrigatório.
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
      // Ao duplicar, a cópia recebe "<slug>-copia" (issue #41). Os slugs
      // reservados não têm hífen, então a cópia nunca cai em um deles.
      hooks: { beforeValidate: [trimText], beforeDuplicate: [slugDaCopiaLivre] },
      // Formato, slugs reservados e slug que nenhuma outra página usa (#53).
      validate: validateSlugPaginaLivre,
      admin: {
        description: `Parte final do endereço: /<slug>. Ex.: associacao. Não pode ser ${SLUGS_RESERVADOS.join(', ')}, que já são usados pelo site.`,
      },
    },
    {
      name: 'conteudo',
      label: 'Conteúdo',
      type: 'richText',
      editor: textoEditor,
    },
    {
      name: 'imagem',
      label: 'Imagem de destaque',
      type: 'upload',
      relationTo: 'media',
      validate: validateMidiaExistente,
      admin: {
        description: 'Opcional. Aparece abaixo do título. Na /contato, só o conteúdo é usado.',
      },
    },
  ],
}
