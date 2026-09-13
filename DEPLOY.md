# Publicando o painel no GitHub Pages

O painel é totalmente estático (HTML + JS + a pasta `dados/`), então o GitHub Pages serve os
arquivos como estão. Não há build nem back-end.

## 1. Criar o repositório no GitHub

No navegador, crie um repositório novo chamado **`painel-mcti`** (o remoto local já aponta para esse nome), **sem** README, .gitignore ou licença.
Pode ser na sua conta ou na organização do IBICT.

> Se o repositório for **público**, todo o conteúdo versionado fica visível. As planilhas de origem
> estão fora do versionamento por padrão (ver `.gitignore`) — só os dados já processados da pasta
> `dados/` são publicados.

## 2. Enviar os arquivos (no seu terminal, nesta pasta)

O repositório local já está iniciado, na branch `main`, com os commits feitos e o remoto
`origin` já apontando para `https://github.com/fabiocantoadv/painel-mcti.git`. Falta só o push:

```bash
cd ~/Documents/painel-mcti
git push -u origin main
```

Se preferir SSH em vez de HTTPS:

```bash
git remote set-url origin git@github.com:fabiocantoadv/painel-mcti.git
git push -u origin main
```

## 3. Ligar o GitHub Pages

No repositório: **Settings → Pages → Build and deployment**
- Source: `Deploy from a branch`
- Branch: `main` · pasta `/ (root)` → **Save**

Em um ou dois minutos o painel fica no ar em:

```
https://fabiocantoadv.github.io/painel-mcti/
```

Atalhos continuam valendo: `https://fabiocantoadv.github.io/painel-mcti/#BR` abre o consolidado nacional e `https://fabiocantoadv.github.io/painel-mcti/#SP` abre um estado.

## 4. Atualizar depois de mexer nas planilhas

```bash
cd ~/Documents/painel-mcti
python3 gerar_dados.py          # regenera dados/
git add -A
git commit -m "Atualiza dados (planilhas de <mês>/<ano>)"
git push
```

O Pages republica sozinho a cada push. Como cada atualização vira um commit, dá para comparar
versões e voltar atrás se algum número entrar errado.

## Observações

- **Restringir o acesso**: o GitHub Pages de repositório público é aberto a qualquer pessoa. Para
  acesso controlado, as alternativas são Pages privado (planos GitHub Enterprise), Netlify/Cloudflare
  Pages com proteção por senha, ou hospedar em servidor do IBICT/MCTI (basta copiar esta pasta para
  um diretório servido por Apache/Nginx — nenhuma configuração especial).
- **Domínio próprio**: em Settings → Pages → Custom domain, apontando um CNAME.
- **Internet**: os gráficos usam Chart.js via CDN (cdnjs). Em rede sem acesso externo o painel abre e
  as tabelas funcionam; no lugar de cada gráfico aparece um aviso.
- **Antes de abrir ao público**, vale fechar com a equipe das planilhas as duas inconsistências
  apontadas no README: o total de Alagoas e o `#REF!` do SETEC no AC e no PA.
- `.nojekyll` está no repositório para o Pages servir os arquivos sem processamento do Jekyll.
