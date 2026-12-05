import { app } from '../state.js';
import { $, LSg, LSs, addDays, age, avail, days, dj, esc, ok, sold, today, eurR } from './core.js';
import { bilCtx, bilOk, bilRange, hbars, stats } from './dashboard.js';
import { addedIn, barsHTML, dim, mDr, mLong, mShort, monthProfit, prevM, soldIn as soldInM, sum, yearMonths } from './bilan-extra.js';
import { sheetHead, showSheet } from './tools-index.js';
import { closeSheet } from './piece-sheet.js';
import './bilan-plus.js';
import './bilan-interact.js';

/* ---------- Bilan : quatre onglets en haut, chacun avec sa couleur ---------- */
/* Général (rose), Finance (vert), Activité (bleu), Stock (orange). Les onglets prennent la place des filtres, qui passent juste dessous.
   Général garde le bénéfice net (avec le bénéfice du mois, stock acheté compris), les objectifs et le résumé, sur le fond rose de l'onglet.
   Finance, Activité et Stock montrent 6 indicateurs clés avec une flèche de hausse ou de baisse, puis leurs graphiques en petites vignettes rangées comme les indicateurs :
   un toucher agrandit un graphique, un toucher sur son titre le referme. Le dernier onglet et les graphiques ouverts sont retenus. */
/* v75 (proposition A, « tableau de bord pro ») : onglets soulignés et sobres, période en un seul bouton segmenté, 6 chiffres clés comparés
   à la période d'avant, sur la Vue d'ensemble un grand graphique sur 12 mois à côté de l'objectif, et des cartes à leur vraie taille
   (plus de vignettes réduites). Le bouton ⤢ d'une carte (ou son titre) l'ouvre en plein écran. Sur téléphone : tout sur une colonne, chiffres sur deux. */
/* v76 : 5e onglet « En cours » : les graphiques pas encore rangés (Dépenses, Six derniers mois, Seuil de rentabilité, Saisonnalité,
   Comparer deux périodes, Fournitures). Sur ordinateur, les cartes sont directement en grand (2 colonnes, pas de plein écran). */
