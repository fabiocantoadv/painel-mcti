# Painel de Investimentos MCTI por Estado

Painel HTML independente com os investimentos da Rede MCTI — CNPq, Finep, Embrapii, RNP e Secretarias
Finalísticas (SEDES, SETEC, SETAD, SEPPE) e unidades vinculadas — a partir de um mapa clicável do Brasil.

## Telas

1. **Tela inicial** — apenas o mapa e o card ao lado, com a escala de cores, a legenda das instituições e o
   botão "Ver o consolidado nacional".
2. **Consolidado nacional** — total do Brasil, total por instituição e por região, ranking das 27 UFs e
   seletor de estado. Abre pelo botão da tela inicial ou por `index.html#BR`.
3. **Painel da UF** — abas Consolidado, CNPq, Finep, Embrapii, RNP e Secretarias. Abre ao clicar no mapa,
   pelo ranking, pelo seletor ou por `index.html#SP`.

## Cores por instituição

| Instituição | Cor | Hex |
|---|---|---|
| CNPq | azul | `#1c6ea4` |
| Finep | verde | `#1b998b` |
| Embrapii | laranja | `#f0a202` |
| RNP | roxo | `#7c3aed` |
| Secretarias Finalísticas | cinza-ardósia | `#64748b` |
| Unidades vinculadas | âmbar escuro | `#b45309` |

Nos cards **Distribuição por instituição** (consolidado nacional e aba Consolidado de cada UF) e
**Comparativo com a gestão anterior** é possível alternar o tipo de gráfico entre **pizza, coluna e barra**.
Todo gráfico do painel tem ainda o checkbox **"Valores"**, que desenha os números sobre as fatias/barras
(valores abreviados — mil, mi, bi — e, na pizza, também o percentual). Os rótulos são desenhados por um plugin
próprio incluído no `app.js`, sem biblioteca externa.

As séries de 2019–2022 nos comparativos usam cinza claro (`#cbd5e1`). Para mudar a paleta, edite o objeto
`CORES` no topo do `app.js` (e a legenda no `index.html`).

**As 27 unidades da federação estão carregadas.** O mapa é colorido pelo total investido em cada UF
(tons mais escuros = maior investimento) e a tela inicial traz o total do Brasil, os totais por região
e o ranking das UFs.

## Estrutura dos arquivos

```
painel-mcti/
├── index.html            página principal (mapa + visão Brasil + painel por UF)
├── app.js                lógica do mapa, das abas e dos gráficos
├── geodata.js            geometria dos estados brasileiros (mapa SVG)
├── gerar_dados.py        gera a pasta dados/ a partir das planilhas locais
├── dados/
│   ├── index.js          RESUMO (todas as UFs, usado pelo mapa) + totais BRASIL
│   └── <UF>.js           detalhe de cada estado, carregado sob demanda ao clicar no mapa
├── INVESTIMENTOS_MCTI_Consolidados por estado (…) - MODELO ATUALIZADO/
│   ├── BRASIL/Total BR.xlsx
│   ├── <Região>/<UF>_MODELO_ATUALIZADO_Consolidado.xlsx   (27 planilhas)
│   └── ProjetosNacionais_MODELO_ATUALIZADO_Consolidado.xlsx
├── legado/               versão anterior (data.js só com o RS, atualizar_dados.py)
└── README.md             este arquivo
```

## Como executar localmente

Abra o `index.html` direto no navegador (duplo clique). Os gráficos usam Chart.js carregado da internet;
sem conexão o painel continua funcionando, apenas os gráficos são substituídos por um aviso.

Se algum estado não abrir ao clicar (alguns navegadores bloqueiam o carregamento de `dados/<UF>.js`
por `file://`), rode um servidor local a partir desta pasta:

```bash
python3 -m http.server 8000
# depois abra http://localhost:8000
```

Também é possível abrir um estado direto pela URL, com a sigla no fim: `index.html#SP`.

## Atualizando os dados (`gerar_dados.py`)

