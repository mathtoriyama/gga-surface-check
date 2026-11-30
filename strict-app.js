(function(){
'use strict';
const $=id=>document.getElementById(id), set=(id,t)=>{$(id).textContent=t;};
const data=window.GGA_DATA, api=window.GGACatalog, model=window.GGAModel;
if(!data||!api||!model){$('load-error').hidden=false;set('load-error','Reference data failed to load.');return;}
const catalog=api.create(data,window.GGA_CCCBDB), species=catalog.species, records=catalog.allRecords;
const surfaces=data.surfaces;
let current=null,page=0;
const pageSize=25;
function link(parent,label,url){const a=document.createElement('a');a.href=new URL(url,'https://cccbdb.nist.gov/').href;a.textContent=label;a.target='_blank';a.rel='noopener noreferrer';parent.append(a);}
function options(el,items){el.replaceChildren(...items.map(x=>new Option(x[1],x[0])));}
function renderSpecies(preferred){const q=$('molecule-search').value;const rows=species.filter(s=>api.matches(s.searchText,q));options($('molecule-select'),rows.map(s=>[s.id,s.label+' · '+s.cas]));if(rows.some(s=>s.id===preferred))$('molecule-select').value=preferred;set('molecule-search-status',rows.length+' matching G4 molecules');renderRecords();}
function renderRecords(){const s=species.find(s=>s.id===$('molecule-select').value);options($('ea-record-select'),(s?.records||[]).map(r=>[r.id,'G4 · '+(r.eaText??r.ea)+' eV']));render();}
function render(){const s=species.find(s=>s.id===$('molecule-select').value),r=s?.records.find(r=>r.id===$('ea-record-select').value),surface=surfaces.find(s=>s.id===$('surface-select').value);
$('affinity').value=r?.eaText??r?.ea??'';$('work-function').value=surface?.workFunction??'';
$('molecule-source').replaceChildren();$('surface-source').replaceChildren();set('ea-note',r?(r.zpe||'See NIST source for zero-point-energy convention.'):'No matching NIST G4 record; no alternative is permitted.');
if(r)link($('molecule-source'),'NIST CCCBDB · Gaussian-4',r.sourceUrl||r.overviewUrl||'https://cccbdb.nist.gov/elecaff3x.asp?method=74&basis=0');
if(surface)link($('surface-source'),'Clean-surface reference',surface.sourceUrl);
const result=r&&surface?model.evaluate({workFunction:surface.workFunction,affinity:r.ea,surfaceCondition:'clean',molecularKind:'molecule'}):null;
current=result?.valid?{s,r,surface,result}:null;
$('result-panel').dataset.status=current?result.classification:'invalid';set('result-title',current?s.formula+' + '+surface.label:'No eligible system');set('descriptor-value',current?result.delta.toFixed(3):'—');set('equation',current?surface.workFunction.toFixed(3)+' − ('+r.ea+' eV)':'W − Eea');set('status-symbol',current&&result.classification==='favorable'?'✓':'!');set('status-label',current?result.label:'Select a molecule with NIST G4 data');set('status-explanation',current?result.explanation:'No fallback or manual affinity is allowed.');$('copy-result').disabled=$('download-result').disabled=!current;
}
function filtered(){return records.filter(x=>api.matches(x.species.searchText,$('data-search').value));}
function renderTable(){const rows=filtered(),max=Math.max(0,Math.ceil(rows.length/pageSize)-1);page=Math.min(page,max);const body=$('reference-body');body.replaceChildren();for(const {species:s,record:r} of rows.slice(page*pageSize,(page+1)*pageSize)){const tr=document.createElement('tr');for(const v of [s.label,s.cas,r.eaText??r.ea]){const td=document.createElement('td');td.textContent=v;tr.append(td);}const td=document.createElement('td');link(td,'NIST G4',r.sourceUrl||r.overviewUrl||'https://cccbdb.nist.gov/elecaff3x.asp?method=74&basis=0');tr.append(td);body.append(tr);}set('data-result-count',rows.length+' records · page '+(page+1)+' / '+(max+1));$('data-prev').disabled=page===0;$('data-next').disabled=page>=max;}
function download(name,body,type){const url=URL.createObjectURL(new Blob([body],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function summary(){if(!current)return '';const {s,r,surface,result}=current;return [s.label+' + '+surface.label,'Surface condition: clean, bare metal','EA policy: NIST CCCBDB G4','EA: '+r.ea+' eV','EA source: '+(r.sourceUrl||r.overviewUrl||'https://cccbdb.nist.gov/elecaff3x.asp?method=74&basis=0'),'W: '+surface.workFunction+' eV','W source: '+surface.sourceUrl,'W − EA: '+result.delta.toFixed(3)+' eV','Criterion: approximately 7 eV',result.label,result.explanation].join('\n');}
const exportRows=()=>records.map(({species:s,record:r})=>({formula:s.formulaAscii,name:s.name,cas:s.cas,method:r.method,basis:r.basis,ea_eV:r.ea,source:r.sourceUrl,zpe:r.zpe}));
const quote=v=>'"'+String(v??'').replace(/"/g,'""')+'"';
options($('surface-select'),surfaces.map(s=>[s.id,s.label]));$('surface-select').value='fe-110';
$('molecule-search').addEventListener('input',()=>renderSpecies($('molecule-select').value));$('molecule-select').addEventListener('change',renderRecords);$('ea-record-select').addEventListener('change',render);$('surface-select').addEventListener('change',render);
$('data-search').addEventListener('input',()=>{page=0;renderTable();});$('data-prev').onclick=()=>{page--;renderTable();};$('data-next').onclick=()=>{page++;renderTable();};
$('download-catalog-json').onclick=()=>download('nist-g4-ea.json',JSON.stringify(exportRows(),null,2),'application/json');
$('download-catalog-csv').onclick=()=>{const rows=exportRows(),keys=['formula','name','cas','method','basis','ea_eV','source','zpe'];download('nist-g4-ea.csv',[keys.join(','),...rows.map(r=>keys.map(k=>quote(r[k])).join(','))].join('\r\n'),'text/csv');};
$('download-result').onclick=()=>download('gga-result.txt',summary(),'text/plain');$('copy-result').onclick=async()=>{try{await navigator.clipboard.writeText(summary());}catch{window.prompt('Copy result',summary());}};$('print-result').onclick=()=>window.print();
for(const source of data.sources.filter(x=>x.id!=='ramirez-solis-2020')){const p=document.createElement('p');link(p,source.citation,source.url);$('sources-list').append(p);}
set('catalog-count',species.length+' molecules · '+records.length+' eligible NIST G4 records in the local snapshot');
if(!catalog.available){$('load-error').hidden=false;set('load-error','No eligible NIST G4 data loaded. Restore the CCCBDB snapshot.');}
renderSpecies(species.find(s=>s.casDigits==='7783064')?.id);renderTable();
})();