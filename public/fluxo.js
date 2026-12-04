/* =====================================================================
   ENGFLUXO — MÓDULO ACOMPANHAMENTO (antigo EngFluxo, agora dentro do sistema único)
   Cada obra do sistema tem: fase atual, checklists por fase, prazos e status
   (em dia / atenção / atrasado / concluída). Os dados ficam em obra.extras.fluxo.
   Painel geral: todas as obras da equipe, com status, fase, progresso e valor orçado.
   ===================================================================== */
const FASES = [
  { id:"projeto", label:"Projeto", itens:[
    "Levantamento topográfico","Memorial descritivo","Projeto executivo (plantas)",
    "Planilha orçamentária (SINAPI)","Cronograma físico-financeiro","ART/RRT do projeto" ]},
  { id:"aprovacoes", label:"Aprovações / Documentação", itens:[
    "Protocolo na Prefeitura (alvará)","Aprovação Corpo de Bombeiros (CBMSC)",
    "Aprovação CELESC (se rede elétrica)","Licença ambiental (se aplicável)","Anuência concessionária água/esgoto" ]},
  { id:"convenio", label:"Convênio / Recurso", itens:[
    "Cadastro na plataforma (Transferegov/SICONV)","Elaboração do Plano de Trabalho",
    "Aprovação do convênio","Publicação / assinatura","Liberação da 1ª parcela" ]},
  { id:"licitacao", label:"Licitação", itens:[
    "Termo de Referência","Pesquisa de preços","Elaboração do edital","Parecer jurídico",
    "Publicação do edital","Sessão pública","Julgamento de recursos","Homologação","Assinatura do contrato" ]},
  { id:"obra", label:"Obra (Execução)", itens:[
    "Ordem de Serviço emitida","Diário de obra iniciado","1ª medição","2ª medição","3ª medição","Relatório de fiscalização" ]},
  { id:"finalizacao", label:"Finalização / Entrega", itens:[
    "Termo de Recebimento Provisório","Termo de Recebimento Definitivo","As-built",
    "Prestação de contas (se convênio)","Garantia registrada" ]},
];
const TIPOS_FLUXO = ['Pavimentação','Drenagem','Edificação pública','Praça / Área de lazer','Saneamento','Reforma / Ampliação','Outro'];
const TIPO_FLUXO_PARA_BDI = { 'Pavimentação':'pavimentacao', 'Drenagem':'pavimentacao', 'Praça / Área de lazer':'pavimentacao', 'Saneamento':'agua_esgoto' };
let FLUXO_ABA_FASE = null;

function fluxoChecklistPadrao(){
  const c = {}; FASES.forEach(f=>{ c[f.id] = f.itens.map(t=>({ item:t, concluido:false, data:'' })); }); return c;
}
function fluxoPadrao(o){
  const tipo = o && o.tipoObra === 'pavimentacao' ? 'Pavimentação' : (o && o.tipoObra === 'agua_esgoto' ? 'Saneamento' : 'Edificação pública');
  return { tipo, local:'', faseAtual:'projeto', dataInicioFase: new Date().toISOString().slice(0,10),
    prazoFinalPrevisto:'', observacoes:'', checklists: fluxoChecklistPadrao() };
}
function fluxoGarantir(o){
  o.extras = o.extras || {};
  if(!o.extras.fluxo) o.extras.fluxo = fluxoPadrao(o);
  const f = o.extras.fluxo;
  f.checklists = f.checklists || {};
  FASES.forEach(fa=>{ if(!Array.isArray(f.checklists[fa.id])) f.checklists[fa.id] = fa.itens.map(t=>({ item:t, concluido:false, data:'' })); });
  if(!FASES.some(fa=>fa.id===f.faseAtual)) f.faseAtual = 'projeto';
  return f;
}
// Mesma regra do EngFluxo original: concluída quando a fase final está toda marcada;
// senão, pelo prazo final previsto (vencido = atrasado; até 7 dias = atenção).
function fluxoStatus(f){
  if(!f) return 'em-dia';
  const fim = FASES[FASES.length-1].id;
  const itensFim = (f.checklists && f.checklists[fim]) || [];
  if(f.faseAtual === fim && itensFim.length && itensFim.every(i=>i.concluido)) return 'concluida';
  if(!f.prazoFinalPrevisto) return 'em-dia';
  const hoje = new Date(); hoje.setHours(0,0,0,0);
  const dias = Math.floor((new Date(f.prazoFinalPrevisto + 'T00:00:00') - hoje) / 86400000);
  if(dias < 0) return 'atrasado';
  if(dias <= 7) return 'atencao';
  return 'em-dia';
}
function fluxoProgresso(f){
  let t = 0, k = 0;
  if(f && f.checklists) FASES.forEach(fa=>(f.checklists[fa.id]||[]).forEach(i=>{ t++; if(i.concluido) k++; }));
  return t ? Math.round(k/t*100) : 0;
}
function fluxoLabelFase(id){ const f = FASES.find(x=>x.id===id); return f ? f.label : (id||'—'); }
const FLUXO_STATUS_LABEL = { 'em-dia':'Em dia', 'atencao':'Atenção', 'atrasado':'Atrasado', 'concluida':'Concluída' };
function fluxoData(iso){ if(!iso) return ''; const [y,m,d] = String(iso).slice(0,10).split('-'); return `${d}/${m}/${y}`; }

