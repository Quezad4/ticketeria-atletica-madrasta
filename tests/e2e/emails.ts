import { rm } from 'node:fs/promises'
import path from 'node:path'

import { type EmailLocal, lerEmailsLocais, nomeDoArquivoDeEmail, resolverPastaLocal } from '../../src/lib/email'

// Leitura dos e-mails enviados nos e2e (issue #61). O site grava cada e-mail
// como um arquivo na pasta local, fora do projeto (EMAIL_PASTA_LOCAL ou a
// pasta padrão do clone, na home). O playwright.config.ts carrega o mesmo .env
// do servidor e roda na mesma raiz, então os dois apontam para a mesma pasta.

/** E-mails enviados para um destinatário, do mais antigo ao mais novo. */
export async function emailsPara(para: string): Promise<EmailLocal[]> {
  const alvo = para.toLowerCase()
  return (await lerEmailsLocais(resolverPastaLocal())).filter((email) => email.para.toLowerCase() === alvo)
}

/** Apaga os e-mails de um destinatário (limpeza no fim do teste). */
export async function apagarEmailsPara(para: string): Promise<void> {
  const pasta = resolverPastaLocal()
  for (const email of await emailsPara(para)) {
    await rm(path.join(pasta, nomeDoArquivoDeEmail(email)), { force: true })
  }
}
