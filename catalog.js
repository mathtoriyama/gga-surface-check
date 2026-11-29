/* Merge the historical screening inputs with the versioned CCCBDB snapshot.
 * The source records remain distinct; there is no average across methods.
 */
(function (root, factory) {
  'use strict';
  var catalog = factory();
  if (typeof module === 'object' && module.exports) module.exports = catalog;
  if (root) root.GGACatalog = catalog;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  var historicalCAS = {h2s:'7783064',h2:'1333740',o2:'7782447',n2:'7727379',nh3:'7664417',h2o:'7732185',hcl:'7647010',ch4:'74828'};
  function normalize(value) {
    return String(value || '').toLowerCase().replace(/[₀₁₂₃₄₅₆₇₈₉]/g, function (c) {return '₀₁₂₃₄₅₆₇₈₉'.indexOf(c);})
      .replace(/[−–]/g,'-').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  }
  function formulaLabel(formula) {return String(formula).replace(/\d/g,function(c){return '₀₁₂₃₄₅₆₇₈₉'[Number(c)];});}
  function methodLabel(record) {
    var label = record.method || (record.kind === 'experimental' ? 'Experimental' : 'Method not specified');
    if (record.basis && !/^(?:predefined|none|not applicable)$/i.test(record.basis) && !label.includes(record.basis)) label += ' / ' + record.basis;
    return label;
  }
  function recordSearchText(record) {
    return normalize([record.kind,record.method,record.methodFamily,record.basis,record.eaText,record.ea].join(' '));
  }
  function matcher(query) {
    var tokens = normalize(query).trim().split(/\s+/).filter(Boolean);
    return function (text) {
      return tokens.every(function (token) {
        return text.includes(token) || (/^[\d-]+$/.test(token) && text.replace(/-/g,'').includes(token.replace(/-/g,'')));
      });
    };
  }
  function matches(text,query) {return matcher(query)(text);}
  function usableDefault(record) {
    return Number.isFinite(record.ea) && Math.abs(record.ea) <= 20 && !(record.qualityFlags || []).includes('extreme-source-value');
  }
  function defaultRecord(species) {
    return species.records.find(function(r){return r.kind === 'reference' && usableDefault(r);}) ||
      species.records.find(function(r){return r.kind === 'calculated' && /^G4$/i.test(r.method || '') && usableDefault(r);}) ||
      species.records.find(function(r){return r.kind === 'experimental' && usableDefault(r);}) || null;
  }
  function create(reference,snapshot) {
    var byCAS = new Map();
    var species = [];
    var imported = snapshot && Array.isArray(snapshot.species) ? snapshot.species : [];
    imported.forEach(function (item) {
      var casDigits = item.casDigits || String(item.cas || '').replace(/\D/g,'');
      var copy = Object.assign({},item,{
        formula:formulaLabel(item.formula),formulaAscii:item.formula,casDigits:casDigits,
        records:item.records.map(function(record) {
          return Object.assign({uncertainty:null,note:'',basis:'',sourceId:'nist-cccbdb'},record);
        })
      });
      copy.label = copy.formula + ' · ' + copy.name;
      byCAS.set(casDigits,copy);
    });
    (reference.molecules || []).forEach(function (item) {
      var casDigits = historicalCAS[item.id];
      var importedSpecies = byCAS.get(casDigits);
      var copy = Object.assign({}, importedSpecies || {}, item, {
        kind:'molecule',casDigits:casDigits,
        cas:importedSpecies ? importedSpecies.cas : casDigits.slice(0,-3)+'-'+casDigits.slice(-3,-1)+'-'+casDigits.slice(-1),
        formulaAscii:importedSpecies ? importedSpecies.formulaAscii : item.formula.replace(/[₀₁₂₃₄₅₆₇₈₉]/g,function(c){return '₀₁₂₃₄₅₆₇₈₉'.indexOf(c);}),
        records:[Object.assign({},item,{id:'reference-'+item.id,kind:'reference',basis:'',eaText:String(item.ea),selectionNote:'Preserved screening preset'})]
          .concat(importedSpecies ? importedSpecies.records : [])
      });
      species.push(copy); byCAS.delete(casDigits);
    });
    species = species.concat(Array.from(byCAS.values()).sort(function(a,b){return a.formulaAscii.localeCompare(b.formulaAscii) || a.name.localeCompare(b.name);}));
    var allRecords = [];
    species.forEach(function (item) {
      item.searchText = normalize([item.formula,item.formulaAscii,item.name,item.cas,item.casDigits,item.label].join(' '));
      item.records.forEach(function (record) {
        record.displayMethod = methodLabel(record);
        record.searchText = recordSearchText(record);
        allRecords.push({species:item,record:record});
      });
      var selected = defaultRecord(item);
      item.defaultRecordId = selected ? selected.id : null;
    });
    return {
      species:species,allRecords:allRecords,metadata:snapshot ? snapshot.metadata || {} : {},
      available:imported.length > 0,
      counts:{
        species:imported.length,
        molecules:imported.filter(function(s){return s.kind !== 'atom';}).length,
        atoms:imported.filter(function(s){return s.kind === 'atom';}).length,
        calculated:allRecords.filter(function(r){return r.record.kind === 'calculated';}).length,
        experimental:allRecords.filter(function(r){return r.record.kind === 'experimental';}).length
      }
    };
  }
  return {create:create,normalize:normalize,matches:matches,matcher:matcher,methodLabel:methodLabel,defaultRecord:defaultRecord};
});