/* ---------------------- PAINEL GERAL ---------------------- */
function renderPainel(){
  const grid = document.getElementById('painelGrid'); if(!grid) return;
  const fFase = document.getElementById('pfFase').value, fStatus = document.getElementById('pfStatus').value;
  const fResp = document.getElementById('pfResp').value, fTexto = normalizarTxt(document.getElementById('pfTexto').value);
  const lista = OBRAS.map(o=>{ const f = o.fluxo || fluxoPadrao(o); return { o, f, status: fluxoStatus(f), prog: fluxoProgresso(f) }; });
  // filtros (opções montadas a partir dos dados)
  const resps = Array.from(new Set(OBRAS.map(o=>o.responsavel).filter(Boolean))).sort();
  const selR = document.getElementById('pfResp');
  selR.innerHTML = '<option value="">Todos os responsáveis</option>' + resps.map(r=>`<option ${r===fResp?'selected':''}>${escH(r)}</option>`).join('');
  const filtrada = lista.filter(x=>{
    if(fFase && x.f.faseAtual !== fFase) return false;
    if(fStatus && x.status !== fStatus) return false;
    if(fResp && x.o.responsavel !== fResp) return false;
    if(fTexto && !normalizarTxt((x.o.nome||'') + ' ' + (x.f.local||'') + ' ' + (x.o.municipio||'')).includes(fTexto)) return false;
    return true;
  });
  const ordem = { atrasado:0, atencao:1, 'em-dia':2, concluida:3 };
  filtrada.sort((a,b)=> ordem[a.status]-ordem[b.status] || String(a.o.nome).localeCompare(String(b.o.nome),'pt-BR'));
  grid.innerHTML = filtrada.map(x=>`
    <div class="pcard st-${x.status}" onclick="abrirObraDoPainel(${jsA(x.o.id)})">
      <div class="pcard-top"><h3>${escH(x.o.nome||'(sem nome)')}</h3><span class="pbadge ${x.status}">${FLUXO_STATUS_LABEL[x.status]}</span></div>
      <div class="pcard-tipo">${escH(x.f.tipo||'')} · ${escH(x.f.local || x.o.municipio || 'local não informado')}</div>
      <div class="pcard-fase">${escH(fluxoLabelFase(x.f.faseAtual))}</div>
      <div class="pcard-meta">
        <div><b>Responsável:</b> ${escH(x.o.responsavel||'—')}</div>
        <div><b>Previsão de conclusão:</b> ${x.f.prazoFinalPrevisto ? fluxoData(x.f.prazoFinalPrevisto) : 'não definida'}</div>
        <div><b>Orçamento:</b> ${x.o.total > 0 ? fmtMoney(x.o.total) : (x.o.valorInformado > 0 ? fmtMoney(x.o.valorInformado) + ' <span class="tag" title="Valor digitado na aba Acompanhamento (orçamento feito fora do sistema)">informado</span>' : '—')}${x.o.convenio ? ' · ' + escH(x.o.convenio) : ''}</div>
      </div>
      <div class="pprog"><div style="width:${fisicoDe(x.f) != null ? fisicoDe(x.f) : x.prog}%"></div></div>
      <div class="pcard-rodape">${fisicoDe(x.f) != null ? `<b>${String(fisicoDe(x.f)).replace('.',',')}% executado (físico)</b> · ` : ''}${x.prog}% do checklist · atualizada ${x.o.atualizadoEm ? new Date(x.o.atualizadoEm).toLocaleDateString('pt-BR') : ''}</div>
    </div>`).join('');
  document.getElementById('painelVazio').style.display = filtrada.length ? 'none' : 'block';
  const atrasadas = lista.filter(x=>x.status==='atrasado').length, atencao = lista.filter(x=>x.status==='atencao').length;
  const andamento = lista.filter(x=>x.status!=='concluida').length;
  const totalOrc = lista.filter(x=>x.status!=='concluida').reduce((s,x)=>s+valorPainelObra(x.o),0);
  document.getElementById('painelResumo').innerHTML = `
    <div class="t"><div class="lbl">Obras / projetos</div><div class="v">${lista.length}</div></div>
    <div class="t"><div class="lbl">Em andamento</div><div class="v">${andamento}</div></div>
    <div class="t"><div class="lbl">Concluídas</div><div class="v" style="color:#9BD15A">${lista.length - andamento}</div></div>
    <div class="t"><div class="lbl">Atenção</div><div class="v" style="color:#E3C34A">${atencao}</div></div>
    <div class="t"><div class="lbl">Atrasadas</div><div class="v" style="color:#F08A7A">${atrasadas}</div></div>
    <div class="t hi"><div class="lbl">Orçado em andamento (c/ BDI)</div><div class="v">${fmtMoney(totalOrc)}</div></div>`;
}
function popularFiltroFases(){
  const s = document.getElementById('pfFase'); if(!s || s.options.length > 1) return;
  s.innerHTML = '<option value="">Todas as fases</option>' + FASES.map(f=>`<option value="${f.id}">${f.label}</option>`).join('');
}
async function abrirObraDoPainel(id){
  await selecionarObra(id);
  mudarAba('pagina-acompanhamento');
}
async function novaObraDoPainel(){
  await criarNovaObra(true);
  mudarAba('pagina-obra');
}

/* ---------------------- PERFIS DE ACESSO ----------------------
   editor          = equipe técnica (tudo)
   acompanhamento  = vê o Painel e o Acompanhamento; marca checklist, datas e fase (salva só o acompanhamento)
   visualizador    = vê o Painel e o Acompanhamento, sem alterar nada
   O servidor também bloqueia (não é só a tela). */
const PERFIS_LABEL = { editor:'Equipe técnica', acompanhamento:'Acompanhamento', visualizador:'Consulta' };
const ABAS_RESTRITO = ['pagina-painel', 'pagina-acompanhamento', 'pagina-conta'];
function perfilUsuario(){ return !USUARIO ? 'editor' : (USUARIO.admin ? 'editor' : (PERFIS_LABEL[USUARIO.perfil] ? USUARIO.perfil : 'editor')); }
function podeEditar(){ return perfilUsuario() === 'editor'; }
function podeChecklist(){ return perfilUsuario() !== 'visualizador'; }
function aplicarPerfilNaTela(){
  const restrito = !podeEditar();
  document.body.classList.toggle('perfil-restrito', restrito);
  document.querySelectorAll('.aba-btn').forEach(b=>{
    if(b.id === 'abaEquipeBtn') return;
    b.style.display = (!restrito || ABAS_RESTRITO.includes(b.dataset.pagina)) ? '' : 'none';
  });
  // Minha Conta: perfis restritos não imprimem, então logo/cores não interessam
  const conta = document.getElementById('pagina-conta');
  if(conta) conta.querySelectorAll('.cartao:not(.cartao-sempre)').forEach(c=>{ c.style.display = restrito ? 'none' : ''; });
  const av = document.getElementById('contaRestritoAviso'); if(av) av.remove();
  if(restrito && conta){
    conta.insertAdjacentHTML('afterbegin', `<div class="cartao" id="contaRestritoAviso" style="display:block !important;"><div class="cartao-corpo"><b>Seu acesso: ${escH(PERFIS_LABEL[perfilUsuario()])}.</b>
      <p class="obs" style="margin-bottom:0;">${perfilUsuario()==='acompanhamento' ? 'Você vê o painel de obras e pode marcar o checklist, as datas e a fase de cada obra.' : 'Você pode consultar o painel de obras e o checklist de cada obra.'} Orçamentos, BDI e valores são alterados só pela equipe técnica. Para mudar seu acesso, fale com o administrador.</p></div></div>`);
  }
}
// Perfil "acompanhamento": grava só o acompanhamento da obra (rota própria no servidor).
async function salvarFluxoAtual(silencioso){
  const o = CURRENT_OBRA; if(!o || !podeChecklist()) return;
  try{
    const f = fluxoGarantir(o);
    const r = await apiFetch('/api/obras/' + o.id + '/fluxo', { method:'PUT', body: JSON.stringify({ fluxo: f }) });
    const idx = OBRAS.findIndex(x=>x.id===o.id);
    if(idx >= 0) OBRAS[idx] = { ...OBRAS[idx], fluxo: f, atualizadoEm: r.atualizadoEm };
    document.getElementById('statusSync').textContent = 'Acompanhamento salvo às ' + new Date().toLocaleTimeString('pt-BR');
    if(silencioso !== true) toast('Acompanhamento salvo.');
  }catch(e){ toast('Não foi possível salvar: ' + e.message, true); }
}

