# Investimentos da Rede MCTI por Estado

Painel estático (HTML + JavaScript, sem back-end) com os investimentos da Rede MCTI — Governo Federal em cada
unidade da federação na gestão atual (2023 a 2026): CNPq, Finep, Embrapii, Secretarias Finalísticas (SEDES,
SETEC, SETAD e SEPPE) e projetos nacionais, com a RNP como informação complementar. A navegação parte de um
mapa clicável do Brasil e segue o padrão visual gov.br.

## Telas

1. **Mapa (tela inicial)** — mapa colorido pelo total investido em cada UF (tons mais escuros = maior
   investimento), legenda com as logos das unidades e acesso ao consolidado nacional.
2. **Consolidado nacional** (`index.html#BR`), com três abas:
   - **Visão geral** — total Brasil, totais por unidade e por região e a lista das 27 UFs;
   - **Por ano** (`#BR-ANO`) — investimento por ano e por unidade, com filtro por unidade no gráfico;
   - **Projetos nacionais** (`#NAC`) — ações que não podem ser regionalizadas por estado (SEDES) e a RNP
     nacional, esta só informativa.
3. **Painel da UF** (`index.html#SP`, `#RJ`…) — abas Valor Consolidado Atual, CNPq, Finep, Embrapii, RNP e
   Secretarias. Abre ao clicar no mapa, pela lista do consolidado ou pela busca do cabeçalho.
4. **Metodologia** (`#METODOLOGIA`) — o que o painel apresenta, fontes dos dados e como os números são
   consolidados.

Os cards de distribuição permitem alternar o gráfico entre pizza, coluna e barra, e todo gráfico tem o
checkbox **"Valores"**, que escreve os números sobre as barras ou fatias (rótulos desenhados por um plugin
próprio no `app.js`).

## O que entra no total

- **Somam no total do estado e do Brasil:** CNPq, Finep, Embrapii e Secretarias. O total Brasil soma ainda
  os projetos nacionais.
- **Não somam (informativos):**
  - **RNP** — parte relevante do investimento é de execução nacional e não regionalizável. Cada estado
    mostra só as entregas exclusivas dele; as que atendem vários estados ou o país estão na aba RNP de
    `PROJETOS_NACIONAIS_Consolidado.xlsx`;
  - **Unidades vinculadas** — os valores constam das planilhas, mas não entram no cômputo porque não foram
    validados com as áreas (nota "*" na aba "Gestão atual" de cada planilha). O painel não as exibe;
  - **Lei do Bem** — renúncia fiscal e investimento das empresas, apresentada só como referência.
- **2026 é parcial:** Finep até 20/11/2026; CNPq e Embrapii até outubro/2026; Secretarias até setembro/2026.
- **Valores por ano:** projetos plurianuais entram com o valor inteiro no primeiro ano.

## Cores por unidade

| Unidade | Cor | Hex |
|---|---|---|
| CNPq | azul | `#1c6ea4` |
| Finep | verde-água | `#1b998b` |
| Embrapii | laranja | `#f0a202` |
| RNP | roxo | `#7c3aed` |
| Secretarias | cinza-ardósia | `#64748b` |
| Projetos nacionais | verde | `#15803d` |

As séries de 2019–2022 nos comparativos usam cinza claro (`#cbd5e1`). A paleta fica no objeto `CORES`, no
topo do `app.js`.

## Estrutura dos arquivos

```
painel-mcti/
├── index.html        página única: cabeçalho gov.br, mapa, consolidado nacional, painel da UF e metodologia
├── app.js            lógica das telas, abas, gráficos e busca
├── geodata.js        geometria dos estados (mapa SVG)
├── gerar_dados.py    gera a pasta dados/ a partir das planilhas
├── dados/
│   ├── index.js      RESUMO (todas as UFs, usado pelo mapa), BRASIL e NACIONAIS
│   └── <UF>.js       detalhe de cada estado, carregado ao abrir a UF
├── logos/            logos das unidades (CNPq, Finep, Embrapii, RNP, MCTI)
├── assets/           marca do MCTI em versão negativa (rodapé)
├── DEPLOY.md         como publicar no GitHub Pages
└── README.md         este arquivo
```

