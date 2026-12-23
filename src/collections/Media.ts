import path from 'path'
import type { CollectionConfig } from 'payload'
import { fileURLToPath } from 'url'

import { authenticated } from '../access'
import { lerMidia } from '../access/conteudo-publico'
import { recusarExclusaoDeLogoEmUso } from './Patrocinadores'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

/** Pasta local dos uploads: `media/` na raiz do projeto, ignorada pelo git. */
export const MEDIA_STATIC_DIR = path.resolve(dirname, '../../media')

/**
 * Só imagens rasterizadas. SVG fica de fora de propósito: um SVG pode levar
 * script e seria servido pelo mesmo domínio do site.
 */
export const MEDIA_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif']

// Imagens enviadas pelo admin (logo, fotos da diretoria, modalidades etc.).
// Acesso (issue #27): visitante vê só as imagens que aparecem no site (logo,
// patrocinadores, Modalidades, Competições, Páginas e fotos da gestão atual da
// Diretoria), na API e no arquivo. As demais, como fotos de gestões
// anteriores, ficam visíveis só no /admin. Enviar, editar e apagar só com login.
export const Media: CollectionConfig = {
  slug: 'media',
  labels: {
    singular: 'Mídia',
    plural: 'Mídia',
  },
  admin: {
    useAsTitle: 'alt',
    defaultColumns: ['filename', 'alt', 'updatedAt'],
  },
  access: {
    read: lerMidia,
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  hooks: {
    // Imagem em uso como logo de patrocinador não pode ser apagada (PR #30).
    beforeDelete: [recusarExclusaoDeLogoEmUso],
  },
  upload: {
    staticDir: MEDIA_STATIC_DIR,
    mimeTypes: MEDIA_MIME_TYPES,
    // Recorte e ponto focal precisam do sharp, que não está configurado.
    crop: false,
    focalPoint: false,
    // Só upload de arquivo local. Importar imagem por URL faria o servidor
    // baixar o arquivo remoto, sem o limite de 5 MB do upload, e abriria
    // caminho para o servidor acessar endereços internos.
    pasteURL: false,
  },
  fields: [
    {
      name: 'alt',
      label: 'Texto alternativo',
      type: 'text',
      required: true,
      admin: {
        description: 'Descreva a imagem para quem usa leitor de tela. Ex.: "Logo da Atlética Madrasta".',
      },
    },
  ],
}
