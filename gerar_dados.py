#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Gera os arquivos de dados do Painel MCTI a partir das planilhas locais.

Entrada : INVESTIMENTOS_MCTI_Consolidados por estado (em andamento) - MODELO ATUALIZADO/
          (27 planilhas estaduais + BRASIL/Total BR.xlsx)
Saida   : dados/index.js   -> RESUMO (todas as UFs, para o mapa) + BRASIL
          dados/<UF>.js    -> window.DADOS['<UF>'] (detalhe de cada UF)

Uso: python3 gerar_dados.py
Requer: openpyxl  (pip3 install openpyxl)
"""
import json, os, re, sys, unicodedata, glob, datetime

try:
    import openpyxl
except ImportError:
    sys.exit("ERRO: openpyxl nao instalado. Rode: pip3 install openpyxl")

RAIZ = os.path.dirname(os.path.abspath(__file__))

# Pasta das planilhas. Ordem de precedencia:
#   1) argumento na linha de comando:  python3 gerar_dados.py "/caminho/das/planilhas"
#   2) variavel de ambiente PAINEL_BASE
#   3) primeira pasta "INVESTIMENTOS_MCTI_*" encontrada ao lado do script ou um nivel acima
def _descobre_base():
    for arg in sys.argv[1:]:
        if not arg.startswith('-'):
            return os.path.abspath(arg)
    if os.environ.get('PAINEL_BASE'):
        return os.path.abspath(os.environ['PAINEL_BASE'])
    for raiz in (RAIZ, os.path.dirname(RAIZ)):
        achados = sorted(d for d in glob.glob(os.path.join(raiz, 'INVESTIMENTOS_MCTI_*'))
                         if os.path.isdir(d))
        if achados:
            return achados[-1]
    return os.path.join(RAIZ, "INVESTIMENTOS_MCTI_Consolidados por estado (em andamento) - MODELO ATUALIZADO")

BASE = _descobre_base()
SAIDA = os.environ.get('PAINEL_SAIDA') or os.path.join(RAIZ, "dados")

UF_NOME = {
 'AC':'Acre','AL':'Alagoas','AM':'Amazonas','AP':'Amapá','BA':'Bahia','CE':'Ceará',
 'DF':'Distrito Federal','ES':'Espírito Santo','GO':'Goiás','MA':'Maranhão','MG':'Minas Gerais',
 'MS':'Mato Grosso do Sul','MT':'Mato Grosso','PA':'Pará','PB':'Paraíba','PE':'Pernambuco',
 'PI':'Piauí','PR':'Paraná','RJ':'Rio de Janeiro','RN':'Rio Grande do Norte','RO':'Rondônia',
 'RR':'Roraima','RS':'Rio Grande do Sul','SC':'Santa Catarina','SE':'Sergipe','SP':'São Paulo',
 'TO':'Tocantins'}

SEC_PADRAO = ['SEDES','SETEC','SETAD','SEPPE']
IGNORAR_ABAS = {'Página3','AJUSTES','Painel Embrapii','Conhecimento Brasil SP',
                'Gestão atual (2023-2026)','Gestão anterior (2019-2022)','Bolsas_CNPq',
                'Chamadas_CNPq','Finep','RNP','Embrapii'}

# ---------------- utilitarios ----------------
def norm(s):
    if s is None: return ''
    s = str(s)
    s = unicodedata.normalize('NFKD', s)
    s = ''.join(c for c in s if not unicodedata.combining(c))
    return re.sub(r'\s+', ' ', s).strip().lower()

def num(v):
    """Converte para float; devolve None se nao for numero."""
    if v is None: return None
    if isinstance(v, bool): return None
    if isinstance(v, (int, float)): return float(v)
    s = str(v).strip()
    if not s or s.startswith('#'): return None
    s = s.replace('R$', '').replace('\xa0', ' ').strip()
    if re.search(r'[a-zA-Z]', s): return None      # "103,4 milhoes" etc.
    s = s.replace('.', '').replace(',', '.')
    s = re.sub(r'[^0-9.\-]', '', s)
    try: return float(s)
    except ValueError: return None

def txt(v):
    if v is None: return None
    s = str(v).strip()
    if not s or s.startswith('#'): return None
    return re.sub(r'\s+', ' ', s)

def ler_abas(caminho):
    wb = openpyxl.load_workbook(caminho, data_only=True, read_only=True)
    abas = {}
    for nome in wb.sheetnames:
        ws = wb[nome]
        linhas = []
        for i, row in enumerate(ws.iter_rows(values_only=True)):
            if i > 1500: break
            linhas.append(list(row))
        while linhas and not any(c is not None and str(c).strip() for c in linhas[-1]):
            linhas.pop()
        abas[nome] = linhas
    wb.close()
    return abas

def achar(linhas, alvo, inicio=0, exato=False):
    """Devolve (r, c) da primeira celula cujo texto bate com 'alvo'."""
    a = norm(alvo)
    for r in range(inicio, len(linhas)):
        for c, v in enumerate(linhas[r]):
            t = norm(v)
            if not t: continue
            if (t == a) if exato else (t.startswith(a) or a in t):
                return r, c
    return None, None

def dir_vals(linhas, r, c):
    """Valores a direita da celula (r,c)."""
    if r is None: return []
    linha = list(linhas[r][c+1:])
    while linha and (linha[-1] is None or not str(linha[-1]).strip()):
        linha.pop()
    return linha

def valor_de(linhas, rotulo, inicio=0, exato=False):
    r, c = achar(linhas, rotulo, inicio, exato)
    for v in dir_vals(linhas, r, c):
        n = num(v)
        if n is not None: return n
    return None

# Mes de corte do ciclo atual. As planilhas trazem o rotulo do ano parcial de 2026 em
# formatos variados ("2026 (ate maio)", "2026 (ate abril)", "ate 10/2026", "2026*"),
# as vezes defasados em relacao aos valores. Aqui o rotulo e normalizado; os valores
# nao sao tocados.
MES_CORTE = os.environ.get('PAINEL_MES_CORTE', 'outubro')
ANO_CORTE = '2026'
_RE_PARCIAL = re.compile(r'(at[eé]|/)', re.I)

def normaliza_ano(rot):
    """Uniformiza o rotulo de um ano parcial; devolve o rotulo original nos demais casos."""
    t = txt(rot)
    if not t: return t
    if t.strip() == ANO_CORTE:            # "2026" sozinho: o ano corrente e sempre parcial
        return '%s (até %s)' % (ANO_CORTE, MES_CORTE)
    if ANO_CORTE in t and (_RE_PARCIAL.search(t) or t.strip().endswith('*')):
        return '%s (até %s)' % (ANO_CORTE, MES_CORTE)
    return t

def ano_txt(v):
    n = num(v)
    if n is not None and 1900 < n < 2100: return normaliza_ano(str(int(n)))
    return normaliza_ano(txt(v))

def celula(linhas, r, c):
    try:
        if r is None or c is None or c < 0: return None
        return linhas[r][c]
    except (IndexError, TypeError): return None

# ---------------- secoes ----------------
ANOS = ['2023', '2024', '2025', '2026']

def por_ano_projetos(projetos):
    """Soma uma lista de projetos por ano (projetos plurianuais entram no primeiro ano;
    se o primeiro ano for anterior a 2023, entram em 2023)."""
    out = [0.0] * 4
    for p in projetos or []:
        m = re.match(r'\s*(20\d\d)', str(p.get('ano') or ''))
        if not m or not p.get('valor'): continue
        y = max(m.group(1), '2023')
        if y in ANOS: out[ANOS.index(y)] += p['valor']
    return [round(x, 2) for x in out]

GRUPO = {'cnpq':'CNPq', 'finep':'Finep', 'embrapii':'Embrapii', 'rnp':'RNP'}

def extrai_consolidado(abas):
    L = abas.get('Gestão atual (2023-2026)', [])
    if not L: return {}
    r0, c0 = achar(L, 'Consolidado Geral')
    itens, grupo_atual, total_fonte, total_ano = [], None, None, None
    # colunas por ano (2023..2026) ao lado do total, na linha do "Consolidado Geral"
    col_anos, col_total = [], None
    if r0 is not None:
        for c, v in enumerate(L[r0]):
            t = txt(v)
            if t and re.match(r'^20(2[3-6])', t): col_anos.append(c)
            elif t and norm(t).startswith('total') and c > 0: col_total = c
        col_anos = col_anos[:4] if len(col_anos) >= 4 else []
    if col_anos and col_total is None:
        col_total = c0 + 1          # layout antigo: total logo a direita do rotulo
    def total_da_linha(r, cini):
        if col_anos: return num(celula(L, r, col_total))
        return next((num(v) for v in dir_vals(L, r, cini) if num(v) is not None), None)
    def anos_da_linha(r):
        if not col_anos: return None
        return [round(num(celula(L, r, c)) or 0, 2) for c in col_anos]
    if r0 is not None:
        for r in range(r0 + 1, min(r0 + 40, len(L))):
            rot = None; cini = 0
            for c, v in enumerate(L[r]):
                if txt(v): rot, cini = txt(v), c; break
            if rot is None or num(rot) is not None: continue   # linha sem rotulo (so numeros)
            n = norm(rot)
            if n.startswith('total'):
                total_fonte = total_da_linha(r, cini)
                total_ano = anos_da_linha(r)
                break
            if n.startswith('secretarias'): grupo_atual = 'Secretarias'; continue
            if n.startswith('unidades vinculadas'): grupo_atual = 'Unidades Vinculadas'; continue
            # valor do periodo = coluna "Total (2023-2026)" (depois dos anos)
            val = total_da_linha(r, cini)
            if val is None: continue
            g = grupo_atual
            if g is None:
                for k, v in GRUPO.items():
                    if n.startswith(k): g = v
                g = g or 'Outros'
            item = {'label': rot, 'value': val, 'grupo': g}
            pa = anos_da_linha(r)
            if pa is not None: item['porAno'] = pa
            itens.append(item)

    lei = None
    rl, cl = achar(L, 'Lei do Bem')
    if rl is not None:
        def linha_lei(rotulo):
            r, c = achar(L, rotulo, rl)
            if r is None or r > rl + 10: return []
            return [num(v) for v in dir_vals(L, r, c) if num(v) is not None]
        emp = linha_lei('Empresas beneficiadas')
        inv = linha_lei('Investimento realizado')
        ren = linha_lei('Renúncia fiscal')
        texto = None
        for r in range(rl, min(rl + 12, len(L))):
            for v in L[r]:
                t = txt(v)
                if t and len(t) > 100: texto = t; break
            if texto: break
        if emp or inv or ren:
            lei = {
                'empresas':     {'total': emp[0] if emp else None, 'y2024': emp[1] if len(emp) > 1 else None, 'y2023': emp[2] if len(emp) > 2 else None},
                'investimento': {'total': inv[0] if inv else None, 'y2024': inv[1] if len(inv) > 1 else None, 'y2023': inv[2] if len(inv) > 2 else None},
                'renuncia':     {'total': ren[0] if ren else None, 'y2024': ren[1] if len(ren) > 1 else None, 'y2023': ren[2] if len(ren) > 2 else None},
                'texto': texto}

    ref = None
    for r in range(len(L) - 1, -1, -1):
        for v in L[r]:
            t = txt(v)
            if t and t.startswith('http'): ref = t; break
        if ref: break

    ant = abas.get('Gestão anterior (2019-2022)', [])
    anterior = {}
    if ant:
        r1, c1 = achar(ant, 'Consolidado Geral')
        if r1 is not None:
            for r in range(r1 + 1, min(r1 + 20, len(ant))):
                rot = next((txt(v) for v in ant[r] if txt(v)), None)
                if not rot: continue
                cini = next(c for c, v in enumerate(ant[r]) if txt(v))
                val = next((num(v) for v in dir_vals(ant, r, cini) if num(v) is not None), None)
                if norm(rot).startswith('total'):
                    anterior['total'] = val; break
                if val is not None: anterior.setdefault('itens', []).append({'label': rot, 'value': val})

    total_itens = round(sum(i['value'] for i in itens), 2)
    # Quando o "Total" da planilha diverge da soma dos itens (celula gravada como texto,
    # que o SUM do Excel ignora), o painel passa a usar a soma dos itens.
    divergente = total_fonte is not None and abs(total_itens - total_fonte) > 1
    return {'totalFonte': total_fonte,
            'totalItens': total_itens,
            'totalCorrigido': total_itens if divergente else (total_fonte if total_fonte is not None else total_itens),
            'divergencia': round(total_itens - total_fonte, 2) if divergente else 0,
            'itens': itens, 'totalAno': total_ano, 'anos': ANOS,
            'leiDoBem': lei, 'fonteRef': ref, 'anterior': anterior}

def tabela_bolsas(L, r_hdr):
    """Le a tabela de modalidades a partir da linha de cabecalho 'Modalidade da bolsa'."""
    linhas, total = [], None
    c0 = next(c for c, v in enumerate(L[r_hdr]) if norm(v).startswith('modalidade'))
    anos = [int(num(v)) for v in L[r_hdr][c0 + 1:] if num(v) and 1900 < num(v) < 2100]
    for r in range(r_hdr + 2, min(r_hdr + 20, len(L))):
        rot = txt(celula(L, r, c0))
        if not rot: continue
        vals = [num(v) for v in L[r][c0 + 1:]]
        vals = [v for v in vals if v is not None]
        pares = [[vals[i], vals[i + 1]] for i in range(0, len(vals) - 1, 2)]
        if norm(rot) == 'total':
            total = {'y%d' % a: p for a, p in zip(anos, pares)}
            break
        item = {'mod': re.sub(r'\s*\(.*\)\s*$', '', rot)}
        for a, p in zip(anos, pares): item['y%d' % a] = p
        linhas.append(item)
    return anos, linhas, total

def lista_pct(L, r_hdr, c0):
    """Blocos Sexo / Cor-Raca: rotulo, n2326, pct2326, n1922, pct1922."""
    out = []
    for r in range(r_hdr + 2, min(r_hdr + 15, len(L))):
        rot = txt(celula(L, r, c0))
        if not rot: continue
        if norm(rot) == 'total': break
        vals = [num(v) for v in L[r][c0 + 1:]]
        vals = [v for v in vals if v is not None]
        if len(vals) < 2: continue
        pct = vals[1] * 100 if vals[1] <= 1 else vals[1]
        item = {'grupo': rot, 'qtd': vals[0], 'pct': round(pct, 2)}
        if len(vals) >= 4:
            p2 = vals[3] * 100 if vals[3] <= 1 else vals[3]
            item['qtd1922'] = vals[2]; item['pct1922'] = round(p2, 2)
        out.append(item)
    return out

def top_instituicoes(L, ocorrencia):
    r, c = -1, None
    for _ in range(ocorrencia):
        r, c = achar(L, 'Maiores Instituições', r + 1)
        if r is None: return []
    out = []
    for rr in range(r + 1, min(r + 20, len(L))):
        rot = txt(celula(L, rr, c))
        if not rot: break
        n = next((num(v) for v in dir_vals(L, rr, c) if num(v) is not None), None)
        if n is None: break
        out.append([rot, int(n)])
    return out

def extrai_cnpq(abas):
    B = abas.get('Bolsas_CNPq', [])
    C = abas.get('Chamadas_CNPq', [])
    d = {}
    if B:
        hdrs = [r for r in range(len(B)) if any(norm(v).startswith('modalidade da bolsa') for v in B[r])]
        if hdrs:
            anos, linhas, total = tabela_bolsas(B, hdrs[0])
            d['bolsasAtual'] = linhas; d['bolsasAtualTotal'] = total; d['anosAtual'] = anos
        if len(hdrs) > 1:
            anos, linhas, total = tabela_bolsas(B, hdrs[1])
            d['bolsasAnterior'] = linhas; d['bolsasAnteriorTotal'] = total; d['anosAnterior'] = anos
        d['bolsasTotal2326'] = valor_de(B, 'Total investido (2023')
        d['numBolsas2326']  = valor_de(B, 'Número Total de Bolsas')
        d['bolsasTotal1922'] = valor_de(B, 'Total Investido', exato=True)
        d['numBolsas1922']  = valor_de(B, 'Bolsas 2019-2022')
        r, c = achar(B, '*Outros')
        d['notaModalidades'] = txt(celula(B, r, c)) if r is not None else None
        r, c = achar(B, 'Sexo', exato=True)
        d['pqSexo'] = lista_pct(B, r, c) if r is not None else []
        r, c = achar(B, 'Cor/Raça')
        d['pqRaca'] = lista_pct(B, r, c) if r is not None else []
        d['topInstituicoes2326'] = top_instituicoes(B, 1)
        d['topInstituicoes1922'] = top_instituicoes(B, 2)
    if C:
        r, c = achar(C, 'CHAMADAS DE DESTAQUE')
        dest = []
        if r is not None:
            for rr in range(r + 1, min(r + 30, len(C))):
                rot = txt(celula(C, rr, c))
                if not rot: continue
                if norm(rot) == 'total':
                    vals = [num(v) for v in dir_vals(C, rr, c) if num(v) is not None]
                    d['chamadasTotal1922'] = vals[0] if vals else None
                    d['chamadasTotal2326'] = vals[1] if len(vals) > 1 else None
                    break
                vals = [num(v) for v in C[rr][c + 1:]]
                vals = [v for v in vals if v is not None]
                if len(vals) < 2: continue
                dest.append({'nome': rot, 'y1922': vals[0], 'y2326': vals[1]})
        d['chamadasDestaque'] = dest
        por_ano = {}
        for rr in range(len(C)):
            for cc, v in enumerate(C[rr]):
                if norm(v) == 'ano':
                    for r2 in range(rr + 1, min(rr + 10, len(C))):
                        a = num(celula(C, r2, cc)); val = num(celula(C, r2, cc + 1))
                        if a and 1900 < a < 2100 and val is not None:
                            por_ano[int(a)] = val
        d['chamadasPorAno'] = dict(sorted(por_ano.items()))
        r, c = achar(C, 'CHAMADAS DETALHADAS')
        det = []
        if r is not None:
            for rr in range(r + 1, len(C)):
                nome = txt(celula(C, rr, c))
                if not nome: continue
                val = num(celula(C, rr, c + 2)); ano = num(celula(C, rr, c + 3))
                if val is None: continue
                det.append({'nome': nome, 'sigla': txt(celula(C, rr, c + 1)),
                            'valor': val, 'ano': int(ano) if ano else None})
        d['chamadasDetalhadas'] = det
    return d

def extrai_finep(abas):
    L = abas.get('Finep', [])
    if not L: return {}
    d = {}
    r, c = achar(L, 'Projetos contratados')
    proj = [num(v) for v in dir_vals(L, r, c) if num(v) is not None] if r is not None else []
    r2, c2 = achar(L, 'Valor Finep', (r + 1) if r is not None else 0)
    vals = [num(v) for v in dir_vals(L, r2, c2) if num(v) is not None] if r2 is not None else []
    anos = []
    if r is not None:
        hdr = L[r - 1] if r > 0 else []
        for v in hdr[c + 1:]:
            t = txt(v)
            if t:
                m = re.search(r'(20\d\d)', t)
                if m and 'total' not in norm(t):
                    anos.append(('%s (até %s)' % (ANO_CORTE, MES_CORTE))
                                if m.group(1) == ANO_CORTE else m.group(1))
    d['porAno'] = [{'ano': a, 'projetos': p, 'valor': v} for a, p, v in zip(anos, proj, vals)]
    d['projetos2326'] = proj[-1] if proj else None
    d['total2326'] = vals[-1] if vals else None
    r, c = achar(L, 'Tipo de Instrumento')
    instr = []
    if r is not None:
        for rr in range(r + 2, min(r + 20, len(L))):
            rot = txt(celula(L, rr, c))
            if not rot: continue
            if norm(rot).startswith('total'): break
            vals2 = [num(v) for v in L[rr][c + 1:]]
            pares = [[vals2[i], vals2[i + 1]] for i in range(0, len(vals2) - 1, 2)]
            pares = [[round(p[0] or 0, 2), round(p[1] or 0, 2)] for p in pares if not (p[0] is None and p[1] is None)]
            if not pares: continue
            it = {'tipo': rot}
            for a, p in zip(anos, pares[:-1]): it['y' + a.replace('*', '')] = p
            it['total'] = pares[-1]
            instr.append(it)
    d['instrumentos'] = instr
    r, c = achar(L, 'VALOR FINEP por demanda')
    dem = []
    if r is not None:
        ncols = len([v for v in L[r][c + 1:] if txt(v)])
        anos_dem = [ano_txt(v) for v in L[r][c + 1:c + ncols]]
        d['anosDemanda'] = anos_dem
        for rr in range(r + 1, len(L)):
            rot = txt(celula(L, rr, c))
            if not rot: continue
            if norm(rot).startswith('nota'): break
            vals2 = [num(v) for v in L[rr][c + 1:c + 1 + ncols]]
            if all(v is None for v in vals2): continue
            dem.append({'demanda': rot, 'anos': vals2[:-1], 'total': vals2[-1]})
    d['porDemanda'] = dem
    r, c = achar(L, 'Nota:')
    d['nota'] = txt(celula(L, r, c)) if r is not None else None
    return d

def _bloco_embrapii(L, r_hdr, c):
    anos = [ano_txt(v) for v in L[r_hdr][c + 1:] if txt(v)]
    def linha(*rotulos):
        alvos = [norm(x) for x in rotulos]
        for rr in range(r_hdr + 1, min(r_hdr + 9, len(L))):
            rot = txt(celula(L, rr, c))
            if rot and norm(rot) in alvos:
                return [num(v) for v in dir_vals(L, rr, c)]
        return []
    proj = linha('Número de projetos')
    emp = linha('Empresas atendidas', 'Empresas beneficiadas')
    val = linha('Valor Total')
    out = []
    for i, a in enumerate(anos[:-1]):
        out.append({'ano': a,
                    'projetos': proj[i] if i < len(proj) else None,
                    'empresas': emp[i] if i < len(emp) else None,
                    'valor': val[i] if i < len(val) else None})
    total = {'projetos': proj[-1] if proj else None, 'empresas': emp[-1] if emp else None, 'valor': val[-1] if val else None}
    return out, total

def extrai_embrapii(abas):
    L = abas.get('Embrapii', [])
    if not L: return {}
    d = {}
    hdrs = [(rr, cc) for rr in range(len(L)) for cc, v in enumerate(L[rr])
            if norm(v).startswith(('embrapii', 'empresas beneficiadas'))
            and any(x is not None and re.search(r'20\d\d', str(x)) for x in L[rr][cc + 1:])]
    if hdrs:
        por_ano, total = _bloco_embrapii(L, *hdrs[0])
        d['porAno'] = por_ano
        d['projetos2326'] = total['projetos']; d['empresasAtendidas'] = total['empresas']; d['valorTotal'] = total['valor']
        d['unidadesAtivas'] = valor_de(L, 'Unidades Embrapii Ativas')
    if len(hdrs) > 1:
        por_ano, total = _bloco_embrapii(L, *hdrs[1])
        d['empresasDoEstado'] = {'porAno': por_ano, 'total': total}
    if len(hdrs) > 2:
        por_ano, total = _bloco_embrapii(L, *hdrs[2])
        d['parceriaOutrasUF'] = {'porAno': por_ano, 'total': total}
    # UFs sem unidade Embrapii: o valor do consolidado vem do bloco "empresas do Estado"
    est = d.get('empresasDoEstado')
    if not d.get('valorTotal') and est and (est['total'].get('valor') or 0):
        d['semUnidades'] = True
        d['valorTotal'] = est['total']['valor']
        d['projetos2326'] = est['total']['projetos']
        d['empresasAtendidas'] = est['total']['empresas']
    d['pedidosPI'] = valor_de(L, 'Nº de pedidos de Propriedade Intelectual')
    notas = []
    for rr in range(len(L)):
        for v in L[rr]:
            t = txt(v)
            if t and norm(t).startswith('nota') and t not in notas: notas.append(t)
    d['notas'] = notas
    return d

def rnp_por_ano(L):
    """Layout alternativo da aba RNP: tabela Ano / Nº projetos / Valor investido."""
    d = {'formato': 'anos'}
    d['totalInvestido'] = valor_de(L, 'Total investido')
    d['acoes'] = valor_de(L, 'Ações no total')
    d['recursosMCTI'] = valor_de(L, 'Recursos MCTI')
    d['recursosEmendas'] = valor_de(L, 'Recursos Emendas')
    r, c = achar(L, 'Nº projetos')
    por_ano = []
    if r is not None:
        c -= 1
        for rr in range(r + 1, min(r + 12, len(L))):
            rot = ano_txt(celula(L, rr, c))
            if not rot: break
            vals = [num(v) for v in dir_vals(L, rr, c)]
            item = {'ano': rot, 'projetos': vals[0] if vals else None,
                    'valor': vals[1] if len(vals) > 1 else None}
            if norm(rot).startswith('total'):
                d['totalProjetos'] = item['projetos']
                if d['totalInvestido'] is None: d['totalInvestido'] = item['valor']
                break
            por_ano.append(item)
    d['porAno'] = por_ano
    acoes = extrai_acoes({'RNP': L}, 'RNP')
    d['projetos'] = [{'nome': p['projeto'], 'descricao': None, 'ano': p['ano'],
                      'fonte': p['fonte'], 'valor': p['valor'], 'estados': p['parceiro']}
                     for p in (acoes or {}).get('projetos', [])]
    notas = []
    for rr in range(len(L)):
        for v in L[rr]:
            t = txt(v)
            if t and len(t) > 80 and t not in notas: notas.append(t)
    d['notas'] = notas
    return d

def extrai_rnp(abas):
    L = abas.get('RNP', [])
    if not L: return {}

    # layout 1/2: linha de cabecalho com varios anos (rotulo 'Instrumento' ou 'RNP')
    hdr = None
    for r in range(min(30, len(L))):
        anos_cols = [c for c, v in enumerate(L[r]) if num(v) and 1900 < num(v) < 2100]
        # 2+ colunas de ano, ou 1 ano seguido da coluna 'Total (...)' (UF com entregas num ano so)
        if len(anos_cols) >= 2 or (anos_cols and any('total' in norm(txt(v) or '') for v in L[r])):
            hdr = (r, max(0, anos_cols[0] - 1)); break
    if hdr is None:
        return rnp_por_ano(L)

    r, c = hdr
    d = {'formato': 'tabela'}
    anos = [ano_txt(v) for v in L[r][c + 1:] if txt(v)]
    d['anos'] = anos
    tabela = []
    for rr in range(r + 1, min(r + 10, len(L))):
        rot = txt(celula(L, rr, c))
        if not rot: break
        if norm(rot).startswith(('lista de projetos', 'inciativa', 'iniciativa')): break
        vals = []
        for v in L[rr][c + 1:c + 1 + len(anos)]:
            n = num(v); vals.append(n if n is not None else txt(v))
        tabela.append({'label': rot, 'valores': vals})
    d['tabela'] = tabela
    for t in tabela:
        if norm(t['label']).startswith(('no de projetos', 'n de projetos', 'numero de projetos')):
            d['totalProjetos'] = t['valores'][-1] if t['valores'] else None

    r2, c2 = achar(L, 'Inciativa')
    if r2 is None: r2, c2 = achar(L, 'Iniciativa')
    projetos = []
    if r2 is not None:
        for rr in range(r2 + 1, min(r2 + 60, len(L))):
            nome = txt(celula(L, rr, c2))
            if not nome: continue
            if norm(nome).startswith('nota'): break
            v = celula(L, rr, c2 + 4)
            projetos.append({'nome': nome, 'descricao': txt(celula(L, rr, c2 + 1)),
                             'ano': ano_txt(celula(L, rr, c2 + 2)), 'fonte': txt(celula(L, rr, c2 + 3)),
                             'valor': num(v) if num(v) is not None else txt(v),
                             'estados': txt(celula(L, rr, c2 + 5))})
    d['projetos'] = projetos
    notas = []
    r3, c3 = achar(L, 'NOTA:')
    if r3 is not None:
        for rr in range(r3, len(L)):
            for v in L[rr]:
                t = txt(v)
                if t and len(t) > 60 and t not in notas: notas.append(t)
    d['notas'] = notas
    return d

def extrai_acoes(abas, nome_aba):
    L = abas.get(nome_aba)
    if not L: return None
    total = None; acoes = None
    for rot in ('Total investido', 'Total Investido'):
        v = valor_de(L, rot)
        if v is not None: total = v; break
    for rot in ('Total de ações', 'Ações no total'):
        v = valor_de(L, rot)
        if v is not None: acoes = v; break
    r, c = achar(L, 'Projeto', exato=True)
    projetos = []; extras = {}
    if r is not None:
        for cc, v in enumerate(L[r]):
            t = norm(txt(v) or '')
            if t == 'estados': extras['estados'] = cc
            elif t == 'entregas': extras['entregas'] = cc
        vazias = 0
        for rr in range(r + 1, len(L)):
            primeira = next((txt(v) for v in L[rr] if txt(v)), None)
            if primeira is None:
                vazias += 1
                if vazias >= 2: break      # fim da tabela
                continue
            if primeira.startswith('*') or norm(primeira).startswith(('nota', 'obs')):
                break                       # notas/anexos apos a tabela nao sao projetos
            vazias = 0
            nome = txt(celula(L, rr, c))
            if not nome: continue
            if norm(nome).startswith('nota'): break
            a = num(celula(L, rr, c - 1))
            pj = {'linha': rr + 1, 'ano': str(int(a)) if a else txt(celula(L, rr, c - 1)),
                  'projeto': nome, 'valor': num(celula(L, rr, c + 1)),
                  'fonte': txt(celula(L, rr, c + 2)) or '—',
                  'parceiro': txt(celula(L, rr, c + 3)) or '—'}
            if pj['valor'] is None and txt(celula(L, rr, c + 1)): pj['valorTexto'] = txt(celula(L, rr, c + 1))
            if extras.get('estados') is not None: pj['estados'] = txt(celula(L, rr, extras['estados'])) or '—'
            if extras.get('entregas') is not None: pj['entregas'] = txt(celula(L, rr, extras['entregas']))
            projetos.append(pj)
    calculado = total is None
    if calculado: total = round(sum(p['valor'] or 0 for p in projetos), 2)
    if acoes is None: acoes = len(projetos)
    return {'total': total, 'acoes': int(acoes), 'projetos': projetos, 'totalCalculado': calculado}

AZUL_NACIONAL = 'FFBDD7EE'

def linhas_azuis(caminho, nomes_abas):
    """Linhas (1-based) com preenchimento azul em cada aba: projetos que tambem constam
    da planilha de Projetos Nacionais."""
    out = {}
    try:
        wb = openpyxl.load_workbook(caminho, read_only=True)
    except Exception:
        return out
    for nome in nomes_abas:
        if nome not in wb.sheetnames: continue
        rows = set()
        for row in wb[nome].iter_rows(min_row=1, max_row=200, max_col=3):
            for ce in row:
                try:
                    if ce.fill is not None and ce.fill.fgColor is not None and ce.fill.fgColor.rgb == AZUL_NACIONAL:
                        rows.add(ce.row); break
                except AttributeError:
                    pass
        if rows: out[nome] = rows
    wb.close()
    return out

def extrai_secretarias(abas):
    d = {}
    for s in SEC_PADRAO:
        r = extrai_acoes(abas, s)
        if r is not None: d[s.lower()] = r
    unidades = []
    for nome in abas:
        if nome in IGNORAR_ABAS or nome in SEC_PADRAO: continue
        if norm(nome).startswith('chamadas'): continue
        r = extrai_acoes(abas, nome)
        if r is not None:
            r['sigla'] = nome
            unidades.append(r)
    d['unidadesVinculadas'] = unidades
    return d

# ---------------- totais Brasil ----------------
def extrai_brasil():
    caminho = os.path.join(BASE, 'BRASIL', 'Total BR.xlsx')
    if not os.path.exists(caminho): return {}, {}
    # O arquivo pode ter mais de uma aba (ex.: "Brasil_MCTI" com o fechamento antigo e
    # "ate outubro  Brasil_MCTI" com o atual). Usa-se a ultima aba que traga dados por UF,
    # que por convencao do arquivo e a mais recente.
    abas_br = ler_abas(caminho)
    def _tem_uf(linhas):
        return sum(1 for ln in linhas
                   if len(ln) > 1 and txt(ln[1]) and len(txt(ln[1])) == 2
                   and txt(ln[1]).upper() in UF_NOME) >= 20
    candidatas = [(nome, linhas) for nome, linhas in abas_br.items()
                  if _tem_uf(linhas) and 'por ano' not in norm(nome).replace('_', ' ')]
    if not candidatas:
        candidatas = list(abas_br.items())
    nome_aba, L = candidatas[-1]
    if len(abas_br) > 1:
        print('Total BR.xlsx: usando a aba "%s" (de %d abas)' % (nome_aba, len(abas_br)))
    por_uf, por_regiao, regiao_atual = {}, {}, None
    for linha in L:
        reg, uf, est, tot = (list(linha) + [None] * 4)[:4]
        if txt(reg) and norm(reg) != 'regiao' and not (txt(uf) and len(txt(uf)) == 2):
            t = next((num(x) for x in (tot, est, uf) if num(x) is not None), None)
            if t is not None:
                por_regiao[txt(reg)] = t; continue
        if txt(reg): regiao_atual = txt(reg)
        u = txt(uf)
        if u and len(u) == 2 and num(tot) is not None:
            por_uf[u.upper()] = {'total': num(tot), 'regiao': regiao_atual, 'nome': txt(est)}
    total_br = por_regiao.pop('BRASIL', None)
    return por_uf, {'porRegiao': por_regiao, 'totalBrasil': total_br}

# ---------------- projetos nacionais ----------------
def extrai_nacionais():
    """Projetos que nao podem ser regionalizados por UF (planilha PROJETOS_NACIONAIS_*)."""
    achados = sorted(glob.glob(os.path.join(BASE, 'PROJETOS_NACIONAIS*.xlsx')) +
                     glob.glob(os.path.join(BASE, 'BRASIL', 'PROJETOS_NACIONAIS*.xlsx')))
    if not achados:
        print('AVISO: planilha de Projetos Nacionais nao encontrada')
        return {'total': 0, 'unidades': [], 'totalAno': [0] * 4, 'anos': ANOS}
    abas = ler_abas(achados[-1])
    unidades = []
    for nome in abas:
        if nome in IGNORAR_ABAS and nome != 'RNP': continue
        r = extrai_acoes(abas, nome)
        if r is None or not r.get('projetos'): continue
        r['sigla'] = nome
        r['grupo'] = 'Secretarias' if nome in SEC_PADRAO else 'Unidades Vinculadas'
        if nome == 'RNP':
            # entregas da RNP: so informativas, fora do total Brasil (como nas abas dos estados)
            r['grupo'] = 'RNP'; r['informativo'] = True
        r['porAno'] = por_ano_projetos(r['projetos'])
        unidades.append(r)
    somadas = [u for u in unidades if not u.get('informativo')]
    total = round(sum(u['total'] or 0 for u in somadas), 2)
    total_ano = [round(sum(u['porAno'][k] for u in somadas), 2) for k in range(4)]
    return {'arquivo': os.path.basename(achados[-1]), 'total': total, 'totalAno': total_ano,
            'anos': ANOS, 'unidades': unidades}

# ---------------- main ----------------
def js_dump(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(',', ':'))

def main():
    if not os.path.isdir(BASE):
        sys.exit('ERRO: pasta de planilhas nao encontrada:\n  ' + BASE)
    print('Planilhas: ' + BASE)
    print('Saida    : ' + SAIDA + '\n')
    os.makedirs(SAIDA, exist_ok=True)
    por_uf_br, brasil = extrai_brasil()

    arquivos = {}
    for caminho in glob.glob(os.path.join(BASE, '*', '*.xlsx')):
        nome = os.path.basename(caminho)
        m = re.match(r'([A-Z]{2})[_ ]', nome)
        if m and m.group(1) in UF_NOME:
            arquivos[m.group(1)] = caminho

    faltando = sorted(set(UF_NOME) - set(arquivos))
    if faltando: print('AVISO: sem planilha para: ' + ', '.join(faltando))

    resumo = {}
    sobreposicoes = []   # projetos estaduais que tambem constam dos Projetos Nacionais
    pendencias = []      # UFs em que a planilha estadual esta defasada frente ao Total BR
    for uf in sorted(arquivos):
        abas = ler_abas(arquivos[uf])
        dados = {
            'uf': uf, 'nome': UF_NOME[uf],
            'consolidado': extrai_consolidado(abas),
            'cnpq': extrai_cnpq(abas),
            'finep': extrai_finep(abas),
            'embrapii': extrai_embrapii(abas),
            'rnp': extrai_rnp(abas),
            'secretarias': extrai_secretarias(abas),
        }
        c = dados['consolidado']
        total_br = (por_uf_br.get(uf) or {}).get('total')     # Total BR.xlsx (consolidado oficial)
        # Unidades vinculadas ficam fora do painel (dez/2026): saem dos itens, dos totais da UF,
        # do total por ano e da comparacao com o Total BR; as abas delas nao sao exibidas.
        uv = [i for i in c.get('itens', []) if i.get('grupo') == 'Unidades Vinculadas']
        if uv:
            sub = round(sum(i['value'] or 0 for i in uv), 2)
            c['itens'] = [i for i in c['itens'] if i.get('grupo') != 'Unidades Vinculadas']
            com_uv = c.get('totalItens')
            if com_uv is not None: c['totalItens'] = round(com_uv - sub, 2)
            # So desconta das totais da planilha/Total BR quando eles ainda incluem as unidades
            # vinculadas (as planilhas atualizadas em dez/2026 ja as deixam fora do total).
            inclui = lambda t: t is not None and com_uv is not None and abs(t - com_uv) < abs(t - (com_uv - sub))
            if inclui(c.get('totalFonte')): c['totalFonte'] = round(c['totalFonte'] - sub, 2)
            if inclui(total_br): total_br = round(total_br - sub, 2)
            if c.get('totalAno'):
                c['totalAno'] = [round(c['totalAno'][k] - sum((i.get('porAno') or [0] * 4)[k] for i in uv), 2) for k in range(4)]
        dados['secretarias']['unidadesVinculadas'] = []
        itens = c.get('totalItens') or 0
        # A planilha de cada UF e a fonte da verdade. Itens que tem valor nas abas mas nao
        # aparecem no "Consolidado Geral" da planilha entram na composicao (ex.: SETEC do AC,
        # cuja celula de total esta com #REF!). So entram se nem o rotulo nem o valor ja constarem.
        rotulos = {norm(i['label']) for i in c.get('itens', [])}
        valores = [i['value'] for i in c.get('itens', [])]
        cand = []
        for sec in SEC_PADRAO:
            bloco = dados['secretarias'].get(sec.lower())
            if bloco and bloco.get('total'):
                cand.append({'label': sec, 'value': bloco['total'], 'grupo': 'Secretarias', 'origemAba': True,
                             'porAno': por_ano_projetos(bloco.get('projetos'))})
        for u in dados['secretarias'].get('unidadesVinculadas', []):
            if u.get('total'):
                cand.append({'label': u['sigla'], 'value': u['total'], 'grupo': 'Unidades Vinculadas', 'origemAba': True,
                             'porAno': por_ano_projetos(u.get('projetos'))})
        novos = [x for x in cand
                 if norm(x['label']) not in rotulos and not any(abs(x['value'] - v) <= 1 for v in valores)]
        if novos:
            c['itens'].extend(novos)
            itens = round(itens + sum(x['value'] for x in novos), 2)
            c['totalItens'] = itens
            print('   COMPLETADO %s: %s vinha(m) das abas e faltava(m) no consolidado da planilha'
                  % (uf, ', '.join(x['label'] for x in novos)))

        # Total por ano = soma dos itens por ano (inclusive os recuperados das abas).
        if any(i.get('porAno') for i in c.get('itens', [])):
            c['totalAno'] = [round(sum((i.get('porAno') or [0] * 4)[k] for i in c['itens']), 2) for k in range(4)]

        # Projetos marcados em azul: tambem constam da planilha de Projetos Nacionais.
        sec = dados['secretarias']
        blocos = [(s_, sec.get(s_.lower())) for s_ in SEC_PADRAO] + \
                 [(u['sigla'], u) for u in sec.get('unidadesVinculadas', [])]
        azuis = linhas_azuis(arquivos[uf], [b[0] for b in blocos if b[1]])
        for nome_aba, bloco in blocos:
            if not bloco or nome_aba not in azuis: continue
            for pj in bloco.get('projetos', []):
                if pj.get('linha') in azuis[nome_aba]:
                    pj['tambemNacional'] = True
                    sobreposicoes.append({'uf': uf, 'aba': nome_aba, 'ano': pj['ano'],
                                          'projeto': pj['projeto'], 'valor': pj['valor']})

        # Total do painel = soma dos itens da planilha da UF (inclusive os recuperados das abas).
        total = itens
        ajuste = round(itens - c['totalFonte'], 2) if c.get('totalFonte') and abs(itens - c['totalFonte']) > 1 else 0
        if ajuste:
            print('   CORRIGIDO %s: "Total" da planilha %.2f -> soma dos itens %.2f (%+.2f)' % (
                uf, c['totalFonte'], itens, ajuste))
        if total_br and abs(total_br - total) > 1:
            pendencias.append((uf, total, total_br, round(total_br - total, 2)))

        resumo[uf] = {'nome': UF_NOME[uf], 'regiao': (por_uf_br.get(uf) or {}).get('regiao'),
                      'total': total, 'totalAno': c.get('totalAno'),
                      'totalPlanilha': c.get('totalFonte'), 'totalItens': itens,
                      'totalBR': total_br, 'ajuste': ajuste,
                      'difBR': round((total_br - total), 2) if total_br and abs(total_br - total) > 1 else 0,
                      'itens': c.get('itens', [])}
        dados['consolidado']['totalPainel'] = total
        dados['consolidado']['totalBR'] = total_br
        dados['consolidado']['ajuste'] = ajuste
        with open(os.path.join(SAIDA, uf + '.js'), 'w', encoding='utf-8') as f:
            f.write('// Gerado por gerar_dados.py em %s - nao editar a mao\n' % datetime.date.today().isoformat())
            f.write('window.DADOS = window.DADOS || {};\nwindow.DADOS["%s"] = %s;\n' % (uf, js_dump(dados)))
        print('%s  total=%s  itens=%d  chamadas=%d  demandas_finep=%d  unid=%d' % (
            uf, ('%.2f' % total) if total else '-', len(c.get('itens', [])),
            len(dados['cnpq'].get('chamadasDetalhadas', [])),
            len(dados['finep'].get('porDemanda', [])),
            len(dados['secretarias'].get('unidadesVinculadas', []))))

    # Totais nacionais e regionais recalculados com os totais corrigidos das UFs.
    # Os valores originais de "Total BR.xlsx" ficam guardados para conferencia.
    brasil['porRegiaoPlanilha'] = dict(brasil.get('porRegiao') or {})
    brasil['totalBrasilPlanilha'] = brasil.get('totalBrasil')
    regioes = {}
    for uf, v in resumo.items():
        reg = v.get('regiao')
        if reg and v.get('total'): regioes[reg] = round(regioes.get(reg, 0) + v['total'], 2)
    ordem = list((brasil.get('porRegiao') or {}).keys())
    brasil['porRegiao'] = {r: regioes[r] for r in ordem if r in regioes} or regioes
    brasil['totalBrasil'] = round(sum(v['total'] for v in resumo.values() if v.get('total')), 2)
    brasil['ajustes'] = [
        {'uf': uf, 'totalPlanilha': v['totalPlanilha'], 'totalBR': v['totalBR'],
         'totalPainel': v['total'], 'diferenca': v['ajuste']}
        for uf, v in sorted(resumo.items()) if v.get('ajuste')]
    brasil['pendencias'] = [
        {'uf': uf, 'totalUF': a, 'totalBR': b, 'diferenca': d} for uf, a, b, d in pendencias]

    # Por ano, no Brasil: soma das UFs por grupo (CNPq, Finep, ...).
    por_grupo = {}
    for v in resumo.values():
        for i in v.get('itens', []):
            pa = i.get('porAno')
            if not pa: continue
            g = por_grupo.setdefault(i['grupo'], [0.0] * 4)
            for k in range(4): g[k] += pa[k]
    brasil['anos'] = ANOS
    brasil['porAnoGrupo'] = {g: [round(x, 2) for x in v] for g, v in por_grupo.items()}
    brasil['totalAno'] = [round(sum(v[k] for v in por_grupo.values()), 2) for k in range(4)]

    nacionais = extrai_nacionais()
    nacionais['sobreposicoes'] = sobreposicoes
    # liga cada projeto estadual marcado em azul ao projeto nacional correspondente
    # (mesmo ano e valor; havendo mais de um candidato, o de mesmo titulo)
    pn_proj = [pj for u in nacionais.get('unidades', []) for pj in u.get('projetos', [])]
    for x in sobreposicoes:
        cands = [pj for pj in pn_proj if pj['ano'] == x['ano'] and pj.get('valor') is not None
                 and x['valor'] is not None and abs(pj['valor'] - x['valor']) < 0.01]
        if len(cands) > 1:
            cands = [pj for pj in cands if norm(pj['projeto']) == norm(x['projeto'])] or cands[:1]
        for pj in cands[:1]:
            pj.setdefault('tambemEmUF', []).append(x['uf'])
        if not cands: print('AVISO: projeto marcado em azul sem correspondente nacional: %s %s %s' % (x['uf'], x['ano'], x['projeto'][:60]))
    nacionais['sobreposicaoTotal'] = round(sum(x['valor'] or 0 for x in sobreposicoes), 2)
    brasil['totalEstados'] = brasil['totalBrasil']
    brasil['totalNacionais'] = nacionais.get('total') or 0
    brasil['totalComNacionais'] = round(brasil['totalEstados'] + brasil['totalNacionais'], 2)

    with open(os.path.join(SAIDA, 'index.js'), 'w', encoding='utf-8') as f:
        f.write('// Gerado por gerar_dados.py em %s - nao editar a mao\n' % datetime.date.today().isoformat())
        f.write('const RESUMO = %s;\n' % js_dump(resumo))
        f.write('const BRASIL = %s;\n' % js_dump(brasil))
        f.write('const NACIONAIS = %s;\n' % js_dump(nacionais))
    if nacionais.get('total'):
        print('Projetos nacionais: R$ %.2f (%d unidade(s)); sobreposicao com UFs: R$ %.2f em %d projeto(s)' % (
            nacionais['total'], len(nacionais['unidades']), nacionais['sobreposicaoTotal'], len(sobreposicoes)))
    soma = brasil['totalBrasil']
    print('\n%d UFs geradas em dados/' % len(resumo))
    print('Total BRASIL (painel):   R$ %.2f' % soma)
    if brasil.get('totalBrasilPlanilha'):
        dif = brasil['totalComNacionais'] - brasil['totalBrasilPlanilha']
        print('Total BRASIL com projetos nacionais (painel): R$ %.2f' % brasil['totalComNacionais'])
        print('Total BRASIL (Total BR.xlsx): R$ %.2f | diferenca: R$ %+.2f' % (brasil['totalBrasilPlanilha'], dif))
    if pendencias:
        print('\nDivergencias com Total BR.xlsx (o painel usa a planilha da UF):')
        for uf, a, b, d in pendencias:
            print('   %s: planilha da UF %.2f | Total BR %.2f | Total BR esta %+.2f' % (uf, a, b, d))

if __name__ == '__main__':
    main()
