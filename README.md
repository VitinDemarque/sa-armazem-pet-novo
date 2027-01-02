<div align="center">

<img src="public/logo.svg" alt="S/A Armazém Pet — Agropecuária e Petshop" width="340">

# S/A Armazém Pet — Loja Online

**Agropecuária e petshop em Muriaé, MG** 🐾

Site de vendas online da loja: vitrine com o catálogo completo, carrinho,
checkout com entrega em Muriaé ou retirada na loja e pedido enviado para o
WhatsApp da loja.

![Node.js](https://img.shields.io/badge/Node.js-22%2B-5da33a?style=flat-square&logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-4-0b0b8f?style=flat-square&logo=express&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-embutido%20no%20Node-003b57?style=flat-square&logo=sqlite&logoColor=white)
![Sem build](https://img.shields.io/badge/frontend-HTML%2FCSS%2FJS%20puro-f9530b?style=flat-square)

</div>

---

## 🛒 Para o cliente

- **Vitrine completa** — mais de 3.700 produtos organizados em 10 categorias
  (rações para cães e gatos, brinquedos, saúde e veterinária, agropecuária
  e jardim, petiscos, higiene e beleza, acessórios e mais), com foto,
  descrição e preço de cada produto.
- **Busca esperta e ao vivo** — conforme a pessoa digita, aparecem sugestões
  com foto, nome e preço logo abaixo do campo, sem precisar apertar pesquisar;
  e a busca não depende de acento nem da ordem das palavras:
  "racao gatos", "gatos racao" e "ração para gatos" encontram os mesmos produtos.
  Singular e plural também valem igual ("rações", "brinquedos", "sachês",
  "remédios", "arranhadores" e "azuis" acham os produtos cadastrados no
  singular), o nome da
  categoria e o **rótulo de cada opção** entram na busca ("15kg",
  "Amarela 37"), sinônimo natural vale ("ração cachorro", "xampu",
  "ração pra gato"), "anti-" vale de qualquer jeito ("antipulgas",
  "anti-pulgas" e "anti pulgas" acham os mesmos; "anti-parasitario"
  também), palavra de ligação não atrapalha ("ou" também é ligação:
  "ração ou gato" acha; vírgula entre letras separa — "ração,gato"
  acha — sem quebrar o decimal de "1,5kg"),
  medida casa exata ("1kg" não traz saco de 10,1kg; "85 g" não traz
  855ml, mas acha os sachês cadastrados como "85GR"), número sem
  unidade acha a medida de mesmo número ("golden 15" acha o saco de
  15kg, "shampoo 500" o de 500ml — as sugestões não somem no meio de
  digitar), unidade sozinha acha qualquer medida dela ("areia kg"),
  unidade no plural vale ("15kgs"), quilo/litro por
  extenso vale ("15 quilos", "1 litro"), "comida" acha ração, marca
  escrita junta acha ("royalcanin", "specialcat"), nome com hífen
  curto também ("kothrine", "azicox2", "ngf5"), fórmula com hífen é
  termo único ("10-10-10" e "04-14-08" mostram só os fertilizantes
  daquela fórmula, primeiro quem tem a fórmula no nome), "cor"/"tamanho" não
  atrapalham e pedaço no meio de palavra não casa. "Cachorrinho"
  acha cão, cor no gênero trocado vale ("bota branco" acha a branca),
  medida equivalente vale ("1000g" acha o 1kg, "0,5l" o 500ml),
  dimensão vale de qualquer grafia ("50 x 65", "2em1"), com ou sem
  unidade ("50x65" acha o "50x65cm", "50cm" acha o lado do
  "3,5x50cm", "1cm" acha o "10mm"), metro é medida exata ("1m"/"1
  metro" não traz remédio de 1mg/1ml), "30 comp" é "30comp" e "p/" do
  catálogo é "para" (não tamanho P). Milhar com ponto vale ("1.500g"
  é 1500g, sem quebrar o decimal "1.5kg"), fração e meio valem
  ("meio quilo", "1/2kg" e "½kg" acham o 500g), "coleira peitoral"
  acha os peitorais e tamanho "XG" acha o GG/EXG do catálogo.
  "Pelo" é o pelo do pet, não palavra de ligação ("pelo"/"pelos"
  acham, "bola de pelo" é só bola de pelo, "pelo gato" não despeja
  todo produto de gato), "sabão" acha os sabonetes e "areia
  sanitária" acha as areias higiênicas. Diminutivo vale
  ("comedourinho", "coleirinha", "caminha", "petisquinho" acham o
  produto no tamanho normal, sem confundir "galinha"/"farinha"),
  "passarinho" acha pássaro, "boi" acha bovino (não só a boia),
  "pasta de dente" acha creme/gel dental, "c/"/"s/" valem com/sem e
  "tam 39" é tamanho 39. Lado solto de dimensão também acha
  ("tapete 50" acha o 50x65; "aquario 40x25" acha o 40x25x25). Erro de digitação de uma letra
  sugere "Você quis dizer?" clicável em vez de zerar sem saída —
  inclusive acima da grade quando achou só 1–2 produtos, e voltar
  do produto restaura o aviso. Link de produto quebrado avisa e
  volta para a loja, igual ao de categoria.
  Busca só com
  palavra de ligação, símbolo ou uma letra não despeja o catálogo:
  nenhum resultado, com aviso do que digitar (uma letra só vale como
  tamanho exato). Fechar as sugestões
  (Esc, clique fora, Enter, Tab ou foco saindo da busca) fecha de
  verdade, sem reabrir sozinha.
  Apagar o texto da busca (inclusive pelo × do campo) volta para a
  vitrine, sem a grade ficar presa nos resultados antigos. Palavra
  inteira vem acima de prefixo parecido ("cola" mostra a COLA antes
  dos COLAR; "mel" mostra o MEL antes do MELOXI) e quem tem o termo
  no começo do nome vem primeiro, depois quem tem no nome, depois
  quem casou pela
  descrição ou opção, e só então quem casou só pela categoria — o produto procurado não fica enterrado
  atrás de quem só cita o termo na descrição; dentro de cada grupo,
  quem dá para comprar vem antes do esgotado, nas sugestões e na
  grade. As categorias aparecem sempre na ordem definida
  da loja (rações para cães e gatos primeiro) e os produtos com
  estoque primeiro e em ordem alfabética dentro de cada grupo,
  igual ao protótipo. Cada lugar da vitrine tem seu endereço
  (produto, categoria, ofertas e busca): o **voltar do navegador** devolve
  a lista de onde a pessoa veio — com as páginas do "Mostrar mais" e a
  posição — em vez de sair da loja, e atualizar a página mantém o
  produto, a categoria ou a busca abertos — inclusive produto aberto
  pela sugestão de busca, que volta para a grade da busca. "Ver mais" de seção da home
  só aparece quando há mais produto além do mostrado. A faixa de
  categorias marca o que está aberto de verdade (busca e ofertas não
  marcam "Todas", tema de banner marca as categorias do tema — e
  termo digitado e não enviado não apaga a marca da categoria
  aberta) e rola até a categoria selecionada no celular. Se a rede
  falhar ao abrir busca/categoria/ofertas, o erro aparece com
  **Tentar de novo** repetindo aquela tela (nunca a grade anterior
  sob o título novo), e o mesmo vale para as sugestões da busca e
  para a página do produto. Categoria ainda sem produto diz isso e
  oferece **Ver todos os produtos**. Menu aberto pelo teclado já
  nasce com o foco dentro dele.
- **Promoções relâmpago agendadas** — o lojista marca preço promocional com
  data e hora de início e fim; a promoção entra e sai sozinha, com selo de
  desconto — inclusive com a página já aberta ou ao voltar à aba, sem
  precisar recarregar. Promoção ainda não começada não aparece na
  vitrine nem na API pública (só o painel do lojista a vê). Produto com opções tem **promoção própria por opção** (preço e
  janela só daquela opção: dá para pôr só o saco de 15 kg em oferta), e
  cartão, sugestão da busca e detalhe mostram riscado, selo e "Só até" da
  opção do preço exibido (promoção com desconto que arredonda para
  0% — ex.: 1 centavo em R$ 100,00 — vale como preço, mas não acende
  a vitrine de ofertas: sem etiqueta, sem riscado, fora de
  "Melhores Promoções", do banner e da busca por "promoção"; o
  painel do lojista nomeia o preço promocional vigente com desconto
  menor que 1%). "Melhores Promoções" mostra uma prévia de
  **8 produtos** na home (quem dá para comprar primeiro, esgotado no fim
  da seção — vale para todas as seções), vem ordenada pelo maior desconto,
  promoção já vencida ao salvar é apagada em silêncio (igual ao
  protótipo, sem travar a edição), e preço "a partir de"/selo
  nunca vêm de opção esgotada — "a partir de" só aparece com dois ou
  mais preços vigentes distintos em estoque (opção única ou preço
  único mostra o preço direto, e é "1 opção" no singular; o detalhe
  já abre numa opção com estoque e
  foto quebrada mostra "Sem foto", no cartão da vitrine, no detalhe e no
  carrinho). A página do produto tem **botão de carrinho com contador**
  no cabeçalho, e o aviso ao adicionar traz **"Ver carrinho"**.
  Catálogo vazio não mostra convite de cadastro ao visitante —
  só o lojista logado vê o botão **Cadastrar produtos**.
  Produto **esgotado não acende oferta**: sem estoque, nada de banner,
  seção de promoções, selo ou preço promocional no cartão/detalhe —
  vale para produto sem opções e para cada opção. Produto que aparece duas vezes na home (promoção e seção da categoria)
  mostra a mesma quantidade nos dois cartões, e adicionar nunca passa
  do estoque. No cartão, a descrição corta em 3 linhas e a lista de
  opções em 2 (a descrição completa, com as quebras de linha do
  cadastro, fica no detalhe); opção esgotada aparece marcada
  "(esgotada)" na lista e, com todas esgotadas, o botão do cartão é
  **Esgotado** em vez de "Ver opções".
- **Carrossel de banners** — na página inicial, os banners passam sozinhos
  de 5 em 5 segundos (o de promoção fica 12 segundos), com pontinhos para navegar e pausa ao passar o mouse
  ou tocar: entrega em Muriaé com frete grátis a partir de R$ 100, "Tudo
  para o seu pet", rações das melhores marcas, retirada na loja sem custo,
  saúde e cuidado para o seu animal e "Pague na entrega" (os banners e os
  blocos da home acompanham a configuração: taxa de entrega
  R$ 0,00 (entrega sempre grátis) vira só "frete grátis" em banner,
  faixa do topo e carrinho — sem "faltam R$ X" nem barra — e o banner de
  pagamento lista só as formas ligadas) — mais o banner
  de promoção, que só aparece quando há promoção ativa valendo. O espaço
  nunca fica sem banner. O botão de cada banner leva ao seu tema: "Ver
  ofertas" mostra as promoções, "Ver rações" as rações de cães, gatos e
  outros animais, "Ver remédios" a saúde e veterinária e "Ver produtos"
  todos os produtos — e nenhum clique herda o filtro do anterior. O
  destino é pela identidade da categoria: excluir e recriar a categoria
  ou renomear não quebra o banner. Renomear uma categoria de tema
  ("Rações para Cães", "Saúde e Veterinária"...) avisa antes: o botão
  do banner passa a abrir o **nome novo**, e o nome antigo fica livre
  para recriar como categoria separada, fora do banner. Clicar no
  botão do banner ou numa bolinha responde na hora (a captura do
  arraste só entra depois que o mouse/dedo já moveu, para não
  roubar o clique). Arrastar o banner ou a faixa de categorias e
  soltar fora deles não trava nada: o carrossel não fica pausado, a
  faixa não continua seguindo o mouse e o próximo clique não é
  engolido.
- **Datas festivas** — perto de **Natal, Ano Novo e Páscoa** (na véspera e
  no dia) e nos **feriados nacionais** (só no dia: Sexta-feira Santa,
  Tiradentes, Dia do Trabalho, Independência do Brasil, Nossa Senhora
  Aparecida, Finados, Proclamação da República e Consciência Negra),
  aparece uma **faixa fininha no topo das páginas do cliente** (vitrine,
  detalhe do produto e Minha conta), só com a saudação da data —
  meio-termo, nem invisível nem chamativa demais, nos temas claro e
  escuro e no celular, sem botão e sem cobrir carrinho nem
  checkout; no dia seguinte ela some sozinha. Na **primeira entrada
  no site dentro do período festivo**, um **pop-up grande de
  boas-vindas** ("Feliz Natal!", "Feliz Ano Novo!"...) recebe a
  pessoa de cara, porque a faixa fininha pode passar despercebida;
  ao fechar, fica só a faixa minimalista. É **uma vez por período**
  neste navegador (véspera e dia contam como o mesmo período, e a
  Sexta-feira Santa entra no período da Páscoa) — não repete a cada
  visita. **Na área do lojista nem a faixa nem o pop-up aparecem**
  — saudação é só para o cliente — e a faixa volta ao sair do
  painel para a loja. E ao **finalizar a compra**
  dentro dessas janelas, a tela de confirmação mostra a saudação **maior**
  ("Feliz Natal!", "Feliz Ano Novo!", "Feliz Páscoa!", "Viva o Brasil!"...),
  depois que a venda fechou — nada dela aparece no carrinho nem no
  checkout. A **Páscoa é calculada** para qualquer ano (a Sexta-feira Santa
  vem dela), a conta é sempre na **data de Muriaé**, e a faixa continua
  certa com a página aberta virando a meia-noite. **Finados** tem faixa e
  pop-up respeitosos, sem saudação maior na confirmação (dia de luto);
  Carnaval e Corpus Christi ficam fora, por serem ponto facultativo e não
  feriado nacional — mesmo critério da lista de datas fechadas.
- **Variações do produto** — o mesmo produto em tamanhos, pesos, numerações
  ou cores, cada opção com seu preço, seu estoque e sua própria promoção
  (ex.: ração de 1 kg e 15 kg). No detalhe, cada botão de opção já mostra
  preço e estoque; opção esgotada aparece marcada **Esgotado** e apagada,
  igual ao seletor do carrinho — ninguém só descobre ao clicar — e o
  −/+ da quantidade nasce desligado nela. Se parte da quantidade já
  estava no carrinho e só o resto entra, o aviso diz quanto entrou
  e por quê, em vez de fingir que entrou tudo. Na lista
  do lojista, produto com opções mostra preço **a partir de**, estoque
  total e cada opção com preço/estoque.
- **Carrinho que mostra a entrega e não some** — subtotal, entrega
  (**R$ 7,00** ou **Grátis** a partir de **R$ 100,00**) e total já somado,
  com barra mostrando quanto falta para o frete grátis. A quantidade nunca
  passa do estoque, o carrinho fica salvo ao recarregar a página e, ao
  voltar, preço, estoque e disponibilidade são conferidos com aviso se
  algo mudou ou saiu do ar. Carrinho vazio não mostra entrega nem
  barra de frete grátis e o botão de finalizar fica desligado.
  As contas da tela são em **centavos inteiros**: subtotal de
  exatamente R$ 100,00 ganha frete grátis sem travar o checkout, e
  troco para exatamente o total é aceito.
  Falha passageira de rede não tira item do
  carrinho, e item antigo de produto que ganhou opções ganha um seletor
  de opção dentro do próprio carrinho — o seletor sobrevive a
  recarregar e à sincronização entre abas, e escolher uma opção com
  menos estoque avisa quando a quantidade é ajustada. A conferência
  de preço/estoque do carrinho é feita **em lote** (uma chamada para
  todos os itens, reaproveitada por alguns segundos se nada mudou). O **"+" respeita o estoque**
  mesmo de produto fora da grade carregada (e o teto de 999 por item),
  e o foco do teclado fica no botão +/- depois de ajustar. Tirar o
  último item com o **"−"** mostra aviso com **Desfazer** — toque sem
  querer devolve o item no mesmo lugar do carrinho. Avisos da
  tela são anunciados ao leitor de tela (erro na hora, confirmação na
  vez). O teto de **100 itens diferentes** avisa já ao tentar pôr o
  101º (nomeando quantos tirar), em vez de só barrar no fim do
  checkout. Opção removida e recriada **funde** com a linha que já
  tinha a opção nova (mesmo produto+opção vira uma linha só, somando
  e ajustando ao estoque com aviso — nunca 5+5 com estoque 5), e
  produto **inativo que nunca esteve no carrinho** não vaza nome nem
  preço pelo espelho guardado (quem já tinha o item continua vendo o
  nome dele).
- **Compra como convidado ou com conta** — sem login, é só preencher os dados;
  com conta, os dados vêm pré-preenchidos e dá para acompanhar os pedidos.
  Entrar ou criar conta no meio do checkout não apaga nada do que já foi
  digitado, e sessão expirada avisa em vez de virar pedido de convidado.
  O checkout **lista os itens** do pedido com quantidade e valor; se
  preço, estoque, itens (outra aba) ou a forma de pagamento escolhida
  mudarem com ele aberto, a confirmação para com aviso específico —
  inclusive quando o total fica igual — e a pessoa confirma de novo
  vendo a lista certa. Forma de pagamento desligada pelo lojista avisa
  pelo nome e leva o foco para a escolha. Reenviar a mesma compra
  depois de uma resposta perdida não duplica o pedido, mesmo se o
  total tiver sido recalculado no meio (preço ou taxa mudaram) ou o
  horário tiver virado (a previsão esperada também não entra na
  assinatura da chave — são só conferências do que a tela mostrou).
  Abrir o checkout mostra **"Conferindo…"** e só abre com o resumo
  fresco; ao confirmar, o formulário inteiro trava durante a
  conferência e o envio — trocar Entrega/Retirada, editar campos,
  entrar na conta ou fechar nessa janela não fecha o pedido no tipo
  antigo. Se a conferência de preços/configuração **falhar por rede**
  ao confirmar, o pedido **não fecha** e a tela avisa — nada de
  fechar com preço velho ou link de WhatsApp para número antigo em
  silêncio; confirmar de novo tenta outra vez. A forma de pagamento
  **não nasce escolhida** ("Escolha a forma de pagamento" — nada de
  Pix pré-selecionado nem campo de troco aberto sem a pessoa pedir),
  os campos com limite de tamanho mostram **contador usado/limite**
  (observações 0/500 etc.; teto de texto visível conta **grafemas**
  — emoji vale 1 — no servidor e na tela, igual a nome de produto/
  categoria/opção, motivo da pausa, nome da equipe e endereço da
  loja) e o que a pessoa digitou no
  checkout **sobrevive ao F5** na mesma aba — convidado ou logado
  (rascunho da sessão preso à conta, que
  some ao fechar a aba, ao fechar o pedido ou ao trocar de conta;
  rascunho de **convidado só é adotado** se a entrada na conta foi
  pelo próprio checkout — entrar depois, por outro caminho, descarta
  os dados da pessoa anterior). O **resumo do checkout acompanha na
  hora** o carrinho mexido em outra aba (total e troco não ficam
  velhos), **voltar/avançar do navegador fecha** checkout e carrinho
  em vez de trocar a tela atrás do painel, e **alternar a forma de
  pagamento não apaga o troco** digitado (Dinheiro → Pix → Dinheiro
  volta com o valor). Trocar de conta ou sair **durante o envio** do
  pedido não mostra a confirmação (nome, endereço, telefone, total e
  link de WhatsApp) para a conta nova nem deixa a chave da compra
  pendente: a confirmação fica presa à identidade de quem enviou.
  O cadastro também guarda rascunho da sessão (sem as senhas) e a
  edição de Meus dados sobrevive à sessão expirada, voltando ao
  entrar de novo na mesma conta. **Todos os campos de senha**
  (login, cadastro, troca de e-mail/senha e senha atual, do cliente
  e do lojista) avisam **Caps Lock** ligado e espaço na ponta da
  senha, e nenhum formulário usa a bolha de validação do navegador
  (tudo é `novalidate`, com aviso da própria loja). O exemplo das
  **observações** acompanha o tipo de recebimento: entrega sugere
  "entregar depois das 18h", retirada sugere "passo aí depois das
  18h".
  Depois do pedido, observação e troco são limpos, o tipo de
  recebimento volta para **Entrega** e os dados
  do convidado não ficam expostos no aparelho para a próxima pessoa.
  Confirmar o mesmo pedido em **duas abas ao mesmo tempo** não
  duplica: as abas compartilham a chave daquela compra.
  A confirmação mostra nome, itens, endereço (ou retirada) e telefone, e
  fechar sem enviar para o WhatsApp pede confirmação — o link fica
  guardado na sessão **por pedido** (fechar um segundo pedido não
  apaga o link do primeiro) e só sai quando a pessoa marca
  **"Já enviei"** ou dispensa; clicar no link do WhatsApp, sozinho,
  não marca como enviado. Resumo de retirada diz
  "Retirada: Grátis" e mostra endereço/horário da loja.
  **Horários da loja** — entrega **de segunda a sexta das 8h às 18h
  e sábado das 8h às 12h** e retirada **de segunda a sexta das 8h às
  18h30 e sábado das 8h às 13h**, na **Avenida Constantino Pinto
  265, Centro, Muriaé/MG, CEP 36880-003**; **domingos e feriados
  fechado**, sem entrega nem retirada (o trecho dos feriados
  acompanha a lista de datas fechadas: sem data futura na lista, o
  texto diz só "domingos fechado"). O checkout **não** mostra frase longa de horário na tela (pedido do
  dono em 25/12/2026: a pessoa não para para ler no meio do
  formulário) — ao clicar para confirmar, um **pop-up** mostra a
  **previsão** do tipo escolhido (loja fechada hoje, dia previsto,
  janela de 1 a 2 horas e, na retirada, o endereço da loja) e a
  pessoa confirma vendo, ou volta com tudo digitado: pedido de entrega depois do horário daquele dia
  (ex.: sexta depois das 18h sai sábado de manhã; sábado depois das
  12h e domingo saem segunda) o pop-up avisa com clareza **antes de
  fechar** que o motoboy não faz mais entregas naquele dia —
  **sem bloquear** a compra. Se o horário virar com o checkout
  aberto ou durante a conferência, a confirmação para e pede de
  novo, e o pop-up seguinte mostra a previsão certa — inclusive se só a **hora de abertura**
  mudar com o checkout aberto (a conferência cobre situação e
  período, não só a data). A previsão fica **gravada no pedido** com
  **data absoluta e ano** (nunca "hoje/amanhã", que envelhecia
  mentindo ao reler dias depois; pedido entregue/cancelado não
  mostra mais previsão), aparece na confirmação, em Meus pedidos,
  no painel do lojista e na mensagem de WhatsApp ("Previsão de
  entrega/retirada: ..."). Na **entrega**, o pop-up de confirmação e a tela de confirmação
  mostram também o **prazo de 1 a 2 horas** estilo iFood (pediu 9h,
  entrega **entre 10h e 11h**; pediu 9h07, entre 10h07 e 11h07 —
  o minuto é o do pedido, sem arredondar para cima); fora do
  horário, a conta começa na **abertura do próximo dia de
  entrega** (pedido à noite ou no domingo sai no dia seguinte
  **entre 9h e 10h**). A janela faz parte da conferência do
  checkout: aberta por muito tempo, a janela anda com o relógio, mas
  confirmar com a janela **15 minutos ou mais** diferente da que
  estava ao abrir para e pede reconfirmação uma vez (andar poucos
  minutos não para, para não virar loop a cada minuto), e o
  servidor recusa janela velha com `409 previsao_mudou`. Retirada não tem
  janela — e quando o andamento vira **Pronto** num pedido de
  retirada, o WhatsApp pronto e o aviso na tela do cliente logado
  dizem claramente que está **pronto para retirada na loja** (com o
  endereço da loja na mensagem). O **Horário de funcionamento** em Configurações (só o
  administrador total altera; lojista comum só vê) é interativo,
  estilo iFood, em três abas — **Horários**, **Pausas** e
  **Feriados** (redesenho de 26/12/2026). Na aba **Horários** fica
  a lista dos dias da semana, cada um **Aberta/Fechada** (ou "Só
  entrega"/"Só retirada"), clicável para ligar/desligar e escolher
  o horário de **entrega e retirada separados** naquele dia — dá
  para fechar só a quarta, abrir o domingo ou mudar um dia só, com
  botão para aplicar o horário de segunda a sexta; o formato
  antigo agrupado (semana/sábado/domingo) gravado no banco é
  expandido para os dias na leitura, sem perder nada, e o próximo
  salvamento já grava dia a dia. Fechar só um tipo num dia (ex.:
  sábado sem entrega) **pede confirmação nomeando cada
  fechamento** ao salvar, o texto que o cliente lê diz "sábado sem
  entrega" e a previsão pula o dia para esse tipo sem dizer que a
  loja fechou inteira; cada tipo precisa de pelo menos um dia
  aberto. Na aba **Feriados** as datas já vêm **listadas, sem
  digitar data nenhuma**: feriados nacionais deste ano e do ano
  que vem (com a Sexta-feira Santa calculada), pontos facultativos
  (Carnaval e Corpus Christi, que nascem abertos), vésperas de
  Natal/Ano Novo e qualquer data já cadastrada — tocando numa data
  o dono escolhe **fechada o dia todo**, **aberta no horário
  normal** ou **aberta algumas horas** (entrega/retirada
  separadas, podendo fechar só um tipo). No fim da lista, o botão
  discreto **"+ Outra data"** mantém o cadastro de **data avulsa
  fora da lista** (ex.: uma reforma numa terça): ele só revela um
  seletor de data e abre **o mesmo editor** da lista para aquela
  data — fechada o dia todo, aberta no horário normal (nada fica
  cadastrado) ou aberta algumas horas; data já conhecida ou já
  cadastrada abre a linha que já existe, sem duplicar, e data
  passada ou mais de 3 anos à frente é recusada nomeando a data,
  igual ao servidor. Já nasce fechado no
  **Natal de 2026 e nos feriados nacionais de 2027** (01/01, 26/03
  Sexta-feira Santa, 21/04, 01/05, 07/09, 12/10, 02/11, 15/11,
  20/11 e 25/12) e com **31/12/2026 das 8h às 14h** nos dois tipos
  (**24/12 é dia normal**); a previsão pula data fechada igual
  pula domingo (pedido dia 24/12 à noite sai **sábado 26/12/2026**)
  e na data de algumas horas vale aquele período (31/12 depois das
  14h sai **sábado 02/01/2027**, pulando 01/01 fechado), com o
  pop-up nomeando o feriado/horário especial. Feriado em "Aberta
  (normal)" é dia de loja aberta e o texto perde o "feriados
  fechado" se nenhuma data futura estiver fechada — a aba avisa.
  Edição de feriado **não aplicada trava** clicar em outra data
  (aplica ou cancela primeiro, nada some) e o resumo "horário
  normal" **acompanha** mudar o horário do dia e entrar na aba.
  **Fechar a data de hoje** em Feriados confirma, ao salvar, o efeito
  pelo **resto de hoje** (nomeando entrega/retirada que ainda
  atenderiam), igual ao horário especial/semanal de hoje já
  encerrado e à pausa que começa agora — uma confirmação só, sem
  duplicar com o semanal, que nem vale com a data fechada; depois do
  fechamento dos dois tipos, ou com hoje já fechado, não pede.
  Banco antigo com a lista curta ganha os feriados de 2027 **uma
  única vez** na subida; apagar depois fica apagado. Na aba
  **Pausas** o administrador total **agenda pausas de entrega,
  retirada ou os dois** (até **50** na lista, cada uma com
  **data/hora de início e fim** na hora de Muriaé, escopo e
  **motivo opcional de até 80 caracteres** que aparece para o
  cliente — ex.: 1 hora sem delivery com muitos pedidos, ou o
  almoço de amanhã já agendado), com confirmação nomeando
  período e motivo; os atalhos **"começar agora"** (30 minutos,
  1 hora, 2 horas) só preenchem início/fim. Cada pausa vale no
  seu período, dá para cancelar uma a uma antes e ela **termina
  sozinha** na hora marcada; a aba mostra ativa/agendadas e
  acompanha outro aparelho no ciclo de um minuto sem descartar o
  formulário digitado. **Enter** dentro da aba Pausas não salva
  as configurações (leva o foco ao botão de agendar) e, depois
  de agendar/cancelar ou salvar, o formulário volta ao padrão —
  pausa já criada não conta como edição não salva no Sair. Durante a
  pausa o cliente continua podendo pedir: o pop-up de confirmação
  avisa a pausa e a hora da volta, a previsão (tela e servidor,
  **mesma lógica nos dois**) sai para **depois do retorno**
  respeitando fechamento, domingo, feriado e horário especial
  (janela de 1 a 2 horas contando do retorno) — inclusive quando a
  pausa ainda **não começou**, mas cobre a abertura ou a janela
  prevista (ex.: pedido segunda à noite com pausa terça das 7h às
  10h30 sai terça **entre 11h30 e 12h30**, com o pop-up nomeando a
  pausa programada e o motivo). O texto de horário da home/rodapé
  anuncia a pausa vigente ("entrega pausada até ...", com o motivo)
  e a **próxima pausa programada** em até 60 dias. A chave de
  conferência da previsão que a tela manda ao fechar o pedido cobre
  também os fechamentos no caminho **com o motivo de cada um**, os
  horários especiais anunciados no aviso e as pausas anunciadas
  (período, escopo e motivo): mudou qualquer um deles entre o
  pop-up e o OK, o servidor pede reconfirmação em vez de fechar com
  aviso diferente do que a pessoa leu. Criar/cancelar pausa com a tela velha
  (outro aparelho mexeu na lista no meio) é recusado sem
  sobrescrever — a lista inteira vai com o **esperado** lido,
  igual ao resto das configurações, e salvar as outras
  configurações não trava por causa de uma pausa criada em outro
  aparelho. Configuração extrema válida (ex.: entrega só no
  domingo com 100 domingos fechados) não quebra a previsão: ela
  procura o próximo dia até ~1.600 dias e, além disso, diz **"a
  combinar com a loja"** em vez de dar erro no checkout. A conta é
  sempre na hora de Muriaé (America/Sao_Paulo), mesmo com o
  aparelho do cliente em outro fuso.
- **Endereço de casa x endereço de entrega** — no cadastro e no perfil a
  pessoa informa onde mora, com CEP e cidade dela (pode ser outra cidade,
  ex.: Belo Horizonte). Todos os campos do cadastro são obrigatórios
  (nome, e-mail, celular, endereço, número, bairro, cidade, CEP e senha):
  a tela mostra o que falta preencher, atualizando conforme a pessoa
  digita, e o servidor não cria conta nem salva perfil faltando nada.
  Nome e endereço precisam ser **de verdade** também no cadastro e no
  perfil, igual ao pedido: nome com pelo menos duas letras ("A",
  "12345" e só emoji não criam conta), rua e bairro com letras de
  verdade e número maior que zero sem símbolo solto ("abc!!!" não;
  "123A" e Sem número sim; separador duplicado também não — "123--A",
  "12.3" e "123 456" são recusados na tela e no servidor, e
  **caractere invisível** colado no número ou na cidade é limpo antes
  de validar/gravar, sem quebrar "123A" nem o reconhecimento de
  Muriaé). Cidade digitada com a UF junto
  ("Muriaé - MG", "Muriaé/MG") é reconhecida como Muriaé no cadastro,
  no perfil e no pré-preenchimento da entrega. Cadastro também tem
  **teto folgado por rede** (10 contas criadas em 15 minutos) e um
  cadastro que dá certo **não limpa** o contador de tentativas da
  rede — alternar e-mail duplicado com cadastro válido não enumera
  e-mails sem tomar bloqueio.
  O cadastro pede **confirmar a senha** (sem recuperação de senha,
  um erro de digitação não pode custar a conta), e-mail é validado com
  o mesmo rigor no cadastro e no login (nada de conta criada que o
  login recusa) e senha com espaço no começo/fim é recusada na criação,
  todo campo de senha
  tem o botão de olho para mostrar/ocultar, e login/cadastro/checkout
  avisam o navegador do que cada campo é para o preenchimento
  automático funcionar.
  Casa sem número tem a caixinha **Sem número** (cadastro, perfil e
  entrega do checkout): marcada, o campo número desabilita, sai da
  lista do que falta e o endereço fica guardado como S/N. **Complemento**
  e **ponto de referência** (opcionais) existem no cadastro, no perfil e
  na entrega do checkout, vão na mensagem do pedido para o motoboy achar
  a casa — e nunca aparecem em pedido de retirada (o servidor limpa os
  dois na retirada, mesmo se vierem no envio). Cidade e CEP precisam
  contar a mesma história: CEP de Muriaé com outra cidade, Muriaé com
  CEP fora da faixa ou UF incoerente é recusado no cadastro, no perfil
  e na entrega.
  O **CEP é o primeiro campo** do endereço e busca rua, bairro e
  cidade sozinho pela ViaCEP (gratuita, sem chave): a pessoa digita o
  CEP e só completa o número. Enter no CEP não envia o formulário:
  ele aguarda a busca e leva ao próximo campo, e criar conta, salvar
  o perfil ou confirmar o pedido durante a busca espera o endereço
  voltar antes de validar. CEP não encontrado ou falha de rede não
  trava nada — avisa e a digitação manual continua liberada, sem
  apagar o que já foi digitado. Colar CEP com telefone junto extrai só o CEP ("36880-003
  (32) 98853-2033" vira 36880-003), e corrigir um dígito depois da
  primeira busca reaplica o endereço sem roubar o foco para o número
  (o foco só avança na primeira busca bem-sucedida). CEP de outra cidade na entrega
  preenche rua, bairro e cidade no checkout e mostra um pop-up
  avisando que com esse endereço não entregamos, que a loja entrega
  somente em Muriaé, com o pedido bloqueado até um
  CEP de Muriaé; colar "CEP: 36880-000" inteiro funciona (os 8 dígitos
  são extraídos); trocar de CEP reaplica o endereço novo por cima,
  sem misturar com o anterior, e redigitar o mesmo CEP corrige o
  que foi apagado ou editado à mão.
  Na entrega do pedido o endereço tem que ser de
  Muriaé: o checkout pede o CEP da entrega e confere a faixa de Muriaé
  (36880-000 a 36889-999), com a cidade travada. O endereço salvo só
  preenche a entrega se for de Muriaé; retirada na loja não pede endereço.
  Alterou o endereço no perfil e voltou ao checkout, a entrega acompanha
  a atualização sem perder o carrinho; endereço digitado à mão no
  checkout nunca é trocado em silêncio — o site oferece usar o do perfil.
- **Minha conta em abas** — abre já em **Meus pedidos** (busca com a
  mesma esperteza da vitrine — plural vale, "pedido 2" acha o nº 2 e
  data também acha: "05/11/2026", "05/11", "13-11-26", "novembro" ou "2026" (fórmula "10-10-10" continua achando o item) —,
  filtro por
  status e "mostrar mais" por cursor — pedido novo entrando entre uma
  página e outra não repete nem esconde nenhum —, sem ficar escondido
  lá embaixo; a data de
  cada pedido aparece legível com ano, ex.: 19/12/2026 às 13:17, cada
  item mostra o seu valor, o cartão mostra **endereço completo,
  telefone e observações** e há botão para **reenviar o pedido no
  WhatsApp** da loja — reenvio de pedido **entregue/cancelado se
  apresenta como reenvio com o status**, nunca como pedido novo, e
  pedido em andamento nomeia o status atual na mensagem); a aba
  **Meus dados** reúne editar nome, telefone e endereço de onde mora
  (edição não salva é **restaurada ao sair e voltar**, com aviso, em
  vez de sumir em silêncio — inclusive quando **outra aba troca o
  e-mail/senha** da mesma conta no meio da edição; as abas respondem
  às setas do teclado). Os campos da conta com limite de tamanho
  mostram **contador usado/limite** igual ao checkout (colar texto
  longo não corta em silêncio)
  (tela aberta há muito tempo **não salva por cima** de alteração
  feita em outro aparelho: o servidor recusa e o formulário recarrega
  com os dados atuais), e a
  aba **Troca de senha** concentra trocar e-mail e senha (sempre
  confirmando com a senha atual, o novo e-mail é digitado duas
  vezes para erro de digitação não custar a conta e **nova senha
  igual à atual é recusada**, sem encerrar as outras sessões à toa;
  trocar qualquer um
  dos dois encerra as sessões dos outros aparelhos — sem apagar o
  checkout nem a confirmação de outra aba da mesma conta, e resposta
  atrasada de conta trocada em outra aba é descartada, nunca repovoa
  dados antigos). **Entrar/criar conta e trocar e-mail/senha têm
  trava de envio duplo** (Enter repetido e os dois formulários
  irmãos ao mesmo tempo não mandam duas vezes — vale também para o
  lojista). Se a **resposta da troca se perder**, a tela confere a
  sessão: troca que ainda não valeu pede para tentar de novo, troca
  que pode ter valido encerra a sessão e diz para entrar com o dado
  novo (e, se não entrar, com o antigo) — nunca fica "logada" com
  as senhas nos campos sem saber se trocou. A senha some do campo depois de entrar e o olho de
  mostrar senha fecha ao sair. Sessão vencida é conferida na abertura:
  o nome sai do menu e a tela avisa que expirou, em vez de parecer
  logada. Quem desiste de entrar pelo checkout e entra depois pela
  conta abre a conta normalmente, sem ser jogado de volta no checkout. No menu, quem não entrou vê
  **Entrar / Criar conta**; cliente conectado vê só o **nome** no mesmo
  lugar (nome grande corta com três pontinhos, sem esticar o menu), e
  clicar ali abre a Minha conta. A conta tem **endereço próprio**
  (`#/conta`, `#/conta/dados`, `#/conta/senha`): atualizar a página
  nela volta para a mesma aba, em vez de cair na vitrine. Falha de
  rede ao **abrir a conta** mantém a saudação com o nome do login e
  mostra aviso fixo com **Tentar de novo** (não abre em branco nem
  desloga); falha ao buscar/filtrar Meus pedidos **mantém a lista
  que estava na tela** (com aviso e botão Tentar de novo), sem botão
  morto nem lista velha em silêncio — e sair da conta com a busca
  ainda na esperinha não gera aviso falso de sessão expirada. O
  aviso de **pedido pronto fora do horário** (domingo, depois do
  fechamento, pausa) não promete "já já": nomeia a **previsão**
  calculada na hora, igual à mensagem do lojista. Sessão que expira **no meio do checkout**
  limpa pedidos/perfil da conta da página, mas preserva o checkout
  digitado para entrar de novo ou fechar como convidado. Ao salvar
  **Meus dados**, o formulário é repovoado com a resposta do servidor
  (espaço duplo/invisível normalizado não vira rascunho fantasma
  pedindo descarte no Sair/F5), **senha óbvia** ("123456", começo do
  e-mail, telefone) é avisada na própria tela com o motivo, erro do
  servidor nos formulários da conta **destaca e foca o campo**
  (com descrição para leitor de tela), senha com **acento decomposto**
  entra igual à composta, e endereço de conta que não existe
  (`#/conta/xyz`) avisa e volta para `#/conta`, igual a produto e
  categoria quebrados.
- **Celular com seletor de país** — Brasil (+55) já vem escolhido e a pessoa
  digita só DDD + número, com máscara (32) 98853-2033; quem é de outro país
  escolhe no seletor. Celular brasileiro inválido (DDD inexistente,
  fixo ou sem o 9) é recusado no cadastro, no perfil e no checkout —
  número de outro país entra com o código do país (+). Por trás, o número fica guardado sempre na mesma
  forma (código do país + número, estrangeiro com o sinal de + para
  nunca ser confundido com brasileiro antigo), então ninguém aparece
  duplicado e número de outro país não é corrompido ao exibir,
  preencher, salvar ou abrir o WhatsApp — inclusive país **fora do
  seletor** (ex.: +353 Irlanda): a opção **Outro país** guarda o
  número completo com o código, sem cair na máscara brasileira nem
  cortar dígitos ao colar, abrir a tela ou salvar. Colar o número completo
  (com +código ou 0055...) não duplica o código do país e escolhe o
  país certo; trocar o país limpa o campo; número estrangeiro curto
  demais é recusado igual no cadastro e no checkout convidado.
  Brasileiro precisa ser celular
  de verdade (DDD + 9 dígitos começando com 9): telefone fixo é recusado
  com aviso, porque não recebe WhatsApp de andamento nem lembrete.
- **Pedido no WhatsApp** — ao confirmar, o pedido fica registrado no site e
  abre o WhatsApp da loja (**+55 32 98853-2033**) com a mensagem pronta:
  nome, telefone, endereço (com complemento e referência) ou retirada,
  pagamento, itens e total — a linha **Taxa de entrega** só existe em
  pedido de entrega; retirada mostra **Retirada na loja: Grátis**.
  Pagando em **dinheiro**, o checkout pergunta "Precisa de troco para
  quanto?" (opcional) e **calcula o troco na tela na hora** (total
  R$ 135,00, troco para R$ 200,00 → "Troco calculado: R$ 65,00"),
  recalculando se o total mudar com o checkout aberto (trocar
  entrega/retirada, item, preço ou taxa); valor abaixo do total avisa
  quanto falta e valor exato mostra "sem troco". O valor vai no pedido
  gravado e o **troco calculado** acompanha na confirmação, em Meus
  pedidos, na mensagem do WhatsApp ("Troco para: R$ 200,00 (troco de
  R$ 65,00)") e no painel do lojista (lista de pedidos e histórico do
  cliente) —
  com **teto de R$ 500 acima do total** (troco para R$ 100 mil num
  pedido pequeno é erro de digitação e é recusado na tela e no
  servidor). Nome e endereço do pedido precisam ser **de verdade**:
  nome com pelo menos duas letras ("null", "12345" não fecham), rua
  e bairro com letras de verdade ("undefined", "x" não) e número da
  casa maior que zero sem símbolo solto ("0", "abc!!!" não; "123A" e
  Sem número sim) — conferido na tela e de novo no servidor.
  Nome, endereço e observações são gravados numa linha só e com tamanho
  limitado, para ninguém enfiar linha falsa de total/pagamento na mensagem.
  Ao abrir o checkout e de novo ao confirmar, preços e configuração da
  loja são conferidos: se algo mudou com o checkout aberto, a tela
  mostra o novo total e pede para confirmar de novo — nunca cobra
  diferente do exibido em silêncio. O limite de pedidos seguidos só
  conta pedido válido (erro de formulário não bloqueia ninguém) e é
  por telefone, com teto alto por rede para Wi-Fi compartilhado não
  punir clientes diferentes.
- **Tema claro e escuro** — botão sol/lua na página inicial, escolha salva no
  aparelho e contraste revisado tela por tela nos dois temas.
- **Responsivo de verdade** — notebook, computador, iPad, iPhone e Android,
  sem quebrar em nenhum aparelho. O cartão de produto também abre pelo
  teclado (Tab chega nele, Enter ou Espaço abre o detalhe, com contorno
  visível), e o foco não se perde ao redesenhar a tela: escolher uma
  opção no detalhe, usar o −/+ do cartão, ativar uma categoria e a
  recarga de configuração com o banner focado devolvem o foco para o
  mesmo botão. Carrinho, checkout e confirmação prendem o foco dentro do
  painel (Tab não escapa para trás) e devolvem o foco ao fechar; Esc
  fecha confirmação, carrinho e menu — o checkout continua fechando só
  pelo botão **Fechar**, para não perder o andamento da compra. Alvos de
  toque de pelo menos 40 px (inclusive os pontinhos do banner; os
  **botões de andamento do pedido e o de silenciar o apito têm 44 px**)
  e contrastes revisados no status Pendente e na categoria
  selecionada. Em tela bem estreita (320–380 px ou zoom forte) o
  cabeçalho do painel usa botão curto **"← Loja"** e logo menor, com
  a logo no centro exato sem cortar — no notebook nada muda.
  Listas grandes são paginadas no servidor
  com botão "Mostrar mais" — a página inicial recebe só as seções prontas
  (prévia de 8 promoções e 4 produtos por categoria, com os totais) e
  cada grade/lista baixa uma
  página de cada vez, sem baixar o catálogo inteiro e sem esconder produto
  da busca nem dos banners — pedir a lista de produtos sem página devolve
  só a primeira página, e a busca usa um índice pronto no servidor, sem
  varrer o catálogo a cada tecla. Texto da vitrine e respostas da
  API vão comprimidos (gzip) quando o navegador aceita — o arquivo
  principal cai de ~950 KB para ~250 KB na primeira visita; foto
  enviada não é recomprimida. "Mostrar mais" nunca mistura página de
  um filtro na lista de outro, mesmo trocando o filtro com a página
  carregando. O **carrinho é o mesmo nas abas abertas** da loja: o que uma
  aba adiciona aparece nas outras, nenhuma aba apaga item da outra ao
  salvar, e fechar o pedido tira do carrinho só o que entrou nele. Toda
  consulta ao servidor tem prazo: em rede ruim ela falha e tenta de novo
  sozinha, sem travar aviso nenhum até recarregar. Endereço errado mostra
  uma página 404 bonita no visual da loja.

## 🧑‍🌾 Para o lojista

Área separada, com login próprio — o cliente nunca vê nada administrativo.
No mesmo navegador é **um login por vez**: entrar como lojista encerra a
sessão de cliente que estiver aberta, e entrar ou criar conta de cliente
encerra a de lojista — sempre com aviso na tela do que aconteceu, para
ninguém ficar logado dos dois lados ao mesmo tempo e se confundir. Ao
sair ou trocar de conta, pedidos, perfil, checkout e listas do painel
da conta anterior saem da tela — nada fica esperando o próximo login
no mesmo aparelho, nem o banner de WhatsApp de andamento. **Sair
encerra a sessão no servidor** (cliente e lojista, igual ao
protótipo): o token daquela sessão para de valer na hora, mesmo
copiado, sem derrubar os outros aparelhos da conta. No painel,
sair também limpa seleção de produtos, busca, filtros, categoria
aberta, formulários e a aba aberta: o próximo lojista começa do zero.

- **Produtos** — cadastrar, editar e excluir com foto (a foto é reduzida no
  navegador ao enviar e fica guardada no servidor; foto do iPhone em HEIC
  é convertida para JPG no próprio envio e JPEG pesado em MB é
  recomprimido até caber — se o navegador não conseguir converter, a
  mensagem explica o caminho no iPhone em vez de só recusar; foto
  **corrompida/cortada**, que o navegador não abre, não sobe, e o
  servidor confere a **estrutura e as dimensões** da imagem — só o
  cabeçalho válido não basta; **toda foto sobe sem EXIF/metadados**
  (GPS, câmera, hora), inclusive JPEG pequeno e animada, preservando
  só a orientação — o arquivo público em `/uploads` não entrega onde
  a foto foi tirada; a limpeza é por **lista branca** nos quatro
  formatos: ficam imagem, transparência, animação e cor (perfil ICC
  inclusive), e pedaço/segmento desconhecido, privado ou de texto
  sai — foto não vira mala de texto público em `/uploads`); lista paginada no
  servidor, busca sem depender de acento, filtro **"Sem foto"** com uma
  definição só no servidor — sem imagem, link inválido, link de rede
  social expirado (Facebook/Instagram) ou arquivo nosso sumido — igual
  no filtro e no contador, que enxerga o catálogo inteiro (foto que a
  tela viu quebrada ao carregar, com nova tentativa, soma na mesma
  definição nos dois; o botão **"Verificar todas as fotos"** confere
  todos os links externos de uma vez e marca os quebrados, igual ao
  protótipo; as fotos quebradas (id + hash curto do endereço que
  quebrou, para a marca cair na hora em que a foto é trocada sem
  estourar o corpo da consulta com milhares de marcas) e a busca — cortada
  em 120 caracteres, o teto do servidor — vão no corpo da consulta,
  nunca na URL, e se a lista não atualizar a tela avisa em vez de
  manter a lista velha calada),
  edição e
  exclusão **em massa**, ativar/inativar e sanfona de categorias com troca de
  categoria direto na lista. Edição em massa e troca de categoria mudam só o
  campo escolhido, sem restaurar estoque/preço de uma tela aberta há muito
  tempo; aplicar em massa **o mesmo valor que já está** não grava nem
  sobe a versão (sem conflito falso para outro lojista) e o relatório
  diz quantos **já estavam assim, sem mudança**; em produto com opções, preço/estoque em massa são pulados com aviso
  (vale o preço e o estoque de cada opção). Edição e exclusão em massa
  vão em **lote** (uma requisição por lote de 500 — inclusive a
  conferência prévia e os valores esperados de cada lote, para o
  catálogo inteiro selecionado não estourar o corpo da requisição —,
  transação no
  servidor, progresso no botão e relatório por item com id e nome —
  inclusive de quem está fora da página carregada). Quem falhar na edição em
  massa continua selecionado, com o painel aberto, para tentar de novo
  sem remarcar tudo — e o aviso diz **quais produtos e o motivo**;
  campo inválido não bloqueia os outros campos do mesmo produto. Na
  exclusão em massa vale o mesmo: quem não excluiu continua
  selecionado, com nome e motivo no aviso. Produto selecionado que
  foi **excluído em outro aparelho sai da seleção** com aviso (não
  fica fantasma contando para sempre) e o botão **Limpar seleção**
  desmarca tudo de uma vez, inclusive fora do filtro. **Excluir produto com
  pedido em aberto é recusado** nomeando o pedido (a devolução de
  estoque do cancelamento depende do produto existir; para tirar da
  vitrine na hora, desative). **Inativar produto com pedido em
  aberto avisa nomeando o pedido e pede confirmação** — no
  formulário e na edição em massa — porque o pedido continua
  valendo e precisa ser entregue ou cancelado; sem confirmar, nada
  é gravado.
  Salvar, excluir, editar em massa e voltar à aba **preservam as
  páginas já abertas e a rolagem**; gravar e recarregar são
  separados em produtos/categorias — se salvou e só a lista não
  atualizou, o aviso diz que **salvou** e que a lista pode estar
  desatualizada, sem convidar a repetir. **Selecionar todos**
  descarta a resposta se a busca/filtro ou a categoria trocar antes
  dela (massa nunca atinge invisível de outro filtro), abrir dois
  produtos em seguida não mistura os formulários (resposta atrasada
  é descartada e o foco vai para o formulário), criar categoria não
  apaga a próxima já digitada e o **foco do teclado** volta para o
  controle equivalente nos redesenhos das listas do painel. Foto PNG transparente ganha
  **fundo branco** ao virar JPG (não fundo preto), e salvar produto /
  criar categoria têm trava contra duplo clique. No formulário de
  produto, **Enter só avança de campo** (salvar é só no botão
  **Salvar produto**); durante o salvamento o formulário fica
  desabilitado e, ao terminar, só limpa se ainda for o mesmo cadastro
  — salvamento lento não apaga o próximo já começado. Tetos de nome
  iguais aos do protótipo: produto **120**, opção **60** e categoria
  **60** caracteres, na tela e no servidor (nome antigo acima do teto,
  sem alteração, não trava a edição). Recarregar a lista não reseta a categoria do
  formulário nem da edição em massa, a edição em massa da aba
  Produtos também tem **Sem categoria**, foto escolhida para um
  produto não vaza para outro ao abrir a edição e dá para **remover
  a foto** do produto (igual ao protótipo). Linha de opção incompleta
  (só estoque/data, sem rótulo ou sem preço) avisa em vez de ser
  descartada em silêncio, e mudar a estrutura de opções com pedido
  em aberto é recusado com o número do pedido — a devolução de
  estoque do cancelamento nunca some. **Renomear a opção de um
  pedido em aberto também é recusado** nomeando pedido e opção
  (vender 1kg, renomear para 15kg e cancelar inflaria o estoque do
  15kg); renomear opção sem pedido aberto, ou só a caixa/acento do
  rótulo, continua livre. **Cancelar não devolve estoque acima do
  teto de 1.000.000** (no teto, fica no teto; quem já estava acima
  por legado não perde o que tinha, só não cresce). Estoque legado
  **acima de 1.000.000 não trava a edição**:
  salvar só o preço, com esse estoque inalterado, é aceito no
  produto e na opção — mudar para outro valor acima do teto é que
  continua recusado. Salvar produto/categoria com a **resposta
  perdida** e tentar de novo só volta "já salvo" se o registro
  atual ainda bate com a tentativa: outro aparelho mudou depois,
  volta 409 nomeando como está agora, sem gravar por cima nem
  limpar o formulário como se tivesse entrado. Preço zero em massa é barrado na
  tela e estoque fracionado é recusado sem arredondar. Categoria, produto ou
  opção repetidos só mudando caixa/acento/espaço/pontuação comum são
  recusados ("Produto!" ao lado de "Produto" e opção "15 kg" ao lado
  de "15kg" são o mesmo — mas emoji e "&" diferenciam), sem duplicar
  na vitrine; nome em **outro
  alfabeto** (chinês, árabe…) conta como nome de verdade e não
  colide com outro nome fora do alfabeto latino, e nome/rótulo só
  de símbolos ("!!!") não vira produto, categoria nem opção. O
  formulário de produto **pergunta antes de descartar rascunho** não
  salvo (abrir outro produto ou cancelar), e se o produto aberto no
  formulário for excluído, a tela oferece manter os dados como
  produto novo ou limpar — nunca trava salvando num id que não
  existe mais. O rascunho do **formulário de produto** (com as
  opções digitadas), da **nova categoria** e das **edições em
  massa** sobrevive ao **F5** na mesma aba (preso à conta, 24h; a
  foto escolhida não volta e a tela avisa) e o **Sair nomeia** o
  que está não salvo (Produtos/Categorias/Configurações/Meu
  perfil). Edição rápida, troca de categoria, edição/exclusão em
  massa e exclusão um a um mandam o **esperado por campo**
  (categoria/ativo/preço/estoque lidos; nome/versão na exclusão):
  campo mudado em outro aparelho **não é sobrescrito** — na massa
  a tela confere antes (`apenas_conferir`), nomeia os conflitos e
  aplica o resto só se confirmar. **Renomear/excluir produto ou
  opção que está em carrinho guardado de cliente** (ou produto
  que ganhou opções) pede confirmação **nomeando quantos
  carrinhos** mudam/perdem o item, um a um e em massa — sem
  confirmar, nada grava. O aviso de preço/estoque em massa conta
  **todos os selecionados com opções** (não só os da página) e o
  relatório de avisos fecha com **"e mais N"**; a lista mostra
  **todas as promoções agendadas** das opções (vigente/esgotada
  não esconde agendada) e a busca do painel é **por nome,
  categoria ou opção**. Produtos e Categorias **acompanham outro
  aparelho** no ciclo de um minuto preservando busca, seleção,
  foco, rolagem e formulário — sem mudança, nada redesenha. Editar
  produto cuja **categoria foi criada em outro aparelho** mantém a
  categoria escolhida no formulário (com aviso), em vez de cair para
  "Sem categoria" e tirar o produto dela ao salvar; se a busca da
  versão atual falhar, **Editar avisa** que abriu a cópia deste
  aparelho, que pode estar desatualizada. Nome que só difere por
  **emoji/símbolo** é nome diferente ("Cães/Gatos" e "Cães & Gatos"
  convivem) e o teto de caracteres conta o que se vê, emoji como um;
  duplicado de produto **inativo** diz que ele está inativo e manda
  reativar, em vez de parecer que não existe.
- **Promoções** — preço promocional com agendamento de início e fim: no
  produto sem opções vale a promoção do produto; com opções, cada opção
  tem a sua (preço e janela próprios no formulário da opção), sem
  percentual do produto. A janela segue sempre a **hora da loja
  (America/Sao_Paulo)**, no servidor e na tela — servidor em outro
  fuso (UTC na hospedagem) ou aparelho do cliente/lojista em outro
  fuso não adianta nem atrasa a promoção. Na migração, a promoção antiga do produto com
  opções virou promoção de cada opção pelo preço que o cliente já via;
  promoção vencida ao salvar some em silêncio. Data de promoção sem
  preço promocional, ou promoção do produto junto de opções, é
  recusada explicando onde pôr — nada some em silêncio. Data de
  promoção **malformada** gravada à mão no banco vale como **sem
  promoção** (e é limpa), nunca promoção eterna; preço/promoção
  legados fora dos centavos exatos ou acima do teto viram **"preço em
  revisão"** e não vendem, em vez de cobrar arredondado diferente do
  item e da mensagem.
- **Categorias com ícone e ordem** — cada categoria tem ícone próprio
  (lista conhecida: cachorro, gato, brinquedo, saúde etc.) e ordem manual
  na vitrine, ajustável pelas setas **Subir/Descer** ou pela
  **posição** na aba Categorias (1 é a primeira; trocar a posição
  empurra as outras e renumera sem empate — nada de ordem 0 ou
  repetida; categoria nova também pode nascer numa posição); a
  vitrine usa ícone e ordem da API, com o desenho
  atual de reserva para categoria sem ícone salvo. Categoria padrão
  excluída **não ressuscita** ao reiniciar o servidor (as padrão só
  nascem em banco novo), nome parecido demais com outra categoria
  ("Pet-Shop" x "Pet Shop") é recusado explicando a colisão, e em
  qualquer tela as abas do painel rolam de lado por dentro da
  fileira, com pista de rolagem e o **Sair** sempre visível na
  ponta, sem uma aba subir em cima da outra, e a aba ativa entra
  na vista sozinha; no teclado, as abas do painel respondem às
  **setas** (tablist completo, com o **Sair** fora das abas). Renomear categoria **libera o nome antigo** (o
  endereço acompanha o nome novo; só as categorias dos botões dos
  banners mantêm o endereço, com aviso antes de renomear, e o nome
  antigo pode ser recriado como categoria separada, fora do banner),
  trocar nome/ícone/posição manda só o campo mudado junto do que a
  tela leu (`esperado`, igual ao protótipo): se outro aparelho salvou
  no meio, o servidor recusa com 409 e a tela recarrega, sem desfazer
  o outro em silêncio; **Subir/Descer** manda só "subir/descer esta
  categoria" com a posição lida — o servidor troca com a vizinha
  na ordem atual do banco, sem desfazer a ordem de outro lojista com
  tela velha.
- **Pedidos** — lista paginada com busca (número, cliente, produto,
  telefone do jeito que se lê: "(32) 98853-2033", com ou sem +55,
  endereço completo com bairro e CEP — "36880-000", "36880000" ou só
  o começo —, forma de pagamento, entrega/retirada, status,
  observações, **dia da semana da criação** ("sexta", "sexta-feira",
  "sex") e **valor total** ("R$ 57,00", "57,00", "57 reais"),
  sem acento e com plural: "cartoes", "retiradas",
  "entregues"), filtro por status e "Mostrar mais": pedido antigo
  nunca some da vista e o contador de pendentes enxerga todos. A
  busca, o filtro e a página são resolvidos **no banco** (a
  normalização sem acento/plural vira função registrada no SQLite e
  o `LIMIT` pega só a página pedida), sem o servidor ler todos os
  pedidos a cada página. A data aparece
  legível (19/12/2026 às 13:17) e pedido em dinheiro mostra o troco
  para quanto **e o troco calculado** (ex.: "troco para R$ 200,00
  (troco de R$ 65,00)"), quando o cliente informou. O andamento de cada
  pedido é uma fileira de **botõezinhos coloridos, um embaixo do
  outro** (pendente → confirmado → preparando → pronto → a caminho →
  entregue, e cancelado): o atual fica preenchido e é só clicar no
  próximo, sem abrir lista suspensa; status fora da sequência aparece
  apagado e não clica. **A caminho** é a etapa do motoboy, entre
  pronto e entregue, e só existe para entrega — pedido de retirada
  nem mostra esse botão e vai de pronto direto para entregue. Ao
  mudar o andamento **para a frente** (confirmado, preparando,
  pronto, a caminho, entregue, cancelado — voltar uma etapa é
  correção de clique e não oferece mensagem), o site oferece a
  **mensagem de WhatsApp prontinha** para o telefone do cliente — o
  lojista toca, confere e só aperta enviar; nada é enviado sozinho
  nem precisa de API paga. E o **cliente logado com o site aberto
  recebe aviso na tela** da mudança de andamento do pedido dele
  (conferência leve de tempos em tempos de **todos os pedidos em
  aberto, sem teto** — pedido aberto antigo também avisa, inclusive
  quando fecha —, sem avisar andamento antigo
  ao abrir, sem repetir o mesmo andamento e sem aviso falso ao trocar
  de conta em outra aba), além de ver em Meus
  **Previsão vencida recalcula ao confirmar/avançar** o pedido em
  aberto (o cliente não fica vendo data passada em Meus pedidos) —
  menos ao marcar **A caminho**: pedido que já saiu mantém a
  previsão que valia, sem prometer o próximo dia útil para quem já
  está na rua.
  Cancelar pede confirmação, **devolve o estoque** e reabrir um
  cancelado **pede confirmação nomeando o pedido** (volta a pendente,
  desconta o estoque de novo e apita como pedido novo), sempre
  conferindo o estoque antes; se o produto foi **inativado** depois
  do cancelamento, reabrir **avisa nomeando o produto inativo e
  pede outra confirmação** antes de baixar o estoque de novo —
  sem confirmar, o pedido continua cancelado; se o andamento **salvou** e só a
  recarga da lista falhou, o aviso diz que salvou e não convida a
  clicar de novo. tela aberta há
  muito tempo não ressuscita pedido já atualizado em outro aparelho
  (o servidor recusa o andamento velho e a lista recarrega), e pedido
  cancelado de produto excluído não reabre; cancelado de produto que
  **ganhou opções depois** também não reabre baixando o estoque
  errado — o painel avisa nomeando o produto e orienta criar um
  pedido novo com a opção escolhida. Promoção extrema nunca
  deixa variação por R$ 0,00 — o preço vigente mínimo é R$ 0,01. Pedido já entregue
  não pode ser cancelado. Repetir o envio do mesmo pedido (rede caiu depois
  de gravar) devolve o pedido já criado, sem duplicar nem baixar estoque
  de novo — mas se a loja já **cancelou** esse pedido, o envio repetido
  avisa o cancelamento em vez de mostrar "confirmado" e o carrinho
  fica para a pessoa decidir. **Entregue pede confirmação** (é
  irreversível, ainda mais pulando etapas), as ofertas de WhatsApp de
  andamento **empilham** sem uma apagar a outra, **expiram em 30
  minutos**, saem da tela se o pedido mudar de andamento e, ao tocar,
  **conferem o status atual no servidor** antes de abrir — só fecham
  depois que a janela abriu de verdade (janela bloqueada avisa e
  mantém a oferta) — e cada card de pedido tem o **WhatsApp do
  cliente**. Fora do horário (domingo, pausa, previsão para outro
  dia) a mensagem de andamento **não promete "já já"**: confirmado/
  preparando/pronto incluem a **previsão** do pedido; dentro do
  horário o texto é o de sempre. Mudar o andamento com a
  **resposta perdida** (rede caiu depois de gravar) recarrega e
  confere: já gravado vira sucesso com a oferta de WhatsApp, em
  vez de erro seco. Voltar às abas **Pedidos/Clientes preserva
  páginas abertas e detalhe**, e o "Mostrar mais" de Pedidos não
  perde o clique para o ciclo de atualização. **Pedido novo avisa com som**: pop-up clicável (leva à aba
  Pedidos) e um toque sonoro gerado no navegador, repetindo até o
  lojista ver — estilo aplicativo de delivery, sem arquivo de som e
  sem custo. Vale com o painel aberto e também ao abrir a área do
  lojista: pedido pendente que chegou com a loja fechada (ex.: de
  madrugada) já apita na abertura. Ver os pedidos ou fechar o pop-up
  guarda naquele navegador até qual pedido já foi visto, então o
  mesmo pedido não apita de novo a cada abertura; sair da conta sem
  ver não marca como visto. Se o pedido for atendido em outro
  aparelho (notebook apitando, desktop confirma), a conferência tira
  ele do aviso e o apito para sozinho no aparelho que estava
  apitando — se houver outro pendente, continua apitando só por ele.
  Falha de rede ao abrir o painel não desloga o lojista (só sessão
  vencida desloga) e o aviso liga mesmo se a lista falhar; abrir a
  aba Pedidos só marca como visto depois que a lista **válida é
  desenhada com a aba ainda na frente e sem filtro** — tocar em
  Pedidos e ir para outra aba na rede lenta, ou um segundo toque
  cuja carga falha, não para o apito por pedido que ninguém viu —
  e com ela aberta a lista se atualiza sozinha ao chegar pedido
  novo. Pelo teclado, mudar o andamento ou tocar em **"Mostrar
  mais"** não larga o foco no corpo da página: ele volta para o
  próximo botão habilitado do mesmo cartão (o novo andamento fica
  desabilitado) ou para o novo "Mostrar mais". O
  pop-up de pedido novo e o cartão de WhatsApp empilham sem se
  cobrirem (no máximo 3 ofertas de WhatsApp na tela, com contador das
  que aguardam), e fila grande de pendentes não para de apitar
  sozinha. Pedido **reaberto ou voltado para pendente apita de novo**
  e sobe para o topo da lista, mesmo em aparelho que já tinha visto.
  A lista de Pedidos aberta **acompanha o que outro aparelho faz** e
  o "Mostrar mais" usa cursor, sem pular pedido quando um andamento
  muda entre páginas. A conferência de 10 em 10 segundos **só
  redesenha se algo mudou** (assinatura da lista): sem mudança, foco,
  seleção de texto, rolagem e clique ficam intactos; com mudança, os
  três são preservados no redesenho.
  Com a aba Pedidos **filtrada/buscada** ou a página em segundo
  plano, o apito não é engolido — mas a lista filtrada aberta
  **acompanha o outro aparelho** no ciclo de minuto em minuto,
  preservando busca, filtro e foco; sem filtro e com a página visível, a
  lista se atualiza preservando as páginas abertas — e **voltar para
  a aba do navegador** com Pedidos aberta e sem filtro fecha o pop-up
  e marca como visto, igual a quem já estava olhando (com
  filtro/busca, continua apitando). Sessão vencida
  **avisa e encerra o painel** em vez de matar o apito em silêncio.
  O botão **"Som de pedido novo"** no topo
  do painel silencia ou reativa o toque (o pop-up continua), a
  escolha fica guardada naquele navegador e **vale nas outras abas**
  abertas dele; no iPhone, áudio **interrompido** (ligação, outro
  aplicativo) retoma igual ao suspenso, no próximo toque ou ao
  voltar para a aba. Como o navegador só libera
  som depois de um toque na página, o pop-up aparece já na abertura e
  o toque começa no primeiro clique, com esse aviso escrito nele.
  Pedido legado com **itens corrompidos** no banco não some da busca
  nem quebra o cancelamento (a devolução segue o que dá para ler), e
  nome que começa com emoji é cumprimentado pelo **primeiro trecho
  com letra** nas mensagens prontas ("🐶 Maria" vira "Olá, Maria!",
  igual no carrinho esquecido e no lembrete).
- **Lembretes de 30 dias** — lista de clientes que compraram há 30 dias ou
  mais e sumiram, com botão que abre o WhatsApp com a mensagem pronta
  (com os **dias reais** sem comprar) para lembrar a pessoa; o lembrete
  só é registrado depois que o lojista **confirma que enviou** — abrir a
  conversa e não enviar mantém o cliente na lista (nada é enviado
  automaticamente); antes de abrir o WhatsApp a tela **reconferir
  nome/telefone/dias** na lista fresca (conferência do servidor):
  dado mudado, cliente que saiu da lista ou falha de rede **não
  abre mensagem velha** — avisa e a lista recarregada mostra o
  atual; se o navegador **bloquear a janela** do WhatsApp,
  o site avisa e não pergunta se enviou — e se registrou mas só a
  recarga da lista falhou, o aviso diz que registrou, sem convidar a
  registrar de novo. Compra de verdade
  é pedido **entregue**: pendente antigo que nunca foi atendido não
  conta como última compra, e **qualquer pedido ainda em aberto**
  (pendente esquecido há 35 dias, preparando, a caminho…) segura o
  lembrete até resolver. Os 30 dias contam da **entrega**
  (`entregue_em`), não da criação do pedido. Registrar com **lista
  velha** não some o cliente: o servidor só registra quem ainda está
  elegível na hora (última entrega há 30+ dias, nenhum pedido em
  aberto, não lembrado depois dessa compra) e, senão, recusa com o
  motivo e a tela recarrega a lista; já lembrado em outro aparelho
  volta como duplicado, sem linha nova. Pedido de cliente logado
  agrupa **pela conta**, com nome e telefone **atuais do cadastro**:
  quem trocou de número e comprou (ou tem pedido aberto) com o
  número novo não recebe lembrete no antigo; convidado agrupa pelo
  telefone do pedido. **Convidado e conta com o mesmo telefone** se
  enxergam na elegibilidade: compra recente ou pedido aberto de um
  segura o lembrete do outro (nada de "faz 40 dias" para quem
  comprou ontem logado); duas contas com o mesmo telefone continuam
  separadas. Contador e lista acompanham
  o painel aberto **de minuto em minuto** (só redesenha se mudou),
  para dois aparelhos não mandarem a mesma mensagem; resposta
  atrasada do ciclo não **ressuscita** quem já foi lembrado (idem
  Carrinhos) nem repovoa o painel depois do **Sair**. Lembretes e
  Carrinhos são **paginados e buscáveis** (nome/telefone, 30 por
  página, “Mostrar mais”): o ciclo de minuto em minuto com a aba
  fechada pede só o **contador**, sem baixar a lista inteira, e o
  “há quanto tempo” do carrinho atualiza no ciclo sem redesenhar.
  Contador e lista são **indexados por cliente/telefone** no servidor:
  mesmo com volume de anos de pedidos e clientes, o ciclo de minuto
  em minuto não trava a vitrine.
- **Carrinhos esquecidos** — aba **Carrinhos** do lojista, no mesmo
  espírito dos Lembretes (nada automático, sem API): o carrinho de
  cliente **logado** é espelhado no servidor a cada mudança
  (produto/opção/quantidade; nome e preço resolvidos do banco) e a
  aba lista cliente, telefone, itens, **total dos itens** (sem a
  entrega) e **há quanto tempo** montou/ficou sem voltar, do que está
  há mais tempo sem atividade para o mais recente. Carrinho só entra
  na aba depois de **2 horas sem o cliente voltar ao site nem mexer
  no carrinho**: recém-montado não aparece, e voltar (abrir a loja
  logado, entrar na conta, voltar para a aba ou usar a loja), mexer
  no carrinho ou mudar a composição **reinicia a contagem** e tira da
  lista quem já tinha entrado. Voltar num aparelho com o carrinho
  local vazio também reinicia, sem apagar o espelho montado em outro
  aparelho. Ao **entrar na conta** (ou abrir a loja já logado), o
  carrinho do servidor é **restaurado/mesclado** com o deste
  aparelho — item de outro aparelho volta, item nos dois fica com
  a maior quantidade — em vez de o carrinho local sobrescrever o
  espelho. Esvaziar o carrinho e **sair da conta ou fechar a
  página** em seguida manda a sincronização na hora (keepalive),
  sem carrinho fantasma, e falha de rede na sincronização
  **reagenda sozinha** com espera crescente. Voltar para a
  aba/janela, tocar, teclar ou **rolar a página** conta presença e
  renova a contagem (presença durante a trava de 30 minutos agenda a
  renovação para quando ela vencer, sem página esquecida renovar
  sozinha); voltar **nunca manda carrinho velho por cima** do montado
  em outro aparelho — a tela busca o espelho do servidor e
  mescla/adota o mais novo, e só mudança real de composição
  sincroniza. Opção removida e recriada com o **mesmo nome** volta a
  valer pelo nome no carrinho guardado; produto **inativo** fica
  guardado e reaparece se for reativado, sem ser oferecido enquanto
  inativo. No servidor o limite de sinais de atividade é
  **separado** do limite de composição, para enxurrada de foco não
  bloquear a sincronização de verdade. O botão abre o WhatsApp com
  a mensagem pronta (itens e total) e o lembrete **só registra
  depois que o lojista confirma que enviou**; antes de abrir, a
  tela **reconferir preço/estoque/telefone/itens** na lista
  fresca — mudou, não abre mensagem velha e avisa; carrinho lembrado não
  reaparece até o cliente **mudar a composição** (preço mudando
  sozinho não conta), e some sozinho quando ele **compra** (logado
  ou como convidado com o **mesmo telefone do cadastro**) ou
  **esvazia** o carrinho. Visitante sem login não entra (sem
  telefone garantido), cliente sem celular válido no cadastro
  também não, e item que saiu do ar/esgotou fica marcado como
  indisponível e fora do total; quantidade acima do estoque é
  **limitada ao estoque** na lista, no total e na mensagem, com o
  aviso do corte (carrinho de 10x com estoque 1 promete 1). Item
  **sem opção escolhida** de produto que ganhou opções promete só
  a quantidade da **opção mais barata** (a do preço mostrado), com
  preço e total **"a partir de"** na lista e na mensagem.
  Carrinho **só com item indisponível** sai da lista e do contador
  (se o item voltar ao estoque, ele reaparece) e o servidor recusa
  registrar lembrete dele. Registrar com lista velha
  (cliente mudou o carrinho, comprou ou esvaziou) é recusado com o
  motivo e a lista recarrega; já lembrado em outro aparelho volta
  como duplicado. Contador e lista acompanham o painel aberto
  **de minuto em minuto**, igual aos Lembretes, redesenhando só se
  a lista mudar de verdade.
- **Clientes cadastrados** — aba **Clientes** do lojista lista todo
  mundo que criou conta (nome, telefone, e-mail, cidade, desde quando,
  quantos pedidos e quanto já gastou — o total **não conta pedido
  cancelado**), em ordem alfabética, paginada de 30 em 30 com
  **"Mostrar mais" por cursor** (nome+id do último mostrado:
  cadastro novo entre páginas não repete nem esconde ninguém) e
  busca por **nome, telefone, e-mail ou cidade**, palavra a palavra
  em qualquer ordem ("Silva Maria" acha "Maria Silva"; sem depender
  de acento; telefone casa pelos dígitos). O contador da aba acompanha o
  painel aberto de minuto em minuto, igual a Lembretes/Carrinhos —
  o detalhe aberto **não some no ciclo** (a busca de páginas
  extras acha o cliente; se ele sumiu, o detalhe fecha avisando,
  nunca invisível sem Fechar) e com a aba **aberta**, lista e detalhe acompanham o outro
  aparelho no mesmo ciclo, preservando busca, páginas, detalhe
  aberto e foco (sem mudança, nada redesenha); se o lojista trocar
  de cliente, fechar o detalhe, mudar a busca ou sair durante a
  recarga, a resposta velha é descartada — o detalhe de um cliente
  nunca aparece embaixo do nome de outro.
  Clicar num cliente abre, na própria lista, o **endereço
  completo** do cadastro e os **pedidos que ele fez com a conta**
  (número, data, andamento, itens com as opções escolhidas e
  total, do mais recente para o mais antigo, 50 por vez, também
  por cursor de id, com o foco devolvido ao "Mostrar mais pedidos")
  — para achar, por exemplo, qual ração a pessoa
  costuma levar. Pedido de convidado não entra no histórico (sem
  conta, não dá para afirmar que é a mesma pessoa só pelo telefone).
  É só leitura e **só lojista logado vê**: cliente e convidado recebem
  401 do servidor, e **senha nunca aparece** (a consulta nem busca o
  hash). Ao sair do painel, lista, busca e detalhe aberto somem da
  tela como o resto das listas. Contadores de Clientes e Pedidos e a
  busca de produto em volume grande são resolvidos com **índice e
  contagem direta no banco**, sem varrer a base a cada ciclo.
- **Equipe da loja** — ninguém vira lojista sozinho: quem quer acesso pede
  pela página, com **celular obrigatório** na solicitação (ao adicionar
  direto na equipe o celular é **opcional**, igual ao protótipo e ao
  perfil), e o **administrador total** aprova ou recusa. Nome de verdade
  é exigido na equipe inteira (solicitar, adicionar, perfil e terminal):
  "A", "null" e afins são recusados. Quem pediu acesso e tenta entrar
  com a **senha certa** ouve que o pedido **aguarda aprovação do
  administrador total** (senha errada continua no genérico "e-mail ou
  senha incorretos", sem revelar o pedido). Só ele adiciona,
  aprova e remove lojistas — **confirmando com a senha atual dele**
  (aprovar e recusar o mesmo pedido ao mesmo tempo: uma decisão só
  vale, a outra recebe aviso nomeando a que valeu — conta ativa com
  histórico "recusado" não acontece)
  (adicionar, aprovar, recusar e remover; sessão aberta copiada não
  cria lojista próprio, e palpite errado conta no mesmo contador do
  login; a sessão é **reconferida depois da senha** — trocar a
  senha ou sair em outro aparelho no meio da conferência não deixa
  a ação completar com a sessão já encerrada, idem trocar e-mail/
  senha), e só ele vê e-mail e telefone da equipe
  (lojista comum vê nome e papel de quem tem acesso). Quem foi removido
  pode pedir acesso de novo com o mesmo e-mail, voltando para a aprovação.
  Pedir acesso e adicionar lojista pedem **confirmar a senha**, a aba
  Equipe mostra o **contador de pedidos pendentes** para o total, e
  pedido pendente nunca fica órfão: adicionar direto ou trocar o
  e-mail para o e-mail de um pedido pendente é recusado até aprovar
  ou recusar o pedido. A lista traz **só os pendentes** (histórico
  não baixa sempre), dá para **recusar os mostrados** de uma vez —
  a confirmação diz **quantos são** e só recusa os pedidos que
  estavam **na tela**: quem chegou depois da lista aberta (ou além
  do "Mostrar mais") não é recusado sem o total ter visto. Pedido
  esquecido há mais de 90 dias **expira sozinho em todo caminho**
  (não só ao abrir a lista): aprovar um vencido não cria lojista,
  quem tenta entrar com a senha certa ouve que o pedido **expirou
  e precisa pedir de novo**, e pedir de novo/adicionar direto não
  fica bloqueado pelo pendente vencido. A lista da equipe vem em
  **ordem alfabética de verdade** (total primeiro; "Álvaro" antes
  de "Zeca", sem o acento jogar o nome para o fim).
  Aprovar/recusar/remover pede
  confirmação **com nome, e-mail, telefone e papel** (homônimo não
  confunde), o contador da aba atualiza com o
  painel aberto e o formulário de adicionar não é preenchido
  automaticamente com os dados de quem está logado. Com **mais de 100
  pedidos pendentes** ninguém some: a lista vem do **mais antigo
  primeiro**, com a **data de cada pedido**, contador com o **total
  real** e botão **"Mostrar mais"** para paginar até o fim — pelo
  **cursor** (data do pedido + id), então aprovar um pedido em
  outro aparelho entre páginas não pula o próximo pendente. Com a
  aba Equipe **aberta**, a lista acompanha o outro aparelho em
  ~1 minuto (solicitação nova aparece sem reabrir a aba; sem
  mudança nada redesenha nem engole clique), erro ao
  aprovar/recusar/remover **recarrega a lista** para mostrar o
  atual, e sucesso com recarga falhando **avisa que salvou** em
  vez de virar erro. A senha do formulário de adicionar **limpa
  ao sair da aba** Equipe, e o celular de adicionar lojista e o
  WhatsApp da loja têm **autocomplete desligado** (o navegador
  não preenche com o celular pessoal de quem está logado). Se a ação
  foi confirmada com a senha atual ainda vazia, o foco vai para o
  campo e **Enter nele continua a ação pendente** (aprovar, recusar,
  adicionar ou remover, sem confirmar de novo); Enter sem ação
  pendente só avisa que falta tocar na ação — nunca altera a equipe
  sozinho.
- **Meu perfil** — trocar nome, celular (**opcional**, igual ao
  protótipo: total criado sem telefone salva o nome normalmente),
  e-mail e senha com
  confirmação da senha atual; trocar e-mail ou senha encerra as
  sessões dos outros aparelhos, com a mesma trava de envio duplo e
  o mesmo cuidado com resposta perdida da conta do cliente. Edição **não salva** de Meu perfil (e
  de Configurações) **não some ao trocar de aba**: o digitado volta ao
  retornar (senha nunca fica guardada); **Sair com edição não
  salva** em Configurações/Meu perfil avisa na confirmação,
  nomeando a aba, que o digitado é perdido; **sessão expirada** com
  o painel aberto, ao contrário, **preserva o rascunho** (preso à
  conta, volta ao entrar de novo na mesma conta, com aviso) — só o
  Sair confirmado descarta. E tela velha não desfaz outro
  aparelho: salvar manda os valores lidos ao abrir (`esperado`) e, se
  perfil ou configurações mudaram no meio, o servidor **recusa (409)**,
  a tela avisa e recarrega com os valores atuais, sem sobrescrever. Se a consulta de quem está logado
  falhar ao abrir o painel, o administrador total não vira lojista
  comum na tela: o login fica guardado e abrir
  Configurações/Equipe/Perfil tenta buscar de novo. Abrir
  Configurações/Equipe/Perfil **troca de aba na hora com
  "Carregando…"** (não espera a rede com a aba velha na tela), e
  **sessão vencida pede login de novo** em vez de mandar conferir
  a internet; resposta atrasada depois do **Sair** não repovoa
  Config/Equipe/Perfil da conta anterior no DOM oculto (a limpeza
  do Sair cobre também as listas de dias/feriados e a pausa).
- **Configurações** — taxa de entrega, valor do frete grátis, formas de
  pagamento em **três interruptores fixos (Pix, Dinheiro e Cartão)** — a
  configuração continua sendo a lista dos nomes habilitados —, WhatsApp
  da loja, **endereço da loja** (Avenida Constantino Pinto 265,
  Centro, Muriaé/MG, CEP 36880-003; endereço precisa ser **de
  verdade** — "null" e só símbolos são recusados, vazio limpa) e o
  **Horário de funcionamento** interativo em três abas —
  **Horários** (lista dos dias da semana Aberta/Fechada, cada dia
  clicável com liga/desliga e seletores de entrega/retirada
  separados), **Pausas** (lista de até 50 pausas agendadas de
  entrega/retirada/ambos, com início/fim, motivo, atalhos
  "começar agora", confirmação, cancelável uma a uma e vencendo
  sozinha) e **Feriados** (datas conhecidas
  listadas, sem digitar data: fechada, aberta normal ou algumas
  horas; botão discreto **"+ Outra data"** para data avulsa fora
  da lista, no mesmo editor) — aparecem para o cliente no checkout, no
  rodapé e nos blocos da home, e é dos horários que sai a previsão
  do pedido (depois do horário de entrega, o pedido sai no próximo
  dia de entrega, com aviso no checkout), sem mexer no código. Só o
  **administrador total** altera (lojista comum só vê os valores,
  sem nem o campo de senha atual). Salvar em dois aparelhos ao
  mesmo tempo não desfaz um ao outro: depois de conferir a senha
  atual o servidor relê o gravado e quem perdeu recebe o aviso de
  tela velha. Tudo é conferido antes
  de salvar: se um campo estiver errado, nada é gravado pela metade.
  **Trocar o WhatsApp da loja sempre confirma antigo → novo**,
  brasileiro ou não (número de outro país também gera link válido, só
  com os dígitos, nunca o sinal de +) — um dígito errado não manda os
  pedidos para outra pessoa. **Taxa de entrega maior que o limite do
  frete grátis** (ex.: taxa R$ 200,00 e grátis a partir de R$ 100,00)
  pede confirmação explicando o efeito. As confirmações (WhatsApp,
  taxa e fechamento parcial) só aparecem **depois de validar tudo**
  (valores, WhatsApp, endereço, horários e feriados), uma
  vez cada: data inválida não faz confirmar a troca, corrigir e
  confirmar tudo de novo. Pela API, os **três
  interruptores de pagamento são explícitos** (objeto parcial não
  desliga forma em silêncio) e **PUT vazio/sem campo válido é recusado**,
  nunca 200 fingindo que salvou. Salvar **fica no painel** (não joga para a vitrine),
  e as abas Configurações e Meu perfil abrem normalmente, sem apagar
  o formulário ao carregar; falha de rede ao abrir uma aba avisa em
  vez de ficar "Carregando…" preso. Frete grátis a partir de
  **R$ 0,00 é recusado** (deixaria toda entrega grátis sem querer;
  para isso, taxa de entrega R$ 0,00). Fechar a **data de hoje** em
  Feriados pede a confirmação do resto de hoje descrita acima, também
  pela API (`confirmar_data_hoje_fechada`).
- **Preço sempre com vírgula** — nos campos de dinheiro o ponto não entra
  (vira vírgula na hora) e o valor formatado aparece para conferir antes de
  salvar, para nenhum preço sair 100 vezes maior por engano. Preço
  legado fora dos centavos exatos (ex.: 2,675 gravado à mão) é
  **corrigido de verdade** pelo campo rápido ou pela edição em massa
  ao digitar o valor certo, em vez de responder "sem mudança".
- **Segurança reforçada** — depois de erros repetidos, **rede
  conhecida entra na hora com a senha certa** (rede que já entrou
  com aquela conta) e **rede nova espera 15 minutos** sem a senha
  ser conferida, para o limite parar palpites de verdade (vale no
  login e ao trocar e-mail/senha confirmando a atual); limite de tentativas
  de senha **por conta** (trocar de rede/IP não escapa) e também por
  rede (varrer muitos e-mails do mesmo endereço trava, sem travar
  quem já entrou daquela rede com a própria conta; inclusive ao
  trocar e-mail/senha confirmando a atual). Cadastro de cliente que
  **dá certo não conta** no limite da rede — rede compartilhada
  (Wi-Fi da loja) não bloqueia cliente legítimo; só falha de verdade
  conta. Já o **pedido de acesso de lojista** tem teto próprio de
  sucessos por rede (**5 pedidos em 15 minutos** do mesmo endereço):
  cada pedido certo vira um pendente na aba Equipe, então inundar a
  fila com e-mails diferentes trava no sexto, com o mesmo aviso
  genérico de rede — sem revelar se já existe pedido com aquele
  e-mail, e uma solicitação legítima sozinha nunca esbarra no teto.
  Sucesso também não limpa o contador de falhas da rede. Trocar
  e-mail ou senha encerra as sessões dos outros aparelhos (cliente e
  lojista; só a sessão atual
  continua, com token novo), sessão do **cliente de 30 dias** (igual ao
  protótipo) e do **lojista de 7 dias** de propósito — a conta do painel
  mexe em preço, pedido e equipe, então a sessão dela é mais curta —,
  a chave que evita pedido duplicado no
  checkout só devolve o pedido para o mesmo envio — chave reusada com
  outro carrinho ou outra conta é recusada sem mostrar dado nenhum —,
  foto de produto conferida pelo
  conteúdo real do arquivo (arquivo disfarçado é recusado), cabeçalhos de
  proteção do navegador e senhas guardadas com hash — senha longa conta
  inteira, sem corte silencioso. Campos têm tetos únicos e claros
  (nome, descrição, preço, estoque, opções, formas de pagamento) e
  tipo incoerente é recusado com erro, nunca convertido em silêncio.
  Parâmetro inválido na vitrine responde erro
  claro, nunca o catálogo inteiro. Limite por rede também vale no
  **cadastro de cliente** e no **pedir acesso de lojista**; o tempo
  de resposta do login não revela se o e-mail existe; resposta de
  área logada vai com **sem-cache** e a chave interna do pedido
  nunca aparece nas respostas. Dado legado/manual fora do formato não
  vende errado: **estoque em texto ou fracionário** recusa o pedido (e
  a reabertura de cancelado) nomeando o produto, em vez de vender sem
  limite e deixar estoque negativo.

## 🚀 Como rodar

Pré-requisito: **Node.js 22 ou mais novo** (o banco SQLite já vem embutido
no Node, não precisa instalar nada além das dependências do projeto).

```bash
git clone https://github.com/VitinDemarque/sa-armazem-pet-novo.git
cd sa-armazem-pet-novo
npm install
npm start
```

Depois abra <http://localhost:3000> no navegador.

Na primeira execução o servidor cria o banco em `data/loja.db` e **importa
sozinho o catálogo completo** (3.769 produtos, com categorias, descrições e
fotos) a partir de `data/produtos-seed.json`.

Para desenvolver, com o servidor reiniciando sozinho ao salvar arquivos:

```bash
npm run dev
```

### Primeiro acesso do lojista

Ninguém cria conta de lojista pela página — senão qualquer um poderia entrar
dizendo que é lojista. O **administrador total** é criado no terminal:

```bash
node scripts/criar-admin-total.js --nome "Seu Nome" --email voce@exemplo.com --senha "uma-senha-forte"
```

> ⚠️ Troque o e-mail e a senha do exemplo pelos seus. O script recusa se já
> existir um administrador total. Os scripts de terminal usam a **mesma
> validação do site** (`src/validacao.js`): e-mail inválido, nome que não
> é nome e senha com espaço no começo/fim são recusados igual à página.

Quem mais for lojista usa **"Solicitar acesso de lojista"** na página de
login da área do lojista e espera a aprovação do administrador total na aba
**Equipe da loja**.

### Configuração (opcional)

```bash
cp .env.example .env
```

No `.env` dá para mudar a porta, o WhatsApp da loja, os caminhos do banco
(`DB_PATH`) e das fotos (`UPLOADS_DIR`) e, principalmente, o `JWT_SECRET`
(segredo dos logins — gere um valor longo e aleatório; sem ele, todo mundo
é deslogado a cada reinício do servidor). O servidor lê o `.env` sozinho ao
iniciar; variável já definida no ambiente tem prioridade sobre a do arquivo.
Atrás de proxy reverso (Nginx), defina também `TRUST_PROXY=1` **e**
`HOST=127.0.0.1` (a porta do Node fica só local, atrás do Nginx — exposta,
ela permitiria falsificar IP/HTTPS e furar os limites por rede), feche a
porta do Node no firewall e rode com `NODE_ENV=production`: nesse modo,
`JWT_SECRET` fraco (menos de 32 caracteres aleatórios) impede a subida.
O bloco do Nginx precisa repassar o IP e o esquema do jeito certo —
use o bloco pronto da seção "Como colocar online" abaixo. Sem ele,
um `proxy_pass` mínimo repassa o `X-Forwarded-For` que o próprio
visitante mandar, o site enxerga IP falsificado (os limites por rede
são contornáveis trocando esse cabeçalho) e, sem `X-Forwarded-Proto`,
o HSTS nem sai.
O arquivo `.env` nunca vai para o Git. `.env` e banco guardam
segredo e os dados da loja inteiros: feche a permissão dos dois
(só o usuário que roda o site lê) — e repita depois de restaurar
um backup, que pode voltar com permissão aberta:

```bash
chmod 600 .env
chmod 600 data/loja.db data/loja.db-wal data/loja.db-shm 2>/dev/null
```

(Se `DB_PATH` apontar para outro caminho, feche o arquivo dele e os
`-wal`/`-shm` ao lado. As fotos em `uploads/` são públicas pelo site
de propósito e não entram nisso.)
As promoções agendadas seguem sempre a hora da loja
(America/Sao_Paulo) por conta própria, mesmo com o servidor em outro
fuso; `TZ=America/Sao_Paulo` continua recomendado para os registros
do servidor saírem na hora da loja.

Correções da varredura da noite de 23/12: login errado não congela mais o
servidor (bcrypt assíncrono com fila), chave anti-duplicado do pedido é
obrigatória e separa convidado de conta, opção recriada com o mesmo nome
remapeia no carrinho/checkout, renomear opção de pedido cancelado
reabrível é bloqueado, reabrir recalcula a previsão, selo de desconto tem
teto de 99%, promoção vigente de produto esgotado é nomeada assim, subir
preço em massa/reimport avisa a promoção mantida, listas de pedidos sempre
paginadas, senha óbvia recusada e upload com teto de campos.

Correções da varredura da noite de 24/12: repetir o envio do pedido não
duplica mais nem editando observação/complemento/troco nem com a opção
recriada com o mesmo nome; voltar o pedido para pendente recalcula a
previsão vencida; a fila de login tem teto por rede (uma rede mandando
login errado não atrasa o lojista); produto inativo na conferência do
carrinho volta só com o id, sem vazar nome/preço/estoque; promoção
agendada acende com a página aberta; dinheiro com 3 casas é recusado
também como número; tetos iguais aos do protótipo (foto até 2 MB) e
mensagens do servidor com milhar formatado (R$ 1.234,56).

Correções da varredura da manhã de 25/12: mudar o troco entre a
resposta perdida e a nova confirmação não duplica mais o pedido (a
tela usa a mesma chave, igual ao servidor) e a conferência do
carrinho não corta nem ajusta item de tentativa pendente — a última
unidade que zerou porque o pedido foi criado continua para reenviar
a chave e receber a confirmação; item inativado no carrinho aparece
marcado indisponível, fora do subtotal/frete grátis, com botão
Remover, e o checkout bloqueia nomeando o item; busca entende metro,
"comp/comprimidos" e dimensão com/sem unidade convertendo cm↔mm,
junção de palavras só casa exata e o "Você quis dizer?" aparece
também com pouquíssimo resultado; "Mostrar mais" usa cursor com a
posição do último mostrado (ele sair do ar não pula o próximo);
promoção agendada criada depois da abertura da página acende sozinha
(conferência leve da configuração a cada minuto, esgotado entra na
virada); corrida entre adicionar lojista, trocar e-mail e solicitar
acesso não cria pedido órfão nem apaga a senha da primeira
solicitação, e cadastro/solicitação simultâneos com o mesmo e-mail
respondem nomeando o e-mail.

Correções da varredura da tarde de 25/12: trocar senha/e-mail
**esquece as redes reconhecidas** mantendo só a atual, pedido de
acesso pendente **não reconhece a rede** e rajada simultânea de
senhas não fura o teto (a tentativa reserva a vaga antes de
conferir); lembrar uma conta não apaga o lembrete de outra conta
nem de convidado com o mesmo telefone; busca de Pedidos acha pelo
**final do telefone** e "Muriaé MG"/"Muriaé/MG" acha em Pedidos e
Clientes; reimport que inativaria produto com **pedido em aberto**
nomeia produto e pedido na prévia e só aplica com confirmação
extra (`--confirmar-inativar-com-pedido-aberto`), seed torto
(descrição acima de 2.000, imagem que não é link válido, categoria
com quebra de linha) é relatado e pulado também na semeadura
inicial, e `atualizar-fotos.js` casa foto por mapa do seed e nome
normalizado, relatando quem ficou sem casamento e por quê;
promoção que vence com a edição aberta não faz o salvar voltar
erro; foto acima do teto diz **2 MB** e **GIF vale nos dois sites** (GIF de até 2 MB sobe **original e animado**, nunca vira foto parada; acima de 2 MB a tela recusa avisando que converter mataria a animação);
reordenar categorias nunca deixa empate de ordem; opção de outro
produto é recusada nomeando; "Mostrar mais" do lojista usa cursor
(excluir da página anterior não pula o próximo — em Clientes,
trocar de nome entre páginas pode pular/repetir até o ciclo de
~1 minuto recarregar); carrinho esquecido não promete opção
removida pelo preço base; data fechada/especial mais de **3 anos**
à frente é recusada nomeando; e no painel, categoria que falha ao
abrir mostra erro com tentar de novo sem total velho, busca longa
não falha em silêncio, Equipe/Configurações/Meu perfil descartam
resposta velha e resposta depois do Sair, o foco do teclado volta
aos botões e o rascunho de Configurações/Meu perfil sobrevive ao
recarregar a página (sem senha).

Correções da varredura da noite de 25/12: reserva de tentativa de
senha **não vaza mais** se a fila de conferência estiver cheia (a
conta não fica trancada até reiniciar; reserva velha expira) e
palpite errado **durante o bloqueio conta e estende a espera** — a
senha certa da rede reconhecida continua entrando, como decidido,
mas adivinhar na rede pública do lojista tem teto; login, trocar
senha e trocar e-mail contam no **mesmo contador da conta**; opção
com nome antigo acima do teto não quebra mais a sincronização do
carrinho do cliente logado, id de opção repetido na edição é
recusado em vez de clonar, promoção já vencida é apagada antes de
comparar com o preço novo (baixar o preço salva normal) e produto
**inativo** com promoção vigente não é mais rotulado "vendendo" nem
ganha etiqueta EM PROMOÇÃO; renomear opção que está no carrinho de
cliente é recusado nomeando (e a conferência avisa a troca de nome
no aparelho); limite de pedidos é **só pelo telefone** (trocar de
rede não zera); voltar pedido para pendente recalcula previsão de
hoje cuja janela já passou; carrinho esquecido soma o estoque das
opções empatadas no menor preço; e seed/reimport usa a **mesma
regra de nome do painel** (sem quebra de linha, sem nome só de
símbolos, duplicado só por pontuação não entra). O texto de horário
da loja segue com teto de 120 caracteres, igual ao protótipo.

Correções da varredura da manhã de 26/12 (22 achados): a busca
passou a entender melhor o feminino e "promocao" sem acento, com
o "G" casando exato; o pop-up de previsão do checkout respeita
quem lê devagar, o que muda em outra aba e a tentativa pendente,
sem duplicar nem gravar previsão velha; senha e contadores de
tentativa foram alinhados entre os caminhos; e o rascunho do
cliente sobrevive melhor ao recarregar a página, entre outros
ajustes finos de tela e servidor.

Correções da varredura da tarde de 27/12 (29 achados): a edição
em massa, as categorias, a foto animada (GIF) e o foco do teclado
no painel foram alinhados; pedidos, lembrete de 30 dias e
carrinho esquecido ganharam as mesmas proteções de tela velha e
resposta perdida dos outros caminhos; e, em Equipe,
Configurações e Meu perfil, salvar de novo o que já entrou
(resposta perdida) é sucesso em vez de 409 que descartava o
rascunho, o digitado durante um salvamento lento não some
(configurações, horários, feriados, formulário de pausa,
adicionar lojista e trocar e-mail/senha só limpam o campo que
não foi mexido), o ciclo das pausas não reaplica lista velha por
cima de criar/cancelar, digitar com a aba falhando ao abrir vira
rascunho mesmo sem leitura inicial (e as pausas se recuperam sem
loop de 409), feriado alterado não some clicando na própria
data, Enter no horário do dia só confirma o horário sem salvar
tudo, pausa repetida no mesmo período é recusada nomeando a que
já existe, data inexistente (31/02) e 24:00 não viram outro dia
na pausa, trocar e-mail/senha em outra aba atualiza o e-mail
exibido nesta, os scripts de terminal recusam a mesma senha
óbvia de contexto (telefone e começo do e-mail) que a página
recusa, e a margem do cartão de pausa ativa e o "cerca de
1 minuto" foram corrigidos.

Correções da varredura da noite de 29/12 (6 achados): flood de
login com e-mails únicos não enche mais a memória do servidor (os
contadores de tentativa têm teto de tamanho com despejo dos mais
antigos, e rede estourada não cria registro novo por e-mail);
preço/promoção/taxa legados fora da faixa não cobram errado —
promoção maior ou igual ao preço, zero ou negativa não vale (cobra
o preço normal, igual à tela), preço vigente zero/negativo não
fecha pedido grátis, taxa negativa lê como zero e limite de frete
grátis inválido volta ao padrão; o teto de leitura pesada da
vitrine (300/min por rede) vale para toda a grade pública,
inclusive promoções e categoria; o teto de pedidos de acesso por
rede reserva a vaga antes do hash da senha (6 simultâneos não
criam 6 pendentes com teto 5; o cadastro de cliente ganhou a mesma
reserva); e-mail com "|" não apaga mais a rede reconhecida de outra
conta; e `total_esperado: null` no pedido é campo ausente, não
R$ 0,00.

Correções da varredura da noite de 30/12 (8 achados, paridade com o
protótipo): promoção com desconto arredondado 0% vale como preço,
mas não acende banner, seção de promoções, etiqueta nem riscado;
o teto de leitura pública (300/min por rede, um contador só) vale
também para config, categorias e detalhe do produto, e a limpeza
de promoção vencida só escreve quando há vencida (índice em
`promo_fim`); endereço com percent-encoding malformado em parâmetro
de rota responde 400, sem erro interno; CEP de dígito repetido
(11111-111 e irmãos) é recusado no cadastro, no perfil e na tela,
igual ao protótipo; os textos de recusa (nome, CEP de entrega,
troco fora do dinheiro, telefone, produto que saiu do carrinho,
senha fraca e sessão inválida) e os textos de config (endereço com
vírgula antes do CEP e horário derivado já anunciando o especial
próximo) ficaram numa redação única para os dois sites; e os
limites da API exposta alinharam — lote de conferência do carrinho
até 100 ids, `limite` da vitrine corta em 60 (`por_pagina` em 100),
`categoria` com até 50 ids e cursor de "Mostrar mais" inválido
responde 400 em vez de voltar calado para a primeira página (a
tela se recupera recarregando a grade com as páginas abertas).

## 📸 As fotos não somem ao atualizar

As fotos enviadas pelo lojista ficam na pasta `uploads/` do servidor e o
banco em `data/loja.db` — nenhum dos dois vai para o Git. Atualizar o site é
só baixar o código novo e reiniciar, **sem apagar essas pastas**:

```bash
git pull
npm ci --omit=dev
# reinicie o servidor (ex.: pm2 restart armazem-pet)
```

O script `scripts/deploy.sh` faz exatamente isso na VPS, com backup
prévio (se o backup falhar, o deploy para sem alterar nada), atualização
sem merge surpresa e conferência de que o site respondeu depois de
reiniciar. Backup e deploy respeitam `DB_PATH`/`UPLOADS_DIR` do `.env`
e trabalham no fuso de São Paulo. Em hospedagem
gerenciada (Railway/Render), monte um **volume persistente** e aponte
`DB_PATH` e `UPLOADS_DIR` para ele, senão banco e fotos somem no próximo deploy.

Na vitrine, as fotos carregam conforme a pessoa rola a página e descarregam
quando ficam longe da tela, para o site continuar leve mesmo com milhares
de produtos.

## 🧰 Scripts úteis

| Script | Para quê |
| --- | --- |
| `scripts/criar-admin-total.js` | Criar o administrador total (terminal do servidor), com a mesma validação da página — inclusive recusar senha óbvia de contexto, como o começo do próprio e-mail |
| `scripts/trocar-senha-admin.js` | Trocar a senha de um lojista pelo terminal, com a mesma validação da página — inclusive recusar senha óbvia de contexto, como o próprio telefone ou o começo do e-mail |
| `scripts/importar-produtos.js` | Prévia da importação/reimportação do catálogo do seed (sem `--confirmar` não grava nada), **nomeando os novos com preço, estoque, ativo/inativo e categoria**, os excluídos que não voltam, os renomeados e os inválidos, e listando **por produto cada campo que muda, de → para** (preço, ativo/inativo, estoque, categoria, descrição, foto, promoção encerrada); produto com opções é marcado — preço/estoque do seed só mudam a base e **não valem na venda**, e o contador separa o que vale do que é só base; com `--confirmar` faz backup do banco antes e sincroniza preço, categoria, descrição e foto sem duplicar (categoria/descrição **vazias no seed limpam** as do banco; campo ausente mantém; categoria de até 80 caracteres, o mesmo teto do painel; subir o preço avisa a promoção mantida, **inclusive a agendada para o futuro**, com datas legíveis), **sem nem tocar a coluna de estoque** (venda feita durante a importação não ressuscita; `--sincronizar-estoque` é que sobrescreve) e encerrando promoção que ficaria acima do preço novo. Categoria do seed só com **caixa/acento diferente** da que já existe ("RACOES PARA CAES") resolve para ela pelo slug, sem criar outra nem derrubar a importação — vale também para o seed inicial. Produto excluído no painel **não ressuscita** e renomeado não duplica (mapa do seed); seed defeituoso (nome repetido, estoque negativo ou **fracionado** — 2,9 não vira 2 em silêncio, é relatado inválido e pulado, igual ao painel; os 11 estoques fracionados de granel do seed foram arredondados para baixo por decisão do dono em 30/12/2026 e o item interno PSERV ficou inativo com estoque 0, fora da vitrine, **preço que arredonda para R$ 0,00** como 0,004, **`ativo` sem vir explícito** — sem o campo não nasce inativo nem inativa quem existe —, categoria com slug colidindo, descrição acima de 2.000, imagem que não é link http/https válido, categoria com quebra de linha) é relatado e pulado item a item; inativar produto com **pedido em aberto** é nomeado na prévia e o `--confirmar` sozinho recusa — só aplica com `--confirmar-inativar-com-pedido-aberto` |
| `scripts/atualizar-fotos.js` | Atualizar só as fotos no banco local a partir do seed, sem tocar em preço, estoque nem nas edições do lojista; usa a **mesma definição de "sem foto" do servidor** (link de Facebook/Instagram expirado e arquivo `/uploads/` sumido contam como sem foto, no banco e no seed); casa pelo **mapa do seed** (produto renomeado no painel recebe a foto), nome exato e nome normalizado, e relata quem ficou sem foto/sem casamento e o motivo |
| `scripts/pedido-teste-lembrete.js` | Criar um pedido de teste antigo para exercitar a aba Lembretes (`--apagar` remove o teste) |
| `scripts/pedido-teste-som.js` | Criar um pedido de teste de entrega agora para ouvir o aviso sonoro de pedido novo e testar os andamentos, incluindo o A caminho, com o painel do lojista aberto ou ao abrir o painel depois (`--apagar` remove o teste) |
| `scripts/deploy.sh` | Atualizar o site na VPS sem apagar dados e fotos: backup prévio, atualização e conferência de que o site respondeu |
| `scripts/backup.sh` | Backup do banco e das fotos (caminhos do `.env`) com data e hora de São Paulo no nome, em `backups/` com permissão restrita (pasta 700, arquivo 600) e fora do Git (`.gitignore`) — backup tem o banco inteiro e nunca sobe ao GitHub |

Todos os scripts leem o `.env` da raiz do projeto igual ao servidor
(`DB_PATH`, `JWT_SECRET` etc.) e mostram no terminal em qual banco vão
operar — script e site sempre no mesmo banco, mesmo rodando o comando
de outra pasta.

## 🗂️ Estrutura do projeto

```
.
├── server.js              # Servidor Express + todas as rotas da API
├── src/
│   ├── db.js              # Banco SQLite: tabelas, configurações e importação do seed
│   └── auth.js            # Senhas com hash bcrypt, tokens JWT e proteção das rotas
├── public/
│   ├── index.html         # O site: vitrine, produto, carrinho, checkout, conta e lojista
│   ├── styles.css         # Visual laranja/azul da loja + tema claro/escuro
│   ├── app.js             # Lógica do site: carrinho, pedidos, perfil e painel do lojista
│   └── logo.svg           # Logo da loja em vetor, fundo transparente
├── data/
│   ├── produtos-seed.json # Catálogo inicial da loja (vai para o Git)
│   └── loja.db            # Banco de dados (ignorado pelo Git)
├── uploads/               # Fotos enviadas pelo lojista (ignorada pelo Git)
├── scripts/               # Scripts de administração, importação, deploy e backup
├── .env.example           # Modelo de configuração
└── package.json
```

## 🔌 API (resumo)

| Rota | O que faz |
| --- | --- |
| `GET /api/config` | Configurações públicas da loja (entrega, frete grátis, pagamentos, WhatsApp, endereço da loja, horários estruturados de entrega/retirada **por dia da semana** (`horarios: {entrega: {dias: [domingo..sábado]}, retirada: {...}}`, cada dia `[início, fim]` ou `null` fechado; o formato antigo agrupado `{semana, sabado, domingo}` continua aceito no salvamento e é expandido), datas fechadas (`datas_fechadas`, ISO), horários especiais por data (`horarios_especiais`: lista `{data, entrega, retirada}`, padrão 31/12/2026 até as 14h nos dois), **pausas agendadas** (`pausas`/`storePauses`: lista de até 50 `{id, startsAt, endsAt, fulfillment, reason}` + `pausa` = a vigente agora ou `null` — vencida some sozinha) e os textos derivados, já anunciando o especial próximo e a pausa) |
| `GET /api/categorias` · `GET /api/produtos` · `GET /api/produtos/:id` · `POST /api/produtos/lote` | Categorias na ordem manual do banco, com ícone; vitrine paginada (`?pagina=&por_pagina=` corta em 100 por página, `?limite=` corta em 60, `?secoes=1` para a home — 8 promoções, 4 por categoria, esgotados por último; sem página, vem a primeira — nunca o catálogo inteiro), com `?busca=` (sem depender de acento, plural e apelidos valem; "promoção"/"ofertas"/"desconto" ligam o filtro de ofertas), `?categoria=` (até 50 ids) e `?promocao=1`; cursor `?depois_de=` inválido é 400; lote de conferência do carrinho até 100 ids; leitura pública (config, categorias, grade, detalhe e lote) tem teto compartilhado de 300/min por rede; produto e opção trazem preço vigente e desconto já calculados (`em_promocao` só com desconto arredondado de 1% ou mais) |
| `POST /api/auth/registro` · `POST /api/auth/login` · `POST /api/auth/logout` | Conta do cliente; sair revoga a sessão no servidor |
| `GET /api/auth/eu` · `PUT /api/auth/perfil` | Dados e perfil do cliente logado |
| `PUT /api/auth/email` · `PUT /api/auth/senha` | Trocar e-mail/senha do cliente (exige a senha atual) |
| `POST /api/pedidos` | Criar pedido (convidado ou cliente logado); grava a `previsao_recebimento` pela regra de horários, com a janela de entrega de 1 a 2 horas (pediu 9h, entre 10h e 11h; fora do horário conta da abertura do próximo dia de entrega; domingo e data fechada/feriado são pulados; em data de horário especial vale o período especial — 31/12 depois das 14h sai sábado 02/01/2027) e recusa com `409 previsao_mudou` se a `previsao_esperada` da tela não for mais a previsão atual (a chave cobre também entrar/sair horário especial, os fechamentos no caminho com o motivo de cada um, os horários especiais e as pausas anunciados no aviso — vigente, futura que empurra a previsão ou próxima programada, com período, escopo e motivo — **e a janela de 1 a 2 horas**; só a janela andando até 15 minutos, com o resto igual, ainda confere (igual à trava da tela), para o minuto virando não virar loop de 409); compra de convidado com o mesmo telefone de um cadastro apaga o carrinho espelhado dessa conta |
| `GET /api/pedidos` | Pedidos do cliente logado, paginados e filtrados no banco com `?busca=` (número, item, endereço/bairro/CEP, pagamento, tipo, status, observações) e `?status=`; cada item traz o valor da linha e o pedido a data também em ISO (`criado_em_iso`) |
| `GET /api/pedidos/andamento` | Consulta leve do aviso de andamento: id/status dos pedidos do cliente logado |
| `POST /api/admin/solicitar-acesso` | Pedir acesso de lojista (fica pendente até a aprovação) |
| `POST /api/admin/login` · `POST /api/admin/logout` | Login do lojista (pedido pendente com a senha certa responde 403 `aguardando_aprovacao`); sair revoga a sessão no servidor |
| `GET/POST/PUT/DELETE /api/admin/produtos` · `GET .../:id` · `PATCH .../:id/campos` · `POST .../consulta` · `POST .../resumos` · `POST .../massa` · `POST .../excluir-massa` | Produtos paginados com busca/categoria/sem-foto e contadores (`?ids=1` para seleção em massa); a tela consulta pelo `POST .../consulta` com os filtros no corpo (ids de foto quebrada e busca longa fora da URL, sem corte); `resumos` devolve id+nome e quem não existe mais; edição/exclusão em massa em lote com transação e relatório por item (inativar com pedido em aberto pede confirmação uma vez para o lote; `apenas_conferir` só confere os avisos); atualização parcial (massa/categoria) — só lojista |
| `GET/POST/PUT/DELETE /api/admin/categorias` · `PUT .../categorias/:id/mover` · `PUT .../categorias/ordem` | Categorias com ícone e posição manual 1..N na vitrine (criar/editar aceita `posicao`, empurrando as outras e renumerando sem empate; o `ordem` antigo 0-based continua aceito e vira posição; editar aceita `esperado: {nome, icone, posicao}` e recusa 409 `categoria_alterada` se outro aparelho salvou no meio; mover um passo aceita `{direcao: -1\|1, esperado_posicao}` e troca com a vizinha na ordem atual do banco; reordenar em lote aceita `{ids: [...]}` na ordem nova) — só lojista |
| `GET /api/admin/pedidos` · `PATCH /api/admin/pedidos/:id` | Pedidos paginados e filtrados no banco com busca/status e contador de pendentes; mudança de status (cancelar devolve o estoque) — só lojista |
| `GET /api/admin/pedidos/novos?desde_id=&avisando=` | Consulta leve do aviso de pedido novo: pedidos pendentes depois do último marco visto/conferido naquele navegador (reaberto ganha marco novo e apita de novo), quais dos ids apitando (`avisando`) continuam pendentes e contador de pendentes — só lojista |
| `GET/PUT /api/carrinho` | Espelho do carrinho do cliente **logado** (produto/opção/quantidade; nome/preço do banco) para a aba Carrinhos — o `GET` devolve o espelho da própria conta para a tela restaurar/mesclar ao entrar; no `PUT`, vazio mexido nesta sessão apaga o espelho, mesma composição não anda o "atualizado em" nem desfaz o já lembrado, composição nova volta para a lista; toda sincronização do cliente renova a **última atividade** (voltar/mexer reinicia as 2 horas) e `{itens: [], atividade: true}` só renova a atividade do espelho de outro aparelho, sem apagar; os limites por minuto de **atividade** e de **composição** são separados; convidado/lojista recebem 401 — só cliente |
| `GET /api/admin/carrinhos-esquecidos` · `POST .../lembrar` | Carrinhos esquecidos de clientes logados com celular válido **e 2 horas ou mais sem voltar/mexer** (itens, total dos itens sem entrega, montado/última atividade, mensagem sugerida), do mais tempo sem atividade para o mais recente; quantidade acima do estoque vem limitada (`quantidade_disponivel`, `estoque`, `limitado_ao_estoque`) na lista, no total e na mensagem, e carrinho só com item indisponível fica fora da lista/contador; registrar o lembrete exige a confirmação de envio (`confirmado: true`) e a assinatura do carrinho visto — lista velha recebe `409 carrinho_nao_elegivel` com o motivo (`carrinho_mudou`, `carrinho_sumiu`, `sem_telefone`, `sem_item_disponivel`, `carrinho_recente` quando o cliente voltou há menos de 2 horas), sem gravar — só lojista |
| `GET /api/admin/clientes` · `GET /api/admin/clientes/:id` | Clientes cadastrados paginados (30 por página; `?busca=` por nome/telefone/e-mail sem depender de acento, telefone pelos dígitos) com total de pedidos, total gasto sem cancelados, último pedido e `total_geral`; "Mostrar mais" pelo cursor `?depois_de=` (nome+id, devolvido em `proximo_cursor`) sem repetir/esconder com cadastro novo entre páginas; detalhe com endereço completo e pedidos da conta (itens com variantes, 50 por vez pelo cursor `?pedidos_antes_de=<id>`, devolvido em `pedidos_proximo_cursor`; `?pagina_pedidos=` antigo continua aceito) — senha/hash nunca entram na resposta; cliente/convidado recebem 401 — só lojista |
| `GET/POST /api/admin/lembretes` | Clientes para lembrar após 30 dias da entrega, sem pedido em aberto (dias reais e mensagem sugerida); registrar exige a confirmação de envio (`confirmado: true`) e elegibilidade atual — lista velha recebe `409 lembrete_nao_elegivel` com o motivo, sem gravar — só lojista |
| `GET/PUT /api/admin/config` | Taxa de entrega, frete grátis, interruptores Pix/Dinheiro/Cartão (`pagamentos: {pix, dinheiro, cartao}` — os três explícitos; lista antiga migra para os três), WhatsApp, endereço, horários por dia da semana, datas fechadas (`datas_fechadas`: lista ISO, padrão Natal de 2026 + feriados nacionais de 2027; vazia abre em todo feriado e o texto de horário perde o "feriados fechado"), horários especiais por data (`horarios_especiais`: lista `{data, entrega, retirada}` com abertura/fechamento, padrão 31/12/2026 das 8h às 14h nos dois e 24/12 normal; vazia é sem especial; data também fechada é recusada nomeando a data) e **pausas agendadas** (`pausas: [{startsAt, endsAt, fulfillment: entrega|retirada|ambos, reason}]`, até 50, fim depois do início, no máximo 31 dias cada (férias de 2 semanas entram), motivo até 80; criar/editar pede `confirmar_pausa`, só remover pede `confirmar_cancelar_pausa`, e `esperado: {pausas}` só é conferido quando este salvamento mexe nas pausas; início/fim precisam ser data que existe com fuso — 31/02 e 24:00 são recusados, nunca rolados para outro dia — e o mesmo período/escopo não entra duas vezes, mesmo com motivo diferente: a repetida é recusada nomeando a pausa que já existe; o campo antigo `pausa` continua aceito por compatibilidade) — ver: lojista; alterar: só o administrador total. PUT vazio é recusado; `esperado` com os valores lidos recusa (409 `config_alterada`) se outro aparelho salvou no meio — mas repetir um salvamento que já entrou igual (resposta perdida, inclusive criar/cancelar pausa) é sucesso, não 409; trocar o WhatsApp, a taxa ou o limite do frete grátis pede `senha_atual` do administrador total (salvar igual ao gravado ou mexer só em horário/pausa/feriado não pede), trocar o WhatsApp pede `confirmar_troca_whatsapp`, taxa maior que o limite do frete grátis pede `confirmar_taxa_maior_que_frete_gratis` e fechar só um tipo num dia (sábado/especial sem entrega) pede `confirmar_fechamento_parcial`; horário especial em data passada nova e endereço "null"/só símbolos são recusados; horário especial **de hoje já encerrado** pede confirmação (`confirmar_especial_hoje_encerrado`) nomeando o efeito — anuncia ao cliente, mas nada sai hoje nesse horário; fechar a **data de hoje** ainda atendendo pede confirmação (`confirmar_data_hoje_fechada`, código `data_hoje_fechada`) nomeando o resto de hoje — já fechado ou depois do fechamento não pede, e o semanal encerrado não duplica a confirmação |
| `PUT /api/admin/perfil` · `/email` · `/senha` | Perfil do lojista (e-mail/senha exigem a senha atual; nome/celular aceitam `esperado` e recusam 409 `perfil_alterado` se outro aparelho salvou no meio — repetir o salvamento já gravado igual (resposta perdida) é sucesso) |
| `GET/POST/DELETE /api/admin/equipe` | Equipe da loja em ordem alfabética pt-BR (total primeiro, acento não joga "Álvaro" para o fim) — e-mail/telefone e adicionar/remover só o administrador total, confirmando com `senha_atual`; ao adicionar, celular é opcional e pedido de acesso vencido (90+ dias) não bloqueia |
| `GET /api/admin/solicitacoes` · `POST .../aprovar` · `POST .../recusar` · `POST .../recusar-pendentes` | Pedidos de acesso — só o administrador total; lista do mais antigo primeiro, paginada pelo cursor `?depois_de=` (criado_em+id, devolvido em `proximo_cursor`; `?limite=&deslocamento=` antigo continua aceito), com `{solicitacoes, total, limite, tem_mais, proximo_cursor}` e data de cada pedido; `?status=` aceita `pendente` (padrão), `aprovado`, `recusado` ou `todas` — outro valor é 400, nunca pendentes disfarçado. aprovar/recusar/recusar-pendentes exigem `senha_atual` do administrador total; `recusar-pendentes` exige `{ids: [...]}` (só os pedidos mostrados na tela; sem ids é 400 e nada é recusado) e devolve `{recusados, expirados}`. Pendente com mais de 90 dias expira em todo caminho: aprovar vencido é 409 sem criar lojista, login com a senha certa recebe 403 `pedido_expirado` pedindo para solicitar de novo |

Os valores de cada pedido (subtotal, entrega e total) são calculados **no
servidor**, a partir dos preços do banco — o navegador nunca define o valor.

## 🌐 Como colocar online

É um único servidor Node.js com banco em arquivo: qualquer hospedagem que
rode Node.js serve. O caminho recomendado é uma **VPS**:

1. Instale o Node.js 22+ no servidor e clone o repositório.
2. `npm ci --omit=dev`, crie o `.env` com `PORT`, `HOST=127.0.0.1`, `TRUST_PROXY=1`, `NODE_ENV=production`, `JWT_SECRET` longo/aleatório (32+ caracteres) e `TZ=America/Sao_Paulo`; feche a porta do Node no firewall (só o Nginx fala com ela) e feche a permissão do segredo e do banco: `chmod 600 .env` e, depois da primeira subida (que cria o banco), `chmod 600 data/loja.db data/loja.db-wal data/loja.db-shm 2>/dev/null` — repita após restaurar backup.
3. Rode com um gerenciador de processos:
   `npm install -g pm2 && pm2 start server.js --name armazem-pet`
4. Aponte o domínio **saarmazempet.com.br** para o IP do servidor e coloque
   um proxy reverso (Nginx) com HTTPS (Let's Encrypt / certbot), com
   este bloco dentro do `server { ... }` do domínio (troque a porta
   se o `PORT` do `.env` for outro):

   ```nginx
   location / {
       proxy_pass http://127.0.0.1:3000;
       proxy_http_version 1.1;
       proxy_set_header Host $host;
       proxy_set_header X-Real-IP $remote_addr;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
       proxy_set_header X-Forwarded-Proto $scheme;
   }
   ```

   Os três `proxy_set_header` são o que faz o `TRUST_PROXY=1`
   enxergar o IP real e o HTTPS: o `$proxy_add_x_forwarded_for`
   **acrescenta** o IP de verdade ao fim da lista, e o site confia
   só nesse último salto. Nunca repasse o cabeçalho do visitante
   como veio (`proxy_set_header X-Forwarded-For $http_x_forwarded_for`)
   nem omita os cabeçalhos: IP falsificado fura os limites por
   rede (cadastro, login, pedidos, leitura) e sem
   `X-Forwarded-Proto` o HSTS não sai. A
   compressão gzip já sai do próprio Node; depois de subir, confira
   com `curl -sI -H "Accept-Encoding: gzip" https://saarmazempet.com.br/app.js`
   (tem que vir `Content-Encoding: gzip` e `Strict-Transport-Security`).
5. Crie o administrador total, confira o catálogo importado e faça um pedido
   de teste como convidado, conferindo a mensagem no WhatsApp da loja.
6. Atualizações depois disso: `bash scripts/deploy.sh` — e backup regular
   com `bash scripts/backup.sh`.

## 📦 De onde veio o catálogo

O catálogo inicial veio da planilha da loja e está em
`data/produtos-seed.json`: **3.769 produtos** (3.700 ativos), com categoria
e descrição geradas para cada um e foto buscada na internet para a maioria.
Regras da importação: só nome, preço e estoque foram aproveitados da
planilha; estoque abaixo de 10 virou 10; produtos sem preço ficaram fora;
os marcados como inativos entraram inativos. Os 11 itens de granel que
vieram com estoque fracionado (peso em kg) foram arredondados para baixo
por decisão do dono em 30/12/2026 — o site nunca vende mais do que tem, e
o lojista ajusta no painel conforme pesar/vender. O item interno PSERV
(estoque 98.937,89 a R$ 0,01 na planilha) ficou **inativo com estoque 0** no
seed, fora da vitrine: inativar em vez de remover mantém o registro, é
reversível no painel e a reimportação propaga a inativação para um banco
que já o tenha ativo. Na importação — a
inicial e a reimportação — item com preço que arredonda para
R$ 0,00 ou sem `ativo` explícito não entra, e categoria só com
caixa/acento diferente resolve para a categoria que já existe.
Depois da primeira execução, o
banco é a fonte da verdade — o seed não reimporta sozinho por cima das
edições do lojista, e catálogo esvaziado de propósito **não
ressuscita** ao reiniciar o servidor (seed e categorias padrão só
nascem em banco novo).

---

<div align="center">

**S/A Armazém Pet** · Agropecuária e Petshop · Muriaé/MG
📱 WhatsApp da loja: **+55 32 98853-2033** · Entrega em Muriaé: **R$ 7,00** · **Grátis a partir de R$ 100,00**

</div>
