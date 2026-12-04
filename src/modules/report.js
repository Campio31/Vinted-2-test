import { app } from '../state.js';
import { $, LSg, LSs, avail, esc, eur, fd, ok, pad, profit, sold, title, today } from './core.js';
import { group, stats } from './dashboard.js';
import { sheetHead, showSheet } from './tools-index.js';
import { MOIS } from './gamification.js';
import { lastDay } from './fiscal.js';
import { colsSVG, delta, headHTML, kpis, pageCSS, shirtSVG, table } from './report-kit.js';

app.reportHTML = reportHTML;
app.openReport = openReport;
app.rapportCardHTML = rapportCardHTML;

/* --- bilan mensuel imprimable en PDF (carte dans le Bilan) --- */
function rapportCardHTML(){const d=new Date();d.setDate(1);d.setMonth(d.getMonth()-1);
 return`<button type="button" class="card minic" data-tool="rapport" data-lb="${esc(t('Bilan mensuel PDF'))}"><span class="l">${t('bilan mensuel')}</span><b>${esc(MOIS[d.getMonth()]+' '+d.getFullYear())}</b><span class="mini-s">${t('PDF pour ton comptable : ventes, dépenses, repères fiscaux')}</span></button>`}
/* v87 (R1) : page 1 = synthèse (grands chiffres face au mois d'avant, t-shirt « d'où vient chaque euro », semaines,
   meilleures pièces, plateformes, repères fiscaux) ; page 2 = le détail des ventes et des dépenses */
function monthData(m){const[y,mo]=m.split('-').map(Number),a=m+'-01',b=m+'-'+pad(lastDay(y,mo),2),S=app.P.filter(p=>sold(p)&&ok(p.dv)&&p.dv>=a&&p.dv<=b).sort((x,z)=>x.dv.localeCompare(z.dv)),dep=(app.DEP||[]).filter(d=>ok(d.date)&&d.date>=a&&d.date<=b).sort((x,z)=>x.date.localeCompare(z.date));
 return{y,mo,a,b,S,st:stats(S),dep,dt:dep.reduce((s,d)=>s+(d.montant||0),0)}}
