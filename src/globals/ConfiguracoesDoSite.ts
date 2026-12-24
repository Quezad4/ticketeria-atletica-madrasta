import type { GlobalConfig } from 'payload'

import { anyone, authenticated } from '../access'
import { validateMidiaExistente } from '../lib/midia'
import { validateOptionalHttpsUrl, validateOptionalPhone, validateRequiredHttpsUrl } from '../lib/validators'

export const CONFIGURACOES_SLUG = 'configuracoes-do-site'

export const DEFAULT_FRASE_RODAPE = 'Atlética Madrasta (AAAJMR) · Faculdade de Medicina da UFG · Goiânia'
export const DEFAULT_COPYRIGHT = '© {ano} Atlética Madrasta. Todos os direitos reservados.'

// Dados do site editados pela diretoria no /admin: logo, contato, redes
// sociais e textos do rodapé. O header e o footer leem daqui a cada acesso.
// Acesso: leitura pública (o site mostra esses dados para qualquer visitante);
// editar só com login no /admin.
export const ConfiguracoesDoSite: GlobalConfig = {
  slug: CONFIGURACOES_SLUG,
  label: 'Configurações do site',
  access: {
    read: anyone,
    update: authenticated,
  },
  fields: [
    {
      name: 'logo',
      label: 'Logo',
      type: 'upload',
      relationTo: 'media',
      validate: validateMidiaExistente,
      admin: {
        description: 'Aparece no topo do site. Sem logo, o topo mostra o nome "Atlética Madrasta" em texto.',
      },
    },
    {
      name: 'contato',
      label: 'Contato',
      type: 'group',
      fields: [
        {
          name: 'email',
          label: 'E-mail de contato',
          type: 'email',
        },
        {
          name: 'telefone',
          label: 'WhatsApp / telefone',
          type: 'text',
          validate: validateOptionalPhone,
          admin: {
            description: 'Ex.: +55 62 99999-9999',
          },
        },
      ],
    },
    {
      name: 'redes',
      label: 'Redes sociais',
      type: 'group',
      admin: {
        description: 'Links completos, começando com https://. Campos vazios não aparecem no site.',
      },
      fields: [
        { name: 'instagram', label: 'Instagram', type: 'text', validate: validateOptionalHttpsUrl },
        { name: 'facebook', label: 'Facebook', type: 'text', validate: validateOptionalHttpsUrl },
        { name: 'youtube', label: 'YouTube', type: 'text', validate: validateOptionalHttpsUrl },
        {
          name: 'outras',
          label: 'Outras redes',
          type: 'array',
          labels: { singular: 'Rede', plural: 'Redes' },
          maxRows: 10,
          fields: [
            { name: 'nome', label: 'Nome', type: 'text', required: true },
            { name: 'link', label: 'Link', type: 'text', required: true, validate: validateRequiredHttpsUrl },
          ],
        },
      ],
    },
    {
      name: 'rodape',
      label: 'Rodapé',
      type: 'group',
      fields: [
        {
          name: 'frase',
          label: 'Frase / slogan',
          type: 'textarea',
          defaultValue: DEFAULT_FRASE_RODAPE,
        },
        {
          name: 'copyright',
          label: 'Linha de copyright',
          type: 'text',
          defaultValue: DEFAULT_COPYRIGHT,
          admin: {
            description: 'Use {ano} para mostrar o ano atual automaticamente.',
          },
        },
      ],
    },
  ],
}
