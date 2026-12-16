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

## Fluxo de trabalho

As mudanças são feitas e revisadas na branch de trabalho (`novembro`) e integradas à `main` depois de
conferidas. A publicação no GitHub Pages está descrita em `DEPLOY.md`.
