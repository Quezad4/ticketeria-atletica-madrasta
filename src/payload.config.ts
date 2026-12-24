import { postgresAdapter } from '@payloadcms/db-postgres'
import path from 'path'
import { buildConfig } from 'payload'
import { fileURLToPath } from 'url'

import { restringirTravasAAdmin } from './access/travas'
import { Competicoes } from './collections/Competicoes'
import { Compradores } from './collections/Compradores'
import { Diretoria } from './collections/Diretoria'
import { CodigosDeEntrada, PedidosDeCodigo, SessoesDeComprador } from './collections/EntradaDoComprador'
import { Media } from './collections/Media'
import { Modalidades } from './collections/Modalidades'
import { Paginas } from './collections/Paginas'
import { Patrocinadores } from './collections/Patrocinadores'
import { Users } from './collections/Users'
import { ConfiguracoesDoSite } from './globals/ConfiguracoesDoSite'
import { PaginaInicial } from './globals/PaginaInicial'
import { adaptadorDeEmailDoPayload } from './lib/email-payload'
import { requireEnv } from './lib/env'
import { TRADUCOES_DO_PAINEL } from './lib/painel'

/** Tamanho máximo de um arquivo enviado ao /admin. */
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

// As travas de edição ficam só para admin (PR #64). A coleção delas nasce
// dentro do buildConfig, então a regra entra na config já montada.
export default buildConfig({
  admin: {
    user: Users.slug,
    importMap: {
      baseDir: path.resolve(dirname),
    },
  },
  collections: [
    Users,
    Media,
    Diretoria,
    Modalidades,
    Competicoes,
    Paginas,
    Patrocinadores,
    Compradores,
    CodigosDeEntrada,
    PedidosDeCodigo,
    SessoesDeComprador,
  ],
  globals: [ConfiguracoesDoSite, PaginaInicial],
  // E-mails do Payload pelo ponto único de envio (issue #61, src/lib/email.ts).
  email: adaptadorDeEmailDoPayload(),
  // Página "não autorizado" do /admin em português (issue #59).
  i18n: { translations: TRADUCOES_DO_PAINEL },
  upload: {
    limits: {
      fileSize: MAX_UPLOAD_BYTES,
    },
  },
  secret: requireEnv('PAYLOAD_SECRET'),
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
  db: postgresAdapter({
    pool: {
      connectionString: requireEnv('DATABASE_URI'),
    },
  }),
}).then(restringirTravasAAdmin)
