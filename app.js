// Painel de Investimentos MCTI por Estado — lógica do mapa, abas e gráficos.
// Dados: dados/index.js (RESUMO + BRASIL) e dados/<UF>.js (detalhe, carregado sob demanda).

const fmtBRL = v => (v === null || v === undefined || v === '') ? '—' : Number(v).toLocaleString('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:2});
const fmtNum = v => (v === null || v === undefined || v === '') ? '—' : Number(v).toLocaleString('pt-BR');
const fmtMi  = v => (v === null || v === undefined) ? '—' : (Math.abs(v) >= 1e9
  ? 'R$ ' + (Number(v)/1e9).toLocaleString('pt-BR',{maximumFractionDigits:2}) + ' bi'
  : 'R$ ' + (Number(v)/1e6).toLocaleString('pt-BR',{maximumFractionDigits:1}) + ' mi');
const esc = s => (s===null||s===undefined) ? '' : String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const cel = v => (v === null || v === undefined || v === '') ? '—' : (typeof v === 'string' ? esc(v) : fmtBRL(v));

// ---------- cores por instituição ----------
const CORES = {
  'CNPq':'#1c6ea4',                 // azul
  'Finep':'#1b998b',                // verde
  'Embrapii':'#f0a202',             // laranja
  'RNP':'#7c3aed',                  // roxo
  'Secretarias':'#64748b',          // cinza-ardósia
  'Unidades Vinculadas':'#b45309',  // âmbar escuro
  'Projetos nacionais':'#15803d',   // verde
  'Não detalhado':'#cbd5e1',
  'Outros':'#94a3b8'
};
const COR_ANTERIOR = '#cbd5e1';     // séries de 2019–2022 nos comparativos
const corDe = g => CORES[g] || CORES['Outros'];
// tons de uma mesma cor, para séries internas de uma instituição
function tons(base, n){
  const out = [];
  for (let i=0;i<n;i++){
    const f = 1 - (i/(Math.max(n,2)));           // 1 → 0
    out.push(mistura(base, '#ffffff', 0.55*(1-f)));
  }
  return out;
}
function mistura(hex1, hex2, t){
  const p = h => [1,3,5].map(i=>parseInt(h.substr(i,2),16));
  const [r1,g1,b1] = p(hex1), [r2,g2,b2] = p(hex2);
  const m = (a,b)=>Math.round(a+(b-a)*t).toString(16).padStart(2,'0');
  return '#' + m(r1,r2) + m(g1,g2) + m(b1,b2);
}

let UF = null;            // objeto do estado selecionado
let ufAtual = null;       // sigla
const charts = [];        // instâncias Chart.js da tela atual
const chartsPorId = {};   // id do canvas -> instância (para trocar o tipo de gráfico)
const specsPorId = {};    // id do canvas -> dados do gráfico (labels, séries, cores)

function destroyCharts(){
  while(charts.length){ try{ charts.pop().destroy(); }catch(e){} }
  Object.keys(chartsPorId).forEach(k=>delete chartsPorId[k]);
  Object.keys(specsPorId).forEach(k=>delete specsPorId[k]);
  Object.keys(valoresPorId).forEach(k=>delete valoresPorId[k]);
}
function novoChart(id, cfg){
  const el = document.getElementById(id);
  if (!el) return;
  if (typeof Chart === 'undefined'){            // sem internet: Chart.js vem de CDN
    const box = el.closest('.chart-box');
    if (box) box.innerHTML = '<p class="muted-note">Gráfico indisponível offline (a biblioteca Chart.js é carregada da internet).</p>';
    return;
  }
  if (chartsPorId[id]){ try{ chartsPorId[id].destroy(); }catch(e){} delete chartsPorId[id]; }
  registrarPluginValores();
  try {
    const inst = new Chart(el, cfg);
    inst.$mostrarValores = !!valoresPorId[id];
    charts.push(inst); chartsPorId[id] = inst;
    checkboxValores(id, el);
  } catch(e){ console.error('grafico ' + id, e); }
}

// ---------- seletor de tipo de gráfico ----------
const TIPOS_GRAFICO = [
  {k:'pizza',  n:'Pizza'},
  {k:'coluna', n:'Coluna'},
  {k:'barra',  n:'Barra'}
];
function seletorTipos(canvasId, padrao){
  return `<div class="subnav tipos" data-alvo="${canvasId}">` + TIPOS_GRAFICO.map(t=>
    `<button data-tipo="${t.k}" class="${t.k===padrao?'active':''}">${t.n}</button>`).join('') + '</div>';
}
// spec: { labels, cores, series:[{label, dados, cor}], serieUnica }
function cfgGrafico(tipo, spec){
  const labels = spec.labels;
  const cores = spec.cores || [];
  const series = spec.series;
  const unica = series[spec.serieUnica !== undefined ? spec.serieUnica : series.length-1];
  const totalUnica = (unica.dados||[]).reduce((a,v)=>a+(v||0),0);
  const pct = v => totalUnica ? ' (' + ((v/totalUnica)*100).toFixed(1) + '%)' : '';

  if (tipo === 'pizza'){
    return { type:'pie',
      data:{ labels, datasets:[{ data:unica.dados, backgroundColor:cores.length?cores:unica.cor }] },
      options:{ maintainAspectRatio:false, plugins:{ legend:{ position:'bottom', labels:{boxWidth:12, font:{size:11}} },
        tooltip:{ callbacks:{ label:ctx=>` ${ctx.label}: ${fmtBRL(ctx.parsed)}${pct(ctx.parsed)}` } } } } };
  }
  const horizontal = tipo === 'barra';
  return { type:'bar',
    data:{ labels, datasets: series.map(s=>({ label:s.label, data:s.dados, backgroundColor:s.cor || cores })) },
    options:{ indexAxis: horizontal ? 'y' : 'x', maintainAspectRatio:false,
      plugins:{ legend:{ display: series.length > 1 },
        tooltip:{ callbacks:{ label: ctx=>` ${ctx.dataset.label?ctx.dataset.label+': ':''}${fmtBRL(ctx.parsed[horizontal?'x':'y'])}` } } },
      scales: horizontal ? { x:eixoMi } : { y:eixoMi } } };
}
function desenharGrafico(canvasId, tipo){
  const spec = specsPorId[canvasId];
  if (!spec) return;
  novoChart(canvasId, cfgGrafico(tipo, spec));
}
function registrarGrafico(canvasId, spec, padrao){
  specsPorId[canvasId] = spec;
  desenharGrafico(canvasId, padrao);
}
function ativarSeletoresTipo(raiz){
  (raiz || document).querySelectorAll('.subnav.tipos').forEach(nav=>{
    if (nav.dataset.ligado) return;
    nav.dataset.ligado = '1';
    nav.querySelectorAll('button').forEach(btn=>{
      btn.addEventListener('click', ()=>{
        if (btn.disabled) return;
        nav.querySelectorAll('button').forEach(b=>b.classList.remove('active'));
        btn.classList.add('active');
        desenharGrafico(nav.dataset.alvo, btn.dataset.tipo);
      });
    });
  });
}

// ---------- exibição dos valores sobre os gráficos ----------
const valoresPorId = {};   // id do canvas -> mostrar valores (marcação do checkbox)
const fmtCompacto = v => {
  const n = Math.abs(Number(v));
  if (!n) return '0';
  if (n >= 1e9) return 'R$ ' + (v/1e9).toLocaleString('pt-BR',{maximumFractionDigits:2}) + ' bi';
  if (n >= 1e6) return 'R$ ' + (v/1e6).toLocaleString('pt-BR',{maximumFractionDigits:1}) + ' mi';
  if (n >= 1e3) return 'R$ ' + (v/1e3).toLocaleString('pt-BR',{maximumFractionDigits:0}) + ' mil';
  return Number(v).toLocaleString('pt-BR',{maximumFractionDigits:0});
};
const pluginValores = {
  id: 'valoresNoGrafico',
  afterDatasetsDraw(chart){
    if (!chart.$mostrarValores) return;
    const ctx = chart.ctx;
    ctx.save();
    ctx.font = '600 11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const tipo = chart.config.type;
    const sc = chart.options.scales || {};
    const empilhado = tipo === 'bar' && !!((sc.x && sc.x.stacked) || (sc.y && sc.y.stacked));
    const visiveis = chart.data.datasets.filter((d, di)=>!chart.getDatasetMeta(di).hidden).length;
    chart.data.datasets.forEach((ds, di)=>{
      const meta = chart.getDatasetMeta(di);
      if (meta.hidden) return;
      const total = (ds.data||[]).reduce((a,v)=>a+(Number(v)||0),0);
      meta.data.forEach((el, i)=>{
        const v = Number(ds.data[i]);
        if (!v) return;
        const texto = fmtCompacto(v);
        if (tipo === 'pie' || tipo === 'doughnut'){
          const ang = Math.abs((el.endAngle||0) - (el.startAngle||0));
          if (ang < 0.30) return;                       // fatia pequena demais para o rótulo caber sem sobrepor
          const p = el.tooltipPosition();
          const rotulo = total ? texto + ' · ' + ((v/total)*100).toFixed(1) + '%' : texto;
          ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.strokeText(rotulo, p.x, p.y);
          ctx.fillStyle = '#fff'; ctx.fillText(rotulo, p.x, p.y);
        } else if (empilhado){
          // barras empilhadas: rótulo no centro do segmento, só se couber
          const horizontal = chart.options.indexAxis === 'y';
          const tam = horizontal ? Math.abs(el.x - el.base) : Math.abs(el.base - el.y);
          if (tam < 16 || (visiveis === 1 && !horizontal)) return;   // série única: só o total no topo
          const x = horizontal ? (el.x + el.base) / 2 : el.x;
          const y = horizontal ? el.y : (el.y + el.base) / 2;
          ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.strokeText(texto, x, y);
          ctx.fillStyle = '#fff'; ctx.fillText(texto, x, y);
        } else {
          const horizontal = chart.options.indexAxis === 'y';
          const x = horizontal ? el.x + 4 : el.x;
          const y = horizontal ? el.y : el.y - 9;
          ctx.textAlign = horizontal ? 'left' : 'center';
          ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.strokeText(texto, x, y);
          ctx.fillStyle = '#334155'; ctx.fillText(texto, x, y);
          ctx.textAlign = 'center';
        }
      });
    });
    if (empilhado && chart.options.indexAxis !== 'y'){
      // total de cada coluna, acima da pilha
      const n = (chart.data.labels||[]).length;
      for (let i=0;i<n;i++){
        let soma = 0, topo = Infinity, x = null;
        chart.data.datasets.forEach((ds, di)=>{
          const meta = chart.getDatasetMeta(di);
          if (meta.hidden || !meta.data[i]) return;
          soma += Number(ds.data[i]) || 0;
          topo = Math.min(topo, meta.data[i].y); x = meta.data[i].x;
        });
        if (!soma || x === null) continue;
        ctx.font = '700 12px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.strokeText(fmtCompacto(soma), x, topo - 10);
        ctx.fillStyle = '#0b3d63'; ctx.fillText(fmtCompacto(soma), x, topo - 10);
      }
    }
    ctx.restore();
  }
};
function registrarPluginValores(){
  if (typeof Chart === 'undefined' || registrarPluginValores.ok) return;
  Chart.register(pluginValores);
  registrarPluginValores.ok = true;
}
function checkboxValores(id, canvas){
  const box = canvas.closest('.chart-box');
  if (!box || !box.parentNode) return;
  const anterior = box.previousElementSibling;
  if (anterior && anterior.classList.contains('valores-toggle')) return;   // já existe
  const wrap = document.createElement('label');
  wrap.className = 'valores-toggle';
  wrap.innerHTML = '<input type="checkbox"' + (valoresPorId[id] ? ' checked' : '') + '> Valores';
  wrap.querySelector('input').addEventListener('change', e=>{
    valoresPorId[id] = e.target.checked;
    const inst = chartsPorId[id];
    if (inst){ inst.$mostrarValores = e.target.checked; inst.update('none'); }
  });
  box.parentNode.insertBefore(wrap, box);
}

const eixoMi = { ticks:{ callback:v=>(v/1e6).toLocaleString('pt-BR')+'M' } };

// ---------- mapa ----------
function computeBounds(gd){
  let lonMin=Infinity, lonMax=-Infinity, latMin=Infinity, latMax=-Infinity;
  function scan(ring){ ring.forEach(([lon,lat])=>{ if(lon<lonMin)lonMin=lon; if(lon>lonMax)lonMax=lon; if(lat<latMin)latMin=lat; if(lat>latMax)latMax=lat; }); }
  gd.features.forEach(f=>{
    const g=f.geometry;
    if(g.type==='Polygon') g.coordinates.forEach(scan);
    else if(g.type==='MultiPolygon') g.coordinates.forEach(poly=>poly.forEach(scan));
  });
  return {lonMin,lonMax,latMin,latMax};
}

const ESCALA = ['#d7efe9','#a5ddd2','#6ec9b7','#3aae99','#1b998b','#0f766e','#0b3d63'];
function corDoTotal(total, esc){
  if (!total) return '#cbd5e1';
  const t = (Math.log10(total) - esc.min) / (esc.max - esc.min || 1);
  const i = Math.min(ESCALA.length-1, Math.max(0, Math.round(t * (ESCALA.length-1))));
  return ESCALA[i];
}

function buildMap(){
  const svg = document.getElementById('brazil-map');
  const W = 520, H = 560, PAD = 12;
  const b = computeBounds(geoData);
  const scale = Math.min((W-PAD*2)/(b.lonMax-b.lonMin), (H-PAD*2)/(b.latMax-b.latMin));
  const drawW = (b.lonMax-b.lonMin)*scale, drawH = (b.latMax-b.latMin)*scale;
  const offX = (W-drawW)/2, offY = (H-drawH)/2;

  function project([lon,lat]){
    return [(offX + (lon-b.lonMin)*scale).toFixed(1), (offY + (b.latMax-lat)*scale).toFixed(1)];
  }
  function ringPath(ring){
    return ring.map(([lon,lat],i)=>{ const [x,y]=project([lon,lat]); return (i===0?'M':'L')+x+','+y; }).join(' ')+' Z';
  }
  function featurePath(f){
    const g = f.geometry; let rings = [];
    if (g.type==='Polygon') rings = g.coordinates;
    else if (g.type==='MultiPolygon') g.coordinates.forEach(poly=>poly.forEach(r=>rings.push(r)));
    return rings.map(ringPath).join(' ');
  }

  const tooltip = document.getElementById('tooltip');
  const ns = 'http://www.w3.org/2000/svg';
  const totais = Object.values(RESUMO).map(r=>r.total||0).filter(Boolean);
  const escLog = { min: Math.log10(Math.min(...totais)), max: Math.log10(Math.max(...totais)) };

  geoData.features.forEach(f=>{
    const uf = String(f.id).replace('BR-','');
    const info = RESUMO[uf];
    const path = document.createElementNS(ns,'path');
    path.setAttribute('d', featurePath(f));
    path.setAttribute('class', 'state ' + (info ? 'has-data' : 'no-data'));
    if (info) path.setAttribute('fill', corDoTotal(info.total, escLog));
    path.setAttribute('data-uf', uf);

    path.addEventListener('mousemove', (e)=>{
      tooltip.style.opacity = 1;
      tooltip.style.left = (e.clientX+12)+'px';
      tooltip.style.top = (e.clientY+12)+'px';
      tooltip.textContent = info ? `${info.nome} — ${fmtBRL(info.total)}` : f.properties.name + ' — sem dados';
    });
    path.addEventListener('mouseleave', ()=>{ tooltip.style.opacity = 0; });
    path.addEventListener('click', ()=>{
      if (info) abrirUF(uf);
      else openModal('Ainda não há planilha carregada para ' + f.properties.name + '.');
    });
    svg.appendChild(path);
  });
}

// ---------- navegação entre telas ----------
function mostrarTela(id){
  ['map-view','brasil-view','dashboard-view','metodologia-view'].forEach(t=>{
    document.getElementById(t).style.display = (t === id) ? 'block' : 'none';
  });
  window.scrollTo({top:0, behavior:'smooth'});
}

function showMap(){
  destroyCharts();
  mostrarTela('map-view');
  if (history.replaceState) history.replaceState(null,'','#');
}

function showBrasil(aba){
  destroyCharts();
  mostrarTela('brasil-view');
  ativarAbaBR(aba || 'geral');
}

const ROT_ANOS = ['2023','2024','2025','2026 (parcial)'];
const NOTA_2026 = '2026 é parcial: Finep até 20/11/2026; CNPq e Embrapii até outubro/2026; Secretarias até setembro/2026; unidades vinculadas com dados de 2023 a 2025.';
const eixoBi = v=>(Math.abs(v)>=1e9 ? (v/1e9).toLocaleString('pt-BR')+' bi' : (v/1e6).toLocaleString('pt-BR')+' mi');
function colunasEmpilhadas(id, grupos, porGrupo){
  novoChart(id, {
    type:'bar',
    data:{ labels:ROT_ANOS, datasets:grupos.map(g=>({ label:g, data:porGrupo[g], backgroundColor:corDe(g) })) },
    options:{ layout:{ padding:{ top:18 } }, plugins:{ tooltip:{ callbacks:{ label:ctx=>`${ctx.dataset.label}: ${fmtBRL(ctx.parsed.y)}` } } },
      scales:{ x:{stacked:true}, y:{stacked:true, grace:'5%', ticks:{ callback:eixoBi } } } }
  });
}
const somaArr = a => (a||[]).reduce((s,v)=>s+(v||0),0);

function ativarAbaBR(nome){
  destroyCharts();
  document.querySelectorAll('#br-tabs button').forEach(b=>b.classList.toggle('active', b.dataset.br===nome));
  document.querySelectorAll('.br-panel').forEach(p=>p.classList.toggle('active', p.id==='br-'+nome));
  try {
    if (nome === 'ano') renderBrasilAno();
    else if (nome === 'nac') renderNacionais();
    else renderBrasil();
  } catch(e){ console.error(e); }
  const h = {geral:'#BR', ano:'#BR-ANO', nac:'#NAC'}[nome] || '#BR';
  if (history.replaceState) history.replaceState(null,'',h);
}
function initTabsBR(){
  document.querySelectorAll('#br-tabs button').forEach(btn=>btn.addEventListener('click', ()=>ativarAbaBR(btn.dataset.br)));
}

function showMetodologia(){
  destroyCharts();
  mostrarTela('metodologia-view');
  if (history.replaceState) history.replaceState(null,'','#METODOLOGIA');
}

function openModal(text){
  document.getElementById('modal-text').textContent = text;
  document.getElementById('modal').classList.add('show');
}
function closeModal(){ document.getElementById('modal').classList.remove('show'); }

// ---------- consolidado nacional ----------
function renderBrasil(){
  const el = document.getElementById('brasil-resumo');
  if (!el) return;
  const ufs = Object.keys(RESUMO).map(u=>({uf:u, ...RESUMO[u]})).sort((a,b)=>(b.total||0)-(a.total||0));
  const soma = ufs.reduce((s,u)=>s+(u.total||0),0);
  const regioes = (BRASIL && BRASIL.porRegiao) || {};

  // soma nacional por instituição (a partir dos itens do consolidado de cada UF)
  const porGrupo = {};
  ufs.forEach(u=>(u.itens||[]).forEach(i=>{ porGrupo[i.grupo] = (porGrupo[i.grupo]||0) + i.value; }));
  const somaItens = Object.values(porGrupo).reduce((a,v)=>a+v,0);
  const resto = Math.round((((BRASIL&&BRASIL.totalBrasil)||soma) - somaItens) * 100) / 100;
  if (resto > 1) porGrupo['Não detalhado'] = resto;
  const gruposOrdenados = Object.keys(porGrupo).sort((a,b)=>porGrupo[b]-porGrupo[a]);

  const seletor = ufs.slice().sort((a,b)=>a.nome.localeCompare(b.nome,'pt-BR'))
    .map(u=>`<option value="${u.uf}">${esc(u.nome)}</option>`).join('');

  el.innerHTML = `
    <div class="kpi-row">
      <div class="kpi big"><div class="label">Total Rede MCTI no Brasil (2023–2026)</div><div class="value">${fmtBRL((BRASIL&&BRASIL.totalComNacionais)||(BRASIL&&BRASIL.totalBrasil)||soma)}</div><div class="sub">${ufs.length} UFs: ${fmtMi((BRASIL&&BRASIL.totalBrasil)||soma)} · projetos nacionais: ${fmtMi((BRASIL&&BRASIL.totalNacionais)||0)}</div></div>
      ${gruposOrdenados.map(g=>`<div class="kpi" style="border-left:4px solid ${corDe(g)}"><div class="label">${esc(g)}</div><div class="value">${fmtMi(porGrupo[g])}</div></div>`).join('')}
    </div>

    <div class="grid-2">
      <div class="card">
        <h3 class="section-h">Distribuição por instituição</h3>
        ${seletorTipos('chart-br-grupos','pizza')}
        <div class="chart-box grande"><canvas id="chart-br-grupos"></canvas></div>
      </div>
      <div class="card">
        <h3 class="section-h">Total por região</h3>
        <div class="chart-box"><canvas id="chart-br-regioes"></canvas></div>
        <table><tbody>${Object.entries(regioes).map(([r,v])=>`<tr><td>${esc(r)}</td><td class="num">${fmtBRL(v)}</td><td class="num">${soma?((v/soma)*100).toFixed(1):'—'}%</td></tr>`).join('')}
        ${(BRASIL&&BRASIL.totalNacionais)?`<tr style="cursor:pointer" onclick="ativarAbaBR('nac')"><td><span class="tag-cor" style="background:${corDe('Projetos nacionais')}"></span>Projetos nacionais (não regionalizáveis)</td><td class="num">${fmtBRL(BRASIL.totalNacionais)}</td><td class="num">—</td></tr>`:''}</tbody></table>
        <p class="muted-note">Percentuais calculados sobre a soma das UFs.</p>
      </div>
    </div>

    <div class="card">
      <h3 class="section-h">Ir direto para um estado</h3>
      <select id="uf-select" style="padding:8px 12px;border-radius:8px;border:1px solid var(--border);font-size:.9rem;min-width:240px;">
        <option value="">Selecione um estado…</option>${seletor}
      </select>
    </div>

    <div class="grid-2">
      <div class="card"><h3 class="section-h">Investimento por UF</h3><div class="chart-box" style="height:520px"><canvas id="chart-brasil-ufs"></canvas></div></div>
      <div class="card">
        <h3 class="section-h">Ranking</h3>
        <div class="table-scroll" style="max-height:520px">
          <table><thead><tr><th>#</th><th>UF</th><th>Região</th><th class="num">Total</th><th class="num">% do BR</th></tr></thead>
          <tbody>${ufs.map((u,i)=>`<tr style="cursor:pointer" onclick="abrirUF('${u.uf}')"><td>${i+1}</td><td>${esc(u.nome)}</td><td>${esc(u.regiao||'—')}</td><td class="num">${fmtBRL(u.total)}</td><td class="num">${soma?((u.total/soma)*100).toFixed(1):'—'}%</td></tr>`).join('')}</tbody></table>
        </div>
      </div>
    </div>`;

  document.getElementById('uf-select').addEventListener('change', e=>{ if (e.target.value) abrirUF(e.target.value); });

  registrarGrafico('chart-br-grupos', {
    labels: gruposOrdenados,
    cores: gruposOrdenados.map(corDe),
    series: [{ label:'2023–2026', dados: gruposOrdenados.map(g=>porGrupo[g]) }]
  }, 'pizza');
  ativarSeletoresTipo(document.getElementById('brasil-resumo'));
  novoChart('chart-br-regioes', {
    type:'bar',
    data:{ labels:Object.keys(regioes), datasets:[{ label:'Total', data:Object.values(regioes), backgroundColor:'#0b3d63' }] },
    options:{ plugins:{legend:{display:false}}, scales:{ y:{ ticks:{ callback:v=>(v/1e9).toLocaleString('pt-BR')+' bi' } } } }
  });
  novoChart('chart-brasil-ufs', {
    type:'bar',
    data:{ labels:ufs.map(u=>u.uf), datasets:[{ label:'Total', data:ufs.map(u=>u.total), backgroundColor:'#1b998b' }] },
    options:{ indexAxis:'y', maintainAspectRatio:false, plugins:{legend:{display:false}}, scales:{ x:{ ticks:{ callback:v=>(v/1e9).toLocaleString('pt-BR')+' bi' } } } }
  });
}

// ---------- consolidado nacional: por ano ----------
let anoBR = 3;   // índice do ano selecionado no ranking (padrão: 2026)
function renderBrasilAno(){
  const el = document.getElementById('br-ano');
  const pg = Object.assign({}, (BRASIL && BRASIL.porAnoGrupo) || {});
  const nac = (typeof NACIONAIS !== 'undefined' && NACIONAIS) ? NACIONAIS : null;
  if (nac && nac.total) pg['Projetos nacionais'] = nac.totalAno;
  const grupos = Object.keys(pg).sort((a,b)=>somaArr(pg[b])-somaArr(pg[a]));
  const tot = [0,1,2,3].map(k=>grupos.reduce((s,g)=>s+(pg[g][k]||0),0));
  const ufs = Object.keys(RESUMO).map(u=>({uf:u, ...RESUMO[u]}));
  const semAno = ufs.filter(u=>u.totalAno && Math.abs(somaArr(u.totalAno)-u.total)>1);

  el.innerHTML = `
    <div class="kpi-row">
      ${tot.map((v,k)=>kpi('Total em '+ROT_ANOS[k], fmtMi(v), k===3?'parcial':'')).join('')}
    </div>
    <div class="card">
      <h3 class="section-h">Investimento por ano e por instituição — Brasil</h3>
      <div class="ano-sel" id="inst-sel"><button data-g="" class="active">Todas</button>${grupos.map(g=>`<button data-g="${esc(g)}">${esc(g)}</button>`).join('')}</div>
      <div class="chart-box grande"><canvas id="chart-br-ano"></canvas></div>
      <div class="table-scroll"><table>
        <thead><tr><th>Instituição</th>${ROT_ANOS.map(a=>`<th class="num">${a}</th>`).join('')}<th class="num">Total</th></tr></thead>
        <tbody>${grupos.map(g=>`<tr data-g="${esc(g)}" style="cursor:pointer"><td><span class="tag-cor" style="background:${corDe(g)}"></span>${esc(g)}</td>${pg[g].map(v=>`<td class="num">${fmtBRL(v)}</td>`).join('')}<td class="num">${fmtBRL(somaArr(pg[g]))}</td></tr>`).join('')}
        <tr><td><strong>Total</strong></td>${tot.map(v=>`<td class="num"><strong>${fmtBRL(v)}</strong></td>`).join('')}<td class="num"><strong>${fmtBRL(somaArr(tot))}</strong></td></tr></tbody>
      </table></div>
      <p class="muted-note">${esc(NOTA_2026)} Projetos plurianuais entram com o valor inteiro no primeiro ano.</p>
      ${semAno.length?`<p class="muted-note">Diferença entre o total do período e a soma dos anos: ${semAno.map(u=>`${esc(u.nome)} (${fmtBRL(u.total-somaArr(u.totalAno))} sem ano na planilha de origem)`).join('; ')}.</p>`:''}
    </div>
    <div class="card">
      <h3 class="section-h">Investimento por UF no ano</h3>
      <div class="ano-sel" id="ano-sel">${ROT_ANOS.map((a,k)=>`<button data-k="${k}" class="${k===anoBR?'active':''}">${a}</button>`).join('')}<button data-k="-1" class="${anoBR===-1?'active':''}">2023–2026</button></div>
      <div class="grid-2">
        <div><div class="chart-box" style="height:520px"><canvas id="chart-br-ano-ufs"></canvas></div></div>
        <div><div class="table-scroll" style="max-height:560px" id="br-ano-ranking"></div></div>
      </div>
      <p class="muted-note">Não inclui os projetos nacionais, que não são regionalizáveis.</p>
    </div>`;

  // filtro por instituição: o gráfico mostra só a unidade escolhida (ou todas, empilhadas)
  function desenhaInst(g){
    colunasEmpilhadas('chart-br-ano', g ? [g] : grupos, pg);
    document.querySelectorAll('#inst-sel button').forEach(x=>x.classList.toggle('active', x.dataset.g===(g||'')));
    el.querySelectorAll('tr[data-g]').forEach(tr=>tr.classList.toggle('linha-sel', !!g && tr.dataset.g===g));
  }
  desenhaInst('');
  document.querySelectorAll('#inst-sel button').forEach(b=>b.addEventListener('click', ()=>desenhaInst(b.dataset.g)));
  el.querySelectorAll('tr[data-g]').forEach(tr=>tr.addEventListener('click', ()=>desenhaInst(tr.classList.contains('linha-sel') ? '' : tr.dataset.g)));
  function desenhaUFs(){
    const val = u => anoBR < 0 ? u.total : ((u.totalAno||[])[anoBR]||0);
    const lista = ufs.slice().sort((a,b)=>val(b)-val(a));
    const soma = lista.reduce((s,u)=>s+val(u),0);
    document.getElementById('br-ano-ranking').innerHTML = `<table><thead><tr><th>#</th><th>UF</th><th class="num">${anoBR<0?'2023–2026':ROT_ANOS[anoBR]}</th><th class="num">% do ano</th></tr></thead>
      <tbody>${lista.map((u,i)=>`<tr style="cursor:pointer" onclick="abrirUF('${u.uf}')"><td>${i+1}</td><td>${esc(u.nome)}</td><td class="num">${fmtBRL(val(u))}</td><td class="num">${soma?((val(u)/soma)*100).toFixed(1):'—'}%</td></tr>`).join('')}</tbody></table>`;
    novoChart('chart-br-ano-ufs', {
      type:'bar',
      data:{ labels:lista.map(u=>u.uf), datasets:[{ label: anoBR<0?'2023–2026':ROT_ANOS[anoBR], data:lista.map(val), backgroundColor:'#1b998b' }] },
      options:{ indexAxis:'y', maintainAspectRatio:false, plugins:{legend:{display:false}, tooltip:{callbacks:{label:ctx=>fmtBRL(ctx.parsed.x)}}}, scales:{ x:{ ticks:{ callback:eixoBi } } } }
    });
  }
  desenhaUFs();
  document.querySelectorAll('#ano-sel button').forEach(b=>b.addEventListener('click', ()=>{
    anoBR = Number(b.dataset.k);
    document.querySelectorAll('#ano-sel button').forEach(x=>x.classList.toggle('active', x===b));
    desenhaUFs();
  }));
}

// ---------- consolidado nacional: projetos nacionais ----------
function renderNacionais(){
  const el = document.getElementById('br-nac');
  const N = (typeof NACIONAIS !== 'undefined') ? NACIONAIS : null;
  if (!N || !N.total) return vazio(el, 'Não há projetos nacionais nos dados gerados.');
  const somadas = N.unidades.filter(u=>!u.informativo), info = N.unidades.filter(u=>u.informativo);
  const nAcoes = somadas.reduce((s,u)=>s+(u.projetos||[]).length,0);
  const sob = N.sobreposicoes || [];
  const pg = {}; somadas.forEach(u=>{ pg[u.sigla] = u.porAno; });
  const siglas = Object.keys(pg);

  el.innerHTML = `
    <div class="note">Projetos que não podem ser regionalizados por estado. Ficam fora do mapa e do ranking das UFs, mas entram no total Brasil.${info.length?` As entregas da ${esc(info.map(u=>u.sigla).join(', '))} com dois ou mais estados ou de abrangência nacional aparecem no fim desta página só como informação, fora do total.`:''}</div>
    <div class="kpi-row">
      <div class="kpi big" style="border-left:4px solid ${corDe('Projetos nacionais')}"><div class="label">Projetos nacionais (2023–2026)</div><div class="value">${fmtBRL(N.total)}</div><div class="sub">${nAcoes} ações · ${siglas.join(', ')}</div></div>
      ${N.totalAno.map((v,k)=>kpi(ROT_ANOS[k], fmtMi(v))).join('')}
    </div>
    <div class="grid-2">
      <div class="card">
        <h3 class="section-h">Valor por ano</h3>
        <div class="chart-box"><canvas id="chart-nac-ano"></canvas></div>
      </div>
      <div class="card">
        <h3 class="section-h">Peso no total Brasil</h3>
        <table><tbody>
          <tr><td>Soma das 27 UFs</td><td class="num">${fmtBRL(BRASIL.totalEstados||BRASIL.totalBrasil)}</td></tr>
          <tr><td>Projetos nacionais</td><td class="num">${fmtBRL(N.total)}</td></tr>
          <tr><td><strong>Total Brasil</strong></td><td class="num"><strong>${fmtBRL(BRASIL.totalComNacionais)}</strong></td></tr>
        </tbody></table>
        ${sob.length?`<p class="muted-note"><strong>Atenção:</strong> ${sob.length} ações (${fmtBRL(N.sobreposicaoTotal)}) aparecem também na planilha de ${[...new Set(sob.map(x=>x.uf))].join(', ')} e, por enquanto, são contadas nos dois lugares. Elas estão destacadas na lista abaixo.</p>`:''}
      </div>
    </div>
    ${somadas.map(u=>`<div class="card">
      <h3 class="section-h">${esc(u.sigla)} — ${fmtBRL(u.total)} (${(u.projetos||[]).length} ações)</h3>
      <div class="table-scroll"><table><thead><tr><th>Ano</th><th>Projeto</th><th class="num">Valor</th><th>Fonte</th><th>Parceiro</th></tr></thead>
      <tbody>${(u.projetos||[]).map(p=>{ const us = p.tambemEmUF; return `<tr${us?' class="tambem-nacional"':''}><td>${esc(p.ano)}</td><td>${esc(p.projeto)}${us?` <span class="muted-note">(também na planilha de ${esc(us.join(', '))})</span>`:''}</td><td class="num">${fmtBRL(p.valor)}</td><td>${esc(p.fonte)}</td><td>${esc(p.parceiro)}</td></tr>`; }).join('')}</tbody></table></div>
    </div>`).join('')}
    ${info.map(u=>`<div class="card">
      <h3 class="section-h">${esc(u.sigla)} — entregas com dois ou mais estados ou nacionais (${(u.projetos||[]).length} linhas · informativo, fora do total)</h3>
      <p class="muted-note">Entregas de um único estado aparecem na aba ${esc(u.sigla)} de cada UF. Programas com várias entregas (Infovia Nacional, Nordeste Conectado, Backbone Ipê) estão numa linha só, com o valor do programa uma vez; clique em “ver entregas” para a lista.</p>
      <div class="table-scroll"><table class="tab-nac-info"><thead><tr><th>Ano</th><th>Projeto</th><th class="num">Valor</th><th>Estados</th><th>Fonte</th><th>Programa / parceiro</th></tr></thead>
      <tbody>${(u.projetos||[]).map(p=>`<tr><td>${esc(p.ano)}</td><td>${esc(p.projeto)}${p.entregas?`<details class="entregas"><summary>ver entregas</summary><div>${esc(p.entregas)}</div></details>`:''}</td><td class="num">${p.valor!==null&&p.valor!==undefined?fmtBRL(p.valor):(p.valorTexto?`<span class="muted-note">${esc(p.valorTexto)}</span>`:'—')}</td><td>${esc(p.estados||'—')}</td><td>${esc(p.fonte)}</td><td>${esc(p.parceiro)}</td></tr>`).join('')}</tbody></table></div>
    </div>`).join('')}
    <p class="muted-note">Fonte: ${esc(N.arquivo||'planilha de Projetos Nacionais')}. ${esc(NOTA_2026)}</p>`;

  novoChart('chart-nac-ano', {
    type:'bar',
    data:{ labels:ROT_ANOS, datasets:siglas.map((g,i)=>({ label:g, data:pg[g], backgroundColor: i ? tons(corDe('Projetos nacionais'), siglas.length)[i] : corDe('Projetos nacionais') })) },
    options:{ layout:{ padding:{ top:18 } }, plugins:{ legend:{display:siglas.length>1}, tooltip:{ callbacks:{ label:ctx=>`${ctx.dataset.label}: ${fmtBRL(ctx.parsed.y)}` } } },
      scales:{ x:{stacked:true}, y:{stacked:true, grace:'5%', ticks:{ callback:eixoBi } } } }
  });
}

// ---------- carregamento sob demanda ----------
function carregarUF(uf){
  window.DADOS = window.DADOS || {};
  if (window.DADOS[uf]) return Promise.resolve(window.DADOS[uf]);
  return new Promise((resolve, reject)=>{
    const s = document.createElement('script');
    s.src = 'dados/' + uf + '.js';
    s.onload = ()=> resolve(window.DADOS[uf]);
    s.onerror = ()=> reject(new Error('falha ao carregar dados/' + uf + '.js'));
    document.head.appendChild(s);
  });
}

function abrirUF(uf){
  carregarUF(uf).then(dados=>{
    if (!dados) throw new Error('sem dados para ' + uf);
    UF = dados; ufAtual = uf;
    destroyCharts();
    mostrarTela('dashboard-view');
    document.getElementById('dash-state-name').textContent = dados.nome;
    ativarAba(document.querySelector('#main-tabs button'));
    [renderConsolidado, renderCNPq, renderFinep, renderEmbrapii, renderRNP, renderSecretarias]
      .forEach(fn=>{ try { fn(); } catch(e){ console.error(fn.name, e); } });
    if (history.replaceState) history.replaceState(null,'','#'+uf);
  }).catch(err=>{
    openModal('Não foi possível carregar os dados de ' + uf + '. Rode "python3 gerar_dados.py" para (re)gerar a pasta dados/.');
    console.error(err);
  });
}

// ---------- abas ----------
function ativarAba(btn){
  if (!btn) return;
  document.querySelectorAll('#main-tabs button').forEach(b=>{ b.classList.remove('active'); b.style.borderBottomColor=''; b.style.color=''; });
  btn.classList.add('active');
  const cor = btn.dataset.cor ? corDe(btn.dataset.cor) : 'var(--primary)';
  btn.style.borderBottomColor = cor;
  btn.style.color = cor;
  document.querySelectorAll('.tab-panel').forEach(p=>p.classList.remove('active'));
  document.getElementById('tab-'+btn.dataset.tab).classList.add('active');
}
function initTabs(){
  document.querySelectorAll('#main-tabs button').forEach(btn=>{
    btn.addEventListener('click', ()=>ativarAba(btn));
  });
}

function vazio(el, msg){ el.innerHTML = `<div class="card"><p class="body-text">${esc(msg)}</p></div>`; }
const kpi = (label, valor, sub, cor) =>
  `<div class="kpi"${cor?` style="border-left:4px solid ${cor}"`:''}><div class="label">${label}</div><div class="value">${valor}</div>${sub?`<div class="sub">${sub}</div>`:''}</div>`;

// ---------- render: CONSOLIDADO ----------
function renderConsolidado(){
  const el = document.getElementById('tab-consolidado');
  const c = UF.consolidado || {};
  if (!c.itens || !c.itens.length) return vazio(el, 'Consolidado não disponível na planilha desta UF.');

  const totalPainel = c.totalPainel || c.totalFonte || c.totalItens;
  const naoDetalhado = Math.round(((totalPainel || 0) - (c.totalItens || 0)) * 100) / 100;
  const itens = c.itens.concat(naoDetalhado > 1
    ? [{label:'Itens do consolidado oficial não detalhados nesta planilha', value:naoDetalhado, grupo:'Não detalhado'}]
    : []);
  const grupos = {};
  itens.forEach(i=>{ grupos[i.grupo] = (grupos[i.grupo]||0) + i.value; });
  const chaves = Object.keys(grupos);
  const resumo = RESUMO[ufAtual] || {};
  const ajuste = c.ajuste || 0;
  const lei = c.leiDoBem;
  const ant = c.anterior || {};
  const porAnoUF = c.totalAno && c.itens.some(i=>i.porAno);
  const pgUF = {};
  if (porAnoUF) c.itens.forEach(i=>{ if (!i.porAno) return; const g = pgUF[i.grupo] = pgUF[i.grupo] || [0,0,0,0]; i.porAno.forEach((v,k)=>g[k]+=v||0); });

  el.innerHTML = `
    <div class="kpi-row">
      <div class="kpi big"><div class="label">Total Rede MCTI (2023–2026)</div><div class="value">${fmtBRL(totalPainel)}</div>${ant.total?`<div class="sub">2019–2022: ${fmtBRL(ant.total)}</div>`:''}</div>
      ${chaves.map(g=>kpi(esc(g), fmtBRL(grupos[g]), '', corDe(g))).join('')}
    </div>

    ${ajuste ? `<div class="note">Total corrigido: a planilha informa ${fmtBRL(c.totalFonte)}, mas a célula de um dos itens está gravada como <em>texto</em> e é ignorada pela fórmula de soma do Excel. O painel usa a soma dos itens, ${fmtBRL(totalPainel)} (diferença de ${fmtBRL(ajuste)}). Vale corrigir o tipo da célula na planilha de origem.</div>` : ''}
    ${naoDetalhado > 1 ? `<div class="note">O consolidado oficial (Total BR) desta UF é ${fmtBRL(naoDetalhado)} maior que a soma dos itens listados na planilha estadual — a diferença aparece na tabela como "não detalhado". Provavelmente a planilha da UF está defasada em relação ao consolidado nacional.</div>` : ''}

    <div class="grid-2">
      <div class="card">
        <h3 class="section-h">Composição por instituição</h3>
        <div class="table-scroll">
          <table>
            <thead><tr><th>Item</th><th>Grupo</th><th class="num">Valor</th></tr></thead>
            <tbody>${itens.map(i=>`<tr><td><span class="tag-cor" style="background:${corDe(i.grupo)}"></span>${esc(i.label)}</td><td>${esc(i.grupo)}</td><td class="num">${fmtBRL(i.value)}</td></tr>`).join('')}
            <tr><td><strong>Total</strong></td><td></td><td class="num"><strong>${fmtBRL(totalPainel)}</strong></td></tr></tbody>
          </table>
        </div>
        <p class="muted-note">A RNP não integra este consolidado: o investimento é nacional e nem sempre regionalizável por UF (ver aba RNP).</p>
      </div>
      <div class="card">
        <h3 class="section-h">Distribuição por instituição</h3>
        ${seletorTipos('chart-consolidado','pizza')}
        <div class="chart-box grande"><canvas id="chart-consolidado"></canvas></div>
      </div>
    </div>

    ${porAnoUF ? `<div class="card">
      <h3 class="section-h">Investimento por ano</h3>
      <div class="chart-box grande"><canvas id="chart-uf-ano"></canvas></div>
      <div class="table-scroll"><table>
        <thead><tr><th>Item</th>${ROT_ANOS.map(a=>`<th class="num">${a}</th>`).join('')}<th class="num">Total</th></tr></thead>
        <tbody>${c.itens.filter(i=>i.porAno).map(i=>`<tr><td><span class="tag-cor" style="background:${corDe(i.grupo)}"></span>${esc(i.label)}</td>${i.porAno.map(v=>`<td class="num">${fmtBRL(v)}</td>`).join('')}<td class="num">${fmtBRL(somaArr(i.porAno))}</td></tr>`).join('')}
        <tr><td><strong>Total</strong></td>${c.totalAno.map(v=>`<td class="num"><strong>${fmtBRL(v)}</strong></td>`).join('')}<td class="num"><strong>${fmtBRL(somaArr(c.totalAno))}</strong></td></tr></tbody>
      </table></div>
      ${Math.abs(somaArr(c.totalAno)-totalPainel)>1?`<p class="note">A soma dos anos (${fmtBRL(somaArr(c.totalAno))}) é menor que o total do período (${fmtBRL(totalPainel)}): ${fmtBRL(totalPainel-somaArr(c.totalAno))} não têm ano informado na planilha de origem.</p>`:''}
      <p class="muted-note">${esc(NOTA_2026)} Projetos plurianuais entram com o valor inteiro no primeiro ano.</p>
    </div>` : ''}

    ${ant.itens ? `<div class="card">
      <h3 class="section-h">Comparativo com a gestão anterior (2019–2022)</h3>
      ${seletorTipos('chart-gestoes','coluna')}
      <div class="chart-box grande"><canvas id="chart-gestoes"></canvas></div>
      <p class="muted-note">No tipo pizza é exibida apenas a gestão atual (2023–2026).</p>
      <table><thead><tr><th>Item</th><th class="num">2019–2022</th></tr></thead>
      <tbody>${ant.itens.map(i=>`<tr><td>${esc(i.label)}</td><td class="num">${fmtBRL(i.value)}</td></tr>`).join('')}
      <tr><td><strong>Total</strong></td><td class="num"><strong>${fmtBRL(ant.total)}</strong></td></tr></tbody></table>
    </div>` : ''}

    ${lei ? `<div class="card">
      <h3 class="section-h">Lei do Bem (referência — não entra no somatório total)</h3>
      <div class="kpi-row">
        ${kpi('Empresas beneficiadas (2023–2024)', fmtNum(lei.empresas.total), `2023: ${fmtNum(lei.empresas.y2023)} · 2024: ${fmtNum(lei.empresas.y2024)}`)}
        ${kpi('Investimento das empresas em P&D', fmtBRL(lei.investimento.total))}
        ${kpi('Renúncia fiscal estimada', fmtBRL(lei.renuncia.total))}
      </div>
      ${lei.texto?`<p class="body-text">${esc(lei.texto)}</p>`:''}
    </div>` : ''}
    ${c.fonteRef?`<p class="muted-note">Referência de dados da fonte: <a href="${esc(c.fonteRef)}" target="_blank" rel="noopener">planilha de origem</a>.</p>`:''}
  `;

  if (porAnoUF) colunasEmpilhadas('chart-uf-ano', Object.keys(pgUF).sort((a,b)=>somaArr(pgUF[b])-somaArr(pgUF[a])), pgUF);
  registrarGrafico('chart-consolidado', {
    labels: chaves,
    cores: chaves.map(corDe),
    series: [{ label:'2023–2026', dados: chaves.map(g=>grupos[g]) }]
  }, 'pizza');

  if (ant.itens){
    const labels = ['CNPq','Finep','Embrapii'];
    const valAnt = labels.map(l=>(ant.itens.filter(i=>i.label.toLowerCase().includes(l.toLowerCase())).reduce((s,i)=>s+i.value,0)));
    const valAtu = labels.map(l=>grupos[l]||0);
    registrarGrafico('chart-gestoes', {
      labels,
      cores: labels.map(corDe),
      serieUnica: 1,
      series: [
        { label:'2019–2022', dados: valAnt, cor: COR_ANTERIOR },
        { label:'2023–2026', dados: valAtu, cor: labels.map(corDe) }
      ]
    }, 'coluna');
  }
  ativarSeletoresTipo(document.getElementById('tab-consolidado'));
}

// ---------- render: CNPq ----------
function renderCNPq(){
  const el = document.getElementById('tab-cnpq');
  const c = UF.cnpq || {};
  const COR = corDe('CNPq');
  if (!c.bolsasAtual || !c.bolsasAtual.length) return vazio(el, 'Dados do CNPq não disponíveis na planilha desta UF.');
  const anosA = (c.anosAtual||[]).map(String);
  const anosB = (c.anosAnterior||[]).map(String);
  const tot = c.bolsasAtualTotal || {}, totB = c.bolsasAnteriorTotal || {};
  const somaPar = (obj, anos) => anos.reduce((s,a)=>s + ((obj['y'+a]||[0,0])[1]||0), 0);

  function modTable(rows, totalRow, anos){
    const head = `<tr><th>Modalidade</th>${anos.map(a=>`<th class="num">${a} (qtd)</th><th class="num">${a} (valor)</th>`).join('')}</tr>`;
    const linha = r => anos.map(a=>{ const p = r['y'+a] || [null,null]; return `<td class="num">${fmtNum(p[0])}</td><td class="num">${fmtBRL(p[1])}</td>`; }).join('');
    const body = rows.map(r=>`<tr><td>${esc(r.mod)}</td>${linha(r)}</tr>`).join('');
    const totalCells = totalRow ? anos.map(a=>{ const p = totalRow['y'+a]||[null,null]; return `<td class="num"><strong>${fmtNum(p[0])}</strong></td><td class="num"><strong>${fmtBRL(p[1])}</strong></td>`; }).join('') : '';
    return `<div class="table-scroll"><table><thead>${head}</thead><tbody>${body}${totalRow?`<tr><td><strong>Total</strong></td>${totalCells}</tr>`:''}</tbody></table></div>`;
  }

  const porAno = c.chamadasPorAno || {};
  const anosCh = Object.keys(porAno);

  el.innerHTML = `
    <div class="kpi-row">
      <div class="kpi big" style="border-left:4px solid ${COR}"><div class="label">CNPq total (2023–2026)</div><div class="value">${fmtBRL((c.bolsasTotal2326||0) + (c.chamadasTotal2326||0))}</div></div>
      ${kpi('Bolsas (2023–2026)', fmtBRL(c.bolsasTotal2326), `${fmtNum(c.numBolsas2326)} bolsas concedidas`, COR)}
      ${kpi('Chamadas (2023–2026)', fmtBRL(c.chamadasTotal2326), '', COR)}
      ${kpi('Bolsas (2019–2022, comparação)', fmtBRL(c.bolsasTotal1922 || somaPar(totB, anosB)), `${fmtNum(c.numBolsas1922)} bolsas concedidas`, COR_ANTERIOR)}
    </div>

    <div class="grid-2">
      <div class="card"><h3 class="section-h">Bolsas e chamadas por ano</h3><div class="chart-box"><canvas id="chart-cnpq-bolsas-ano"></canvas></div></div>
      <div class="card"><h3 class="section-h">Comparativo de período — Bolsas x Chamadas</h3><div class="chart-box"><canvas id="chart-cnpq-comparativo"></canvas></div></div>
    </div>

    <div class="card">
      <h3 class="section-h">Bolsas por modalidade — ${anosA[0]||''} a ${anosA[anosA.length-1]||''}</h3>
      ${modTable(c.bolsasAtual, tot, anosA)}
      ${c.notaModalidades?`<p class="muted-note">${esc(c.notaModalidades)}</p>`:''}
    </div>

    ${(c.bolsasAnterior&&c.bolsasAnterior.length)?`<div class="card">
      <h3 class="section-h">Bolsas por modalidade — ${anosB[0]||''} a ${anosB[anosB.length-1]||''} (comparação)</h3>
      ${modTable(c.bolsasAnterior, totB, anosB)}
    </div>`:''}

    <div class="grid-2">
      <div class="card">
        <h3 class="section-h">Maiores instituições por nº de bolsas (2023–2026)</h3>
        <table><tbody>${(c.topInstituicoes2326||[]).map(([n,q])=>`<tr><td>${esc(n)}</td><td class="num">${fmtNum(q)}</td></tr>`).join('')}</tbody></table>
      </div>
      <div class="card">
        <h3 class="section-h">Maiores instituições por nº de bolsas (2019–2022)</h3>
        <table><tbody>${(c.topInstituicoes1922||[]).map(([n,q])=>`<tr><td>${esc(n)}</td><td class="num">${fmtNum(q)}</td></tr>`).join('')}</tbody></table>
      </div>
    </div>

    <div class="grid-2">
      <div class="card">
        <h3 class="section-h">Bolsas Pq por sexo</h3>
        <table><thead><tr><th>Grupo</th><th class="num">Qtd. 23–26</th><th class="num">%</th><th class="num">Qtd. 19–22</th><th class="num">%</th></tr></thead>
        <tbody>${(c.pqSexo||[]).map(g=>`<tr><td>${esc(g.grupo)}</td><td class="num">${fmtNum(g.qtd)}</td><td class="num">${g.pct}%</td><td class="num">${fmtNum(g.qtd1922)}</td><td class="num">${g.pct1922!==undefined?g.pct1922+'%':'—'}</td></tr>`).join('')}</tbody></table>
      </div>
      <div class="card">
        <h3 class="section-h">Bolsas Pq por raça/cor</h3>
        <table><thead><tr><th>Grupo</th><th class="num">Qtd. 23–26</th><th class="num">%</th><th class="num">Qtd. 19–22</th><th class="num">%</th></tr></thead>
        <tbody>${(c.pqRaca||[]).map(g=>`<tr><td>${esc(g.grupo)}</td><td class="num">${fmtNum(g.qtd)}</td><td class="num">${g.pct}%</td><td class="num">${fmtNum(g.qtd1922)}</td><td class="num">${g.pct1922!==undefined?g.pct1922+'%':'—'}</td></tr>`).join('')}</tbody></table>
      </div>
    </div>

    ${(c.chamadasDestaque&&c.chamadasDestaque.length)?`<div class="card">
      <h3 class="section-h">Chamadas de destaque — comparativo de período</h3>
      <div class="chart-box" style="height:320px"><canvas id="chart-cnpq-chamadas-destaque"></canvas></div>
      <table><thead><tr><th>Chamada</th><th class="num">2019–2022</th><th class="num">2023–2026</th></tr></thead>
      <tbody>${c.chamadasDestaque.map(d=>`<tr><td>${esc(d.nome)}</td><td class="num">${fmtBRL(d.y1922)}</td><td class="num">${fmtBRL(d.y2326)}</td></tr>`).join('')}
      <tr><td><strong>Total</strong></td><td class="num"><strong>${fmtBRL(c.chamadasTotal1922)}</strong></td><td class="num"><strong>${fmtBRL(c.chamadasTotal2326)}</strong></td></tr></tbody></table>
    </div>`:''}

    <div class="card">
      <h3 class="section-h">Todas as chamadas CNPq (${anosCh[0]||''}–${anosCh[anosCh.length-1]||''})</h3>
      <p class="muted-note">Lista completa extraída da planilha de origem — ${fmtNum((c.chamadasDetalhadas||[]).length)} chamadas.</p>
      <div class="table-scroll">
        <table><thead><tr><th>Chamada</th><th>Sigla</th><th class="num">Valor</th><th class="num">Ano</th></tr></thead>
        <tbody>${(c.chamadasDetalhadas||[]).map(r=>`<tr><td>${esc(r.nome)}</td><td>${esc(r.sigla)}</td><td class="num">${fmtBRL(r.valor)}</td><td class="num">${esc(r.ano)}</td></tr>`).join('')}</tbody></table>
      </div>
    </div>
  `;

  novoChart('chart-cnpq-bolsas-ano', {
    type:'bar',
    data:{ labels:anosA, datasets:[
      {label:'Bolsas', data:anosA.map(a=>(tot['y'+a]||[0,0])[1]), backgroundColor:COR},
      {label:'Chamadas', data:anosA.map(a=>porAno[a]||0), backgroundColor:mistura(COR,'#ffffff',0.45)}]},
    options:{ scales:{ y:eixoMi } }
  });
  novoChart('chart-cnpq-comparativo', {
    type:'bar',
    data:{ labels:['Bolsas','Chamadas'], datasets:[
      {label:'2019–2022', backgroundColor:COR_ANTERIOR, data:[c.bolsasTotal1922||somaPar(totB,anosB), c.chamadasTotal1922||0]},
      {label:'2023–2026', backgroundColor:COR, data:[c.bolsasTotal2326||0, c.chamadasTotal2326||0]}]},
    options:{ scales:{ y:eixoMi } }
  });
  if (c.chamadasDestaque && c.chamadasDestaque.length){
    novoChart('chart-cnpq-chamadas-destaque', {
      type:'bar',
      data:{ labels:c.chamadasDestaque.map(d=>d.nome), datasets:[
        {label:'2019–2022', backgroundColor:COR_ANTERIOR, data:c.chamadasDestaque.map(d=>d.y1922)},
        {label:'2023–2026', backgroundColor:COR, data:c.chamadasDestaque.map(d=>d.y2326)}]},
      options:{ indexAxis:'y', maintainAspectRatio:false, scales:{ x:eixoMi } }
    });
  }
}

// ---------- render: FINEP ----------
function renderFinep(){
  const el = document.getElementById('tab-finep');
  const f = UF.finep || {};
  const COR = corDe('Finep');
  if (!f.porAno || !f.porAno.length) return vazio(el, 'Dados da Finep não disponíveis na planilha desta UF.');
  const anos = f.porAno.map(a=>String(a.ano));
  const anosD = f.anosDemanda || anos;

  el.innerHTML = `
    <div class="kpi-row">
      <div class="kpi big" style="border-left:4px solid ${COR}"><div class="label">Total Finep (2023 – outubro/2026)</div><div class="value">${fmtBRL(f.total2326)}</div></div>
      ${kpi('Projetos contratados', fmtNum(f.projetos2326), '', COR)}
      ${kpi('Instrumentos financeiros', (f.instrumentos||[]).length, 'categorias distintas', COR)}
      ${kpi('Demandas (chamadas/editais)', (f.porDemanda||[]).length, '', COR)}
    </div>

    <div class="grid-2">
      <div class="card"><h3 class="section-h">Valor contratado por ano</h3><div class="chart-box"><canvas id="chart-finep-ano"></canvas></div></div>
      <div class="card"><h3 class="section-h">Valor por tipo de instrumento (total)</h3><div class="chart-box"><canvas id="chart-finep-instrumento"></canvas></div></div>
    </div>

    <div class="card">
      <h3 class="section-h">Projetos e valor contratado por ano</h3>
      <table><thead><tr><th>Ano</th><th class="num">Projetos</th><th class="num">Valor Finep</th></tr></thead>
      <tbody>${f.porAno.map(a=>`<tr><td>${esc(a.ano)}</td><td class="num">${fmtNum(a.projetos)}</td><td class="num">${fmtBRL(a.valor)}</td></tr>`).join('')}
      <tr><td><strong>Total</strong></td><td class="num"><strong>${fmtNum(f.projetos2326)}</strong></td><td class="num"><strong>${fmtBRL(f.total2326)}</strong></td></tr></tbody></table>
      ${f.nota?`<p class="muted-note">${esc(f.nota)}</p>`:''}
    </div>

    ${(f.instrumentos&&f.instrumentos.length)?`<div class="card">
      <h3 class="section-h">Valor contratado e nº de projetos por tipo de instrumento</h3>
      <div class="table-scroll">
      <table><thead><tr><th>Instrumento</th>${anos.map(a=>`<th class="num">${esc(a)}</th>`).join('')}<th class="num">Total</th></tr></thead>
      <tbody>${f.instrumentos.map(i=>`<tr><td>${esc(i.tipo)}</td>${anos.map(a=>{const p=i['y'+a.replace('*','')]||[0,0];return `<td class="num">${fmtBRL(p[1])}</td>`;}).join('')}<td class="num"><strong>${fmtBRL((i.total||[0,0])[1])}</strong></td></tr>`).join('')}</tbody></table>
      </div>
    </div>`:''}

    ${(f.porDemanda&&f.porDemanda.length)?`<div class="card">
      <h3 class="section-h">Valor Finep por demanda (chamadas, editais e programas)</h3>
      <div class="table-scroll">
        <table><thead><tr><th>Demanda</th>${anosD.map(a=>`<th class="num">${esc(a)}</th>`).join('')}<th class="num">Total</th></tr></thead>
        <tbody>${f.porDemanda.map(d=>`<tr><td>${esc(d.demanda)}</td>${d.anos.map(v=>`<td class="num">${v?fmtBRL(v):'—'}</td>`).join('')}<td class="num"><strong>${fmtBRL(d.total)}</strong></td></tr>`).join('')}</tbody></table>
      </div>
    </div>`:''}
  `;

  novoChart('chart-finep-ano', {
    type:'bar',
    data:{ labels:anos, datasets:[{label:'Valor contratado', data:f.porAno.map(a=>a.valor), backgroundColor:COR}] },
    options:{ plugins:{legend:{display:false}}, scales:{ y:eixoMi } }
  });
  if (f.instrumentos && f.instrumentos.length){
    novoChart('chart-finep-instrumento', {
      type:'doughnut',
      data:{ labels:f.instrumentos.map(i=>i.tipo), datasets:[{ data:f.instrumentos.map(i=>(i.total||[0,0])[1]), backgroundColor:tons(COR, f.instrumentos.length) }] },
      options:{ plugins:{ legend:{ position:'bottom', labels:{boxWidth:12, font:{size:10}} } } }
    });
  }
}

// ---------- render: EMBRAPII ----------
function renderEmbrapii(){
  const el = document.getElementById('tab-embrapii');
  const e = UF.embrapii || {};
  const COR = corDe('Embrapii');
  const temGeral = e.porAno && e.porAno.some(a=>a.valor);
  const est = e.empresasDoEstado, par = e.parceriaOutrasUF;
  if (!temGeral && !(est && est.total && est.total.valor)) return vazio(el, 'Sem unidades Embrapii no estado / sem projetos registrados no período.');
  const nome = UF.nome;

  const tabelaAnos = (bloco, titulo) => !bloco ? '' : `<div class="card">
      <h3 class="section-h">${titulo}</h3>
      <table><thead><tr><th>Ano</th><th class="num">Projetos</th><th class="num">Empresas</th><th class="num">Valor</th></tr></thead>
      <tbody>${bloco.porAno.map(a=>`<tr><td>${esc(a.ano)}</td><td class="num">${fmtNum(a.projetos)}</td><td class="num">${fmtNum(a.empresas)}</td><td class="num">${fmtBRL(a.valor)}</td></tr>`).join('')}
      <tr><td><strong>Total</strong></td><td class="num"><strong>${fmtNum(bloco.total.projetos)}</strong></td><td class="num"><strong>${fmtNum(bloco.total.empresas)}</strong></td><td class="num"><strong>${fmtBRL(bloco.total.valor)}</strong></td></tr></tbody></table>
    </div>`;

  el.innerHTML = `
    <div class="kpi-row">
      <div class="kpi big" style="border-left:4px solid ${COR}"><div class="label">Valor total (2023 – outubro/2026)</div><div class="value">${fmtBRL(e.valorTotal)}</div>${e.semUnidades?'<div class="sub">Sem unidade Embrapii no estado — valor referente a projetos de empresas da UF financiados por unidades de outros estados.</div>':''}</div>
      ${kpi('Projetos financiados', fmtNum(e.projetos2326), '', COR)}
      ${kpi('Unidades Embrapii ativas', fmtNum(e.unidadesAtivas), '', COR)}
      ${kpi('Empresas atendidas', fmtNum(e.empresasAtendidas), '', COR)}
      ${kpi('Pedidos de Propriedade Intelectual', fmtNum(e.pedidosPI), '', COR)}
    </div>

    <div class="grid-2">
      <div class="card"><h3 class="section-h">Valor financiado por ano</h3><div class="chart-box"><canvas id="chart-embrapii-ano"></canvas></div></div>
      <div class="card"><h3 class="section-h">Empresas do estado x parceria com outras UFs</h3><div class="chart-box"><canvas id="chart-embrapii-parceria"></canvas></div></div>
    </div>

    ${temGeral?`<div class="card">
      <h3 class="section-h">Projetos financiados por ano — total geral</h3>
      <table><thead><tr><th>Ano</th><th class="num">Projetos</th><th class="num">Empresas</th><th class="num">Valor</th></tr></thead>
      <tbody>${e.porAno.map(a=>`<tr><td>${esc(a.ano)}</td><td class="num">${fmtNum(a.projetos)}</td><td class="num">${fmtNum(a.empresas)}</td><td class="num">${fmtBRL(a.valor)}</td></tr>`).join('')}
      <tr><td><strong>Total</strong></td><td class="num"><strong>${fmtNum(e.projetos2326)}</strong></td><td class="num"><strong>${fmtNum(e.empresasAtendidas)}</strong></td><td class="num"><strong>${fmtBRL(e.valorTotal)}</strong></td></tr></tbody></table>
    </div>`:''}

    <div class="grid-2">
      ${tabelaAnos(est, 'Projetos com empresas de ' + esc(nome))}
      ${tabelaAnos(par, 'Projetos em parceria com empresas de outras UFs')}
    </div>
    ${(e.notas&&e.notas.length)?`<p class="muted-note">${esc(e.notas.join(' '))}</p>`:''}
  `;

  if (temGeral){
    novoChart('chart-embrapii-ano', {
      type:'bar',
      data:{ labels:e.porAno.map(a=>a.ano), datasets:[{ label:'Valor', data:e.porAno.map(a=>a.valor), backgroundColor:COR }] },
      options:{ plugins:{legend:{display:false}}, scales:{ y:eixoMi } }
    });
  }
  if (est && par){
    novoChart('chart-embrapii-parceria', {
      type:'bar',
      data:{ labels:est.porAno.map(a=>a.ano), datasets:[
        {label:'Empresas de '+nome, backgroundColor:COR, data:est.porAno.map(a=>a.valor)},
        {label:'Parceria outras UFs', backgroundColor:mistura(COR,'#ffffff',0.5), data:par.porAno.map(a=>a.valor)}]},
      options:{ scales:{ y:eixoMi } }
    });
  }
}

// ---------- render: RNP ----------
function renderRNP(){
  const el = document.getElementById('tab-rnp');
  const r = UF.rnp || {};
  const COR = corDe('RNP');
  const temTabela = r.tabela && r.tabela.length;
  const temAnos = r.porAno && r.porAno.length;
  if (!temTabela && !temAnos && !(r.projetos||[]).length) return vazio(el, (r.notas||[]).length
    ? 'Nenhuma entrega exclusiva desta UF na planilha de entregas da RNP. As entregas que envolvem esta UF junto com outros estados estão em Brasil › Projetos nacionais.'
    : 'Dados da RNP não disponíveis na planilha desta UF.');

  const linhaTab = (rot) => (r.tabela||[]).find(t=>t.label.toLowerCase().startsWith(rot.toLowerCase()));
  const ultimo = t => t && t.valores ? t.valores[t.valores.length-1] : null;
  const lProj = linhaTab('n'), lExcl = linhaTab('valor exclusivo'), lComp = linhaTab('valor compartilhado');

  el.innerHTML = `
    <div class="kpi-row">
      ${temTabela ? `
        ${kpi('Valor exclusivo da UF', cel(ultimo(lExcl)), '', COR)}
        ${lComp?kpi('Valor compartilhado com outros estados', cel(ultimo(lComp)), '', COR):''}
        ${kpi('Nº de projetos', fmtNum(ultimo(lProj)), '', COR)}`
      : `
        <div class="kpi big" style="border-left:4px solid ${COR}"><div class="label">Total investido no período</div><div class="value">${fmtBRL(r.totalInvestido)}</div></div>
        ${kpi('Ações no total', fmtNum(r.acoes), '', COR)}
        ${(r.recursosMCTI!==undefined&&r.recursosMCTI!==null)?kpi('Recursos MCTI', fmtBRL(r.recursosMCTI), '', COR):''}
        ${r.recursosEmendas?kpi('Recursos de emendas', fmtBRL(r.recursosEmendas), '', COR):''}`}
    </div>

    <div class="note">A RNP não é somada ao "Valor Consolidado Atual": boa parte do investimento é de execução nacional e não pode ser regionalizada por UF.${lComp?'':' Aqui ficam só as entregas exclusivas desta UF; as que envolvem dois ou mais estados ou todo o Brasil estão em Brasil › Projetos nacionais.'}</div>

    ${temTabela?`<div class="card">
      <h3 class="section-h">Investimento RNP — ${esc(UF.nome)} (ano de entrega)</h3>
      <div class="table-scroll">
      <table><thead><tr><th>Instrumento</th>${(r.anos||[]).map(a=>`<th class="num">${esc(a)}</th>`).join('')}</tr></thead>
      <tbody>${r.tabela.map(row=>{
        const conta = /^n|^no de|^nº/i.test(row.label);
        const c2 = v => (v===null||v===undefined||v==='') ? '—' : (typeof v==='string' ? esc(v) : (conta ? fmtNum(v) : fmtBRL(v)));
        return `<tr><td>${esc(row.label)}</td>${row.valores.map(v=>`<td class="num">${c2(v)}</td>`).join('')}</tr>`;
      }).join('')}</tbody></table>
      </div>
    </div>`:''}

    ${temAnos?`<div class="card">
      <h3 class="section-h">Projetos e valor investido por ano</h3>
      <div class="chart-box"><canvas id="chart-rnp-ano"></canvas></div>
      <table><thead><tr><th>Ano</th><th class="num">Projetos</th><th class="num">Valor investido</th></tr></thead>
      <tbody>${r.porAno.map(a=>`<tr><td>${esc(a.ano)}</td><td class="num">${fmtNum(a.projetos)}</td><td class="num">${fmtBRL(a.valor)}</td></tr>`).join('')}</tbody></table>
    </div>`:''}

    ${(r.projetos&&r.projetos.length)?`<div class="card">
      <h3 class="section-h">Lista de projetos e entregas</h3>
      <div class="table-scroll">
      <table><thead><tr><th>Iniciativa</th><th>Principais entregas</th><th>Ano</th><th>Fonte</th><th class="num">Valor</th><th>Estados / parceiros</th></tr></thead>
      <tbody>${r.projetos.map(p=>`<tr><td>${esc(p.nome)}</td><td>${esc(p.descricao)}</td><td>${esc(p.ano)}</td><td>${esc(p.fonte)}</td><td class="num">${cel(p.valor)}</td><td>${esc(p.estados)}</td></tr>`).join('')}</tbody></table>
      </div>
    </div>`:''}

    ${(r.notas&&r.notas.length)?`<div class="card"><h3 class="section-h">Notas</h3><ul class="narrative">${r.notas.map(t=>`<li>${esc(t)}</li>`).join('')}</ul></div>`:''}
  `;

  if (temAnos){
    novoChart('chart-rnp-ano', {
      type:'bar',
      data:{ labels:r.porAno.map(a=>a.ano), datasets:[{ label:'Valor investido', data:r.porAno.map(a=>a.valor), backgroundColor:COR }] },
      options:{ plugins:{legend:{display:false}}, scales:{ y:eixoMi } }
    });
  }
}

// ---------- render: SECRETARIAS ----------
function renderSecretarias(){
  const el = document.getElementById('tab-secretarias');
  const s = UF.secretarias || {};
  const COR = corDe('Secretarias'), COR_UV = corDe('Unidades Vinculadas');
  const items = [];
  ['sedes','setec','setad','seppe'].forEach(k=>{ if (s[k]) items.push({key:k, label:k.toUpperCase(), data:s[k], cor:COR}); });
  (s.unidadesVinculadas||[]).forEach((u,i)=>items.push({key:'uv'+i, label:u.sigla, data:u, cor:COR_UV}));
  if (!items.length) return vazio(el, 'Sem dados de secretarias finalísticas nesta planilha.');
  const totalGeral = items.reduce((sum,i)=>sum+(i.data.total||0),0);
  const secs = items.filter(i=>i.cor===COR), uvs = items.filter(i=>i.cor===COR_UV);
  const tonsSec = tons(COR, Math.max(secs.length,1)), tonsUV = tons(COR_UV, Math.max(uvs.length,1));
  const coresBarras = items.map(i => i.cor===COR ? tonsSec[secs.indexOf(i)] : tonsUV[uvs.indexOf(i)]);

  el.innerHTML = `
    <div class="kpi-row">
      <div class="kpi big" style="border-left:4px solid ${COR}"><div class="label">Total Secretarias + unidades vinculadas</div><div class="value">${fmtBRL(totalGeral)}</div></div>
      ${items.map(i=>kpi(esc(i.label), fmtBRL(i.data.total), `${fmtNum(i.data.acoes)} ações${i.data.totalCalculado?' · total somado dos projetos (a planilha não trazia o total)':''}`, i.cor)).join('')}
    </div>

    <div class="card"><h3 class="section-h">Comparativo entre secretarias / unidades</h3><div class="chart-box"><canvas id="chart-secretarias"></canvas></div></div>

    <div class="card">
      <h3 class="section-h">Detalhamento por unidade</h3>
      <div class="subnav" id="secretarias-subnav">
        ${items.map((i,idx)=>`<button data-key="${i.key}" class="${idx===0?'active':''}">${esc(i.label)}</button>`).join('')}
      </div>
      <div id="secretarias-detail"></div>
    </div>
  `;

  novoChart('chart-secretarias', {
    type:'bar',
    data:{ labels:items.map(i=>i.label), datasets:[{ label:'Valor investido', data:items.map(i=>i.data.total), backgroundColor:coresBarras }] },
    options:{ plugins:{legend:{display:false}}, scales:{ y:eixoMi } }
  });

  function renderDetail(key){
    const item = items.find(i=>i.key===key);
    const box = document.getElementById('secretarias-detail');
    if (!item) return;
    const d = item.data;
    if (!d.projetos || !d.projetos.length){
      box.innerHTML = `<p class="body-text">Nenhuma ação registrada para ${esc(item.label)} no período analisado. Total investido: ${fmtBRL(d.total)}.</p>`;
      return;
    }
    box.innerHTML = `<div class="table-scroll"><table><thead><tr><th>Ano</th><th>Projeto</th><th class="num">Valor</th><th>Fonte</th><th>Parceiro</th></tr></thead>
      <tbody>${d.projetos.map(p=>`<tr${p.tambemNacional?' class="tambem-nacional"':''}><td>${esc(p.ano)}</td><td>${esc(p.projeto)}${p.tambemNacional?' <span class="muted-note">(também em Projetos nacionais)</span>':''}</td><td class="num">${fmtBRL(p.valor)}</td><td>${esc(p.fonte)}</td><td>${esc(p.parceiro)}</td></tr>`).join('')}</tbody></table></div>
      ${d.projetos.some(p=>p.tambemNacional)?`<p class="muted-note">As linhas em azul também aparecem na planilha de Projetos Nacionais e continuam contabilizadas no total desta UF.</p>`:''}`;
  }
  renderDetail(items[0].key);
  document.querySelectorAll('#secretarias-subnav button').forEach(btn=>{
    btn.addEventListener('click', ()=>{
      document.querySelectorAll('#secretarias-subnav button').forEach(b=>b.classList.remove('active'));
      btn.classList.add('active');
      renderDetail(btn.dataset.key);
    });
  });
}

// ---------- init ----------
document.addEventListener('DOMContentLoaded', ()=>{
  buildMap();
  initTabs();
  initTabsBR();
  const hash = (location.hash||'').replace('#','').toUpperCase();
  if (hash === 'METODOLOGIA') showMetodologia();
  else if (hash === 'BR') showBrasil();
  else if (hash === 'BR-ANO') showBrasil('ano');
  else if (hash === 'NAC') showBrasil('nac');
  else if (hash && RESUMO[hash]) abrirUF(hash);
  else mostrarTela('map-view');
});

// ---------- cabeçalho gov.br: menu principal e busca ----------
const semAcento = t => String(t||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
function abrirMenuGov(){
  const m = document.getElementById('govbr-menu'), sc = document.getElementById('govbr-scrim');
  if (!document.getElementById('govbr-menu-itens').innerHTML) montarMenuGov();
  m.hidden = false; sc.hidden = false;
  document.querySelector('.govbr-menu-btn').setAttribute('aria-expanded','true');
  m.querySelector('a, button').focus();
}
function fecharMenuGov(){
  document.getElementById('govbr-menu').hidden = true;
  document.getElementById('govbr-scrim').hidden = true;
  document.querySelector('.govbr-menu-btn').setAttribute('aria-expanded','false');
}
function irPara(acao){ fecharMenuGov(); acao(); }
function montarMenuGov(){
  const porRegiao = {};
  Object.entries(RESUMO).forEach(([uf,v])=>{ (porRegiao[v.regiao||'Outros'] = porRegiao[v.regiao||'Outros'] || []).push([uf,v.nome]); });
  const ordem = ['Norte','Nordeste','Centro-Oeste','Sudeste','Sul'];
  const link = (txt, js) => `<a href="#" onclick="irPara(()=>${js});return false;">${esc(txt)}</a>`;
  document.getElementById('govbr-menu-itens').innerHTML = `
    <h4>Painel</h4>
    ${link('Início (mapa)','showMap()')}
    ${link('Consolidado nacional','showBrasil()')}
    ${link('Investimento por ano','showBrasil(\'ano\')')}
    ${link('Projetos nacionais','showBrasil(\'nac\')')}
    ${link('Metodologia','showMetodologia()')}
    <h4>Estados</h4>
    ${ordem.filter(r=>porRegiao[r]).map(r=>`<details><summary>${esc(r)}</summary>${porRegiao[r].sort((a,b)=>a[1].localeCompare(b[1])).map(([uf,n])=>link(n, `abrirUF('${uf}')`)).join('')}</details>`).join('')}`;
}
document.addEventListener('keydown', e=>{ if (e.key === 'Escape') { fecharMenuGov(); fecharBusca(); } });

let BUSCA_IDX = null, buscaRes = [], buscaSel = -1;
function indiceBusca(){
  if (BUSCA_IDX) return BUSCA_IDX;
  const idx = [
    {t:'Início (mapa do Brasil)', tipo:'Página', go:()=>showMap()},
    {t:'Consolidado nacional', tipo:'Página', go:()=>showBrasil()},
    {t:'Investimento por ano (Brasil)', tipo:'Página', go:()=>showBrasil('ano')},
    {t:'Projetos nacionais', tipo:'Página', go:()=>showBrasil('nac')},
    {t:'Metodologia', tipo:'Página', go:()=>showMetodologia()},
  ];
  ['CNPq','Finep','Embrapii','RNP'].forEach(n=>idx.push({t:n, tipo:'Instituição · Brasil', go:()=>showBrasil('ano')}));
  Object.entries(RESUMO).forEach(([uf,v])=>{
    idx.push({t:`${v.nome} (${uf})`, tipo:'Estado', go:()=>abrirUF(uf), extra:uf});
    (v.itens||[]).filter(i=>i.grupo==='Unidades Vinculadas').forEach(i=>idx.push({t:i.label, tipo:`Unidade vinculada · ${uf}`, go:()=>abrirUF(uf)}));
  });
  ['Norte','Nordeste','Centro-Oeste','Sudeste','Sul'].forEach(r=>idx.push({t:`Região ${r}`, tipo:'Região · consolidado nacional', go:()=>showBrasil()}));
  idx.forEach(o=>o.n = semAcento(o.t + ' ' + (o.extra||'')));
  return BUSCA_IDX = idx;
}
function fecharBusca(){
  const l = document.getElementById('govbr-busca-lista'); if (!l) return;
  l.hidden = true; document.getElementById('govbr-busca-input').setAttribute('aria-expanded','false');
}
function desenharBusca(){
  const l = document.getElementById('govbr-busca-lista');
  l.innerHTML = buscaRes.length
    ? buscaRes.map((o,i)=>`<li role="option" id="busca-op-${i}" aria-selected="${i===buscaSel}" onmousedown="buscaIr(${i})"><span>${esc(o.t)}</span><span class="tipo">${esc(o.tipo)}</span></li>`).join('')
    : '<li class="vazio">Nada encontrado no painel.</li>';
  l.hidden = false; document.getElementById('govbr-busca-input').setAttribute('aria-expanded','true');
}
function buscaIr(i){
  const inp = document.getElementById('govbr-busca-input');
  if (!buscaRes.length && inp.value.trim()) { buscar(inp.value); }
  const o = buscaRes[i < 0 ? 0 : i]; if (!o) return;
  fecharBusca(); inp.value = ''; inp.blur(); o.go();
}
function buscar(q){
  const n = semAcento(q).trim();
  if (!n) { buscaRes = []; fecharBusca(); return; }
  const termos = n.split(/\s+/);
  buscaRes = indiceBusca().map(o=>{
    if (!termos.every(t=>o.n.includes(t))) return null;
    const ini = o.n.startsWith(n) ? 0 : (o.n.includes(' ' + termos[0]) ? 1 : 2);
    return {o, s: ini * 100 + o.t.length};
  }).filter(Boolean).sort((a,b)=>a.s-b.s).slice(0,10).map(x=>x.o);
  buscaSel = buscaRes.length ? 0 : -1;
  desenharBusca();
}
(function iniciarBusca(){
  const inp = document.getElementById('govbr-busca-input'); if (!inp) return;
  inp.addEventListener('input', ()=>buscar(inp.value));
  inp.addEventListener('focus', ()=>{ if (inp.value.trim()) buscar(inp.value); });
  inp.addEventListener('blur', ()=>setTimeout(fecharBusca, 150));
  inp.addEventListener('keydown', e=>{
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!buscaRes.length) return; e.preventDefault();
      buscaSel = (buscaSel + (e.key === 'ArrowDown' ? 1 : -1) + buscaRes.length) % buscaRes.length; desenharBusca();
      inp.setAttribute('aria-activedescendant', 'busca-op-' + buscaSel);
    } else if (e.key === 'Enter') { e.preventDefault(); buscaIr(buscaSel); }
  });
})();