As planilhas de origem não são versionadas (ver `.gitignore`); só os dados já processados de `dados/` vão
para o repositório.

## Como executar localmente

Abra o `index.html` no navegador. Os gráficos usam Chart.js carregado da internet; sem conexão o painel
continua funcionando e os gráficos dão lugar a um aviso. Se algum estado não abrir por `file://`, sirva a
pasta localmente:

```bash
python3 -m http.server 8000   # depois abra http://localhost:8000
```

## Atualizando os dados

As planilhas ficam na pasta compartilhada do Drive do projeto (uma por UF, organizadas por região, mais
`BRASIL/Total BR.xlsx` e `PROJETOS_NACIONAIS_Consolidado.xlsx`). Com uma cópia local atualizada, regenere a
pasta `dados/`:

```bash
pip3 install openpyxl
python3 gerar_dados.py "/caminho/da/pasta/das/planilhas"
```

Sem argumento, o script usa a variável `PAINEL_BASE` ou a primeira pasta `INVESTIMENTOS_MCTI_*` ao lado do
repositório (ou um nível acima). Ele lê, de cada planilha estadual, as abas *Gestão atual (2023-2026)*,
*Gestão anterior (2019-2022)*, *Bolsas_CNPq*, *Chamadas_CNPq*, *Finep*, *Embrapii*, *RNP*, *SEDES*,
*SETEC*, *SETAD* e *SEPPE*; de `PROJETOS_NACIONAIS_Consolidado.xlsx`, as abas *SEDES* (que soma ao total
Brasil) e *RNP* (informativa); e de `Total BR.xlsx`, os totais para conferência. Nada é gravado nas planilhas.

Ao final, o script imprime um resumo por UF e lista as divergências entre a soma dos itens e o total da
planilha ou do `Total BR.xlsx`. Depois de regenerar, confira o painel localmente e faça o commit da pasta
`dados/`.

## Publicação em servidor web

O painel é estático: não tem banco de dados, servidor de aplicação nem etapa de build. Para publicar no
servidor do Ibict ou do MCTI (Apache, Nginx ou portal institucional), copie para um diretório servido pelo
servidor web:

```
index.html
app.js
geodata.js
dados/      (todos os arquivos)
logos/      (todos os arquivos)
assets/     (todos os arquivos)
```

`README.md`, `DEPLOY.md`, `gerar_dados.py`, `.gitignore` e `.nojekyll` não precisam ir para o servidor.

- **Caminhos relativos:** o painel funciona na raiz do site ou numa subpasta (por exemplo
  `https://www.exemplo.gov.br/painel-mcti/`), sem nenhuma configuração.
- **Endereços diretos:** continuam valendo os atalhos `#BR`, `#BR-ANO`, `#NAC`, `#METODOLOGIA` e `#<UF>`
  (por exemplo `…/painel-mcti/#SP`).
- **Serviços externos:** o navegador do visitante carrega a barra do gov.br (`barra.sistema.gov.br`), o
  VLibras (`vlibras.gov.br`) e o Chart.js (`cdnjs.cloudflare.com`). Sem acesso a eles, o painel abre e as
  tabelas funcionam, mas os gráficos dão lugar a um aviso e a barra do gov.br não aparece.
- **Atualizar:** depois de regenerar `dados/` e fazer o commit, copie de novo a pasta `dados/` (e os
  demais arquivos, se tiverem mudado) para o servidor. Para evitar que visitantes vejam a versão anterior
  guardada no navegador, vale configurar o servidor para não manter `dados/*.js` e `app.js` em cache por
  muito tempo.

Para publicar pelo GitHub Pages em vez de um servidor próprio, veja `DEPLOY.md`.

## Fluxo de trabalho

O desenvolvimento acontece no repositório de trabalho (`fabiocantoadv/painel-mcti`), em branches por ciclo
de dados (por exemplo `novembro`), que são integradas à `main` depois de conferidas. A `main` é enviada ao
repositório oficial `projetos-codic-ibict/painel-mcti`, de onde o painel é publicado.