/* ---------------------- ACOMPANHAMENTO DA OBRA ATUAL ---------------------- */
let _fluxoTimer = null;
function fluxoAgendarSalvar(){ if(!podeChecklist()) return; clearTimeout(_fluxoTimer); _fluxoTimer = setTimeout(()=>salvarObraAtual(true), 600); }
function fluxoCampo(campo, valor){
  const f = fluxoGarantir(CURRENT_OBRA);
  f[campo] = valor;
  if(campo === 'faseAtual'){ FLUXO_ABA_FASE = valor; f.dataInicioFase = new Date().toISOString().slice(0,10); }
  renderAcompanhamento(); fluxoAgendarSalvar();
}
function fluxoMarcar(fase, i, marcado){
  const it = fluxoGarantir(CURRENT_OBRA).checklists[fase][i]; if(!it) return;
  it.concluido = !!marcado;
  if(it.concluido && !it.data) it.data = new Date().toISOString().slice(0,10);
  renderAcompanhamento(); fluxoAgendarSalvar();
}
function fluxoDataItem(fase, i, v){ const it = fluxoGarantir(CURRENT_OBRA).checklists[fase][i]; if(it){ it.data = v; fluxoAgendarSalvar(); } }
function fluxoRemoverItem(fase, i){
  const lista = fluxoGarantir(CURRENT_OBRA).checklists[fase];
  if(!confirm(`Remover "${lista[i].item}" do checklist desta obra?`)) return;
  lista.splice(i,1); renderAcompanhamento(); fluxoAgendarSalvar();
}
function fluxoAdicionarItem(){
  const inp = document.getElementById('fluxoNovoItem'); const t = inp.value.trim(); if(!t) return;
  const f = fluxoGarantir(CURRENT_OBRA); const fase = FLUXO_ABA_FASE || f.faseAtual;
  f.checklists[fase].push({ item:t, concluido:false, data:'' }); inp.value = '';
  renderAcompanhamento(); fluxoAgendarSalvar();
}
function fluxoAvancarFase(){
  const f = fluxoGarantir(CURRENT_OBRA);
  const i = FASES.findIndex(x=>x.id===f.faseAtual);
  if(i < 0 || i >= FASES.length-1) return;
  const pend = (f.checklists[f.faseAtual]||[]).filter(x=>!x.concluido).length;
  if(pend && !confirm(`Ainda há ${pend} item(ns) pendente(s) na fase "${FASES[i].label}". Avançar mesmo assim?`)) return;
  fluxoCampo('faseAtual', FASES[i+1].id);
}
// Vínculos com o que já existe no sistema (só indicação — quem marca o item é o usuário).
function fluxoDicaSistema(item){
  const o = CURRENT_OBRA, t = normalizarTxt(item);
  if(t.includes('planilha orcamentaria')){
    return o.itens.length ? `<span class="fdica" onclick="mudarAba('pagina-orcamento')">no sistema: ${o.itens.length} itens · ${fmtMoney(o.itens.reduce((s,i)=>s+i.custoTotal,0))}</span>` : `<span class="fdica vazia" onclick="mudarAba('pagina-orcamento')">orçamento ainda vazio</span>`;
  }
  if(t.includes('cronograma fisico')){
    const g = gruposComItens().filter(x=>x.itens.length);
    const ok = g.length && g.every(x=>Math.round((o.cronograma.porGrupo[x.nome]||[]).reduce((s,v)=>s+num(v),0))===100);
    return `<span class="fdica ${ok?'':'vazia'}" onclick="mudarAba('pagina-cronograma')">${ok ? 'cronograma fechado em 100%' : 'cronograma incompleto'}</span>`;
  }
  if(t.includes('art/rrt')) return `<span class="fdica" onclick="mudarAba('pagina-art')">assistente de ART</span>`;
  if(t.includes('memorial') && o.extras && o.extras.pav && o.extras.pav.segmentos.length) return `<span class="fdica" onclick="mudarAba('pagina-segmentos')">memória de cálculo disponível</span>`;
  return '';
}
// Valor do Painel: orçamento do sistema; se não houver, o valor informado manualmente.
function valorPainelObra(o){ return num(o.total) > 0 ? num(o.total) : num(o.valorInformado); }
async function acompValorInformado(v){
  const o = CURRENT_OBRA; o.extras = o.extras || {};
  const t = String(v).replace(/[R$\s]/g,''); const n = Math.max(0, num(t.includes(',') ? t.replace(/\./g,'').replace(',','.') : t));
  if(n > 0) o.extras.valorInformado = Math.round(n*100)/100; else delete o.extras.valorInformado;
  await salvarObraAtual(true); renderAcompanhamento(); toast(n > 0 ? 'Valor do orçamento informado salvo.' : 'Valor informado removido.');
}
/* ---------- Execução real: % físico (medição em campo), valor contratado e valor medido ----------
   % físico fica no acompanhamento (fiscal pode atualizar); valores de contrato ficam em extras.contrato (só equipe técnica). */
