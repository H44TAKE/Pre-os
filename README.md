# Painel de Preços · Rede HG

Painel interno da Rede HG / Transportadora Turbo para consultar o preço do diesel S-10 nos postos credenciados, acompanhar o histórico de abastecimentos da frota e comparar postos.

Site estático: React + Vite + TypeScript. Os dados ficam em arquivos JSON versionados e são atualizados por scripts Python.

## Telas

O site mostra só o diesel S-10. Os importadores ainda guardam o S-500 nos arquivos de preço (`public/data/precos/`), mas ele não aparece em nenhuma página.

| Rota | O que faz |
| --- | --- |
| `/` Preços atuais | Resumo (menor/maior S-10, média por região, 5 mais baratos), busca, filtro por região e bandeira, ordenação, variação do S-10 contra a atualização anterior. Clicar num posto abre o painel lateral com preços, estatísticas, gráfico e abastecimentos. |
| `/historico` | Produto e período; resumo (abastecimentos, quantidade, gasto total, preço médio ponderado); gráfico com a média da rede e a faixa de menor/maior preço do dia, mais até 6 postos destacados; tabela de postos ordenável (preço médio, menor, maior, último, variação no período, tendência) com chave para ocultar o posto (a escolha fica salva no navegador); tabela diária estabelecimento × data. |
| `/comparar` | Dois postos lado a lado: preços, bandeira, histórico e diferenças. Inclui postos que só aparecem no histórico ("fora da tabela de preços"). |
| `/tabela` Tabela S-10 | Cartaz para os caminhoneiros: por estado e, dentro do estado, por BR, na ordem do km da rodovia, com o preço do S-10; o mais barato de cada BR fica em verde, com a etiqueta "mais barato". O botão "Baixar imagem" gera o PNG (sempre no formato largo, mesmo no celular); a imagem sai sem a coluna "Preço de", que só aparece na página. O botão "Baixar planilha (Excel)" gera um .xlsx (código em `src/lib/planilha.ts`) com a aba "Tabela S-10" (todos os postos em tabela do Excel, com filtro em todas as colunas, e um gráfico do preço por posto que acompanha o filtro), a aba "Resumo" (menor, média e maior por estado e por BR, com gráficos) e a aba "Média por posto" (preço médio pago em cada posto nos abastecimentos de Diesel S-10 Comum da frota, a mesma média do Histórico e do Comparar, com menor, maior, abastecimentos, litros, preço atual e a diferença para a média, e um gráfico que acompanha o filtro; os postos sem abastecimento no período ficam listados no topo da aba). Regras abaixo. |

### Como a Tabela S-10 escolhe o preço

Código em `src/lib/tabela.ts` (testes em `tests/tabela.test.ts`).

- **Preço mais novo.** Para cada posto, vale o mais recente entre o S-10 da tabela de preços (mapa "Onde comprar" da Ticketlog, com a data em que o posto informou o valor) e o do **último abastecimento de Diesel S-10 Comum** da frota naquele posto (relatórios de abastecimento). No mesmo dia vale o do mapa; preço da tabela sem data (portal/PDF) perde para qualquer abastecimento. A coluna "Preço de" mostra a data e a origem ("mapa" ou "abastec."); em laranja, mais de 7 dias.
- **Fica de fora** o posto cujo preço escolhido tem mais de 30 dias (a página lista quais), e os postos "fora da tabela" (sem estado nem rodovia).
- **BR e km.** Saem do endereço do posto ("BR 116 / KM 484", "BR 135 / KM 385,5", "BR 116 / 290", "ROD BR 116" = sem km). Posto em avenida de cidade usa a BR da cidade e o km em que ela passa pela cidade, pela lista `BR_DA_CIDADE` (hoje: Vitória da Conquista → BR 116, km 835; Montes Claros → BR 135, km 385,5); na tabela o km aparece com "≈". Posto de cidade nova sem BR no endereço cai em "Outras BRs" até a cidade entrar na lista.
- **Grupos.** As BRs com mais postos vêm primeiro; as BRs com um posto só ficam juntas em "Outras BRs" no fim do estado (se o estado tiver uma BR só, ela mantém o nome).
- **Ordem.** Dentro de cada BR, os postos seguem o km (sem km, no fim; no mesmo km, o mais barato primeiro). Em "Outras BRs", pela BR e depois pelo km.

Por isso, quanto mais em dia estiverem os relatórios de abastecimento importados, mais atual fica a tabela.

Todo o estado de navegação (filtros, produto, período, posto aberto, postos comparados) fica na URL, então qualquer link pode ser compartilhado. O tema claro/escuro é lembrado no navegador.

## Requisitos

