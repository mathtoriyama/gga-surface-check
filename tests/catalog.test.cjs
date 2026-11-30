'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const catalog = require('../catalog.js');
const reference = require('../data.js');

const calc = (id, method, ea, extra = {}) => ({ id, kind: 'calculated', method, methodId: method === 'G4' ? 74 : 1, basisId: method === 'G4' ? 0 : 1, basis: method === 'G4' ? 'Predefined by method' : 'aug-cc-pVTZ', ea, uncertainty: null, sourceUrl: 'https://cccbdb.nist.gov/elecaff2x.asp?casno=1', ...extra });
const exp = (ea, extra = {}) => ({ id: 'exp', kind: 'experimental', method: 'Experiment', basis: 'Not applicable', ea, uncertainty: null, sourceUrl: 'https://cccbdb.nist.gov/', ...extra });
const species = (casDigits, formula, name, records, extra = {}) => ({ id: 'cccbdb-' + casDigits, casDigits, cas: casDigits.slice(0, -3) + '-' + casDigits.slice(-3, -1) + '-' + casDigits.slice(-1), formula, name, kind: 'molecule', records, ...extra });

test('strict G4 overrides historical defaults while paper policy preserves the exact original records', () => {
  const snapshot = { metadata: {}, species: [species('7783064', 'H2S', 'Hydrogen sulfide', [exp(0.1), calc('g4', 'G4', -1.162)])] };
  const result = catalog.create(reference, snapshot);
  assert.equal(result.species.length, 8);
  const h2s = result.species.find(s => s.id === 'h2s');
  assert.equal(h2s.records.length, 3);
  assert.equal(h2s.defaultRecordId, 'g4');
  assert.equal(catalog.defaultRecord(h2s).ea, -1.162);
  for (const old of reference.molecules) {
    const selected = catalog.defaultRecord(result.species.find(s => s.id === old.id),'paper');
    for (const key of ['ea', 'uncertainty', 'method', 'sourceUrl', 'note']) assert.equal(selected[key], old[key]);
  }
});

test('G4 is preferred over experimental and arbitrary calculation order for new molecules', () => {
  const sample = species('124389', 'CO2', 'Carbon dioxide', [calc('hf', 'HF', -1), exp(-0.59999), calc('g4', 'G4', -0.443, { basis: 'Predefined by method' })]);
  const result = catalog.create(reference, { species: [sample] }).species.find(s => s.casDigits === '124389');
  assert.equal(result.defaultRecordId, 'g4');
  assert.equal(result.records.find(r => r.id === 'exp').ea, -0.59999);
});

test('missing G4 never falls back to experiment; an explicit experimental choice retains precision', () => {
  const sample = species('100259', 'ABC', 'Experimental fixture', [calc('hf', 'HF', -1), exp(0.0000123, { eaText: '0.0000123' })]);
  const result = catalog.create(reference, { species: [sample] }).species.find(s => s.id === sample.id);
  assert.equal(catalog.defaultRecord(result), null);
  assert.equal(catalog.defaultRecord(result,'explore'), null);
  const chosen = result.records.find(record=>record.kind==='experimental');
  assert.equal(chosen.id, 'exp');
  assert.equal(chosen.eaText, '0.0000123');
  assert.equal(chosen.uncertainty, null);
  assert.equal(catalog.recordAllowed(result,chosen,'g4'),false);
  assert.equal(catalog.recordAllowed(result,chosen,'explore'),true);
});

test('calculation-only species without G4 require an explicit record choice', () => {
  const sample = species('100267', 'ABC', 'Calculation fixture', [calc('hf', 'HF', -4), calc('cc', 'CCSD(T)', -0.5)]);
  const result = catalog.create(reference, { species: [sample] }).species.find(s => s.id === sample.id);
  assert.equal(result.defaultRecordId, null);
  assert.equal(catalog.defaultRecord(result), null);
});

test('isomers are identified by CAS and never merged by chemical formula', () => {
  const entries = [species('64175', 'C2H6O', 'Ethanol', [exp(-1)]), species('115106', 'C2H6O', 'Dimethyl ether', [exp(-2)])];
  const result = catalog.create(reference, { species: entries });
  assert.equal(result.species.filter(s => s.formulaAscii === 'C2H6O').length, 2);
  assert.equal(result.species.find(s => s.casDigits === '64175').records[0].ea, -1);
  assert.equal(result.species.find(s => s.casDigits === '115106').records[0].ea, -2);
});

test('Unicode formula, ASCII formula, CAS with or without hyphens, and combined name terms search consistently', () => {
  const h2s = catalog.create(reference).species.find(s => s.id === 'h2s');
  for (const query of ['H₂S', 'H2S', '7783-06-4', '7783064', 'Hydrogen sulfide', 'H2S sulfide']) {
    assert.equal(catalog.matches(h2s.searchText, query), true, query);
  }
  assert.equal(catalog.matches(h2s.searchText, 'hydrogen chloride'), false);
});

test('atomic records and source outliers remain distinguishable and unchanged', () => {
  const row = calc('bad', 'B97D3', -2959.228, { screeningEligible: false, qualityFlags: ['extreme-source-value'] });
  const result = catalog.create(reference, { species: [species('7704349', 'S', 'Sulfur atom', [row], { kind: 'atom' })] });
  const atom = result.species.find(s => s.kind === 'atom');
  assert.equal(result.counts.atoms, 1);
  assert.equal(atom.records[0].ea, -2959.228);
  assert.equal(atom.records[0].screeningEligible, false);
  assert.deepEqual(atom.records[0].qualityFlags, ['extreme-source-value']);
});