function lerMoeda(v){ const t = String(v||'').replace(/[R$\s]/g,''); return Math.max(0, num(t.includes(',') ? t.replace(/\./g,'').replace(',','.') : t)); }
function moedaCampo(n){ return num(n) > 0 ? num(n).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2}) : ''; }
function fisicoDe(f){ return (f && f.percentualFisico != null && f.percentualFisico !== '') ? num(f.percentualFisico) : null; }
function acompFisico(v){
  const f = fluxoGarantir(CURRENT_OBRA);
  const t = String(v).replace(',','.').trim();
  if(t === ''){ f.percentualFisico = null; f.fisicoAtualizadoEm = ''; }
  else { const n = Math.min(100, Math.max(0, num(t))); f.percentualFisico = Math.round(n*10)/10; f.fisicoAtualizadoEm = new Date().toISOString().slice(0,10); }
  renderAcompanhamento(); fluxoAgendarSalvar();
}
async function acompContrato(campo, v){
  if(!podeEditar()) return;
  const o = CURRENT_OBRA; o.extras = o.extras || {};
  const c = o.extras.contrato = o.extras.contrato || {};
  const n = lerMoeda(v);
  if(n > 0) c[campo] = Math.round(n*100)/100; else delete c[campo];
  if(campo === 'valorMedido') c.medidoAtualizadoEm = n > 0 ? new Date().toISOString().slice(0,10) : '';
  await salvarObraAtual(true); renderAcompanhamento();
}
function blocoExecucaoReal(o, f){
  const c = (o.extras && o.extras.contrato) || {};
  const pf = fisicoDe(f);
  const ct = num(c.valorContratado), md = num(c.valorMedido);
  const ed = podeEditar();
  const campoValor = (campo, rotulo, val, extra) => `<div class="campo"><label>${rotulo}</label>
      ${ed ? `<input type="text" inputmode="decimal" value="${moedaCampo(val)}" placeholder="0,00" onchange="acompContrato('${campo}', this.value)">` : `<div class="campo-lido">${val > 0 ? fmtMoney(val) : '—'}</div>`}
      ${extra ? `<p class="obs">${extra}</p>` : ''}</div>`;
  return `<div style="border:1px solid var(--line);border-radius:8px;padding:10px 12px 2px;margin-bottom:12px;background:var(--paper-2, #f7f6f1);">
    <div style="font-weight:700;font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--ink);margin-bottom:6px;">Execução real da obra <span class="obs" style="text-transform:none;font-weight:400;letter-spacing:0;">— sai no relatório de obras</span></div>
    <div class="linha-tripla">
      <div class="campo"><label>% físico executado (medição em campo)</label>
        <input type="number" min="0" max="100" step="0.1" value="${pf != null ? pf : ''}" placeholder="ex.: 45" onchange="acompFisico(this.value)">
        <p class="obs">${pf != null ? `Atualizado em ${fluxoData(f.fisicoAtualizadoEm) || '—'}.` : 'Percentual real executado — não é o checklist.'}</p></div>
      ${campoValor('valorContratado', 'Valor contratado (R$)', ct, ed ? '' : 'Alterado só pela equipe técnica.')}
      ${campoValor('valorMedido', 'Valor medido acumulado (R$)', md,
        (ct > 0 && md > 0 ? `${(md/ct*100).toFixed(1).replace('.',',')}% do contrato · saldo ${fmtMoney(Math.max(0, ct-md))}` : '') + (c.medidoAtualizadoEm ? `${ct>0&&md>0?' · ':''}atualizado em ${fluxoData(c.medidoAtualizadoEm)}` : ''))}
    </div></div>`;
}
function renderAcompanhamento(){
  const cont = document.getElementById('acompCorpo'); if(!cont || !CURRENT_OBRA) return;
  const o = CURRENT_OBRA, f = fluxoGarantir(o);
  if(!FLUXO_ABA_FASE || !f.checklists[FLUXO_ABA_FASE]) FLUXO_ABA_FASE = f.faseAtual;
  const st = fluxoStatus(f), prog = fluxoProgresso(f);
  const idxFase = FASES.findIndex(x=>x.id===f.faseAtual);
  document.getElementById('acompStatus').innerHTML = `<span class="pbadge ${st}">${FLUXO_STATUS_LABEL[st]}</span> <span class="tag">${prog}% concluído</span>`;
  cont.innerHTML = `
    <div class="fases-linha">${FASES.map((fa,i)=>`<div class="fase-passo ${i<idxFase?'feita':(i===idxFase?'atual':'')}" title="${escH(fa.label)}"><span>${i+1}</span>${escH(fa.label)}</div>`).join('')}</div>
    <div class="linha-tripla">
      <div class="campo"><label>Fase atual</label><select onchange="fluxoCampo('faseAtual', this.value)">${FASES.map(fa=>`<option value="${fa.id}" ${fa.id===f.faseAtual?'selected':''}>${fa.label}</option>`).join('')}</select></div>
      <div class="campo"><label>Início da fase atual</label><input type="date" value="${escH(f.dataInicioFase||'')}" onchange="fluxoCampo('dataInicioFase', this.value)"></div>
      <div class="campo"><label>Previsão de conclusão total</label><input type="date" value="${escH(f.prazoFinalPrevisto||'')}" onchange="fluxoCampo('prazoFinalPrevisto', this.value)"></div>
    </div>
    <div class="linha-tripla">
      <div class="campo"><label>Tipo</label><select onchange="fluxoCampo('tipo', this.value)">${TIPOS_FLUXO.map(t=>`<option ${t===f.tipo?'selected':''}>${t}</option>`).join('')}</select></div>
      <div class="campo"><label>Local / endereço</label><input type="text" value="${escH(f.local||'')}" placeholder="Bairro, rua, referência" onchange="fluxoCampo('local', this.value.trim())"></div>
      <div class="campo"><label>Responsável · fonte de recurso</label><div class="campo-lido" ${podeEditar() ? `onclick="mudarAba('pagina-obra')" title="Editar na aba Obra"` : ''}>${escH(o.responsavel||'—')} · ${escH(convenioTexto()||'fonte não informada')}</div></div>
    </div>
    <div class="linha-tripla" style="${podeEditar() ? '' : 'display:none;'}">
      <div class="campo"><label>Valor do orçamento informado (R$, c/ BDI) — para obra orçada fora do sistema</label>
        <input type="text" inputmode="decimal" value="${num(o.extras&&o.extras.valorInformado)>0 ? num(o.extras.valorInformado).toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2}) : ''}" placeholder="ex.: 1.250.000,00" onchange="acompValorInformado(this.value)">
        <p class="obs">${o.itens.length ? 'Esta obra tem orçamento no sistema (' + fmtMoney(o.itens.reduce((s,i)=>s+num(i.custoTotal),0)) + ') — ele prevalece sobre o valor informado.' : 'Entra no total do Painel enquanto a obra estiver em andamento.'}</p></div>
    </div>
    ${blocoExecucaoReal(o, f)}
    <div class="campo"><label>Observações</label><textarea rows="2" placeholder="Pendências, contatos, informações relevantes…" onchange="fluxoCampo('observacoes', this.value)">${escH(f.observacoes||'')}</textarea></div>
    <div class="fase-abas">${FASES.map(fa=>{ const it = f.checklists[fa.id]||[]; const k = it.filter(x=>x.concluido).length;
      return `<button class="fase-aba ${fa.id===FLUXO_ABA_FASE?'ativa':''} ${it.length&&k===it.length?'completa':''}" onclick="FLUXO_ABA_FASE='${fa.id}';renderAcompanhamento()">${escH(fa.label)} <span>${k}/${it.length}</span></button>`; }).join('')}</div>
    <div class="checklist">${(f.checklists[FLUXO_ABA_FASE]||[]).map((it,i)=>`
      <div class="ck-item ${it.concluido?'feito':''}">
        <input type="checkbox" ${it.concluido?'checked':''} onchange="fluxoMarcar('${FLUXO_ABA_FASE}', ${i}, this.checked)">
        <div class="ck-texto">${escH(it.item)} ${fluxoDicaSistema(it.item)}</div>
        <input type="date" value="${escH(it.data||'')}" onchange="fluxoDataItem('${FLUXO_ABA_FASE}', ${i}, this.value)">
        <button class="rm-btn" title="Remover item" onclick="fluxoRemoverItem('${FLUXO_ABA_FASE}', ${i})">×</button>
      </div>`).join('') || '<div class="obs" style="padding:10px;">Nenhum item nesta fase.</div>'}</div>
    <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;">
      <input type="text" id="fluxoNovoItem" placeholder="Adicionar item a esta fase…" style="flex:1;min-width:200px;padding:8px 10px;border:1px solid var(--line);border-radius:6px;" onkeydown="if(event.key==='Enter') fluxoAdicionarItem()">
      <button class="btn ghost fino" onclick="fluxoAdicionarItem()">Adicionar</button>
      ${idxFase < FASES.length-1 ? `<button class="btn amber fino" onclick="fluxoAvancarFase()">Avançar para "${escH(FASES[idxFase+1].label)}" →</button>` : ''}
    </div>`;
  if(!podeChecklist()){   // perfil Consulta: só visualiza (abas das fases continuam navegáveis)
    cont.querySelectorAll('input, select, textarea, button').forEach(el=>{ if(!el.classList.contains('fase-aba')) el.disabled = true; });
    cont.querySelectorAll('.rm-btn, #fluxoNovoItem').forEach(el=>{ el.style.display = 'none'; });
    cont.querySelectorAll('.btn').forEach(el=>{ el.style.display = 'none'; });
  }
}