- Node.js 20 ou superior
- Python 3.10 ou superior com `openpyxl` (`pip install openpyxl`), só para atualizar dados

## Rodando

```bash
npm install
npm run dev        # servidor de desenvolvimento
npm test           # testes unitários (Vitest)
npm run typecheck  # checagem de tipos
npm run build      # checa tipos e gera dist/
npm run preview    # serve o dist/ localmente
```

## Estrutura

```
public/
  brand/               logos
  data/
    abastecimentos.json  histórico de abastecimentos
    precos/
      index.json         lista das datas de snapshot
      AAAA-MM-DD.json    um snapshot de preços por data
scripts/               importadores Python e seus testes
src/
  lib/                 regras puras: tipos, formatação, cruzamento de nomes, agregações, dados
  hooks/               estado na URL e filtro de período
  components/          layout, gaveta do posto, gráfico, lista de abastecimentos, UI comum
  pages/               PrecosPage, HistoricoPage, CompararPage
  styles/              tokens, base, layout, componentes, páginas
tests/                 testes unitários e de paridade com os dados reais
```

## Atualizando os dados

Rode a partir da raiz do projeto. Coloque os arquivos de origem em `scripts/entrada/` (crie a pasta; ela é ignorada pelo Git).

**Preços direto do portal (recomendado)**: o robô entra no portal Gestão de Abastecimentos, abre a tela Comercial e grava o snapshot de hoje.

1. Uma vez só: copie `scripts/.env.example` para `scripts/.env` e preencha `PORTAL_USUARIO` e `PORTAL_SENHA`. O Git ignora esse arquivo, então a senha nunca vai para o GitHub. Também precisa do Google Chrome instalado e de `pip install playwright`.
2. Para atualizar:

```bash
python scripts/atualizar_precos_portal.py --sem-gravar   # só mostra o que mudaria
python scripts/atualizar_precos_portal.py                # grava public/data/precos/<hoje>.json
```

O portal só informa a UF do posto, sem região do site (BA Norte/Sul, MG Norte/Centro/Sul) nem bandeira. Para postos que já existiam, o robô mantém esses dados do snapshot anterior. Postos novos aparecem no resumo como "a classificar"; para classificá-los, crie `scripts/postos_meta.json` com o nome normalizado como chave, por exemplo `{"EUCLIDES DA CUNHA 116": {"regiao": "BA-N", "bandeira": "BR", "nome": "Euclides da Cunha 116"}}`, e rode de novo. Se o robô não conseguir entrar, rode com `--mostrar` para ver a tela do login. Arquivos de apoio: `--json ARQ.json` usa uma resposta já salva.

**Atualização automática (Windows)**: uma tarefa agendada roda o robô em dias úteis, às 14h20 e às 17h30. Se os preços mudaram, ela grava o snapshot, faz commit e envia à `main`, e o Vercel atualiza o site. Se aparecer posto novo sem classificação, ou o login falhar, ela não publica nada e registra o motivo em `scripts/atualizacao.log`. Para ativar (uma vez, com `scripts/.env` preenchido):

```bash
powershell -ExecutionPolicy Bypass -File scripts/agendar_windows.ps1 -Nome "Seu Nome" -Email "voce@exemplo.com"
```

O script cria uma cópia dedicada do repositório em `Documents\PainelPrecosRedeHG-automacao` (a automação não mexe na pasta onde você trabalha) e copia o `scripts/.env` para lá. A tarefa só roda com você logado no Windows; se o PC estiver desligado no horário, roda ao ligar. Para rodar uma vez à mão: `python scripts/atualizar_e_publicar.py`. Para desativar: `Unregister-ScheduledTask -TaskName PainelPrecosRedeHG-AtualizarPrecos -Confirm:$false`.

**Preços por PDF do dia** (tabela "PREÇOS - À VISTA"; precisa de `pip install pdfplumber`):

```bash
python scripts/importar_precos_pdf.py "C:/caminho/Preços Atualizados.pdf" --sem-gravar   # só mostra
python scripts/importar_precos_pdf.py "C:/caminho/Preços Atualizados.pdf"                # grava
```

A data vem do cabeçalho do PDF. Os postos do PDF recebem S-500 e S-10 do PDF ("-" = sem preço); os que não estão no PDF mantêm o preço que já tinham (por exemplo, o do portal). O snapshot sai marcado com `"origem": "pdf"`, e o robô automático do portal **não o sobrescreve no mesmo dia**; no dia seguinte ele volta a rodar normalmente.