/* v82 : onglets « Vinted » et « TikTok » : les chiffres clés et les graphiques d'une seule plateforme */
const TABS = [['g', 'Vue d\'ensemble'], ['m', 'Finance'], ['a', 'Activité'], ['s', 'Stock'], ['v', 'Vinted'], ['t', 'TikTok'], ['f', 'Fiscal'], ['c', 'En cours']];
/* v86 : la ligne fiscale devient l'onglet « Fiscal » (ce n'est plus un outil) */
const PFK = { v: 'Vinted', t: 'TikTok Live' };
const pfOf = x => x.canal || 'Vinted';
const TAB_IDS = TABS.map(x => x[0]);
(() => {
  const css = TAB_IDS.map(x => `#dsh[data-bt="${x}"]>${TAB_IDS.filter(o => o !== x).map(o => `.bt-${o}`).join(`,#dsh[data-bt="${x}"]>`)}{display:none!important}`).join('')
    /* onglets soulignés */
    + '.bt5{display:flex;gap:2px;overflow-x:auto;width:100%;margin:0 0 12px;scrollbar-width:none;border-bottom:1px solid var(--line)}.bt5::-webkit-scrollbar{display:none}'
    + '.bt5 .chip{flex:0 0 auto;white-space:nowrap;min-height:44px;padding:0 12px;font-size:14px;font-weight:600;background:none!important;border:0!important;border-radius:0!important;border-bottom:2px solid transparent!important;margin:0 0 -1px;color:var(--mute)!important;box-shadow:none!important}'
    + '.bt5 .chip.on{color:var(--ink)!important;border-bottom-color:var(--ink)!important}'
    /* période : un bouton segmenté, puis Filtres */
    + '.bflt{display:flex;flex-wrap:wrap;gap:8px;align-items:center;width:100%;margin:0 0 4px}'
    + '.bseg{display:inline-flex;background:var(--soft);border-radius:12px;padding:3px;gap:2px}.bseg .chip{margin:0!important;border:0!important;background:none!important;min-height:36px;padding:0 14px;border-radius:9px!important;color:var(--mute)!important;font-weight:600;box-shadow:none}'
    + '.bseg .chip.on{background:var(--card)!important;color:var(--ink)!important;box-shadow:0 1px 3px rgba(0,0,0,.12)}'
    /* chiffres clés : libellé, valeur, évolution */
    + '#dsh>.btiles{grid-column:1/-1;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:0 0 14px}'
    + '#dsh .btiles .bkt{background:var(--card)!important;color:var(--ink)!important;border:1px solid var(--line);border-radius:14px;padding:12px 14px;gap:4px}'
    + '#dsh .btiles .bkt span{font-size:12.5px;font-weight:500;color:var(--mute)}#dsh .btiles .bkt b{font-size:22px;font-weight:800}'
    + '#dsh .btiles .bka{display:inline-flex;align-self:flex-start;padding:2px 8px;border-radius:999px;font-size:11.5px;font-weight:700;background:var(--soft);color:var(--mute);opacity:1;min-height:0}'
    + '#dsh .btiles .bka.ok{background:#E3F4EA;color:#17663C}#dsh .btiles .bka.ko{background:#FCE8E6;color:#A8231B}#dsh .btiles .bka:not(.up):not(.dn):not(.eq){visibility:hidden}'
    + ':root[data-theme="dark"] #dsh .btiles .bka.ok{background:#173B2A;color:#7FD8A8}:root[data-theme="dark"] #dsh .btiles .bka.ko{background:#3D1B1A;color:#F49A93}'
    /* Vue d'ensemble : grand graphique sur 12 mois et objectif côte à côte */
    + '#dsh>.bhero{grid-column:1/-1;display:grid;grid-template-columns:minmax(0,1fr);gap:12px;margin:0 0 14px}.bhero>.card{margin:0}.bmain .mo{height:200px}.bside{display:flex;flex-direction:column;gap:12px;min-width:0}.bside>.card{margin:0!important}'
    + '#dsh .btiles .bkt span{margin:0 0 4px}#dsh [data-allsec]{display:none}#dsh>.bcin{grid-column:1/-1;margin:0 0 12px}#dsh>.dsa{grid-column:1/-1;order:2;margin:0 0 12px}'
    /* v77 : objectif d'un indicateur, barre de progression orange (verte une fois atteint) */
    + '#dsh .btiles .bkg{display:block;height:6px;border-radius:3px;background:var(--soft);overflow:hidden;margin:8px 0 3px}#dsh .btiles .bkg i{display:block;height:100%;background:var(--acc);border-radius:3px}#dsh .btiles .bkg.ok i{background:var(--mint)}'
    + '#dsh .btiles .bkgl{display:block;font-size:11.5px;font-weight:600;color:var(--mute)}#dsh .btiles .bkgl.add{margin-top:6px;color:var(--acc)}@media(hover:hover){#dsh .btiles .bkgl.add{opacity:0;transition:opacity .15s}#dsh .btiles .bkt:hover .bkgl.add{opacity:1}}'
    + '#dsh>.bfisc{grid-column:1/-1;display:grid;grid-template-columns:minmax(0,1fr);gap:12px;margin:0 0 14px;align-items:start}#dsh>.bfisc>.card{margin:0!important;border-radius:16px;padding:16px}#dsh>.bfisc .gbig{margin:4px 0 10px}#dsh>.bfisc .gr{font-family:inherit;font-size:13px;color:var(--mute);margin-top:14px}#dsh>.bfisc .rl{height:14px;border-radius:7px;background:var(--soft);overflow:hidden}#dsh>.bfisc .rl b{border-radius:7px;min-width:4px}#dsh>.bfisc .gl2{color:var(--mute);opacity:1}#dsh>.bfisc .fcg{max-width:460px;margin:0 auto}@media(min-width:900px){#dsh>.bfisc{grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}}'
    /* v88 : hors Vue d'ensemble, toutes les cartes ont la même hauteur sur tablette et ordinateur ; le graphique occupe la place, la phrase à retenir reste en bas */
    + '@media(min-width:700px){#dsh>.bgrid:not(.bt-g)>.card.bgr:not(.open){height:500px;display:flex;flex-direction:column;box-sizing:border-box}#dsh>.bgrid:not(.bt-g)>.card.bgr:not(.open)>.bgv{flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;display:flex;flex-direction:column;scrollbar-width:thin}#dsh>.bgrid:not(.bt-g)>.card.bgr:not(.open)>.bgv>.csay{margin-top:auto}#dsh>.bgrid:not(.bt-g)>.card.bgr:not(.open)>.bgv>.mo{flex:1 1 auto;min-height:170px;height:auto}#dsh>.bgrid:not(.bt-g)>.card.bgr:not(.open)>.bgv>.eug{flex:1 1 auto;align-content:center}#dsh>.bfisc{align-items:stretch;grid-auto-rows:1fr}}'
    + '#dsh>.bduo{grid-column:1/-1;display:grid;grid-template-columns:minmax(0,1fr);gap:12px;margin:0 0 14px}.bduo>.card{margin:0!important}'
    + '@media(min-width:900px){#dsh>.bduo{grid-template-columns:repeat(auto-fit,minmax(0,1fr));gap:14px;margin:0 0 16px}}'
    /* v78 : « Par plateforme » : anneau du chiffre d'affaires, puis chiffre d'affaires et bénéfice de chaque plateforme */
    + '.pgw{display:flex;align-items:center;gap:18px;flex-wrap:wrap}.pgt{flex:1;min-width:240px}.pgh,.pgr{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr) minmax(0,1fr) 46px 58px;gap:10px;align-items:center}.pgm{font-size:13.5px;font-weight:600;font-variant-numeric:tabular-nums;text-align:right}.pgh>span:nth-child(n+4){text-align:right}'
    /* v80 : modèle commun des cartes : chiffre clé en haut, graphique, phrase à retenir */
    + '.ckey{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px;margin:2px 0 14px}.ckey>b{font-size:26px;font-weight:800;line-height:1.1;font-variant-numeric:tabular-nums}.ckey>span{font-size:13px;color:var(--mute)}.ckey>small{flex-basis:100%;font-size:12px;color:var(--mute)}.ckey .bka{display:inline-flex;padding:2px 8px;border-radius:999px;font-size:11.5px;font-weight:700;font-style:normal;background:var(--soft);color:var(--mute)}.ckey .bka.ok{background:#E3F4EA;color:#17663C}.ckey .bka.ko{background:#FCE8E6;color:#A8231B}'
    + '.csay{margin:14px 0 0;padding-top:10px;border-top:1px solid var(--line);font-size:13px;line-height:1.45;color:var(--mute)}.csay .chip{margin:6px 0 0;display:inline-flex}'
    /* cascade de « D'où vient chaque euro » */
    + '.wf{display:grid;grid-template-columns:minmax(96px,32%) 1fr 64px 38px;gap:8px;align-items:center;font-size:13.5px;padding:5px 4px;border-radius:8px}.wf .n{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.wf>b{text-align:right;font-variant-numeric:tabular-nums}.wf>small{text-align:right;color:var(--mute);font-size:12px}.wf.tot{border-top:1px solid var(--line);margin-top:4px;padding-top:9px;font-weight:700}'
    + '.wt{position:relative;height:14px;background:var(--soft);border-radius:4px}.wt i{position:absolute;top:0;bottom:0;border-radius:4px}.wf.tipon,.wf:hover{background:color-mix(in srgb,var(--acc) 16%,transparent)}'
    /* v86 : t-shirt de « D'où vient chaque euro » */
    + '.eug{display:grid;grid-template-columns:128px minmax(0,1fr);gap:16px;align-items:center}.esh{display:block;width:100%;height:auto;overflow:visible}.esh .ebg{fill:var(--soft)}.esh .eol{fill:none;stroke:var(--ink);stroke-width:1.6;stroke-linejoin:round}.esh .eb{cursor:pointer}.esh .eb.tipon,.esh .eb:hover{filter:brightness(1.12)}.ebt{fill:#fff;font-size:11px;font-weight:800;pointer-events:none}'
    + '.esh .fl{transform-origin:0 114px;animation:efl .9s cubic-bezier(.2,.7,.3,1) both}@keyframes efl{from{transform:scaleY(0)}}@media(prefers-reduced-motion:reduce){.esh .fl{animation:none}}'
    + '.wf.eu{grid-template-columns:12px minmax(0,1fr) auto 38px;padding:6px 4px}.wf.eu .sw{width:12px;height:12px;border-radius:3px}.wf.eu.enc .sw{border:1.5px solid var(--ink);box-sizing:border-box}.wf.eu.enc{color:var(--mute)}.wf.eu.tot{font-size:14.5px}'
    + '@media(min-width:900px){.eug{grid-template-columns:150px minmax(0,1fr);gap:22px}}'
    + '@media(max-width:599px){.eug{grid-template-columns:100px minmax(0,1fr);gap:12px}.wf.eu{grid-template-columns:12px minmax(0,1fr) auto;font-size:13px;gap:7px}.wf.eu .n{white-space:normal;line-height:1.2}.wf.eu>small{display:none}}'
    /* pavés de « Valeur du stock par catégorie » */
    + '.tm{position:relative;height:230px;border-radius:12px;overflow:hidden}.tm>div{position:absolute;box-sizing:border-box;border:2px solid var(--card);border-radius:8px;padding:7px 8px;overflow:hidden;cursor:pointer;display:flex;flex-direction:column;gap:2px}.tm b{font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.tm small{font-size:11.5px;color:var(--ink);opacity:.75}.tm>div.tipon,.tm>div:hover{box-shadow:inset 0 0 0 2px var(--acc)}'
    + '.tml{display:flex;flex-wrap:wrap;gap:4px 14px;margin-top:8px;font-size:12px;color:var(--mute)}.tml i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:5px;vertical-align:-1px}'
    /* courbe du stock par-dessus les barres des entrées et sorties */
    + '.stw{position:relative}.stl{position:absolute;left:0;right:0;top:16px;bottom:18px;width:100%;height:calc(100% - 34px);pointer-events:none;overflow:visible}.stl polyline{fill:none;stroke:#E07B12;stroke-width:2.5;stroke-linejoin:round}.hide-s .stl{display:none}.lgd span.s:before{background:#E07B12;height:3px;border-radius:2px;vertical-align:3px}'
    /* tableaux : provenance, « Ce qui se vend » */
    + '.ptr,.svr{display:grid;gap:8px;align-items:center;font-size:13.5px;padding:7px 6px;border-radius:10px;font-variant-numeric:tabular-nums}.ptr{grid-template-columns:minmax(0,1.4fr) 62px 48px 56px minmax(70px,1fr)}.svr{grid-template-columns:minmax(0,1.3fr) minmax(0,1.2fr) 44px 46px 56px}'
    + '.ptr.ph,.svr.sh{font-size:11.5px;color:var(--mute);font-weight:600;padding-bottom:2px}.ptr:not(.ph),.svr:not(.sh){cursor:pointer;border-top:1px solid var(--line)}.ptr>span:first-child,.svr>span:first-child{display:flex;flex-direction:column;min-width:0}.svr>span:first-child{flex-direction:row;align-items:center;gap:8px}'
    + '.ptr b,.svr b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.ptr small{font-size:11.5px;color:var(--mute)}.svr i{flex:none;width:20px;height:20px;border-radius:50%;background:var(--soft);font-style:normal;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center}'
    + '.ptr em{display:block;height:6px;border-radius:3px;background:var(--soft);overflow:hidden;margin-bottom:3px}.ptr u{display:block;height:100%;background:var(--mint);text-decoration:none}.ptr:not(.ph):hover,.ptr.tipon,.svr:not(.sh):hover,.svr.tipon{background:color-mix(in srgb,var(--acc) 16%,transparent)}.csv{margin:0 0 12px}.ymw{margin:4px 0 8px}.ymg{display:block;width:100%;height:auto}.ymg rect{fill:var(--soft);cursor:pointer}.ymg rect.fut{fill:none;stroke:var(--soft);stroke-width:1}.ymg rect.tod{stroke:var(--ink,#111);stroke-width:1.5}.ymg rect:hover{stroke:var(--ink,#111);stroke-width:1}.ymm{fill:var(--mute);font-size:10px}.ymn{font-weight:600}.ymt{fill:var(--ink,#111);font-weight:700;cursor:pointer}.ymg rect.we{fill:#E2E5E9}.ymwe{display:inline-flex;align-items:center;gap:4px;margin-left:10px!important}.ymwe i{background:#E2E5E9!important}:root[data-theme="dark"] .ymg rect.we,:root[data-theme="dark"] .ymwe i{fill:#2A2F36;background:#2A2F36!important}#dsh>.bgrid.bt-g{align-items:stretch}.bgrid>.card.ymap:not(.open){display:flex;flex-direction:column}.ymap>.bgv{flex:1;display:flex;flex-direction:column}.ymap .ymw{flex:1;display:flex;align-items:center}@media(max-width:699px){.ymm{font-size:14px}.ymn{font-size:13px}}.mo .pair.q4{gap:2px}.mo .pair.q4 i{width:22%;max-width:11px}.mo .pair i.neg{background:none!important;border:1.5px dashed var(--red);border-bottom:0}.lgd.mql span:before{background:var(--c)}.mql span{cursor:default!important}.cqh,.cqr{display:grid;grid-template-columns:62px minmax(0,1fr) 44px;gap:10px;align-items:center}.cqh{font-size:11.5px;color:var(--mute);margin:4px 0 4px}.cqh span:last-child,.qp{text-align:right}.cqr{padding:5px 4px;border-radius:8px;cursor:pointer;margin:0 -4px}.cqr:hover,.cqr.tipon{background:color-mix(in srgb,var(--acc) 16%,transparent)}.ql b{display:block;font-size:13px}.ql small{font-size:11px;color:var(--mute)}.qb{display:flex;height:18px;border-radius:5px;overflow:hidden;background:var(--soft)}.qb i{display:block;height:100%}.qp{font-size:13px;font-variant-numeric:tabular-nums}.qlg{display:flex;flex-wrap:wrap;gap:6px 14px;font-size:12px;color:var(--mute);margin:10px 0 4px}.qlg i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:5px;vertical-align:-1px}.scat{display:block;width:100%;height:auto;max-height:280px;margin:4px 0 6px}.scat circle{cursor:pointer}.pfs{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}.pfs .l{display:block;font-size:12px;color:var(--mute);margin:0 0 6px}@media(max-width:560px){.pfs{grid-template-columns:minmax(0,1fr)}}.yml{display:flex;align-items:center;gap:3px;justify-content:flex-end;font-size:11px;color:var(--mute);margin:0 0 6px}.yml i{width:10px;height:10px;border-radius:2px;background:var(--soft)}.yml span{margin:0 4px}.svr.md-gold i{background:#F5D76E;color:#6B4E00}.svr.md-silver i{background:#D3D8DE;color:#3F464E}.svr.md-bronze i{background:#E7B58A;color:#6A3510}'
    /* ballots : récupéré face au prix, repère à 100 % ; motifs des retours */
    + '.bl8{position:relative}.blr{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.4fr) 52px;gap:10px;align-items:center;padding:7px 4px;border-radius:10px;cursor:pointer}.blr .n{display:flex;flex-direction:column;min-width:0}.blr .n b{font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.blr .n small{font-size:11.5px;color:var(--mute)}'
    + '.blt{position:relative;height:12px;background:var(--soft);border-radius:6px}.blt i{display:block;height:100%;border-radius:6px}.blt i.bl-g{background:#2E9E6B}.blt i.bl-o{background:#E0A23A}.blt i.bl-r{background:#D64545}.blt u{position:absolute;top:-4px;bottom:-4px;width:2px;background:var(--ink);text-decoration:none}.blr>.bp{text-align:right;font-size:13px}.blr:hover,.blr.tipon{background:color-mix(in srgb,var(--acc) 16%,transparent)}'
    + '.mlg{display:grid;grid-template-columns:12px 1fr auto 40px;gap:8px;align-items:center;font-size:13.5px;margin:4px 0}.mlg i{width:10px;height:10px;border-radius:50%}.mlg small{text-align:right;color:var(--mute)}'
    + '@media(max-width:600px){.pgh,.pgr{grid-template-columns:minmax(0,1.2fr) minmax(0,1fr) minmax(0,1fr) 40px;gap:8px}.pgh>span:nth-child(5),.pgr>span:nth-child(5){display:none}.ptr{grid-template-columns:minmax(0,1.3fr) 52px 42px 50px;gap:6px}.ptr>span:nth-child(3){display:none}.svr{grid-template-columns:minmax(0,1.2fr) minmax(0,1fr) 34px 42px;gap:6px}.svr>span:nth-child(5){display:none}}'
    + '.pgh{font-size:11.5px;color:var(--mute);font-weight:600;padding:0 6px 4px}.pgr{padding:7px 6px;border-radius:10px;cursor:pointer}'
    + '.pgn{display:flex;flex-wrap:wrap;align-items:center;gap:0 7px;min-width:0}.pgn i{width:10px;height:10px;border-radius:50%;flex:none}.pgn b{font-size:14px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.pgn small{flex-basis:100%;padding-left:17px;font-size:11.5px;color:var(--mute)}'
    + '.pgv{display:flex;flex-direction:column;gap:4px;min-width:0}.pgv b{font-size:14px;font-variant-numeric:tabular-nums}.pgv em{display:block;height:6px;border-radius:3px;background:var(--soft);overflow:hidden}.pgv u{display:block;height:100%;border-radius:3px;text-decoration:none}.pgv u.c{background:var(--ink)}.pgv u.p{background:var(--mint)}'
    + '.pgr:hover,.pgr.tipon{background:color-mix(in srgb,var(--acc) 16%,transparent);box-shadow:inset 0 0 0 1.5px var(--acc)}'
    /* v76 : le grand graphique remplit la hauteur de sa ligne (plus de vide sous les barres) */
    + '.bmain{display:flex;flex-direction:column}.bmain .mo{flex:1 1 auto;min-height:200px;height:auto}'
    /* v76 : cadran de l'objectif aux couleurs du thème (il était noir, avec des textes illisibles) */
    + '#dsh .gcard{background:var(--card);color:var(--ink);border:1px solid var(--line);box-shadow:none}#dsh .gcard .gh2 button{color:var(--ink)}'
    + '#dsh .gcard .gau .gtr{stroke:var(--soft)}#dsh .gcard .gau .gnd{stroke:var(--ink)}#dsh .gcard .gau .gnd0{fill:var(--ink)}#dsh .gcard .gau .gfg.gc-g{stroke:#2E9E6B}#dsh .gcard .gau .gfg.gc-o{stroke:#E07B12}#dsh .gcard .gau .gfg.gc-r{stroke:#D64545}#dsh .gcard .gau .gpjarc{stroke:var(--mute)}'
    + '#dsh .gcard .gau .gpc.gc-g{color:#1F7A55}#dsh .gcard .gau .gpc.gc-o{color:#B85F0A}#dsh .gcard .gau .gst.up{background:#DDF3EA;color:#146B4C}#dsh .gcard .gau .gst.dn{background:#FBE3D2;color:#9A4A12}#dsh .gcard .gau .gov{color:#9A6A12}#dsh .gcard .gau .gov2{stroke:#D9A441}'
    + '#dsh .gcard .gc-pj{color:var(--mute)}#dsh .gcard .gpj .pjd{background:var(--mute)}#dsh .gcard .hint,#dsh .gcard small{color:var(--mute)}'
    + '.gcard>.bobj{background:none!important;border:0!important;border-radius:0!important;padding:14px 0 0!important;margin:16px 0 0!important;border-top:1px solid var(--line)!important;box-shadow:none!important}'
    + '@media(max-width:600px){.bmain .mo b{display:none}.bmain .mo{gap:3px}.bmain .mo>div{font-size:9.5px}#dsh .btiles .bkt{padding:10px 12px;gap:2px}#dsh .btiles .bkt b{font-size:19px}#dsh .btiles .bkt span{font-size:12px;margin:0 0 3px}}'
    /* cartes à leur vraie taille, une colonne sur téléphone */
    + '#dsh>.bgrid{grid-column:1/-1;display:grid;grid-template-columns:minmax(0,1fr);gap:12px;margin:0 0 14px;align-items:start}'
    + '.bgrid>.card.bgr{margin:0;min-width:0;position:relative;border-radius:16px}.bgrid>.card.bgr:not(.open){padding:16px}'
    + '.bgr .hd::after,.bgr h3::after,.bgr h3::before{display:none!important}.bgr>h3,.bgr>.hd,.bgr>.calh{padding-right:40px;cursor:pointer}'
    + '.bge{position:absolute;top:10px;right:10px;width:36px;height:36px;border:0;border-radius:10px;background:none;color:var(--mute);display:flex;align-items:center;justify-content:center;cursor:pointer;padding:0}.bge svg{width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}.bge:hover{background:var(--soft);color:var(--ink)}.bgr.open>.bge{display:none}'
    /* une carte ouverte prend tout l'écran ; la croix ou la touche Échap la referment */
    + '.bgrid>.card.bgr.open{position:fixed;inset:0;z-index:75;margin:0!important;border:0;border-radius:0;overflow:auto;padding:max(18px,env(safe-area-inset-top)) 16px calc(28px + env(safe-area-inset-bottom));background:var(--card,#fff);cursor:default;box-shadow:none;max-height:none;height:auto;grid-column:auto}'
    + '.bgx{display:none;align-items:center;justify-content:center;width:42px;height:42px;border:0;border-radius:50%;background:var(--soft);color:var(--ink);font-size:24px;line-height:1;cursor:pointer}.bgr.open>.bgx{display:flex;position:fixed;top:calc(10px + env(safe-area-inset-top));right:14px;z-index:2}'
    + '.bgr.open>h3,.bgr.open>.hd{padding-right:52px}.bgr.open .mo{height:min(52vh,380px)}.bgr.open svg{max-width:760px}.bgr.open>.bgv{max-width:900px}'
    + '@media(min-width:700px){#dsh>.bgrid{grid-template-columns:repeat(2,minmax(0,1fr))}#dsh>.btiles{grid-template-columns:repeat(3,minmax(0,1fr))}}'
    /* ordinateur : toute la largeur, onglets et période sur une ligne, 6 chiffres sur une ligne, 3 colonnes de cartes */
    + '@media(min-width:900px){#app:has(#v-dash.on){max-width:1480px}#per:has(.btabs){display:flex;align-items:flex-end;gap:16px;border-bottom:1px solid var(--line);margin-bottom:18px}'
    + '#per .btabs{flex:1;border:0;margin:0}#per .bflt{width:auto;flex:none;margin:0 0 6px;flex-wrap:nowrap}'
    + '#dsh>.btiles{grid-template-columns:repeat(6,minmax(0,1fr));gap:12px;margin:0 0 16px}#dsh .btiles .bkt{padding:16px}#dsh .btiles .bkt b{font-size:26px}'
    + '#dsh>.bhero{grid-template-columns:minmax(0,2fr) minmax(320px,1fr);gap:14px;margin:0 0 16px}#dsh>.bhero.solo{grid-template-columns:minmax(0,1fr)}.bmain .mo{height:260px}'
    /* v76 : sur ordinateur, les graphiques sont directement en grand : 2 colonnes, courbes et barres pleine largeur, pas de bouton plein écran */
    + '#dsh>.bgrid{grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin:0 0 18px}.bgrid>.card.bgr:not(.open){padding:20px 24px}'
    + '.bgr .bge{display:none}.bgr>h3,.bgr>.hd,.bgr>.calh{cursor:default;padding-right:0}.bgr .mo{height:240px}.bgr .bgv svg{max-width:100%!important}'
    + '.bgrid>.card.bgr.open{left:248px;padding:24px 32px}}';
  if (typeof document !== 'undefined' && !document.getElementById('bt5css')) { const s = document.createElement('style'); s.id = 'bt5css'; s.textContent = css; document.head.appendChild(s); }
})();
const BY_TOOL = { treso: 'm', rapport: 'm', fisc: 'm', calcom: 'a', defis: 'a' };
/* v82 : « Tes derniers lives » quitte Activité pour l'onglet TikTok */
const BY_CK = { seuil: 'c', cohorte: 's', fourn: 'c', live: 't', planning: 'a' };
/* v78 : le calendrier des ventes (« Ventes ») passe dans la Vue d'ensemble ; marge par mois, ventes semaine par semaine, évolution du score
   et objectifs mois par mois passent dans « En cours » ; « Par plateforme » réunit chiffre d'affaires et bénéfice, dans Finance. */
/* v80 : « Stock actuel » devient « À relancer » ; « Ce qui se vend » remplace « Par catégorie » et « Meilleures marques » */
const BY_SEC = { 'Ventes': 'g', "Carte de l'année": 'g', 'Dépenses': 'c', 'À relancer': 's', 'Ce qui se vend': 'a', 'Analyse des retours': 'a', 'Mois par mois': 'c', 'Par plateforme': 'm', 'Par compte': 'm', 'Par catégorie': 'a', 'Meilleures marques': 'a', 'Provenance': 's', 'Retours': 'a', 'Analyse par ballot': 's',
  'D\'où vient chaque euro': 'm', 'Marge par mois': 'c', 'Bénéfice cumulé du mois': 'm', 'Ventes par jour de semaine': 'a', 'Ventes semaine par semaine': 'c', 'Ancienneté du stock': 's', 'Valeur du stock par catégorie': 's', 'Entrées et sorties par mois': 's', 'Comparer deux périodes': 'c', 'Saisonnalité': 'c',
  'Évolution du score': 'c', 'Objectifs mois par mois': 'c',
  /* v83 */ "Ce qu'il te reste vraiment": 'm', 'Mises en ligne face aux ventes': 'a', 'Délai avant la vente par catégorie': 'a', 'Frais par mois': 'c', 'Panier moyen et bénéfice par vente': 'c', "Prix d'achat face au prix de vente": 'c', "Taux d'écoulement par mois": 'c', 'Prix visé face au prix vendu': 'c' };
const FIXED = el => el.matches('.ap, .dsa, .gcard, .card.goal, .hero, .bhero, .bmain, .bmo, .bobj, .bsum, .bnote, .empty, .btabs, .btiles, .bchips, [data-ck="today"], button.btn');

export const tabOf = el => {
  if (el.matches('.tdy, .bnote, [data-ck="today"]')) return 'g';
  if (el.matches('.bsum, .hero, .gcard, .card.goal, .bmo, .bobj, .dsa')) return 'g';
  if (el.dataset.pf) return el.dataset.pf;
  if (el.dataset.tool) return BY_TOOL[el.dataset.tool] || 'm';
  if (el.classList.contains('kpis')) return 'm';
  if (el.dataset.ck && BY_CK[el.dataset.ck]) return BY_CK[el.dataset.ck];
  const h = el.querySelector('h3[data-sec]');
  if (h && BY_SEC[h.dataset.sec]) return BY_SEC[h.dataset.sec];
  return el.classList.contains('minic') ? 'a' : 'm';
};
let tab = LSg('bilTab', 'g');
if (!TAB_IDS.includes(tab)) tab = 'g';
const OPEN = new Set();   /* graphique ouvert en plein écran (gardé seulement le temps de la visite, pour survivre aux redessins du Bilan) */
const keyOf = el => el.dataset.ck || (el.querySelector('h3[data-sec]') || {}).dataset?.sec || (el.querySelector('h3') || {}).textContent || '';
/** Prépare une carte-graphique en vignette : le titre reste dehors, tout le reste va dans .bgv (réduit tant que la carte est fermée). */
function vignette(el) {
  el.classList.add('bgr'); el.classList.remove('shut'); el.dataset.bk = keyOf(el);
  const h = el.querySelector('h3'), head = h ? (h.parentElement === el ? h : (h.closest('.calh') || h)) : null, wrap = document.createElement('div'); wrap.className = 'bgv';
  [...el.childNodes].forEach(n => { if (n !== head) wrap.appendChild(n); }); el.appendChild(wrap);
  const x = document.createElement('button'); x.type = 'button'; x.className = 'bgx'; x.textContent = '×'; x.setAttribute('aria-label', t('Fermer')); el.insertBefore(x, el.firstChild);
  /* v75 : la carte est à sa vraie taille ; le bouton ⤢ l'agrandit en plein écran */
  const g = document.createElement('button'); g.type = 'button'; g.className = 'bge'; g.title = t('Agrandir'); g.setAttribute('aria-label', t('Agrandir'));
  g.innerHTML = '<svg viewBox="0 0 24 24"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>'; el.insertBefore(g, x.nextSibling);
  const open = OPEN.has(el.dataset.bk); el.classList.toggle('open', open); g.setAttribute('aria-expanded', String(open));
}
/** Ouvre une carte en plein écran, ou la referme. */
function basculer(el, on) {
  el.classList.toggle('open', on); const g = el.querySelector(':scope > .bge'); if (g) g.setAttribute('aria-expanded', String(on));
  if (on) OPEN.add(el.dataset.bk); else OPEN.delete(el.dataset.bk);
}
const toutFermer = () => { OPEN.clear(); document.querySelectorAll('.bgrid > .card.bgr.open').forEach(c => basculer(c, false)); };

/* ---- flèches : la période du Bilan face à la période d'avant, de même durée (30 jours si « Tout ») ---- */
function windows() {
  const r = bilRange(), to = r.to || today(), from = r.from || addDays(today(), -29), n = days(from, to) + 1;
  return { from, to, pf: addDays(from, -n), pt: addDays(from, -1) };
}
const soldIn = (a, b) => app.P.filter(p => sold(p) && ok(p.dv) && p.dv >= a && p.dv <= b && bilOk(p));
/* état du stock à une date passée, reconstitué avec les dates d'entrée, de publication et de vente */
const stockAt = d => app.P.filter(p => bilOk(p) && ok(p.entree) && p.entree <= d && !(sold(p) && ok(p.dv) && p.dv <= d));
const sumAge = (L, d) => L.length ? L.reduce((a, p) => a + Math.max(0, days(p.entree, d)), 0) / L.length : 0;
const onlineAt = d => stockAt(d).filter(p => ok(p.pub) && p.pub <= d);
const rateAt = d => { const all = app.P.filter(p => bilOk(p) && ok(p.entree) && p.entree <= d); return all.length ? all.filter(p => sold(p) && ok(p.dv) && p.dv <= d).length / all.length : 0; };
/** Délai de vente d'une pièce, en jours (depuis la mise en ligne, sinon l'entrée en stock) ; null si les dates manquent. */
const delayOf = p => { const f = ok(p.pub) ? p.pub : ok(p.entree) ? p.entree : ''; return f && ok(p.dv) ? Math.max(0, days(f, p.dv)) : null; };
const mtr = L => { const S = stats(L), dl = L.map(delayOf).filter(v => v != null); return { n: S.n, ca: S.ca, ben: S.ben, fr: S.fr, frp: S.ca ? S.fr / S.ca * 100 : 0, bpv: S.n ? S.ben / S.n : 0, marge: S.marge * 100, panier: S.panier, delai: S.delai, rap: dl.length ? dl.filter(v => v <= 7).length / dl.length * 100 : 0 }; };
/** Plateforme qui vend le plus (par nombre de ventes) : { k, n, share } ou null. */
const pfTop = L => { const g = {}; L.forEach(x => { const k = x.canal || 'Vinted'; g[k] = (g[k] || 0) + 1; }); const e = Object.entries(g).sort((a, b) => b[1] - a[1])[0]; return e ? { k: e[0], n: e[1], share: e[1] / L.length * 100 } : null; };
/** Jour de la semaine (0 = lundi) où l'on vend le plus : { i, n } ou null. */
const wdTop = L => { const c = [0, 0, 0, 0, 0, 0, 0], v = [0, 0, 0, 0, 0, 0, 0]; L.forEach(x => { if (!ok(x.dv)) return; const i = (new Date(x.dv + 'T12:00:00').getDay() + 6) % 7; c[i]++; v[i] += x.pv || 0; }); const i = c.map((n, j) => j).sort((a, b) => c[b] - c[a] || v[b] - v[a])[0]; return c[i] ? { i, n: c[i] } : null; };
const wdName = i => new Date(2024, 0, 1 + i).toLocaleDateString(app.LOC, { weekday: 'long' });
const retoursIn = (a, b) => app.P.filter(bilOk).reduce((s, x) => s + (x.retours || []).filter(r => ok(r.d) && r.d >= a && r.d <= b).reduce((q, r) => q + (r.p || 0), 0), 0);
const tauxSoc = () => +app.cfg.tauxSoc || 0;
/** Flèche en valeur absolue (pour les petits nombres : +3, −2). */
const arrowN = (cur, prev, goodUp) => { if (prev == null || cur == null) return '<i class="bka">&nbsp;</i>'; const d = cur - prev; if (!d) return '<i class="bka eq">→</i>'; const up = d > 0; return `<i class="bka ${up ? 'up' : 'dn'} ${up === goodUp ? 'ok' : 'ko'}">${up ? '↑' : '↓'} ${Math.abs(Math.round(d * 10) / 10)}</i>`; };
const sgn = v => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(Math.round(v)) + ' %';

/** Flèche d'une tuile : cur et prev sont comparés ; goodUp dit si la hausse est une bonne nouvelle ; pts = écart en points. */
function arrow(cur, prev, goodUp, pts) {
  if (prev == null || cur == null || (!cur && !prev)) return '<i class="bka">&nbsp;</i>';
  const d = pts ? cur - prev : (prev ? (cur - prev) / Math.abs(prev) * 100 : 100), r = Math.round(d);
  if (!r) return '<i class="bka eq">→</i>';
  const up = d > 0, good = up === goodUp;
  return `<i class="bka ${up ? 'up' : 'dn'} ${good ? 'ok' : 'ko'}" aria-label="${up ? t('en hausse') : t('en baisse')}">${up ? '↑' : '↓'} ${Math.abs(r)}${pts ? ' pt' : ' %'}</i>`;
}

/** Les 6 indicateurs de chaque onglet : [valeur, libellé, outil au toucher, flèche]. */
export function tilesOf(k) {
  const S = bilCtx.S || { n: 0, ca: 0, ben: 0, marge: 0, panier: 0, delai: 0 }, A = app.P.filter(p => avail(p) && bilOk(p)), td = today(), td0 = addDays(td, -30);
  if (PFK[k]) {
    /* v82 : une seule plateforme, sur la période du Bilan ; flèches face à la période d'avant */
    const pf = PFK[k], W = windows(), on = x => pfOf(x) === pf, L = (bilCtx.inP || []).filter(on), P = stats(L);
    const c = mtr(soldIn(W.from, W.to).filter(on)), p = mtr(soldIn(W.pf, W.pt).filter(on));
    const head = [[eurR(P.ben), t('bénéfice net'), '', arrow(c.ben, p.ben, true)], [eurR(P.ca), t('chiffre d\'affaires'), '', arrow(c.ca, p.ca, true)], [P.n, t(P.n > 1 ? 'ventes' : 'vente'), '', arrow(c.n, p.n, true)], [P.n ? Math.round(P.marge * 100) + ' %' : '—', t('de marge'), '', P.n && p.n ? arrow(c.marge, p.marge, true, true) : arrow()]];
    if (k === 'v') return head.concat([[P.n ? eurR(P.panier) : '—', t('panier moyen'), '', P.n && p.n ? arrow(c.panier, p.panier, true) : arrow()], [P.n ? dj(P.delai) : '—', t('délai avant la vente'), '', P.n && p.n ? arrow(c.delai, p.delai, false) : arrow()]]);
    const lives = new Set(L.map(x => x.dv).filter(ok)).size, l1 = new Set(soldIn(W.from, W.to).filter(on).map(x => x.dv)).size, l0 = new Set(soldIn(W.pf, W.pt).filter(on).map(x => x.dv)).size;
    return head.concat([[lives, t(lives > 1 ? 'lives avec des ventes' : 'live avec des ventes'), '', arrowN(l1, l0, true)], [lives ? cnt(P.n / lives) : '—', t('ventes par live'), '', l1 && l0 ? arrow(c.n / l1, p.n / l0, true) : arrow()]]);
  }
  if (k === 'g' || k === 'm' || k === 'a') {
    const W = windows(), c = mtr(soldIn(W.from, W.to)), p = mtr(soldIn(W.pf, W.pt));
    if (k === 'g') {
      /* bénéfice du mois, achats de stock compris, face au mois d'avant au même nombre de jours */
      const m0 = today().slice(0, 7), dn = +today().slice(8, 10), L0 = app.P.filter(bilOk), bs = monthProfit(L0, m0), bp = monthProfit(L0, prevM(m0), dn);
      /* 5e valeur : le nombre brut, comparé à l'objectif de l'indicateur (v77) */
      return [
        [eurR(S.ben), t('bénéfice net'), '', arrow(c.ben, p.ben, true), S.ben],
        [eurR(S.ca), t('chiffre d\'affaires'), '', arrow(c.ca, p.ca, true), S.ca],
        [Math.round(S.marge * 100) + ' %', t('de marge'), '', arrow(c.marge, p.marge, true, true), S.marge * 100],
        [S.n, t(S.n > 1 ? 'ventes' : 'vente'), '', arrow(c.n, p.n, true), S.n],
        [A.length, t('pièces en stock'), '', arrow(stockAt(td).length, stockAt(td0).length, true), A.length],
        [eurR(bs.ben), t('bénéfice du mois avec le stock'), '', arrow(bs.ben, bp.ben, true), bs.ben]];
    }
    if (k === 'm') {
      /* Finance : frais de vente, bénéfice par vente, frais sur le CA, cotisations estimées, croissance du CA, remboursements */
      const tx = tauxSoc(), gr = p.ca ? (c.ca - p.ca) / p.ca * 100 : null, rc = retoursIn(W.from, W.to), rp = retoursIn(W.pf, W.pt);
      return [
        [eurR(S.fr), t('de frais de vente'), '', arrow(c.fr, p.fr, false)],
        [S.n ? eurR(S.ben / S.n) : '—', t('bénéfice par vente'), '', arrow(c.bpv, p.bpv, true)],
        [S.ca ? Math.round(S.fr / S.ca * 100) + ' %' : '—', t('de frais sur le CA'), '', S.ca && p.ca ? arrow(c.frp, p.frp, false, true) : arrow()],
        [tx ? eurR(S.ca * tx / 100) : '—', t('de cotisations estimées'), '', tx ? arrow(c.ca, p.ca, false) : arrow()],
        [gr == null ? '—' : sgn(gr), t('de croissance du CA'), '', arrow()],
        [eurR(rc), t('remboursés'), '', arrow(rc, rp, false)]];
    }
    /* Activité : pièces en ligne, taux d'écoulement, délai, plateforme n°1, ventes rapides, jour le plus fort */
    const fp = app.P.filter(bilOk), sd = fp.filter(p => p.statut === 'Vendu').length, ecoul = fp.length ? sd / fp.length : 0;
    const L1 = soldIn(W.from, W.to), L0 = soldIn(W.pf, W.pt), top = pfTop(L1), wd = wdTop(L1);
    const sh0 = top && L0.length ? L0.filter(x => (x.canal || 'Vinted') === top.k).length / L0.length * 100 : null;
    return [
      [A.filter(p => ok(p.pub)).length, t('pièces en ligne'), '', arrow(onlineAt(td).length, onlineAt(td0).length, true)],
      [Math.round(ecoul * 100) + ' %', t('d\'écoulement'), '', arrow(rateAt(td) * 100, rateAt(td0) * 100, true, true)],
      [S.n ? dj(S.delai) : '—', t('délai avant la vente'), '', arrow(c.delai, p.delai, false)],
      [top ? tv(top.k) : '—', top ? t('{p} % des ventes', { p: Math.round(top.share) }) : t('plateforme n°1'), '', top ? arrow(top.share, sh0, true, true) : arrow()],
      [S.n ? Math.round(c.rap) + ' %' : '—', t('vendues en moins de 7 jours'), '', S.n && p.n ? arrow(c.rap, p.rap, true, true) : arrow()],
      [wd ? wdName(wd.i) : '—', wd ? t(wd.n > 1 ? '{n} ventes ce jour-là' : '{n} vente ce jour-là', { n: wd.n }) : t('jour de vente le plus fort'), '', arrow()]];
  }
  /* Stock : valeur d'achat, âge moyen, mois de stock restants, stock net du mois, catégorie dominante, pièces en ligne depuis 60 jours et plus */
  const imm = L => L.reduce((a, p) => a + (p.achat || 0), 0), s0 = stockAt(td0), s1 = stockAt(td);
  const moy = A.length ? A.reduce((a, p) => a + age(p), 0) / A.length : 0, rate = soldIn(addDays(td, -89), td).length / 3;
  const m0 = td.slice(0, 7), dn = +td.slice(8, 10), L0 = app.P.filter(bilOk), net = addedIn(L0, m0).length - soldInM(L0, m0).length, net0 = addedIn(L0, prevM(m0), dn).length - soldInM(L0, prevM(m0), dn).length;
  const cat = {}; A.forEach(x => { const c = x.cat || 'Non renseigné'; cat[c] = (cat[c] || 0) + 1; }); const dom = Object.entries(cat).sort((a, b) => b[1] - a[1])[0];
  const old60 = (L, d) => L.filter(p => ok(p.pub) && p.pub <= d && days(p.pub, d) >= 60).length;
  return [
    [eurR(imm(A)), t('de valeur d\'achat du stock'), '', arrow(imm(s1), imm(s0), false)],
    [A.length ? dj(moy) : '—', t('d\'âge moyen'), '', arrow(sumAge(s1, td), sumAge(s0, td0), false)],
    [rate ? t('{n} mois', { n: cnt(A.length / rate) }) : '—', t('de stock restant'), '', rate ? arrow(A.length / rate, s0.length / rate, false) : arrow()],
    [(net > 0 ? '+' : net < 0 ? '−' : '') + Math.abs(net), t('de stock net ce mois-ci'), '', arrowN(net, net0, false)],
    [dom ? tv(dom[0]) : '—', dom ? t('{p} % du stock', { p: Math.round(dom[1] / A.length * 100) }) : t('catégorie dominante'), '', arrow()],
    [old60(A, td), t('en ligne depuis 60 jours et plus'), '', arrow(old60(s1, td), old60(s0, td0), false)]];
}
/* identifiants des indicateurs, dans l'ordre des tuiles de chaque onglet : un toucher ouvre le détail de l'indicateur */
const TILE_IDS = {
  g: ['g-ben', 'g-ca', 'g-marge', 'g-n', 'g-stock', 'g-benstock'],
  m: ['m-frais', 'm-bpv', 'm-frp', 'm-cotis', 'm-croiss', 'm-retours'],
  a: ['a-online', 'a-ecoul', 'a-delai', 'a-pf', 'a-rapide', 'a-jour'],
  s: ['s-immo', 's-age', 's-mois', 's-net', 's-catdom', 's-60'],
  v: ['v-ben', 'v-ca', 'v-n', 'v-marge', 'v-panier', 'v-delai'],
  t: ['t-ben', 't-ca', 't-n', 't-marge', 't-lives', 't-vpl'],
};
/* v75 : la valeur, son libellé (« 14 € de frais de vente »), puis l'évolution face à la période d'avant */
/* v77 : sur la Vue d'ensemble, chaque indicateur peut avoir un objectif (fixé dans sa fiche) : barre de progression sous le chiffre */
const tileGoals = () => app.cfg.tileGoals || {};
/* v78 : bénéfice net et chiffre d'affaires reprennent l'objectif du mois fixé par l'utilisateur (cfg.goal, cfg.goalCA), ramené à la période choisie */
const MGOAL = { 'g-ben': ['goal', 'goalY', 'net'], 'g-ca': ['goalCA', 'goalYCA', 'ca'] };
/** Nombre de mois couverts par la période du Bilan (1 pour un mois, 12 pour l'année, sinon jours ÷ 30,44). */
function perMonths() {
  const p = app.period; if (p === 'mo' || p === 'lmo' || (typeof p === 'string' && p.startsWith('m:'))) return 1;
  if (p === 'yr') return 12;
  let from = bilRange().from;
  if (!from) from = app.P.filter(x => sold(x) && ok(x.dv) && bilOk(x)).map(x => x.dv).sort()[0] || addDays(today(), -30);
  const m = Math.max(1, days(from, today())) / 30.44; return Math.abs(m - Math.round(m)) < 0.06 ? Math.max(1, Math.round(m)) : m;
}
/* v79 : les autres objectifs se fixent sur 30 jours. Ceux qui s'additionnent avec les jours (ventes) suivent la durée de la période ;
   la marge (un pourcentage), le stock (compté à un instant) et le bénéfice du mois avec le stock (toujours le mois en cours) gardent le même objectif. */
const SCALE30 = new Set(['g-n']);
const FIXED_WHY = { 'g-marge': 'Une marge est un pourcentage : l\'objectif reste le même quelle que soit la période.', 'g-stock': 'Le stock se compte à un instant donné : l\'objectif reste le même quelle que soit la période.', 'g-benstock': 'Cet indicateur porte toujours sur le mois en cours : l\'objectif est celui du mois.' };
/** Nombre de jours de la période du Bilan (mois réel pour un mois, année pour « Cette année », depuis la 1re vente pour « Tout »). */
function perDays() {
  const p = app.period, td = today();
  if (p === 'mo') return dim(td.slice(0, 7)); if (p === 'lmo') return dim(prevM(td.slice(0, 7)));
  if (typeof p === 'string' && p.startsWith('m:')) return dim(p.slice(2));
  if (p === 'yr') { const y = +td.slice(0, 4); return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 366 : 365; }
  if (+p > 0) return +p;
  const f = app.P.filter(x => sold(x) && ok(x.dv) && bilOk(x)).map(x => x.dv).sort()[0]; return f ? Math.max(30, days(f, td) + 1) : 30;
}
/** Objectif d'un indicateur sur la période choisie (0 = aucun). */
const goalOf = id => {
  const k = MGOAL[id]; if (!k) { const g = +tileGoals()[id] || 0; return SCALE30.has(id) ? g * perDays() / 30 : g; }
  const m = +app.cfg[k[0]] || 0, y = +app.cfg[k[1]] || 0;
  if (app.period === 'yr' && y > 0) return y;
  return m > 0 ? m * perMonths() : 0;
};
function goalHTML(id, raw) {
  const g = goalOf(id);
  if (!(g > 0)) return `<small class="bkgl add">${t('＋ Objectif')}</small>`;
  const p = Math.max(0, (raw || 0) / g * 100), f = (DETAIL[id] || {}).fmt || (v => String(v));
  return `<span class="bkg${p >= 100 ? ' ok' : ''}"><i style="width:${Math.min(100, p).toFixed(1)}%"></i></span><small class="bkgl">${t('{p} % de l\'objectif ({g})', { p: Math.round(p), g: f(g) })}</small>`;
}
const tilesHTML = k => `<div class="btiles bt-${k}">${tilesOf(k).map(([v, l, tool, ar, raw], i) => `<button type="button" class="bkt" data-tile="${TILE_IDS[k][i]}" data-tab="${k}" data-i="${i}" title="${esc(t('face à la période d\'avant'))}"><b>${v}</b><span>${l}</span>${ar}${k === 'g' ? goalHTML(TILE_IDS[k][i], raw) : ''}</button>`).join('')}</div>`;

/** Vue d'ensemble : le grand graphique, chiffre d'affaires et bénéfice net des 12 derniers mois (filtres du Bilan appliqués). */
function mainChartHTML() {
  const L = app.P.filter(bilOk), cols = yearMonths().map(m => { const S = stats(soldInM(L, m)); return { a: S.ca, b: Math.max(0, S.ben), l: mShort(m), tag: S.n ? eurR(S.ben) : '', tip: `${mLong(m)} · ${t('Chiffre d\'affaires')} ${eurR(S.ca)} · ${t('Bénéfice net')} ${eurR(S.ben)} · ${tn(S.n, 'vente', 'ventes')}`, fm: m, sel: app.period === 'm:' + m }; });
  /* v77 : un clic sur un mois filtre tout le Bilan sur ce mois ; un nouveau clic revient à la période d'avant */
  return `<div class="card bmain"><h3>${t('Chiffre d\'affaires et bénéfice')}</h3><p class="sub">${t('De janvier à décembre {y}, par mois de vente. Touche un mois pour filtrer tout le Bilan dessus.', { y: today().slice(0, 4) })}</p>${barsHTML(cols, `<div class="lgd"><span>${t('Chiffre d\'affaires')}</span><span class="p">${t('Bénéfice net')}</span></div>`)}</div>`;
}

/* ---- v82 : graphiques des onglets Vinted et TikTok (une seule plateforme) ---- */
function pfCardsHTML(k) {
  const pf = PFK[k], on = x => pfOf(x) === pf, Lall = app.P.filter(bilOk), L = (bilCtx.inP || []).filter(on), y = today().slice(0, 4);
  const cd = (ck, h, sub, body) => `<div class="card" data-pf="${k}" data-ck="pf-${k}-${ck}"><h3>${h}</h3><p class="sub">${sub}</p>${body}</div>`;
  const none = `<div class="hint">${t('Pas encore de vente sur cette plateforme sur la période.')}</div>`;
  const key = (v, l) => `<div class="ckey"><b>${v}</b><span>${l}</span></div>`;
  /* 1. mois par mois, janvier à décembre */
  const ms = yearMonths(), mc = ms.map(m => { const S = stats(soldInM(Lall, m).filter(on)); return { a: S.ca, b: Math.max(0, S.ben), l: mShort(m), tag: S.n ? eurR(S.ben) : '', tip: `${mLong(m)} · ${t('Chiffre d\'affaires')} ${eurR(S.ca)} · ${t('Bénéfice net')} ${eurR(S.ben)} · ${tn(S.n, 'vente', 'ventes')}` }; });
  const best = ms.map((m, i) => [m, mc[i].a]).sort((a, b) => b[1] - a[1])[0];
  let h = cd('mois', t('Chiffre d\'affaires et bénéfice'), t(k === 'v' ? 'Ventes sur Vinted, de janvier à décembre {y}.' : 'Ventes en live sur TikTok, de janvier à décembre {y}.', { y }),
    mc.some(c => c.a) ? key(mLong(best[0]), t('meilleur mois : {v} de chiffre d\'affaires', { v: eurR(best[1]) })) + barsHTML(mc, `<div class="lgd"><span>${t('Chiffre d\'affaires')}</span><span class="p">${t('Bénéfice net')}</span></div>`) : none);
  /* 2. ce qui part le mieux : catégories et marques, sur la période */
  const top = f => { const g = {}; L.forEach(x => { const c = f(x) || t('Non renseigné'); g[c] = g[c] || { k: c, v: 0, ca: 0 }; g[c].v++; g[c].ca += x.pv || 0; }); return Object.values(g).sort((a, b) => b.ca - a.ca).slice(0, 5).map(o => ({ k: o.k, v: o.v, sub: eurR(o.ca) })); };
  const tc = top(x => x.cat), tm = top(x => x.marque);
  h += cd('sell', t('Ce qui part le mieux'), t('Catégories et marques qui rapportent le plus sur la période ({l}).', { l: bilCtx.lbl || '' }),
    L.length ? key(tc[0] ? esc(tv(tc[0].k)) : '—', t('catégorie n°1')) + `<div class="pfs"><div><b class="l">${t('Catégories')}</b>${hbars(tc, v => tn(v, 'vente', 'ventes'))}</div><div><b class="l">${t('Marques')}</b>${hbars(tm, v => tn(v, 'vente', 'ventes'))}</div></div>` : none);
  /* 3. TikTok : jours de la semaine (v85 : Vinted les remplace par les tranches de prix et la négociation) */
  if (k !== 'v') {
    const wc = [0, 0, 0, 0, 0, 0, 0], wv = [0, 0, 0, 0, 0, 0, 0]; L.forEach(x => { if (ok(x.dv)) { const i = (new Date(x.dv + 'T12:00:00').getDay() + 6) % 7; wc[i]++; wv[i] += x.pv || 0; } });
    const wb = wc.indexOf(Math.max(...wc));
    h += cd('wd', t('Ventes par jour de semaine'), t('Nombre de ventes selon le jour, sur la période ({l}).', { l: bilCtx.lbl || '' }),
      L.length ? key(wdName(wb), t(wc[wb] > 1 ? '{n} ventes ce jour-là' : '{n} vente ce jour-là', { n: wc[wb] })) + barsHTML(wc.map((n, i) => ({ a: n, l: wdName(i).slice(0, 3), tag: n ? String(n) : '', tip: `${wdName(i)} · ${tn(n, 'vente', 'ventes')} · ${eurR(wv[i])}` }))) : none);
  }
  /* 4. Vinted : tranches de prix et négociation ; TikTok : heures des ventes en live */
  if (k === 'v') {
    /* v85 (V1) : ventes, chiffre d'affaires, bénéfice et marge par tranche de prix de vente */
    const TR = [[0, 10, 'Moins de 10 €'], [10, 20, '10 à 20 €'], [20, 40, '20 à 40 €'], [40, 1e9, '40 € et plus']];
    const G = TR.map(([lo, hi, l]) => { const S = stats(L.filter(x => (x.pv || 0) >= lo && (x.pv || 0) < hi)); return { l: t(l), lo, hi, S }; });
    const used = G.filter(g => g.S.n), bb = used.slice().sort((a, b) => b.S.ben - a.S.ben)[0], bm = used.filter(g => g.S.n >= 2).sort((a, b) => b.S.marge - a.S.marge)[0], bn = used.slice().sort((a, b) => b.S.n - a.S.n)[0];
    h += cd('prix', t('Tranches de prix'), t('Ventes, chiffre d\'affaires et bénéfice selon le prix de vente, sur la période ({l}).', { l: bilCtx.lbl || '' }),
      used.length ? key(esc(bb.l), t('rapporte le plus : {b} de bénéfice', { b: eurR(bb.S.ben) }))
        + barsHTML(G.map(g => ({ a: g.S.ca, b: Math.max(0, g.S.ben), l: g.l, tag: g.S.n ? tn(g.S.n, 'vente', 'ventes') : '', tip: `${g.l} · ${tn(g.S.n, 'vente', 'ventes')} · ${t('Chiffre d\'affaires')} ${eurR(g.S.ca)} · ${t('Bénéfice net')} ${eurR(g.S.ben)}${g.S.n ? ' · ' + t('marge {p} %', { p: Math.round(g.S.marge * 100) }) : ''}` })), `<div class="lgd"><span>${t('Chiffre d\'affaires')}</span><span class="p">${t('Bénéfice net')}</span></div>`)
        + `<p class="csay">${t('Ta tranche la plus vendue : « {a} » ({n}).', { a: bn.l, n: tn(bn.S.n, 'vente', 'ventes') })}${bm ? ' ' + t('Ta meilleure marge est sur « {a} » : {p} %.', { a: bm.l, p: Math.round(bm.S.marge * 100) }) : ''}</p>` : none);
    /* v85 (V3) : négociation : écart entre le prix visé et le prix de vente, par catégorie */
    const NG = L.filter(x => (x.pvise || 0) > 0 && (x.pv || 0) > 0), gap = x => (x.pvise - x.pv) / x.pvise * 100;
    let body = `<div class="hint">${t('Renseigne un prix visé sur tes pièces pour voir ce que tu lâches en négociation.')}</div>`;
    if (NG.length) {
      const g = {}; NG.forEach(x => { const c = x.cat || 'Non renseigné'; (g[c] = g[c] || []).push(x); });
      const rows = Object.entries(g).map(([c, l]) => ({ k: c, v: Math.round(l.reduce((s, y) => s + gap(y), 0) / l.length), sub: tn(l.length, 'vente', 'ventes') + ' · ' + t('{v} lâchés', { v: eurR(l.reduce((s, y) => s + Math.max(0, y.pvise - y.pv), 0)) }) })).sort((a, b) => b.v - a.v).slice(0, 8);
      const avg = NG.reduce((s, y) => s + gap(y), 0) / NG.length, lost = NG.reduce((s, y) => s + Math.max(0, y.pvise - y.pv), 0), w = rows[0];
      body = key((avg > 0 ? '−' : '+') + Math.abs(Math.round(avg)) + ' %', t('en moyenne face au prix visé · {v} lâchés', { v: eurR(lost) })) + hbars(rows, v => (v > 0 ? '−' : '+') + Math.abs(v) + ' %')
        + `<p class="csay">${w.v > 10 ? t('C\'est sur « {c} » que les offres te coûtent le plus ({p} %) : vise un peu plus haut ou refuse les offres trop basses.', { c: tv(w.k), p: w.v }) : t('Tu tiens bien tes prix en négociation.')}</p>`;
    }
    h += cd('nego', t('Négociation sur Vinted'), t('Écart moyen entre ton prix visé et le prix de vente, par catégorie, sur la période ({l}).', { l: bilCtx.lbl || '' }), body);
  } else {
    const hr = Array(24).fill(0); L.forEach(x => { if (x.vt) hr[new Date(x.vt).getHours()]++; });
    const used = hr.map((n, i) => [n, i]).filter(a => a[0]), lo = used.length ? Math.min(...used.map(a => a[1])) : 0, hi = used.length ? Math.max(...used.map(a => a[1])) : 0, hb = hr.indexOf(Math.max(...hr));
    h += cd('heures', t('Heures de tes ventes en live'), t('À quelle heure tes pièces partent, sur la période ({l}).', { l: bilCtx.lbl || '' }),
      used.length ? key(hb + ' h', t('l\'heure où tu vends le plus')) + barsHTML(hr.slice(lo, hi + 1).map((n, i) => ({ a: n, l: (lo + i) + 'h', tag: n ? String(n) : '', tip: `${lo + i} h · ${tn(n, 'vente', 'ventes')}` }))) : `<div class="hint">${t('Les heures s\'affichent pour les ventes faites depuis l\'écran Live.')}</div>`);
  }
  return h;
}

/* ---- détail d'un indicateur : sa valeur, son évolution sur 6 mois, comment il est calculé, et l'outil lié s'il y en a un ---- */
const endOf = m => { const e = m + '-' + String(dim(m)).padStart(2, '0'); return e > today() ? today() : e; };
const money = v => eurR(v), pcent = v => Math.round(v) + ' %', cnt = v => String(Math.round(v * 10) / 10).replace('.', app.DS || ',');
/** f(L, m) : valeur de l'indicateur pour le mois m (L = pièces retenues par les filtres) ; fmt = affichage ; tool = outil lié ; ex = explication. */
const DETAIL = {
  'g-ben': { f: (L, m) => stats(soldInM(L, m)).ben, fmt: money, ex: 'Bénéfice sur les pièces vendues sur la période choisie : prix de vente moins prix d\'achat et frais.' },
  'g-ca': { f: (L, m) => stats(soldInM(L, m)).ca, fmt: money, ex: 'Total encaissé sur les ventes de la période choisie.' },
  'g-marge': { f: (L, m) => { const S = stats(soldInM(L, m)); return S.n ? S.marge * 100 : null; }, fmt: pcent, ex: 'Part du chiffre d\'affaires qui reste en bénéfice.' },
  'g-n': { f: (L, m) => soldInM(L, m).length, fmt: cnt, ex: 'Nombre de pièces vendues sur la période choisie.' },
  'g-stock': { f: (L, m) => stockAt(endOf(m)).length, fmt: cnt, ex: 'Pièces à vendre en stock.' },
  'g-benstock': { f: (L, m) => monthProfit(L, m).ben, fmt: money, ex: 'Ventes du mois moins les frais, moins le prix d\'achat de tout le stock ajouté ce mois-ci, vendu ou non.' },
  'm-frais': { f: (L, m) => stats(soldInM(L, m)).fr, fmt: money, ex: 'Total des frais retenus sur les ventes de la période choisie.' },
  'm-bpv': { f: (L, m) => { const S = stats(soldInM(L, m)); return S.n ? S.ben / S.n : null; }, fmt: money, ex: 'Bénéfice moyen gagné sur chaque pièce vendue.' },
  'm-frp': { f: (L, m) => { const S = stats(soldInM(L, m)); return S.ca ? S.fr / S.ca * 100 : null; }, fmt: pcent, ex: 'Part du chiffre d\'affaires absorbée par les frais de vente.' },
  'm-cotis': { f: (L, m) => stats(soldInM(L, m)).ca * tauxSoc() / 100, fmt: money, ex: 'Cotisations sociales estimées : chiffre d\'affaires multiplié par le taux des réglages. Estimation, à faire valider.', tool: 'fisc' },
  'm-croiss': { f: (L, m) => { const a = stats(soldInM(L, m)).ca, b = stats(soldInM(L, prevM(m))).ca; return b ? (a - b) / b * 100 : null; }, fmt: v => sgn(v), ex: 'Évolution du chiffre d\'affaires face à la période d\'avant.' },
  'm-retours': { f: (L, m) => sum(L, x => sum((x.retours || []).filter(r => ok(r.d) && r.d.startsWith(m)), r => r.p)), fmt: money, ex: 'Montants remboursés à tes acheteurs sur la période.',
    rt: 'Par motif', rows: () => { const W = windows(), g = {}; app.P.filter(bilOk).forEach(x => (x.retours || []).forEach(r => { if (ok(r.d) && r.d >= W.from && r.d <= W.to) { const k = r.m || 'Non précisé'; g[k] = (g[k] || 0) + 1; } })); return Object.entries(g).map(([k, v]) => ({ k, v })).sort((a, b) => b.v - a.v); } },
  'a-online': { f: (L, m) => onlineAt(endOf(m)).length, fmt: cnt, ex: 'Pièces actuellement en ligne.' },
  'a-ecoul': { f: (L, m) => rateAt(endOf(m)) * 100, fmt: pcent, ex: 'Part des pièces entrées en stock qui ont été vendues.' },
  'a-delai': { f: (L, m) => { const S = stats(soldInM(L, m)); return S.n ? S.delai : null; }, fmt: dj, ex: 'Temps moyen entre la mise en ligne (ou l\'entrée) et la vente.' },
  'a-pf': { f: (L, m) => { const t0 = pfTop(soldInM(L, m)); return t0 ? t0.share : null; }, fmt: pcent, ex: 'Plateforme qui réalise le plus de ventes, et sa part du total.',
    rt: 'Par plateforme', rows: () => { const W = windows(), g = {}; soldIn(W.from, W.to).forEach(x => { const k = x.canal || 'Vinted'; g[k] = g[k] || { k, v: 0, ca: 0 }; g[k].v++; g[k].ca += x.pv || 0; }); return Object.values(g).sort((a, b) => b.v - a.v).map(g2 => ({ k: g2.k, v: g2.v, sub: eurR(g2.ca) })); } },
  'a-rapide': { f: (L, m) => { const dl = soldInM(L, m).map(delayOf).filter(v => v != null); return dl.length ? dl.filter(v => v <= 7).length / dl.length * 100 : null; }, fmt: pcent, ex: 'Part des ventes réalisées dans les 7 jours qui suivent la mise en ligne.' },
  'a-jour': { ex: 'Jour de la semaine où tu vends le plus de pièces sur la période.',
    rt: 'Par jour de la semaine', rows: () => { const W = windows(), c = [0, 0, 0, 0, 0, 0, 0]; soldIn(W.from, W.to).forEach(x => { if (ok(x.dv)) c[(new Date(x.dv + 'T12:00:00').getDay() + 6) % 7]++; }); return c.map((v, i) => ({ k: wdName(i), v })); } },
  's-immo': { f: (L, m) => sum(stockAt(endOf(m)), x => x.achat), fmt: money, ex: 'Prix d\'achat des pièces en stock : l\'argent qui dort.' },
  's-age': { f: (L, m) => { const s = stockAt(endOf(m)); return s.length ? sumAge(s, endOf(m)) : null; }, fmt: dj, ex: 'Temps moyen passé en stock par les pièces à vendre.' },
  's-mois': { f: (L, m) => { const n = soldInM(L, m).length; return n ? stockAt(endOf(m)).length / n : null; }, fmt: v => t('{n} mois', { n: cnt(v) }), ex: 'Nombre de mois qu\'il faudrait pour écouler le stock au rythme de vente des 3 derniers mois.' },
  's-net': { f: (L, m) => addedIn(L, m).length - soldInM(L, m).length, fmt: v => (v > 0 ? '+' : '') + Math.round(v), ex: 'Pièces ajoutées moins pièces vendues sur le mois : positif, ton stock grossit.' },
  's-catdom': { ex: 'Catégorie qui représente la plus grande part de ton stock.',
    rt: 'Par catégorie', rows: () => { const g = {}; app.P.filter(x => avail(x) && bilOk(x)).forEach(x => { const k = x.cat || 'Non renseigné'; g[k] = (g[k] || 0) + 1; }); return Object.entries(g).map(([k, v]) => ({ k, v })).sort((a, b) => b.v - a.v).slice(0, 8); } },
  's-60': { f: (L, m) => stockAt(endOf(m)).filter(p => ok(p.pub) && p.pub <= endOf(m) && days(p.pub, endOf(m)) >= 60).length, fmt: cnt, ex: 'Pièces en ligne depuis 60 jours ou plus : à baisser ou retirer.' },
};
/* v82 : fiches des indicateurs des onglets Vinted et TikTok, calculées sur les ventes de la plateforme seulement */
const PF_EX = {
  v: ['Bénéfice des ventes faites sur Vinted : prix de vente moins prix d\'achat et frais.', 'Total encaissé sur les ventes faites sur Vinted.', 'Nombre de pièces vendues sur Vinted.', 'Part du chiffre d\'affaires fait sur Vinted qui reste en bénéfice.'],
  t: ['Bénéfice des ventes faites en live sur TikTok : prix de vente moins prix d\'achat et frais.', 'Total encaissé sur les ventes faites en live sur TikTok.', 'Nombre de pièces vendues en live sur TikTok.', 'Part du chiffre d\'affaires fait en live sur TikTok qui reste en bénéfice.'] };
Object.entries(PFK).forEach(([k, pf]) => {
  const st = (L, m) => stats(soldInM(L, m).filter(x => pfOf(x) === pf)), ex = PF_EX[k];
  Object.assign(DETAIL, {
    [k + '-ben']: { f: (L, m) => st(L, m).ben, fmt: money, ex: ex[0] },
    [k + '-ca']: { f: (L, m) => st(L, m).ca, fmt: money, ex: ex[1] },
    [k + '-n']: { f: (L, m) => st(L, m).n, fmt: cnt, ex: ex[2] },
    [k + '-marge']: { f: (L, m) => { const S = st(L, m); return S.n ? S.marge * 100 : null; }, fmt: pcent, ex: ex[3] },
  });
});
Object.assign(DETAIL, {
  'v-panier': { f: (L, m) => { const S = stats(soldInM(L, m).filter(x => pfOf(x) === 'Vinted')); return S.n ? S.panier : null; }, fmt: money, ex: 'Prix de vente moyen d\'une pièce vendue sur Vinted.' },
  'v-delai': { f: (L, m) => { const S = stats(soldInM(L, m).filter(x => pfOf(x) === 'Vinted')); return S.n ? S.delai : null; }, fmt: dj, ex: 'Temps moyen entre la mise en ligne (ou l\'entrée) et la vente, sur Vinted.' },
  't-lives': { f: (L, m) => new Set(soldInM(L, m).filter(x => pfOf(x) === 'TikTok Live').map(x => x.dv)).size, fmt: cnt, ex: 'Nombre de jours où tu as vendu en live sur TikTok : chaque jour avec des ventes TikTok Live compte pour un live.', tool: 'lives' },
  't-vpl': { f: (L, m) => { const S = soldInM(L, m).filter(x => pfOf(x) === 'TikTok Live'), n = new Set(S.map(x => x.dv)).size; return n ? S.length / n : null; }, fmt: cnt, ex: 'Nombre moyen de pièces vendues par live.', tool: 'lives' },
});
/** Ouvre la fiche détaillée d'une tuile. */
export function openTile(id, tabK, i) {
  const d = DETAIL[id]; if (!d) return; const T = tilesOf(tabK)[+i]; if (!T) return;
  const L = app.P.filter(bilOk), ms = yearMonths(), td0 = today().slice(0, 7);
  const vals = d.f ? ms.map(m => (m > td0 ? null : d.f(L, m))) : null, has = vals && vals.some(v => v != null && v !== 0);
  const serie = has ? `<div class="card"><h3>${t('Mois par mois')}</h3>${barsHTML(ms.map((m, k) => ({ dr: mDr(m), a: Math.max(0, vals[k] || 0), l: mShort(m), tag: vals[k] == null ? '' : d.fmt(vals[k]) })))}</div>` : '';
  const rows = d.rows ? d.rows() : null, m0 = today().slice(0, 7), r = id === 'g-benstock' ? monthProfit(L, m0) : null;
  const decomp = r ? `<div class="card"><h3>${t('Comment il se compose')}</h3><div class="kv" style="grid-template-columns:auto 1fr"><dt>${t('Ventes encaissées')}</dt><dd>${eurR(r.ca)}</dd><dt>${t('Frais de vente')}</dt><dd>−${eurR(r.frais)}</dd><dt>${t('Stock ajouté ce mois-ci')}</dt><dd>−${eurR(r.cost)} · ${tn(r.nAdded, 'pièce', 'pièces')}</dd><dt>${t('Bénéfice classique')}</dt><dd>${eurR(r.classic)}</dd></div></div>` : '';
  /* v77 : objectif de l'indicateur (Vue d'ensemble), sur la période choisie en haut du Bilan */
  const mg = MGOAL[id], gv = mg ? (+app.cfg[mg[0]] || 0) : (+tileGoals()[id] || 0), gp = goalOf(id);
  const gsub = mg ? (gp > 0 ? t('Objectif du mois, le même que dans tes objectifs. Ramené à la période choisie ({l}) : {g}.', { l: bilCtx.lbl || '', g: eurR(gp) }) : t('Objectif du mois, le même que dans tes objectifs. Il est ramené à la période choisie en haut du Bilan.')) : SCALE30.has(id) ? (gv > 0 ? t('Objectif sur 30 jours. Ramené à la période choisie ({l}) : {g}.', { l: bilCtx.lbl || '', g: ((DETAIL[id] || {}).fmt || String)(gp) }) : t('Objectif sur 30 jours, ramené à la période choisie en haut du Bilan.'))
    : FIXED_WHY[id] ? t(FIXED_WHY[id]) : t('Sur la période choisie en haut du Bilan ({l}).', { l: bilCtx.lbl || '' });
  const goalBox = tabK === 'g' ? `<div class="card tgoal"><h3>${t(mg ? 'Objectif du mois' : SCALE30.has(id) ? 'Objectif sur 30 jours' : 'Objectif')}</h3><p class="sub">${gsub}</p>
    <div class="price"><input type="text" inputmode="decimal" id="tl_goal" value="${gv > 0 ? gv : ''}" placeholder="0" aria-label="${esc(t('Objectif'))}"></div>
    <div class="acts two" style="margin-top:10px"><button type="button" class="btn mint" id="tl_gs">${t('Enregistrer l\'objectif')}</button>${gv > 0 ? `<button type="button" class="btn sec" id="tl_gr">${t('Retirer l\'objectif')}</button>` : ''}</div></div>` : '';
  showSheet(sheetHead(esc(T[1].charAt(0).toUpperCase() + T[1].slice(1))) + `<div class="card"><div style="font-size:38px;font-weight:800;line-height:1.1;font-variant-numeric:tabular-nums">${T[0]}</div><div style="margin-top:4px">${T[3]} <span class="hint" style="margin:0">${t('face à la période d\'avant')}</span></div>${tabK === 'g' && gv > 0 ? `<div style="margin-top:10px">${goalHTML(id, T[4])}</div>` : ''}</div>${goalBox}${decomp}${serie}${rows && rows.length ? `<div class="card"><h3>${t(d.rt)}</h3>${hbars(rows, v => String(v))}</div>` : ''}<div class="card"><h3>${t('Comment c\'est calculé')}</h3><p class="sub" style="margin:0">${t(d.ex)}</p></div>${d.tool ? `<div class="acts"><button type="button" class="btn mint" data-tool="${d.tool}">${t('Ouvrir')}</button></div>` : ''}${r ? `<div class="acts"><button type="button" class="btn sec" id="tl_rep">${t('Rapport du mois')}</button></div>` : ''}`);
  $('shc').onclick = e => {
    if (e.target.closest('#tl_rep')) { closeSheet(); if (app.openMonthReport) app.openMonthReport(m0); return; }
    const sv = e.target.closest('#tl_gs'), rm = e.target.closest('#tl_gr');
    if (sv || rm) {
      const n = sv ? Math.max(0, parseFloat(String($('tl_goal').value).replace(/\s/g, '').replace(',', '.')) || 0) : 0;
      if (mg) {
        /* v78 : même objectif que celui des Réglages ; le cadran « Objectif du mois » suit (bénéfice, chiffre d'affaires ou les deux) */
        const o = { [mg[0]]: n }, md = app.cfg.goalMode || 'net', other = mg[2] === 'net' ? 'ca' : 'net', otherOn = +app.cfg[MGOAL[mg[2] === 'net' ? 'g-ca' : 'g-ben'][0]] > 0;
        if (n > 0 && md !== 'both' && md !== mg[2]) o.goalMode = 'both';
        if (!n && md === 'both') o.goalMode = otherOn ? other : md;
        app.setCfg(o);
      } else { const G = Object.assign({}, tileGoals()); if (n > 0) G[id] = n; else delete G[id]; app.setCfg({ tileGoals: G }); }
      closeSheet(); app.renderDash();
    }
  };
}
$('dsh').addEventListener('click', e => { const b = e.target.closest('.btiles .bkt[data-tile]'); if (b) openTile(b.dataset.tile, b.dataset.tab, b.dataset.i); });

/** Onglets visibles (v73 : plus d'onglet « Ma journée », remplacé par les cartes « À faire »). */
const shownTabs = () => TABS;
/** La barre d'onglets, tout en haut du Bilan à la place des filtres. */
function barHTML(shown) {
  return `<div class="bt5 btabs" role="tablist" aria-label="${t('Bilan')}">${shown.map(([k, l]) => `<button type="button" role="tab" class="chip${k === tab ? ' on' : ''}" aria-selected="${k === tab}" data-bt="${k}">${t(l)}</button>`).join('')}</div>`;
}

const renderDash0 = app.renderDash;
const kids = box => [...box.children].filter(el => !FIXED(el));
app.renderDash = function () {
  renderDash0.apply(this, arguments);
  const box = $('dsh');
  if (!box || !app.loaded) return;
  /* le bénéfice net de la période se place tout en haut, au-dessus des objectifs ; le bénéfice du mois avec le stock ajouté suit les objectifs (hors onglets) */
  /* la carte « Aujourd'hui » / « Ma journée » reste tout en haut quand elle existe */
  const hero = box.querySelector('.hero'), goal = box.querySelector('.gcard'), top = box.querySelector('.tdy'), bmo = box.querySelector('.bmo');
  if (hero) { if (goal) { if (goal.previousElementSibling !== hero) goal.before(hero); } else if (top) { if (top.nextElementSibling !== hero) top.after(hero); } else if (box.firstElementChild !== hero) box.prepend(hero); }
  /* le bénéfice net sur 90 jours n'est plus en haut (il reste dans les indicateurs) et le bénéfice du mois est devenu un indicateur : on masque ces deux cartes */
  if (hero) hero.style.display = 'none';
  if (bmo) bmo.style.display = 'none';
  /* l'objectif du mois et les objectifs détaillés forment un seul cadran ; le score est tout en haut, puis le rappel du rapport */
  const bobj = box.querySelector('.bobj'), bsum = box.querySelector('.bsum'), bnote = box.querySelector('.bnote');
  if (bobj && goal) { if (bobj.parentElement !== goal) goal.appendChild(bobj); }
  else if (bobj && hero && hero.nextElementSibling !== bobj) hero.after(bobj);
  const first = goal || bobj || hero;
  if (bsum && first && first.previousElementSibling !== bsum) first.before(bsum);
  if (bnote && (bsum || first)) (bsum || first).before(bnote);
  box.querySelectorAll('.btiles, .btabs, .bchips').forEach(b => b.remove());
  /* v82 : graphiques des onglets Vinted et TikTok */
  if (app.P.length) box.insertAdjacentHTML('beforeend', pfCardsHTML('v') + pfCardsHTML('t'));
  const items = kids(box);
  /* rien à classer, ou bilan réduit du mode simple : pas d'onglets */
  if (!items.length || items.every(el => el.style.display === 'none')) { delete box.dataset.bt; return; }
  /* chaque élément du Bilan va dans un seul onglet (les cartes fixes aussi : Ma journée, Général) */
  [...box.children].filter(el => !el.matches('.btiles, .bchips, .empty, button.btn')).forEach(el => { TAB_IDS.forEach(k => el.classList.remove('bt-' + k)); el.classList.add('bt-' + tabOf(el)); });
  /* les anciennes cartes d'indicateurs sont remplacées par les 6 tuiles de l'onglet */
  items.filter(el => el.matches('button.minic, .kpis')).forEach(el => el.remove());
  const rest = kids(box), cards = rest.filter(el => el.classList.contains('card') && el.style.display !== 'none');
  const head = ['g', 'm', 'a', 's', 'v', 't'].map(tilesHTML).join('');
  if (rest[0]) rest[0].insertAdjacentHTML('beforebegin', head); else box.insertAdjacentHTML('beforeend', head);
  /* les graphiques de chaque onglet : vignettes rangées sur 3 colonnes, sous les indicateurs */
  TAB_IDS.forEach(k => {
    const L = cards.filter(el => el.classList.contains('bt-' + k)); if (!L.length) return;
    const grid = document.createElement('div'); grid.className = 'bgrid bt-' + k; L[0].before(grid);
    L.forEach(el => { vignette(el); grid.appendChild(el); });
  });
  /* v86 : onglet « Fiscal » : la ligne fiscale (plafond, projection, déclaration URSSAF, réglages) */
  if (app.fiscTabHTML) box.insertAdjacentHTML('beforeend', `<div class="bfisc bt-f">${app.fiscTabHTML()}</div>`);
  /* v82 : « Qualité de tes achats » ouvre l'onglet Stock (à la place de « À relancer ») */
  { const gs = box.querySelector(':scope > .bgrid.bt-s'), q = gs && gs.querySelector(':scope > [data-ck="cohorte"]'); if (q) gs.prepend(q); }
  /* v84 : Finance : « Par plateforme » et « Bénéfice cumulé du mois » échangent leur place */
  { const gm = box.querySelector(':scope > .bgrid.bt-m'), a = gm && gm.querySelector(':scope > [data-bk="Par plateforme"], :scope > [data-bk="Par compte"]'), b = gm && gm.querySelector(':scope > [data-bk="Bénéfice cumulé du mois"]');
    if (a && b) { const m = document.createElement('i'); a.before(m); b.before(a); m.replaceWith(b); } }
  /* « En cours » : une phrase d'explication au-dessus des graphiques en attente de rangement */
  const gc = box.querySelector(':scope > .bgrid.bt-c');
  box.insertAdjacentHTML('beforeend', `<p class="sub bt-c bcin">${t(gc ? 'Les graphiques pas encore rangés dans un onglet.' : 'Aucun graphique en attente de rangement.')}</p>`);
  if (gc) gc.before(box.lastElementChild);
  /* v75 : Vue d'ensemble = chiffres clés tout en haut (sous le rappel du rapport), puis le grand graphique et l'objectif côte à côte */
  const tg = box.querySelector(':scope > .btiles.bt-g');
  if (tg) {
    const note = box.querySelector(':scope > .bnote'); if (note) note.after(tg); else box.prepend(tg);
    tg.insertAdjacentHTML('afterend', `<div class="bhero solo bt-g">${mainChartHTML()}</div>`);
    /* v78 : l'objectif du mois et le score du mois côte à côte, au-dessus du grand graphique, qui prend toute la largeur ;
       le calendrier des ventes suit le graphique */
    const hb = tg.nextElementSibling, untab = el => TAB_IDS.forEach(k => el.classList.remove('bt-' + k));
    /* v77 : plus de carte « Objectifs détaillés » (les objectifs se fixent maintenant sur chaque indicateur) ; elle reste masquée */
    if (bobj) bobj.style.display = 'none';
    const gl = goal || box.querySelector(':scope > .card.goal'), duo = [gl, bsum].filter(Boolean);
    if (duo.length) { const d = document.createElement('div'); d.className = 'bduo bt-g'; duo.forEach(el => { untab(el); d.appendChild(el); }); hb.before(d); }
    const gg = box.querySelector(':scope > .bgrid.bt-g'); if (gg) hb.after(gg);
  }
  /* les onglets prennent la place des filtres ; la période devient un seul bouton segmenté, suivi de Filtres */
  const shown = shownTabs(), per = $('per'); if (!shown.some(x => x[0] === tab)) tab = 'g';
  if (per) {
    per.innerHTML = barHTML(shown) + '<div class="bflt">' + per.innerHTML + '</div>';
    const ps = [...per.querySelectorAll('.bflt > [data-p]')];
    if (ps.length) { const sg = document.createElement('span'); sg.className = 'bseg'; sg.setAttribute('role', 'group'); sg.setAttribute('aria-label', t('Période')); ps[0].before(sg); ps.forEach(b => sg.appendChild(b)); }
    per.dataset.bt = tab; centerTab(per.querySelector('.btabs .chip.on')); }
  box.dataset.bt = tab;
};

/* v86 : centre l'onglet choisi dans sa barre, sans faire défiler la page (scrollIntoView la faisait remonter à chaque redessin) */
function centerTab(c) { const bar = c && c.parentElement; if (bar && bar.scrollWidth > bar.clientWidth) bar.scrollLeft = c.offsetLeft - (bar.clientWidth - c.offsetWidth) / 2; }
/** Change d'onglet sans redessiner le Bilan. */
function setTab(k) {
  const box = $('dsh'), per = $('per'); tab = k; LSs('bilTab', tab); box.dataset.bt = tab; if (per) per.dataset.bt = tab;
  document.querySelectorAll('#per .btabs .chip').forEach(c => { const on = c.dataset.bt === tab; c.classList.toggle('on', on); c.setAttribute('aria-selected', String(on)); if (on) centerTab(c); });
}
/* choisir un onglet du Bilan depuis un autre module */
app.setBilTab = k => { if (TAB_IDS.includes(k)) setTab(k); };
$('per').addEventListener('click', e => { const b = e.target.closest('.btabs [data-bt]'); if (b) setTab(b.dataset.bt); });
/* un toucher sur une vignette l'ouvre en plein écran ; la croix la referme. Les boutons à l'intérieur gardent leur rôle.
   Écouteur en phase de capture : il passe avant le repli des sections du Bilan. */
$('dsh').addEventListener('click', e => {
  const el = e.target.closest('.bgrid > .card.bgr'); if (!el) return;
  if (e.target.closest('.bgx')) { basculer(el, false); e.stopPropagation(); return; }
  /* v75 : le bouton ⤢ ou le titre de la carte l'ouvrent ; le reste de la carte (listes, boutons, menus) garde son rôle */
  const h = e.target.closest('h3, .hd, .calh'), onHead = h && el.contains(h) && !h.closest('.bgv') && !e.target.closest('button:not(.bge), select, input, a');
  /* v76 : sur ordinateur la carte est déjà en grand, le titre ne l'ouvre plus */
  const pc = typeof matchMedia === 'function' && matchMedia('(min-width:900px)').matches;
  if (e.target.closest('.bge') || (onHead && !pc)) { if (!el.classList.contains('open')) basculer(el, true); e.stopPropagation(); } else if (onHead) e.stopPropagation();
}, true);
/* Échap ferme le graphique ; changer d'écran aussi */
document.addEventListener('keydown', e => { if (e.key === 'Escape') toutFermer(); });
document.addEventListener('click', e => { if (e.target.closest && e.target.closest('[data-v]')) toutFermer(); });
