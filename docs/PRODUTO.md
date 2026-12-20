# Produto: site da Atlética Madrasta

## Contexto

Atlética Madrasta (AAAJMR), Faculdade de Medicina da UFG, Goiânia.
O site atual (atleticamadrasta.com.br, WordPress + Elementor) serve apenas como
referência de conteúdo e estrutura. O novo site é feito do zero.

O problema: as tiqueterias usadas hoje nas festas são ruins ou cobram caro.

## Objetivos

1. Site institucional repaginado e editável pela diretoria, sem mexer em código.
2. Tiqueteria própria: eventos, lotes, tipos de ingresso, checkout, ingresso com QR code e check-in.
3. Bazar (loja de produtos da Atlética).

## Papéis

| Papel | O que faz |
|---|---|
| Admin | Acessa o painel /admin. Gerencia conteúdo, eventos, lotes, pedidos e bazar. Cria outros admins e usuários de portaria. |
| Portaria | Acessa somente a tela de check-in. |
| Comprador | Entra com código enviado por e-mail (sem senha). Vê "Meus ingressos" e os pedidos. |
| Visitante | Navega no site sem login. |

## Conteúdo institucional (editável no admin)

Páginas atuais a recriar: Início, Associação, Bazar, Modalidades, Jim, Maior Inter,
Interbixos, Intermed, Copinha, Diretoria, Contato.

Coleções previstas:
- Diretoria: nome, cargo, foto, gestão (ano). A diretoria troca todo ano.
- Modalidades: nome, descrição, imagem.
- Competições: Jim, Maior Inter, Interbixos, Intermed, Copinha (texto, imagens, datas).
- Patrocinadores: nome, logo, link.
- Páginas: Associação, Contato e outras páginas de texto.
- Mídia: imagens enviadas pelo admin.
- Configurações do site (global): contato, redes sociais, textos do rodapé.

## Tiqueteria

### Modelo

- **Evento**: nome, descrição, data e hora, local, imagem, status (rascunho, publicado, encerrado).
- **Lote**: pertence a um evento. Nome (1º lote, 2º lote...), início e fim das vendas, ordem, ativo.
- **Tipo de ingresso**: pertence a um lote. Nome (Inteira, Meia, Sócio...), preço, quantidade disponível.
  O admin define livremente os tipos e preços de cada lote.
- **Pedido**: comprador, itens, valor total, status (pendente, pago, cancelado, estornado),
  identificador do pagamento no Mercado Pago.
- **Ingresso**: pertence a um pedido. Tipo, nome completo e CPF do titular, código do QR,
  status (válido, usado, cancelado), data e responsável pelo check-in.

### Regras

- O comprador escolhe o tipo de ingresso por autodeclaração. A portaria confere na entrada
  (carteirinha de sócio, documento de meia-entrada).
- Um pedido pode ter vários ingressos. Cada ingresso tem um titular (nome completo + CPF).
- O ingresso só é emitido depois da confirmação do pagamento: webhook com assinatura validada
  e consulta do pagamento na API do Mercado Pago. Nunca confiar no retorno do navegador.
- O processamento do webhook é idempotente: a mesma notificação pode chegar várias vezes
  e não pode gerar ingresso em duplicidade.
- Não é permitido vender além da quantidade disponível. A reserva durante o checkout expira
  se o pagamento não for concluído.
- Preços e totais são calculados no servidor, nunca recebidos do navegador.
- O QR contém um token aleatório e não adivinhável. Nunca ID sequencial nem dados pessoais.
- Check-in: a portaria lê o QR pela câmera do celular. A tela mostra em destaque o tipo
  de ingresso, o nome do titular e o status. Ingresso já usado é recusado.
- CPF aparece sempre mascarado em telas e e-mails (ex.: ***.456.789-**).

### Compra sem senha

1. O comprador informa o e-mail.
2. Recebe um código de 6 dígitos por e-mail (validade curta, poucas tentativas).
3. Confirma o código e segue para a compra.

Isso garante que o e-mail está correto antes do pagamento e permite recuperar os
ingressos depois, entrando de novo com o mesmo e-mail.

## Bazar

Produtos com variações (ex.: tamanho), estoque e pedidos pagos pelo mesmo checkout.
Forma de retirada ou entrega: a definir.

## Pagamento

- Mercado Pago Checkout Pro: Pix e cartão em tela do próprio Mercado Pago.
- Dados de cartão nunca passam pelo nosso servidor.
- Credenciais apenas em variáveis de ambiente. Desenvolvimento somente com credenciais de teste.
- A conta recebedora ainda não está definida: não fixar nada disso no código.

## LGPD

- Dados coletados: e-mail (comprador), nome completo e CPF (titular do ingresso).
- Finalidade: emissão e conferência de ingressos.
- Não coletar nada além disso.
- Política de privacidade publicada antes de ir para produção.

## Fases

1. Fundação e site institucional.
2. Login e papéis (admin, portaria, comprador com código por e-mail).
3. Eventos, lotes e tipos de ingresso (admin e páginas públicas).
4. Checkout, pedidos, webhook e emissão de ingressos.
5. Check-in por QR code.
6. Bazar.
7. Associação e assinatura (futuro).

## Pendências antes de produção

- Conta recebedora e forma de repasse.
- Política de cancelamento e reembolso.
- Hospedagem, domínio e serviço de e-mail transacional.
