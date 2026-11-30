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
    if (isG4(record)) return 'G4 composite (predefined protocol)';
    var label = record.method || (record.kind === 'experimental' ? 'Experimental' : 'Method not specified');
    if (record.basis && !/^predefined\b/i.test(record.basis) && !/^(?:none|not applicable)$/i.test(record.basis) && !label.includes(record.basis)) label += ' / ' + record.basis;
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
  function isG4(record) {
    // CCCBDB 74/0 is G4's predefined composite protocol. G4MP2 and a
    // historical label mentioning G4 are different records, not fallbacks.
    return Boolean(record && record.kind === 'calculated' && record.method === 'G4' &&
      record.methodId === 74 && record.basisId === 0);
  }
  function recordAllowed(species,record,policy) {
    if (!record) return false;
    if (policy === 'explore') return true;
    if (species.kind === 'atom') return false;
    if (policy === 'paper') return record.kind === 'reference';
    return isG4(record);
  }
  function defaultRecord(species,policy) {
    policy = policy || 'g4';
    var allowed = species.records.filter(function(r){return recordAllowed(species,r,policy) && usableDefault(r);});
    if (policy === 'paper') return allowed[0] || null;
    var g4 = allowed.filter(isG4);
    // More than one compatible source record requires an explicit choice.
    if (g4.length === 1) return g4[0];
    return null;
  }
  function create(reference,snapshot,g4Snapshot) {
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
    // A refreshed G4 snapshot is authoritative for published molecular G4
    // affinities. Never revive a missing G4 value from the older all-method
    // archive. Atomic archive records remain available for exploration.
    if (g4Snapshot && Array.isArray(g4Snapshot.species)) {
      byCAS.forEach(function(item) {
        if (item.kind !== 'atom') item.records = item.records.filter(function(record){return !isG4(record);});
      });
      g4Snapshot.species.forEach(function(item) {
        if (item.kind === 'atom') return;
        var casDigits = item.casDigits || String(item.cas || '').replace(/\D/g,'');
        var existing = byCAS.get(casDigits);
        var records = item.records.filter(isG4).map(function(record) {
          return Object.assign({uncertainty:null,note:'',basis:'Predefined by method',sourceId:'nist-cccbdb'},record);
        });
        var copy = Object.assign({},existing || {},item,{
          formula:formulaLabel(item.formula),formulaAscii:item.formula,casDigits:casDigits,
          records:(existing ? existing.records : []).concat(records)
        });
        copy.label = copy.formula + ' · ' + copy.name;
        byCAS.set(casDigits,copy);
      });
    }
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
      var selected = defaultRecord(item,'g4');
      item.defaultRecordId = selected ? selected.id : null;
    });
    return {
      species:species,allRecords:allRecords,metadata:snapshot ? snapshot.metadata || {} : {},
      g4Metadata:g4Snapshot ? g4Snapshot.metadata || {} : {},
      g4Coverage:g4Snapshot ? g4Snapshot.coverage || {} : {},
      available:imported.length > 0 || Boolean(g4Snapshot && g4Snapshot.species.length),
      counts:{
        species:imported.length,
        molecules:imported.filter(function(s){return s.kind !== 'atom';}).length,
        atoms:imported.filter(function(s){return s.kind === 'atom';}).length,
        calculated:allRecords.filter(function(r){return r.record.kind === 'calculated';}).length,
        experimental:allRecords.filter(function(r){return r.record.kind === 'experimental';}).length,
        g4Molecules:species.filter(function(s){return s.kind !== 'atom' && s.records.some(isG4);}).length,
        usableG4Molecules:species.filter(function(s){return defaultRecord(s,'g4') !== null;}).length,
        g4Atoms:species.filter(function(s){return s.kind === 'atom' && s.records.some(isG4);}).length,
        g4Records:allRecords.filter(function(r){return isG4(r.record);}).length
      }
    };
  }
  return {create:create,normalize:normalize,matches:matches,matcher:matcher,methodLabel:methodLabel,defaultRecord:defaultRecord,isG4:isG4,recordAllowed:recordAllowed};
});