async function excluirObraAtual(){
  const o = CURRENT_OBRA; if(!o) return;
  const nome = prompt(`Excluir a obra "${o.nome}" com orçamento, trechos e acompanhamento?\nEsta ação não pode ser desfeita.\n\nDigite EXCLUIR para confirmar:`);
  if(nome !== 'EXCLUIR') return;
  try{
    await apiFetch('/api/obras/' + o.id, { method:'DELETE' });
    localStorage.removeItem('engorc_lastObra');
    CURRENT_OBRA = null;
    await carregarObras();
    mudarAba('pagina-painel');
    toast('Obra excluída.');
  }catch(e){ toast('Não foi possível excluir: ' + e.message, true); }
}
// Resumo usado na lista OBRAS (painel) após salvar, sem precisar recarregar do servidor.
function resumoPainelDaObra(o){
  return { fluxo: o.extras && o.extras.fluxo, total: o.itens.reduce((s,i)=>s+num(i.custoTotal),0),
    responsavel: o.responsavel, convenio: (o.extras && o.extras.convenio) || '', convenioOutro: (o.extras && o.extras.convenioOutro) || '',
    orgao: o.orgao || '', processo: o.processo || '', municipio: o.municipio || '', contrato: (o.extras && o.extras.contrato) || null,
    valorInformado: num(o.extras && o.extras.valorInformado), atualizadoEm: o.atualizadoEm || new Date().toISOString() };
}

/* ---------------------- IMPORTAR OBRAS DO ENGFLUXO ANTIGO (pasta /dados/*.json) ---------------------- */
function ehObraEngFluxo(x){ return x && typeof x === 'object' && x.checklists && x.faseAtual !== undefined && !Array.isArray(x.itens); }
async function importarEngFluxo(P, vincular, rel){
  const criadas = [];
  for(const ef of P.fluxos){
    const fluxo = { tipo: ef.tipo || 'Outro', local: ef.local || '', faseAtual: ef.faseAtual || 'projeto', dataInicioFase: ef.dataInicioFase || '',
      prazoFinalPrevisto: ef.prazoFinalPrevisto || '', observacoes: ef.observacoes || '', checklists: ef.checklists || {}, origemId: ef.id || null };
    const jaImportada = OBRAS.find(o=>o.fluxo && ef.id && o.fluxo.origemId === ef.id);
    if(jaImportada){ rel.avisos.push(`"${escH(ef.nome)}" já tinha sido importada antes (obra "${escH(jaImportada.nome)}") — ignorada.`); continue; }
    const mesmoNome = vincular ? OBRAS.find(o=>normalizarTxt(o.nome).trim() === normalizarTxt(ef.nome).trim()) : null;
    if(mesmoNome){
      const r = await apiFetch('/api/obras/' + mesmoNome.id); const o = migrarObra(r.obra);
      const atual = o.extras.fluxo;
      if(atual && fluxoProgresso(atual) > 0){ rel.avisos.push(`"${escH(o.nome)}" já tem acompanhamento preenchido no sistema — o do arquivo não foi aplicado.`); continue; }
      o.extras.fluxo = fluxo; fluxoGarantir(o);
      if(!o.responsavel && ef.responsavel) o.responsavel = ef.responsavel;
      if(!o.extras.convenio && ef.fonteRecurso) o.extras.convenio = ef.fonteRecurso;
      await apiFetch('/api/obras/' + o.id, { method:'PUT', body: JSON.stringify(o) });
      rel.info.push(`Acompanhamento de "${escH(ef.nome)}" vinculado à obra que já existia no sistema.`);
      criadas.push({ id:o.id, nome:o.nome, itens:o.itens.length, total: totalObra(o) });
      continue;
    }
    const o = novaObraDefault();
    o.nome = ef.nome || 'Obra importada do EngFluxo';
    o.tipoObra = TIPO_FLUXO_PARA_BDI[ef.tipo] || 'edificios';
    o.responsavel = ef.responsavel || o.responsavel;
    o.extras = { versao: VERSAO_FORMATO_OBRA, convenio: ef.fonteRecurso || '', fluxo, origemImportacao:{ sistema:'EngFluxo', arquivo:P.nome, em:new Date().toISOString() } };
    fluxoGarantir(o); calcularBdiDe(o);
    const r = await apiFetch('/api/obras', { method:'POST', body: JSON.stringify(o) });
    criadas.push({ id:r.obra.id, nome:o.nome, itens:0, total:0 });
  }
  if(criadas.length) rel.info.push(`${criadas.length} obra(s) do EngFluxo no sistema. As que vieram só com acompanhamento ficam com o orçamento vazio, pronto para ser montado.`);
  return criadas;
}