test('creating the catalogue does not modify the archival source objects', () => {
  const snapshot = { metadata: { checked: 'fixture' }, species: [species('124389', 'CO2', 'Carbon dioxide', [exp(-0.59999)])] };
  const before = JSON.stringify({ reference, snapshot });
  catalog.create(reference, snapshot);
  assert.equal(JSON.stringify({ reference, snapshot }), before);
});

test('missing snapshot disables strict G4 but keeps the explicit historical policy usable', () => {
  const result = catalog.create(reference);
  assert.equal(result.available, false);
  assert.equal(result.species.length, 8);
  assert.equal(result.counts.calculated, 0);
  assert.equal(result.species[0].defaultRecordId, null);
  assert.equal(catalog.defaultRecord(result.species[0],'paper').id, 'reference-h2s');
});

test('catalogue exposes a browser global without fetching or a bundler', () => {
  const context = vm.createContext({});
  for (const file of ['data.js', 'catalog.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context);
  const result = context.GGACatalog.create(context.GGA_DATA);
  assert.equal(result.species.find(s => s.id === 'h2s').records[0].ea, -1.162);
});


test('extreme G4 values remain traceable and cannot trigger an experimental fallback', () => {
  const extreme = calc('g4', 'G4', -188469.105, { qualityFlags: ['extreme-source-value'], screeningEligible: false });
  const sample = species('7446119', 'SO3', 'Sulfur trioxide', [extreme, exp(1.9)]);
  const result = catalog.create(reference, { species: [sample] }).species.find(s => s.id === sample.id);
  assert.equal(result.defaultRecordId, null);
  assert.equal(result.records.find(r => r.id === 'g4').ea, -188469.105);
  assert.equal(catalog.defaultRecord({ records: [extreme, calc('hf', 'HF', 0.2)] }), null);
  assert.equal(catalog.defaultRecord({ records: [calc('g4', 'G4', 21), exp(22)] }), null);
});

test('atomic data are excluded from molecular G4 policy and remain explicitly selectable in exploration', () => {
  const row = exp(3.4011895, { screeningEligible: false });
  const atom={kind:'atom',records:[row,calc('g4','G4',3.4)]};
  assert.equal(catalog.defaultRecord(atom), null);
  assert.equal(catalog.recordAllowed(atom,atom.records[1],'g4'),false);
  assert.equal(catalog.recordAllowed(atom,row,'explore'),true);
  assert.equal(catalog.defaultRecord(atom,'explore'),atom.records[1]);
});

test('strict method identity rejects G4MP2, wrong method/basis IDs, and historical labels', () => {
  const strict=calc('g4','G4',1);
  assert.equal(catalog.isG4(strict),true);
  for(const record of [calc('g4mp2','G4MP2',1,{methodId:74}),{...strict,methodId:73},{...strict,basisId:1},{...strict,method:'G4 composite theory'},{...strict,kind:'reference'}]) {
    assert.equal(catalog.isG4(record),false);
    assert.equal(catalog.defaultRecord({kind:'molecule',records:[record]}),null);
  }
});

test('predefined composite protocols are not formatted as a separate basis set', () => {
  assert.equal(catalog.methodLabel(calc('g4','G4',1,{basis:'Predefined by G4 composite method'})),'G4 composite (predefined protocol)');
  assert.equal(catalog.methodLabel(calc('other','G3',1,{basis:'Predefined by G3 composite method'})),'G3');
  assert.equal(catalog.methodLabel(calc('cc','CCSD(T)',1)),'CCSD(T) / aug-cc-pVTZ');
});

test('methane policy choice changes the descriptor input and never relabels the paper exception as G4', () => {
  const methane=species('74828','CH4','Methane',[calc('g4','G4',-0.603)]);
  const result=catalog.create(reference,{species:[methane]}).species.find(s=>s.id==='ch4');
  assert.equal(catalog.defaultRecord(result).ea,-0.603);
  assert.equal(catalog.defaultRecord(result,'paper').ea,-5.75);
  assert.equal(catalog.isG4(catalog.defaultRecord(result,'paper')),false);
  assert.equal(catalog.recordAllowed(result,catalog.defaultRecord(result,'paper'),'g4'),false);
});

test('authoritative G4 update replaces current molecular values, removes missing stale values, and preserves the archive objects', () => {
  const old={metadata:{retrievedOn:'2026-11-28'},species:[
    species('7783064','H2S','Hydrogen sulfide',[calc('old','G4',-1.0),calc('hf','HF',-2)]),
    species('74828','CH4','Methane',[calc('old-methane','G4',-0.5)]),
    species('7704349','S','Sulfur atom',[calc('atom-g4','G4',2)],{kind:'atom'})
  ]};
  const fresh={metadata:{retrievedOn:'2026-11-29'},coverage:{checked:3},species:[species('7783064','H2S','Hydrogen sulfide',[calc('fresh','G4',-1.162)])]};
  const before=JSON.stringify({old,fresh});
  const result=catalog.create(reference,old,fresh);
  const h2s=result.species.find(s=>s.id==='h2s');
  assert.equal(catalog.defaultRecord(h2s).id,'fresh');
  assert.equal(h2s.records.some(r=>r.id==='old'),false);
  assert.equal(h2s.records.some(r=>r.id==='hf'),true);
  assert.equal(catalog.defaultRecord(result.species.find(s=>s.id==='ch4')),null);
  assert.equal(result.species.find(s=>s.kind==='atom').records[0].id,'atom-g4');
  assert.equal(result.g4Metadata.retrievedOn,'2026-11-29');
  assert.equal(JSON.stringify({old,fresh}),before);
});

test('multiple compatible G4 records require an explicit source choice', () => {
  const molecule=species('74828','CH4','Methane',[calc('first','G4',-0.6),calc('second','G4',-0.5)]);
  assert.equal(catalog.defaultRecord(molecule),null);
});