function reportHTML(m){const D=monthData(m),{y,mo,S,st,dep,dt}=D,pmo=mo===1?12:mo-1,pm=(mo===1?y-1:y)+'-'+pad(pmo,2),P0=monthData(pm),pl0=MOIS[pmo-1],has0=P0.st.n>0||P0.dt>0;
 const ret=[];app.P.forEach(p=>(p.retours||[]).forEach(r=>{if(ok(r.d)&&r.d>=D.a&&r.d<=D.b)ret.push({p,r})}));const rt=ret.reduce((s,x)=>s+(x.r.p||0),0),cot=st.ca*(+app.cfg.tauxSoc||0)/100,pl=group(S,'canal').sort((x,z)=>z.ca-x.ca),bd=dep.reduce((o,d)=>{const k=d.cat||'Autre';o[k]=(o[k]||0)+(d.montant||0);return o},{}),stk=app.P.filter(avail),R=v=>eur(v),net=st.ben-dt;
 const K=kpis([{l:t('Chiffre d\'affaires'),v:R(st.ca),d:has0?delta(st.ca,P0.st.ca,0,pl0):''},{l:t('Résultat net du mois'),v:R(net),d:has0?delta(net,P0.st.ben-P0.dt,0,pl0):''},{l:t('Ventes'),v:st.n,d:has0?delta(st.n,P0.st.n,0,pl0):''},{l:t('Marge sur le chiffre d\'affaires'),v:st.ca?Math.round(st.marge*100)+' %':'—',d:has0&&st.ca&&P0.st.ca?delta(st.marge,P0.st.marge,1,pl0):''}]);
 const end=lastDay(y,mo),W=[[1,7],[8,14],[15,21],[22,28]].concat(end>28?[[29,end]]:[]),wk=W.map(([d0,d1])=>{const L=S.filter(p=>{const d=+p.dv.slice(8,10);return d>=d0&&d<=d1}),ca=L.reduce((s,p)=>s+(p.pv||0),0);return{l:d0+'–'+d1,v:ca,tag:L.length?eur(ca).replace(/,00/,''):''}});
 const top=S.slice().sort((p,q)=>profit(q)-profit(p)).slice(0,3);
 const page1=`${K}<div class="r2 rkeep"><div><h4>${t('D\'où vient chaque euro')}</h4>${st.ca?shirtSVG(st.ca,[[t('Achat des pièces'),st.cost,'#4F74AE'],[t('Frais de vente'),st.fr,'#8A9099'],[t('Dépenses'),dt,'#E8A33D']],st.ca-st.cost-st.fr-dt):'<p>'+t('Aucune vente ce mois-ci.')+'</p>'}</div><div><h4>${t('Chiffre d\'affaires par semaine')}</h4>${colsSVG(wk)}</div></div>
 <div class="r2 rkeep"><div><h4>${t('Tes meilleures pièces')}</h4>${top.length?`<table class="rt">${top.map((p,i)=>`<tr><td>${i+1}. ${esc(title(p))}<br><small style="color:#666">${esc(tv(p.canal||'Vinted'))} · ${t('vendu {p}',{p:R(p.pv)})}</small></td><td>+${R(profit(p))}</td></tr>`).join('')}</table>`:'<p>—</p>'}</div>
 <div>${pl.length?`<h4>${t('Par plateforme')}</h4><table class="rt">${pl.map(g=>`<tr><td>${esc(tv(g.k))} · ${tn(g.n,'vente','ventes')}</td><td>${R(g.ca)}</td></tr>`).join('')}</table>`:''}
 <h4>${t('Repères fiscaux')}</h4><table class="rt"><tr><td>${t('Chiffre d\'affaires à déclarer')}</td><td>${R(st.ca)}</td></tr><tr><td>${t('Cotisations estimées ({p} %)',{p:String(app.cfg.tauxSoc||0).replace('.',app.DS)})}</td><td>${R(cot)}</td></tr>${ret.length?`<tr><td>${t('Retours ({n})',{n:ret.length})}</td><td>${R(rt)}</td></tr>`:''}</table></div></div>
 <h4>${t('Résumé')}</h4><table class="rt rkeep"><tr><td>${t('Chiffre d\'affaires')}</td><td>${R(st.ca)}</td></tr><tr><td>${t('Coût d\'achat des pièces vendues')}</td><td>−${R(st.cost)}</td></tr><tr><td>${t('Frais de vente')}</td><td>−${R(st.fr)}</td></tr><tr class="tt"><td>${t('Bénéfice sur les pièces')}</td><td>${R(st.ben)}</td></tr><tr><td>${t('Dépenses hors pièces')}</td><td>−${R(dt)}</td></tr><tr class="tt"><td>${t('Résultat net du mois')}</td><td>${R(net)}</td></tr><tr><td>${t('Panier moyen')}</td><td>${R(st.panier)}</td></tr></table>`;
 const tot=(cs,txt,v)=>`<tr class="tt"><td colspan="${cs}">${txt}</td><td>${v}</td></tr>`;
 const page2=`<div class="rpb"><h4>${t('Détail des ventes')}</h4>${S.length?table('',[t('Date'),t('Pièce'),t('Plateforme'),t('Prix'),t('Frais'),t('Bénéfice')],S.map(p=>`<tr><td>${fd(p.dv)}</td><td>${esc(title(p))}${p.code?' · '+esc(p.code):''}</td><td>${esc(tv(p.canal||'Vinted'))}</td><td>${R(p.pv)}</td><td>${R(p.frais||0)}</td><td>${R(profit(p))}</td></tr>`).join(''),`<tr class="tt"><td colspan="3">${t('Total')} · ${tn(st.n,'vente','ventes')}</td><td>${R(st.ca)}</td><td>${R(st.fr)}</td><td>${R(st.ben)}</td></tr>`):'<p>'+t('Aucune vente ce mois-ci.')+'</p>'}
 ${dep.length?`<h4>${t('Dépenses')}</h4>${table('',[t('Date'),t('Catégorie'),t('Note'),t('Montant')],dep.map(d=>`<tr><td>${fd(d.date)}</td><td>${esc(tv(d.cat||'Autre'))}</td><td>${esc(d.note||'')}${d.photo?' '+t('(ticket conservé)'):''}</td><td>${R(d.montant)}</td></tr>`).join(''),tot(3,t('Total')+' · '+Object.entries(bd).map(([k,v])=>esc(tv(k))+' '+R(v)).join(' · '),R(dt)))}`:''}
 <p class="rpf">${t('Stock actuel : {n}, {p} d\'achat. Document généré par Syno à partir des données saisies : estimation non certifiée, à faire valider par un comptable.',{n:tn(stk.length,'pièce','pièces'),p:R(stk.reduce((s,p)=>s+(p.achat||0),0))})}</p></div>`;
 return`${pageCSS()}<div class="rp">${headHTML(t('Bilan mensuel'),MOIS[mo-1]+' '+y)}${page1}${page2}</div>`}
function openReport(){let m=LSg('rpM','')||(()=>{const d=new Date();d.setDate(1);d.setMonth(d.getMonth()-1);return d.getFullYear()+'-'+pad(d.getMonth()+1,2)})();
 const months=[];for(let i=0;i<7;i++){const d=new Date();d.setDate(1);d.setMonth(d.getMonth()-i);months.push(d.getFullYear()+'-'+pad(d.getMonth()+1,2))}if(!months.includes(m))m=months[1];
 const draw=()=>{showSheet(sheetHead(t('Bilan mensuel'))+`<div class="chips" style="margin-bottom:12px">${months.map(x=>`<button type="button" class="chip sm${x===m?' on':''}" data-rm="${x}">${new Date(2000,+x.slice(5)-1,15).toLocaleDateString(app.LOC,{month:'short'})} ${x.slice(0,4)}</button>`).join('')}</div><div class="acts" style="margin:0 0 12px"><button type="button" class="btn mint" id="rp_pdf">${t('Enregistrer en PDF')}</button></div><div class="hint" style="margin:0 0 12px">${t('Dans la fenêtre d\'impression, choisis « Enregistrer en PDF » (sur téléphone : Partager, puis Imprimer, puis pince pour agrandir et enregistrer).')}</div><div class="rpv">${app.reportHTML(m)}</div>`);
  $('shc').onclick=e=>{const b=e.target.closest('[data-rm]');if(b){m=b.dataset.rm;LSs('rpM',m);draw();return}if(e.target.closest('#rp_pdf'))printReport(m)}};draw()}
function printReport(m){let el=$('rpt');if(!el){el=document.createElement('div');el.id='rpt';document.body.appendChild(el)}if(app.printHTML){app.printHTML(app.reportHTML(m));return}el.innerHTML=app.reportHTML(m);document.body.classList.add('printing-r');const done=()=>{document.body.classList.remove('printing-r');window.removeEventListener('afterprint',done)};window.addEventListener('afterprint',done);setTimeout(()=>window.print(),80)}