Todo o conteúdo do painel vem das planilhas da pasta `INVESTIMENTOS_MCTI_...`. Depois de atualizar
qualquer planilha, regenere a pasta `dados/`:

```bash
cd painel-mcti
python3 gerar_dados.py       # requer: pip3 install openpyxl
```

O script lê, de cada planilha estadual, as abas *Gestão atual (2023-2026)*, *Gestão anterior (2019-2022)*,
*Bolsas_CNPq*, *Chamadas_CNPq*, *Finep*, *Embrapii*, *RNP*, *SEDES*, *SETEC*, *SETAD*, *SEPPE* e as abas
de unidades vinculadas (CEITEC, INPA, MPEG, CBPF, LNA, …), além de `BRASIL/Total BR.xlsx` para os totais
por UF e por região. Ele imprime um resumo por UF e avisa quando a soma dos itens diverge do "Total" da
planilha. Nada é gravado nas planilhas de origem.

## Notas sobre os números

- **Fonte da verdade**: a planilha de cada UF. O total de cada estado é a soma dos itens do
  "Consolidado Geral" daquela planilha (mais itens recuperados das abas, quando faltam no consolidado).
  O `Total BR.xlsx` é usado só para conferência, e as divergências são listadas ao fim da execução.
- **Total do Brasil**: R$ 80.503.205.347,31 (o `Total BR.xlsx` traz R$ 80.549.327.680,16).
  A planilha `BRASIL/Total_BR_atualizado.xlsx` traz esses totais prontos para substituir a versão
  antiga no Google Sheets, com as abas "Brasil_MCTI", "Composição por UF" e "Alterações".
- **Alagoas (corrigido)**: na planilha de AL, a célula `Bolsas_CNPq!C17` está gravada como **texto**
  (o conteúdo é a cadeia `R$ 33.534.852,80`, não o número). O consolidado puxa essa célula em `B6`, e
  como `B15 = SUM(B6:B14)` ignora texto, o "Total" da planilha saía R$ 33.534.852,80 menor. O painel
  passou a usar a soma dos itens (R$ 490.329.085,60) e avisa isso na aba Consolidado.
  **Correção definitiva na planilha**: digitar `33534852,80` em `Bolsas_CNPq!C17` e formatar como
  moeda, depois atualizar a linha de AL em `Total BR.xlsx` (que é um valor digitado, sem fórmula).
  Feito isso, o aviso desaparece sozinho na próxima execução do gerador.
- **SETEC no AC e no PA**: a célula de total está com `#REF!` na planilha; o painel soma os projetos
  listados e sinaliza isso no card. No AC o SETEC também não aparecia no consolidado da planilha — o
  gerador identificou que os R$ 12.440.000,00 da aba explicam exatamente a diferença para o
  `Total BR.xlsx` e recolocou o item na composição.
- **Divergências com o `Total BR.xlsx`**: em AM, DF, PA, PB, PE e PI o arquivo nacional traz valores
  maiores que a soma dos itens da planilha da UF (de R$ 2 mi a R$ 21 mi) — nas cinco últimas, uma aba de
  unidade vinculada ou secretaria está zerada (CGEE, MPEG, INSA, CETENE, SETEC). O painel segue a planilha
  da UF e o gerador lista as diferenças ao fim da execução.
- **Embrapii em UFs sem unidade no estado** (AC, MT, PI, RR, entre outras): o valor exibido é o dos
  projetos de empresas daquela UF financiados por unidades de outros estados — é o mesmo critério usado
  no consolidado da planilha.
- **RNP**: não entra no somatório do "Valor Consolidado Atual", porque boa parte do investimento é de
  execução nacional e não regionalizável por UF. As planilhas trazem dois formatos de aba RNP (tabela por
  ano de entrega e tabela por ano de projeto); o painel reconhece os dois.
- **2026**: dados parciais — Finep até maio, Embrapii até abril, conforme indicado nas planilhas.