/* =====================================================================
   RELATÓRIO DE OBRAS (para Câmara de Vereadores, gabinete, imprensa…)
   Gera um documento para imprimir/salvar em PDF com o resumo por situação
   e o quadro de cada obra: etapa do processo, datas, prazo, andamento e valor.
   As situações vêm da fase do Acompanhamento:
     planejamento = Projeto / Aprovações / Convênio · licitação = Licitação
     execução = Obra (Execução) e Finalização ainda não concluída · concluída = checklist final completo
   ===================================================================== */
const SITUACOES_REL = [
  { id:'execucao',     label:'Em execução' },
  { id:'licitacao',    label:'Em licitação' },
  { id:'planejamento', label:'Em projeto / planejamento' },
  { id:'concluida',    label:'Concluídas' },
];
function situacaoRelatorio(f, status){
  if(status === 'concluida') return 'concluida';
  if(f.faseAtual === 'obra' || f.faseAtual === 'finalizacao') return 'execucao';
  if(f.faseAtual === 'licitacao') return 'licitacao';
  return 'planejamento';
}
// Data marcada num item do checklist (procura pelo texto do item, sem depender da posição).
function relDataItem(f, faseId, regex){
  const it = ((f.checklists && f.checklists[faseId]) || []).find(i=>regex.test(normalizarTxt(i.item||'')));
  return it && it.concluido ? (it.data || 'sim') : '';
}
function relEtapaProcesso(f){
  const itens = (f.checklists && f.checklists[f.faseAtual]) || [];
  const feitos = itens.filter(i=>i.concluido);
  const ultimo = feitos[feitos.length-1];
  const proximo = itens.find(i=>!i.concluido);
  return { fase: fluxoLabelFase(f.faseAtual), ultimo, proximo, feitos: feitos.length, total: itens.length };
}
function relDataTxt(d){ return !d ? '—' : (d === 'sim' ? 'sem data' : fluxoData(d)); }
function relLerPref(){ try{ return JSON.parse(localStorage.getItem('engfluxo_rel_pref') || '{}'); }catch(e){ return {}; } }
function relSalvarPref(p){ try{ localStorage.setItem('engfluxo_rel_pref', JSON.stringify(p)); }catch(e){} }

function abrirRelatorioObras(){
  let ov = document.getElementById('relatorioOverlay');
  if(!ov){
    ov = document.createElement('div'); ov.id = 'relatorioOverlay';
    ov.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(7,49,25,.55);align-items:center;justify-content:center;z-index:1500;padding:16px;';
    document.body.appendChild(ov);
  }
  const p = relLerPref();
  const marcado = (k, padrao)=> (p[k] === undefined ? padrao : p[k]) ? 'checked' : '';
  const sit = p.situacoes || SITUACOES_REL.map(s=>s.id);
  ov.innerHTML = `<div style="background:var(--paper);border-radius:10px;padding:22px 24px;max-width:560px;width:100%;max-height:92vh;overflow:auto;box-shadow:0 20px 60px rgba(0,0,0,.35);">
    <div style="font-family:var(--disp);font-weight:700;font-size:19px;color:var(--ink);margin-bottom:4px;">Relatório de obras</div>
    <p class="obs" style="margin-top:0;">Gera um documento para imprimir ou salvar em PDF com a situação das obras cadastradas no Painel.</p>
    <div class="campo"><label>Título</label><input type="text" id="rel_titulo" value="${escH(p.titulo || 'Relatório de Situação das Obras')}"></div>
    <div class="campo"><label>Referência / finalidade (opcional)</label><input type="text" id="rel_ref" placeholder="ex.: Resposta ao Pedido de Informação nº 12/2026 — Câmara de Vereadores" value=""></div>
    <div class="campo"><label>Situações incluídas</label>
      <div style="display:flex;flex-wrap:wrap;gap:6px 16px;">${SITUACOES_REL.map(s=>`<label style="font-weight:400;text-transform:none;letter-spacing:0;"><input type="checkbox" class="rel_sit" value="${s.id}" ${sit.includes(s.id)?'checked':''} style="width:auto;margin-right:5px;">${s.label}</label>`).join('')}</div></div>
    <div class="campo"><label>Incluir no relatório</label>
      <div style="display:flex;flex-wrap:wrap;gap:6px 16px;">
        <label style="font-weight:400;text-transform:none;letter-spacing:0;"><input type="checkbox" id="rel_valores" ${marcado('valores',true)} style="width:auto;margin-right:5px;">Valores orçados</label>
        <label style="font-weight:400;text-transform:none;letter-spacing:0;"><input type="checkbox" id="rel_recurso" ${marcado('recurso',true)} style="width:auto;margin-right:5px;">Fonte de recurso</label>
        <label style="font-weight:400;text-transform:none;letter-spacing:0;"><input type="checkbox" id="rel_processo" ${marcado('processo',true)} style="width:auto;margin-right:5px;">Nº do processo</label>
        <label style="font-weight:400;text-transform:none;letter-spacing:0;"><input type="checkbox" id="rel_obs" ${marcado('obs',true)} style="width:auto;margin-right:5px;">Observações de cada obra</label>
        <label style="font-weight:400;text-transform:none;letter-spacing:0;"><input type="checkbox" id="rel_filtros" ${marcado('filtros',false)} style="width:auto;margin-right:5px;">Só as obras do filtro atual do Painel</label>
      </div>
      <p class="obs" style="margin:4px 0 0;">As observações saem como estão escritas na aba Acompanhamento de cada obra — confira se não há anotação interna antes de enviar.</p></div>
    <div class="linha-dupla">
      <div class="campo"><label>Assina</label><input type="text" id="rel_assina" value="${escH(p.assina || (USUARIO && USUARIO.nome) || '')}"></div>
      <div class="campo"><label>Cargo</label><input type="text" id="rel_cargo" value="${escH(p.cargo || '')}" placeholder="ex.: Gerente de Engenharia — SEINFRA"></div>
    </div>
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:6px;">
      <button class="btn ghost" onclick="document.getElementById('relatorioOverlay').style.display='none'">Cancelar</button>
      <button class="btn amber" onclick="gerarRelatorioObras()">🖨️ Gerar relatório</button>
    </div></div>`;
  ov.style.display = 'flex';
}

