import type { Payload } from 'payload'

// Ajudantes de e2e para campos de imagem (issue #26).

// PNG 1x1 válido, só para a imagem que é criada e apagada.
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

/**
 * Id de uma imagem que existiu e foi apagada: com certeza não existe mais na
 * Mídia, e o banco não reaproveita o número.
 */
export async function idDeMidiaInexistente(payload: Payload, nome: string): Promise<number | string> {
  const media = await payload.create({
    collection: 'media',
    data: { alt: `Imagem apagada ${nome}` },
    file: { data: PNG_1X1, mimetype: 'image/png', name: `apagada-${nome}.png`, size: PNG_1X1.length },
  })
  await payload.delete({ collection: 'media', id: media.id })
  return media.id
}