// botão "Voltar ao topo": aparece depois de rolar a página
window.addEventListener('scroll', ()=>{
  const b = document.getElementById('govbr-topo'); if (b) b.hidden = window.scrollY < 500;
}, { passive: true });

/* Logo da instituição no topo das abas CNPq, Finep, Embrapii e RNP de cada estado.
   Mesmas imagens e alturas da página inicial (pasta logos/). */
const LOGOS_UNIDADE = {
  cnpq:     { src: 'logos/cnpq.png',      alt: 'CNPq',     h: 42, nome: 'CNPq' },
  finep:    { src: 'logos/finep.png',     alt: 'Finep',    h: 44, nome: 'Finep' },
  embrapii: { src: 'logos/embrapii.png',  alt: 'Embrapii', h: 32, nome: 'Embrapii' },
  rnp:      { src: 'logos/rnp-marca.png', alt: 'RNP',      h: 36, nome: 'RNP' },
};
function poeLogoUnidade(k){
  const el = document.getElementById('tab-' + k), L = LOGOS_UNIDADE[k];
  if (!el || !L || el.querySelector('.kpi-logo, .unid-logo')) return;
  const img = `<img src="${L.src}" alt="${esc(L.alt)}" style="height:${L.h}px" onerror="this.replaceWith(document.createTextNode(this.alt))">`;
  const card = el.querySelector('.kpi');
  if (card) {
    // logo dentro do primeiro cartao, texto deslocado para a direita
    const txt = document.createElement('div'); txt.className = 'kpi-txt';
    while (card.firstChild) txt.appendChild(card.firstChild);
    card.classList.add('kpi-com-logo');
    card.insertAdjacentHTML('afterbegin', `<div class="kpi-logo">${img}</div>`);
    card.appendChild(txt);
  } else {
    // aba sem cartao (ex.: sem dados): so a logo, discreta, acima do aviso
    el.insertAdjacentHTML('afterbegin', `<div class="unid-logo">${img}</div>`);
  }
}
[['cnpq', 'renderCNPq'], ['finep', 'renderFinep'], ['embrapii', 'renderEmbrapii'], ['rnp', 'renderRNP']].forEach(([k, fn]) => {
  const orig = window[fn];
  if (typeof orig !== 'function') return;
  window[fn] = function(){ const r = orig.apply(this, arguments); poeLogoUnidade(k); return r; };
});