function relObrasSelecionadas(usarFiltros){
  let lista = OBRAS.map(o=>{ const f = o.fluxo || fluxoPadrao(o); const status = fluxoStatus(f); return { o, f, status, prog: fluxoProgresso(f), sit: situacaoRelatorio(f, status) }; });
  if(usarFiltros){
    const fFase = document.getElementById('pfFase').value, fStatus = document.getElementById('pfStatus').value;
    const fResp = document.getElementById('pfResp').value, fTexto = normalizarTxt(document.getElementById('pfTexto').value);
    lista = lista.filter(x=>(!fFase || x.f.faseAtual === fFase) && (!fStatus || x.status === fStatus) && (!fResp || x.o.responsavel === fResp)
      && (!fTexto || normalizarTxt((x.o.nome||'') + ' ' + (x.f.local||'') + ' ' + (x.o.municipio||'')).includes(fTexto)));
  }
  return lista;
}
function relRecurso(o){ if(!o.convenio) return '—'; return o.convenio === 'Outro' ? (o.convenioOutro || 'Outro') : o.convenio + (o.convenioOutro ? ' — ' + o.convenioOutro : ''); }

function gerarRelatorioObras(){
  const op = {
    titulo: document.getElementById('rel_titulo').value.trim() || 'Relatório de Situação das Obras',
    ref: document.getElementById('rel_ref').value.trim(),
    situacoes: Array.from(document.querySelectorAll('.rel_sit')).filter(c=>c.checked).map(c=>c.value),
    valores: document.getElementById('rel_valores').checked, recurso: document.getElementById('rel_recurso').checked,
    processo: document.getElementById('rel_processo').checked, obs: document.getElementById('rel_obs').checked,
    filtros: document.getElementById('rel_filtros').checked,
    assina: document.getElementById('rel_assina').value.trim(), cargo: document.getElementById('rel_cargo').value.trim(),
  };
  if(!op.situacoes.length){ toast('Marque pelo menos uma situação.', true); return; }
  relSalvarPref({ titulo: op.titulo, situacoes: op.situacoes, valores: op.valores, recurso: op.recurso, processo: op.processo, obs: op.obs, filtros: op.filtros, assina: op.assina, cargo: op.cargo });
  const todas = relObrasSelecionadas(op.filtros);
  const lista = todas.filter(x=>op.situacoes.includes(x.sit));
  if(!lista.length){ toast('Nenhuma obra nas situações escolhidas.', true); return; }
  document.getElementById('relatorioOverlay').style.display = 'none';
  dispararImpressao(montarRelatorioObras(lista, op));
}

