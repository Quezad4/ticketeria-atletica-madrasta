// Mostra onde ficam os e-mails locais deste clone e lista os que estão lá
// (issue #61). Só lê; não envia nem apaga nada.
//
//   npm run payload -- run scripts/emails-locais.ts
//
// A pasta fica fora do projeto, na sua pasta pessoal (ou em EMAIL_PASTA_LOCAL),
// e guarda no máximo os e-mails das últimas 24 horas.
import { lerEmailsLocais, nomeDoArquivoDeEmail, resolverPastaLocal } from '../src/lib/email'

const pasta = resolverPastaLocal()
const emails = await lerEmailsLocais(pasta)

console.log(`Pasta dos e-mails locais: ${pasta}`)
if (emails.length === 0) {
  console.log('Nenhum e-mail.')
} else {
  for (const email of emails) {
    console.log(`- ${email.enviadoEm}  para: ${email.para}  assunto: ${email.assunto}  arquivo: ${nomeDoArquivoDeEmail(email)}`)
  }
}
