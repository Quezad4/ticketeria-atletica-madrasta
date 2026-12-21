import { APIError, type CollectionBeforeDeleteHook, type CollectionConfig } from 'payload'

import { anyone, authenticated } from '../access'
import { validateMidiaExistente } from '../lib/midia'
import { mensagemLogoEmUso } from '../lib/patrocinadores'
import { trimText } from '../lib/trim-text'
import { validateOptionalHttpUrl, validateOptionalOrder } from '../lib/validators'

export const PATROCINADORES_SLUG = 'patrocinadores'

/**
 * Hook beforeDelete da Mídia: recusa apagar uma imagem que ainda é logo de
 * algum patrocinador, ativo ou inativo. O logo é obrigatório, então sem isso o
 * banco recusava a exclusão com erro 500 depois de o arquivo já ter saído do
 * disco, e a faixa ficava com o logo quebrado. O Payload roda este hook antes
 * de apagar o arquivo, então nada é apagado quando a exclusão é recusada.
 *
 * overrideAccess: true para achar todos os patrocinadores que usam a imagem,
 * mesmo que a leitura da coleção deixe de ser pública no futuro.
 */
export const recusarExclusaoDeLogoEmUso: CollectionBeforeDeleteHook = async ({ id, req }) => {
  const { docs } = await req.payload.find({
    collection: PATROCINADORES_SLUG,
    where: { logo: { equals: id } },
    select: { nome: true },
    depth: 0,
    pagination: false,
    overrideAccess: true,
    req,
  })
  if (docs.length > 0) {
    throw new APIError(mensagemLogoEmUso(docs.map((doc) => doc.nome)), 400, null, true)
  }
}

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
      validate: validateMidiaExistente,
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