function montarRelatorioObras(lista, op){
  const agora = new Date();
  const dataLonga = agora.toLocaleDateString('pt-BR', { day:'2-digit', month:'long', year:'numeric' });
  const valor = x => valorPainelObra(x.o);
  const informado = x => !(num(x.o.total) > 0) && num(x.o.valorInformado) > 0;
  const PRAZO = { 'em-dia':'Em dia', atencao:'Atenção (≤ 7 dias)', atrasado:'Atrasada', concluida:'Concluída' };
  let usouInformado = false;
  // ---- quadro resumo
  const contr = x => num(x.o.contrato && x.o.contrato.valorContratado), medi = x => num(x.o.contrato && x.o.contrato.valorMedido);
  const temContrato = op.valores && lista.some(x=>contr(x) > 0 || medi(x) > 0);
  const somaCols = g => `<td class="num">${fmtMoney(g.reduce((t,x)=>t+valor(x),0))}</td>` + (temContrato ? `<td class="num">${fmtMoney(g.reduce((t,x)=>t+contr(x),0))}</td><td class="num">${fmtMoney(g.reduce((t,x)=>t+medi(x),0))}</td>` : '');
  const linhasResumo = SITUACOES_REL.filter(s=>op.situacoes.includes(s.id)).map(s=>{
    const g = lista.filter(x=>x.sit === s.id);
    return `<tr><td>${s.label}</td><td class="num">${g.length}</td>${op.valores ? somaCols(g) : ''}</tr>`;
  }).join('');
  const exec = lista.filter(x=>x.sit === 'execucao');
  const prazoExec = exec.length ? `<p style="font-size:10.5px;margin:6px 0 0;">Das ${exec.length} obra(s) em execução: <b>${exec.filter(x=>x.status==='em-dia' && x.f.prazoFinalPrevisto).length}</b> dentro do prazo,
      <b>${exec.filter(x=>x.status==='atencao').length}</b> com prazo terminando em até 7 dias, <b>${exec.filter(x=>x.status==='atrasado').length}</b> com prazo vencido
      e <b>${exec.filter(x=>!x.f.prazoFinalPrevisto).length}</b> sem previsão de término cadastrada.</p>` : '';
  const resumo = `<div style="font-weight:700;font-size:11px;text-transform:uppercase;margin:10px 0 4px;">Resumo</div>
    <table style="width:${temContrato ? '88%' : (op.valores ? '62%' : '42%')};"><thead><tr><th>Situação</th><th>Obras</th>${op.valores ? '<th>Valor orçado (c/ BDI)</th>' : ''}${temContrato ? '<th>Valor contratado</th><th>Valor medido</th>' : ''}</tr></thead>
    <tbody>${linhasResumo}<tr class="linha-total-geral"><td>Total</td><td class="num">${lista.length}</td>${op.valores ? somaCols(lista) : ''}</tr></tbody></table>${prazoExec}`;
  // ---- quadros por situação
  const ordemPrazo = { atrasado:0, atencao:1, 'em-dia':2, concluida:3 };
  let n = 0;
  const secoes = SITUACOES_REL.filter(s=>op.situacoes.includes(s.id)).map(s=>{
    const g = lista.filter(x=>x.sit === s.id).sort((a,b)=> ordemPrazo[a.status]-ordemPrazo[b.status] || String(a.o.nome).localeCompare(String(b.o.nome),'pt-BR'));
    if(!g.length) return '';
    const concl = s.id === 'concluida';
    const colunas = 6 + (concl ? 0 : 1) + (op.valores ? 1 : 0) + (op.recurso ? 1 : 0);
    const linhas = g.map(x=>{
      n++;
      const e = relEtapaProcesso(x.f);
      const inicio = relDataItem(x.f, 'obra', /ordem de servic/);
      const fim = relDataItem(x.f, 'finalizacao', /recebimento definitivo/) || relDataItem(x.f, 'finalizacao', /recebimento provisorio/);
      const edital = relDataItem(x.f, 'licitacao', /publicacao do edital/);
      if(informado(x)) usouInformado = true;
      const etapa = concl ? `Concluída${fim ? ' em ' + relDataTxt(fim) : ''}`
        : `<b>${escH(e.fase)}</b>${x.f.dataInicioFase ? ` <span style="color:#555;">(desde ${fluxoData(x.f.dataInicioFase)})</span>` : ''}
           ${e.ultimo ? `<br>Última etapa: ${escH(e.ultimo.item)}${e.ultimo.data ? ' — ' + fluxoData(e.ultimo.data) : ''}` : ''}
           ${e.proximo ? `<br>Próxima etapa: ${escH(e.proximo.item)}` : ''}
           ${s.id === 'licitacao' && edital ? `<br>Edital publicado: ${relDataTxt(edital)}` : ''}`;
      return `<tr style="break-inside:avoid;">
        <td>${n}</td>
        <td><b>${escH(x.o.nome || '(sem nome)')}</b><br><span style="color:#555;">${escH(x.f.tipo || '')}${x.f.local ? ' · ' + escH(x.f.local) : ''}</span>
          ${op.processo && x.o.processo ? `<br><span style="color:#555;">Processo: ${escH(x.o.processo)}</span>` : ''}
</td>
        <td>${etapa}</td>
        <td style="white-space:nowrap;">${relDataTxt(inicio)}</td>
        <td style="white-space:nowrap;">${concl ? relDataTxt(fim) : (x.f.prazoFinalPrevisto ? fluxoData(x.f.prazoFinalPrevisto) : 'não definida')}</td>
        ${concl ? '' : `<td style="white-space:nowrap;">${x.f.prazoFinalPrevisto ? PRAZO[x.status] : '—'}</td>`}
        <td class="num" style="white-space:nowrap;">${fisicoDe(x.f) != null ? String(fisicoDe(x.f)).replace('.',',') + '%' + (x.f.fisicoAtualizadoEm ? `<br><span style="color:#555;font-size:8.5px;">em ${fluxoData(x.f.fisicoAtualizadoEm)}</span>` : '') : '—'}</td>
        ${op.valores ? `<td style="white-space:nowrap;text-align:right;">${[
            valor(x) > 0 ? `Orçado: ${fmtMoney(valor(x))}${informado(x) ? '*' : ''}` : 'Orçado: —',
            contr(x) > 0 ? `Contratado: ${fmtMoney(contr(x))}` : '',
            medi(x) > 0 ? `Medido: ${fmtMoney(medi(x))}${contr(x) > 0 ? ` (${(medi(x)/contr(x)*100).toFixed(1).replace('.',',')}%)` : ''}` : ''
          ].filter(Boolean).join('<br>')}</td>` : ''}
        ${op.recurso ? `<td>${escH(relRecurso(x.o))}</td>` : ''}
      </tr>${op.obs && (x.f.observacoes||'').trim() ? `<tr class="rel-obs" style="break-inside:avoid;"><td></td><td colspan="${colunas - 1}" style="font-size:9.5px;background:#fafaf7;"><b>Observações:</b> ${escH(x.f.observacoes.trim()).replace(/\n/g,'<br>')}</td></tr>` : ''}`;
    }).join('');
    return `<table style="margin-top:14px;"><thead><tr><th colspan="${colunas}" style="background:transparent;color:#111;font-size:11.5px;text-align:left;padding:0 0 4px;border:none;">${s.label.toUpperCase()} (${g.length})</th></tr>
      <tr><th style="width:26px;">Nº</th><th>Obra / local</th><th>Etapa do processo</th><th>Início da execução</th>
        <th>${concl ? 'Conclusão' : 'Previsão de término'}</th>${concl ? '' : '<th>Prazo</th>'}<th>Executado (físico)</th>
        ${op.valores ? '<th>Valores</th>' : ''}${op.recurso ? '<th>Fonte de recurso</th>' : ''}</tr></thead>
      <tbody>${linhas}</tbody></table>`;
  }).join('');
  const notas = [
    'Situação conforme a fase registrada no acompanhamento de cada obra: "Em projeto / planejamento" reúne as fases de projeto, aprovações e convênio; "Em execução" reúne execução e finalização ainda não recebida.',
    '"Início da execução" é a data da Ordem de Serviço; "Conclusão" é a data do Termo de Recebimento. "—" indica que a etapa ainda não foi registrada.',
    '"Executado (físico)" é o percentual físico da obra informado pela fiscalização/medição, com a data da última atualização. "—" indica que ainda não foi informado.',
  ];
  if(op.valores) notas.push('"Orçado" é o valor do orçamento de referência, com BDI. "Contratado" e "Medido" (acumulado) são os valores informados no acompanhamento de cada obra; o percentual ao lado do medido é a proporção sobre o valor contratado.' + (usouInformado ? ' (*) Orçamento informado manualmente (elaborado fora do sistema).' : ''));
  notas.push(`Informações extraídas do sistema EngFluxo em ${agora.toLocaleDateString('pt-BR')} às ${agora.toLocaleTimeString('pt-BR', {hour:'2-digit', minute:'2-digit'})}.`);
  const orgao = (CURRENT_OBRA && CURRENT_OBRA.orgao) || (OBRAS.find(o=>o.orgao) || {}).orgao || '';
  const municipio = (CURRENT_OBRA && CURRENT_OBRA.municipio) || (OBRAS.find(o=>o.municipio) || {}).municipio || '';
  return `<style>@page{ size: A4 landscape; }</style>
  <div class="doc-impressao">
    ${cabecalhoImpressao()}
    <div class="faixa-titulo">${escH(op.titulo)}</div>
    <div class="info-obra"><b>${escH(orgao || 'Situação das obras')}</b> ${escH(municipio)}
      <div class="linha-info"><span>${op.ref ? escH(op.ref) : 'Situação das obras e projetos em acompanhamento'}</span><span>${escH(municipio)}${municipio ? ', ' : ''}${dataLonga}.</span></div></div>
    ${resumo}
    ${secoes}
    <div class="observacoes"><b>NOTAS:</b><br>${notas.map((t,i)=>`${i+1}) ${t}`).join('<br>')}</div>
    <div class="assinatura"><div class="linha"></div>${escH(op.assina)}${op.cargo ? '<br>' + escH(op.cargo) : ''}</div>
  </div>`;
}