**Robô do mapa (faz tudo, menos o login).** Dê dois cliques no atalho "Atualizar preços" da área de trabalho (ele roda `python scripts/atualizar_mapa.py` na cópia dedicada `Documents\PainelPrecosRedeHG-automacao`, a mesma da tarefa agendada, para não mexer na pasta onde você trabalha). O robô abre um Chrome só dele (perfil na pasta `PainelPrecosRedeHG-chrome`, em Documentos) na Ticketlog e uma janelinha de andamento no canto da tela. Se a Ticketlog pedir login, você entra no Chrome; o robô percebe sozinho quando você termina (e, se o login da última vez ainda vale, nem pede). Sem login em 10 minutos, ele desiste sem mexer em nada. Daí ele abre "Pesquisar Postos", lê as 37 cidades (uns 6 minutos), fica só com as linhas dos nossos postos, aplica no snapshot do dia e **só publica se as conferências passarem**: ao menos 40 dos nossos postos lidos, ao menos 70% dos postos da tabela atualizados, no máximo 3 preços fora do plausível e os testes dos scripts passando. Se qualquer uma falhar, mostra o motivo, não publica e deixa a leitura em `scripts/entrada/mapa.csv` (e capturas de tela em `scripts/entrada/falha-N.png`, se travou no Chrome). "Cancelar" na janelinha interrompe sem mexer em nada. O preço do mapa entra com a data dele, qualquer que seja a idade (a Tabela S-10 do site deixa de fora os de mais de 30 dias). Opções: `--sem-publicar` (só prepara) e `--usar-csv ARQ` (pula o Chrome). O robô precisa rodar numa pasta do repositório na branch `main`, sem alterações soltas; se o Git dessa pasta não tiver `user.name`/`user.email`, o commit sai com o autor do último commit. O que aconteceu fica em `scripts/atualizacao.log`. Se a Ticketlog recusar o Chrome aberto pelo robô, o caminho de reserva é o passo a passo abaixo.

**S-10 pelo mapa "Onde comprar" da Ticketlog (fonte principal)**. O mapa (`maps.goodcard.com.br`), aberto pelo Sou Log+ com o login da empresa, mostra o preço do Diesel S-10 de cada posto, com data e hora da última atualização. É a fonte mais atual (vários preços do próprio dia). Exige alguém logado na Ticketlog, então não roda sozinho. Leva uns 5 minutos:

1. No Sou Log+, clique em "Pesquisar Postos". O mapa abre com `appOrigem=sou-log-plus` no endereço e "REDE HG TRANSPORTADORA" no topo.
2. No mapa: "Bairro" > qualquer cidade > "Buscar" (não precisa escolher combustível: o preço do S-10 vem na lista mesmo sem marcá-lo).
3. Aperte F12, vá em "Console", cole `scripts/mapa_extrair.js` e dê Enter. Ele percorre as 37 cidades dos nossos postos (uma por vez, com pausa) e copia o resultado.
4. Cole num arquivo `scripts/entrada/mapa.csv` e rode:

```bash
python scripts/importar_precos_mapa.py scripts/entrada/mapa.csv --sem-gravar   # só mostra
python scripts/importar_precos_mapa.py scripts/entrada/mapa.csv                # grava o snapshot de hoje
```

O mapa às vezes lista todos os postos das nossas cidades (centenas), não só os da rede; o importador fica só com as linhas dos postos da tabela (mesmo nome, estado **e cidade**: há outro "Posto Talisma" na Bahia, que não é o nosso) e as dos postos do histórico de abastecimentos que não estão na tabela, quando o nome aparece uma vez só. Só o S-10 Comum é tocado, e o preço precisa ser plausível (R$ 5,00 a R$ 11,00). Com `--max-dias N`, preços mais velhos que N dias são ignorados e o posto mantém o que tinha; sem a opção, qualquer idade vale. O relatório lista sempre os preços com mais de 7 dias. O Euclides da Cunha 116 não está no mapa (não é credenciado na Ticketlog) e mantém o preço que já tinha. Se entrar posto de cidade nova, acrescente a cidade na lista do `mapa_extrair.js`. O snapshot sai com `"origem": "mapa"`, e o robô do portal não o sobrescreve no mesmo dia.

**S-10 da Ticketlog** (página TED → Gestão de Preço, "Postos onde abasteço"). É a fonte mais atual do S-10, mas só vale para o S-10 Comum (a página não tem S-500) e exige você logado na Ticketlog, então não roda sozinho. Leva 1 minuto:

1. Logado, abra `https://plataforma.ticketlog.com.br/fuel-negotiation/price-management/list`.
2. Aperte F12, vá em "Console", cole o conteúdo de `scripts/ticketlog_extrair.js` e dê Enter. Ele escolhe "Todas" no seletor de linhas, lê a tabela e copia o resultado.
3. Cole num arquivo `scripts/entrada/ticketlog.csv` (pasta ignorada pelo Git) e rode:

```bash
python scripts/importar_precos_ticketlog.py scripts/entrada/ticketlog.csv --sem-gravar   # só mostra
python scripts/importar_precos_ticketlog.py scripts/entrada/ticketlog.csv                # grava o snapshot de hoje
```

Regras: o preço da Ticketlog só entra se a "última atualização" dele tiver até 7 dias (`--max-dias`) e o valor for plausível (R$ 5,00 a R$ 11,00); senão o posto mantém o preço do PDF/portal. Os postos "fora da tabela" que têm S-10 válido passam a mostrar esse preço. Nomes que não casam sozinhos ficam em `scripts/apelidos_ticketlog.json`. No site, o topo mostra a data da leitura da Ticketlog, e os postos cujo S-10 ficou com o preço da tabela ganham a marca "tabela". **Prioridade:** a Ticketlog vale enquanto o preço dela tiver até 7 dias. O robô do portal continua rodando todo dia útil e **só passa na frente nos postos em que o preço da Ticketlog tem mais de 7 dias** ou não existe: ele preserva o S-10 da Ticketlog ainda dentro do prazo (com a data e a marca de origem) e usa o preço do portal nos demais. Por isso você só precisa repetir a leitura da Ticketlog quando quiser preços mais novos; entre uma leitura e outra, os preços dela vão "vencendo" sozinhos, posto a posto, no 8º dia.

**Preços por planilha** (alternativa; planilha `.xlsx`, aba `A VISTA`):

```bash
python scripts/importar_precos.py scripts/entrada/precos.xlsx --data 2026-11-20
```

Cria `public/data/precos/2026-11-20.json` e registra a data em `index.json`. O site usa o snapshot mais recente e compara com o anterior para exibir a variação do S-10. Os snapshots antigos ficam guardados.

**Abastecimentos** (relatório `RelatorioParametrizado`, `.xls`/`.xlsx`):

```bash
python scripts/importar_abastecimentos.py scripts/entrada/relatorio.xls
```

Acrescenta ao `abastecimentos.json` sem duplicar registros já existentes. O último abastecimento de S-10 de cada posto também alimenta a Tabela S-10 (`/tabela`).

Depois, confira com `npm test` e `npm run build`, e faça commit dos JSON.

> Os scripts localizam as colunas pelo nome do cabeçalho. Se uma coluna esperada não existir, eles param e listam os cabeçalhos encontrados, sem gravar nada. O formato foi montado a partir da descrição das planilhas, e os testes usam dados sintéticos: **na primeira vez com um arquivo real, confira o resultado** (contagem de postos/registros impressa no final) e ajuste o mapeamento em `scripts/` se preciso.

Testes dos scripts: `python -m unittest discover -s scripts -p "test_*.py"`

## Cruzamento de nomes

Preços e histórico usam nomes diferentes para o mesmo posto ("Ravena" × "POSTO RAVENA REDE HG"; "Planalto II" × "POSTO PLANALTO 2"). `src/lib/match.ts` normaliza (prefixo POSTO, bandeira no fim, acentos, romano → arábico) e só casa nomes que ficam idênticos. Postos do histórico sem correspondência aparecem como "fora da tabela de preços".

## Publicação (Vercel)

O deploy sai da branch `main`. O Vercel detecta o Vite sozinho (`npm run build`, saída `dist/`). O `vercel.json` só redireciona as rotas do site (`/historico`, `/comparar`) para `index.html`, exceto `/data/`, `/brand/` e `/assets/`.

**Atualização automática de quem está com o site aberto.** Uma aba aberta e visível confere a cada 5 minutos (e sempre que a pessoa volta para a aba) se há dados novos: preços e abastecimentos. Se houver, a tela se atualiza sozinha, sem recarregar a página, sem perder filtros e sem mostrar a tela de carregamento. Uma checagem sem mudança custa só uma resposta "304" do servidor. Quando é publicada uma **versão nova do próprio site**, a aba recarrega sozinha (os filtros, o produto, o período e o posto aberto vivem na URL, então voltam do jeito que estavam); isso não acontece enquanto a pessoa está digitando ou escolhendo algo num campo. Código em `src/lib/data.tsx` e `src/lib/versao.ts`.

## Privacidade

Os JSON em `public/data/` incluem nomes de motoristas e valores de abastecimento e são servidos publicamente junto com o site. Quem tiver o link consegue ler esses arquivos. Para restringir o acesso é preciso proteger o site no próprio Vercel (por exemplo, proteção por senha ou autenticação); o repositório privado, sozinho, não esconde o site publicado.
