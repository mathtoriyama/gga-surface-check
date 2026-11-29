'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const catalog = require('../catalog.js');
const reference = require('../data.js');

const calc = (id, method, ea, extra = {}) => ({ id, kind: 'calculated', method, basis: 'aug-cc-pVTZ', ea, uncertainty: null, sourceUrl: 'https://cccbdb.nist.gov/elecaff2x.asp?casno=1', ...extra });
const exp = (ea, extra = {}) => ({ id: 'exp', kind: 'experimental', method: 'Experiment', basis: 'Not applicable', ea, uncertainty: null, sourceUrl: 'https://cccbdb.nist.gov/', ...extra });
const species = (casDigits, formula, name, records, extra = {}) => ({ id: 'cccbdb-' + casDigits, casDigits, cas: casDigits.slice(0, -3) + '-' + casDigits.slice(-3, -1) + '-' + casDigits.slice(-1), formula, name, kind: 'molecule', records, ...extra });

test('all historical defaults survive conflicting imported affinities without duplicate species', () => {
  const snapshot = { metadata: {}, species: [species('7783064', 'H2S', 'Hydrogen sulfide', [exp(0.1), calc('g4', 'G4', -1.162)])] };
  const result = catalog.create(reference, snapshot);
  assert.equal(result.species.length, 8);
  const h2s = result.species.find(s => s.id === 'h2s');
  assert.equal(h2s.records.length, 3);
  assert.equal(h2s.defaultRecordId, 'reference-h2s');
  assert.equal(catalog.defaultRecord(h2s).ea, -1.162);
  for (const old of reference.molecules) {
    const selected = catalog.defaultRecord(result.species.find(s => s.id === old.id));
    for (const key of ['ea', 'uncertainty', 'method', 'sourceUrl', 'note']) assert.equal(selected[key], old[key]);
  }
});

test('G4 is preferred over experimental and arbitrary calculation order for new molecules', () => {
  const sample = species('124389', 'CO2', 'Carbon dioxide', [calc('hf', 'HF', -1), exp(-0.59999), calc('g4', 'G4', -0.443, { basis: 'Predefined by method' })]);
  const result = catalog.create(reference, { species: [sample] }).species.find(s => s.casDigits === '124389');
  assert.equal(result.defaultRecordId, 'g4');
  assert.equal(result.records.find(r => r.id === 'exp').ea, -0.59999);
});

test('experimental fallback retains stated precision and unknown uncertainty', () => {
  const sample = species('100259', 'ABC', 'Experimental fixture', [calc('hf', 'HF', -1), exp(0.0000123, { eaText: '0.0000123' })]);
  const result = catalog.create(reference, { species: [sample] }).species.find(s => s.id === sample.id);
  const chosen = catalog.defaultRecord(result);
  assert.equal(chosen.id, 'exp');
  assert.equal(chosen.eaText, '0.0000123');
  assert.equal(chosen.uncertainty, null);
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

test('missing optional snapshot keeps the original reference calculator usable', () => {
  const result = catalog.create(reference);
  assert.equal(result.available, false);
  assert.equal(result.species.length, 8);
  assert.equal(result.counts.calculated, 0);
  assert.equal(result.species[0].defaultRecordId, 'reference-h2s');
});

test('catalogue exposes a browser global without fetching or a bundler', () => {
  const context = vm.createContext({});
  for (const file of ['data.js', 'catalog.js']) vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context);
  const result = context.GGACatalog.create(context.GGA_DATA);
  assert.equal(result.species.find(s => s.id === 'h2s').records[0].ea, -1.162);
});


test('extreme G4 values cannot become defaults; valid experimental fallback remains available', () => {
  const extreme = calc('g4', 'G4', -188469.105, { qualityFlags: ['extreme-source-value'], screeningEligible: false });
  const sample = species('7446119', 'SO3', 'Sulfur trioxide', [extreme, exp(1.9)]);
  const result = catalog.create(reference, { species: [sample] }).species.find(s => s.id === sample.id);
  assert.equal(result.defaultRecordId, 'exp');
  assert.equal(result.records.find(r => r.id === 'g4').ea, -188469.105);
  assert.equal(catalog.defaultRecord({ records: [extreme, calc('hf', 'HF', 0.2)] }), null);
  assert.equal(catalog.defaultRecord({ records: [calc('g4', 'G4', 21), exp(22)] }), null);
});

test('ordinary atomic data can be the numeric default despite no molecular screening eligibility', () => {
  const row = exp(3.4011895, { screeningEligible: false });
  assert.equal(catalog.defaultRecord({kind:'atom',records:[row]}), row);
});
