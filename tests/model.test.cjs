'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const model = require('../model.js');
const data = require('../data.js');

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-10, `${actual} should equal ${expected}`);
const base = { workFunction: 5.07, affinity: -1.162 };

test('negative molecular affinity is subtracted with its sign: H2S/Fe110', () => {
  const result = model.evaluate(base);
  assert.equal(result.valid, true);
  close(result.delta, 6.232);
  close(result.margin, -0.768);
  assert.equal(result.classification, 'concern');
});

test('known paper pairs have the expected numerical values and screening direction', () => {
  const h2Cu = model.evaluate({ workFunction: 4.9, affinity: -3.155 });
  close(h2Cu.delta, 8.055);
  assert.equal(h2Cu.classification, 'favorable');
  const o2Al = model.evaluate({ workFunction: 4.32, affinity: 0.463 });
  close(o2Al.delta, 3.857);
  assert.equal(o2Al.classification, 'concern');
});

test('zero affinity is valid, while blank, null and absent required values are invalid', () => {
  assert.equal(model.evaluate({ workFunction: 5, affinity: 0 }).delta, 5);
  assert.equal(model.evaluate({ workFunction: '5', affinity: '0' }).delta, 5);
  for (const affinity of ['', '  ', null, undefined]) {
    const result = model.evaluate({ workFunction: 5, affinity });
    assert.equal(result.valid, false);
    assert.equal(result.delta, null);
    assert.equal(result.classification, null);
  }
  assert.equal(model.evaluate({ affinity: 0 }).valid, false);
});

test('work function must be strictly positive', () => {
  for (const workFunction of [0, '0', -0.1]) {
    assert.equal(model.evaluate({ workFunction, affinity: 0 }).valid, false);
  }
  assert.equal(model.evaluate({ workFunction: 0.01, affinity: 0 }).valid, true);
});

test('decimal and scientific-notation strings are accepted without accepting other JS coercions', () => {
  close(model.evaluate({ workFunction: ' 5.07 ', affinity: '-1.162e0' }).delta, 6.232);
  for (const affinity of [false, true, [], {}, '0x10', '1.2junk', '1,2']) {
    assert.equal(model.evaluate({ workFunction: 5, affinity }).valid, false);
  }
});

test('nonfinite inputs cannot produce a result', () => {
  for (const value of [NaN, Infinity, -Infinity, 'NaN', 'Infinity', '1e999']) {
    for (const field of ['workFunction', 'affinity', 'threshold', 'borderlineWidth', 'workFunctionUncertainty', 'affinityUncertainty']) {
      assert.equal(model.evaluate({ ...base, [field]: value }).valid, false, `${field}: ${value}`);
    }
  }
});

test('application range limits are enforced, with inclusive upper and lower endpoints as documented', () => {
  for (const invalid of [
    { workFunction: 20.01 }, { affinity: -20.01 }, { affinity: 20.01 },
    { threshold: 0.99 }, { threshold: 15.01 },
    { borderlineWidth: -0.01 }, { borderlineWidth: 2.01 },
    { workFunctionUncertainty: -0.01 }, { affinityUncertainty: 10.01 }
  ]) assert.equal(model.evaluate({ ...base, ...invalid }).valid, false);
  for (const valid of [
    { workFunction: 20 }, { affinity: -20 }, { affinity: 20 },
    { threshold: 1 }, { threshold: 15 }, { borderlineWidth: 0 },
    { borderlineWidth: 2 }, { workFunctionUncertainty: 10 }, { affinityUncertainty: 0 }
  ]) assert.equal(model.evaluate({ ...base, ...valid }).valid, true);
});

test('omitted threshold and half-width use documented defaults; explicit blanks do not', () => {
  const result = model.evaluate(base);
  assert.equal(result.threshold, 7);
  assert.equal(result.borderlineWidth, 0.25);
  assert.equal(model.evaluate({ ...base, threshold: '' }).valid, false);
  assert.equal(model.evaluate({ ...base, borderlineWidth: '' }).valid, false);
});

test('at the exact threshold, zero-width classification remains borderline', () => {
  assert.equal(model.evaluate({ workFunction: 5, affinity: -2, borderlineWidth: 0 }).classification, 'borderline');
  assert.equal(model.evaluate({ workFunction: 5, affinity: -1.999, borderlineWidth: 0 }).classification, 'concern');
  assert.equal(model.evaluate({ workFunction: 5, affinity: -2.001, borderlineWidth: 0 }).classification, 'favorable');
});

test('custom thresholds do not attribute their classifications to the paper', () => {
  const below = model.evaluate({ ...base, threshold: 9 });
  assert.equal(below.classification, 'concern');
  assert.match(below.explanation, /exploratory/);
  assert.doesNotMatch(below.explanation, /regime associated with/);
  const above = model.evaluate({ ...base, threshold: 5 });
  assert.equal(above.classification, 'favorable');
  assert.match(above.explanation, /exploratory/);
  assert.doesNotMatch(above.explanation, /where the paper found/);
});

test('both endpoints of the selected band are included', () => {
  assert.equal(model.evaluate({ workFunction: 5, affinity: -1.75 }).classification, 'borderline');
  assert.equal(model.evaluate({ workFunction: 5, affinity: -2.25 }).classification, 'borderline');
  assert.equal(model.evaluate({ workFunction: 5, affinity: -1.749 }).classification, 'concern');
  assert.equal(model.evaluate({ workFunction: 5, affinity: -2.251 }).classification, 'favorable');
});

test('unknown uncertainties stay unknown and do not become a zero-width reported interval', () => {
  for (const missing of [null, undefined, '', '  ']) {
    const result = model.evaluate({ ...base, workFunctionUncertainty: missing, affinityUncertainty: missing });
    assert.equal(result.uncertaintyKnown, false);
    assert.equal(result.uncertaintyComplete, false);
    assert.equal(result.lower, null);
    assert.equal(result.upper, null);
  }
});

test('an explicitly entered zero uncertainty is distinct from an unknown value', () => {
  const one = model.evaluate({ ...base, workFunctionUncertainty: 0 });
  assert.equal(one.uncertaintyKnown, true);
  assert.equal(one.uncertaintyComplete, false);
  close(one.lower, 6.232);
  close(one.upper, 6.232);
  const both = model.evaluate({ ...base, workFunctionUncertainty: '0', affinityUncertainty: 0 });
  assert.equal(both.uncertaintyComplete, true);
});

test('Fe110-only uncertainty is a partial sensitivity range', () => {
  const result = model.evaluate({ ...base, workFunctionUncertainty: 0.04 });
  close(result.lower, 6.192);
  close(result.upper, 6.272);
  assert.equal(result.uncertaintyKnown, true);
  assert.equal(result.uncertaintyComplete, false);
  assert.match(result.explanation, /other input uncertainty is unknown/);
});

test('two supplied half-widths add conservatively rather than combining in quadrature', () => {
  const result = model.evaluate({ ...base, workFunctionUncertainty: 0.04, affinityUncertainty: 0.1 });
  close(result.lower, 6.092);
  close(result.upper, 6.372);
  assert.equal(result.uncertaintyComplete, true);
});

test('a known interval overlapping the band changes a distant central classification to borderline', () => {
  const below = model.evaluate({ workFunction: 5, affinity: -1.5, workFunctionUncertainty: 0.25 });
  assert.equal(below.classification, 'borderline');
  const above = model.evaluate({ workFunction: 5, affinity: -2.5, affinityUncertainty: 0.25 });
  assert.equal(above.classification, 'borderline');
  const distant = model.evaluate({ workFunction: 5, affinity: -1.5, workFunctionUncertainty: 0.249 });
  assert.equal(distant.classification, 'concern');
});

test('nonclean surfaces retain arithmetic but suppress the clean-metal interpretation', () => {
  for (const surfaceCondition of ['covered', 'unknown', 'oxidized', '', null]) {
    const result = model.evaluate({ ...base, surfaceCondition, workFunctionUncertainty: 0.04 });
    assert.equal(result.valid, true);
    close(result.delta, 6.232);
    close(result.lower, 6.192);
    assert.equal(result.classification, 'out-of-scope');
  }
});

test('atomic affinities retain subtraction and uncertainty but suppress molecular screening', () => {
  const result = model.evaluate({ workFunction: 5.07, affinity: 3.4011895, affinityUncertainty: 0.0000025, molecularKind: 'atom' });
  assert.equal(result.valid, true);
  close(result.delta, 1.6688105);
  close(result.lower, 1.668808);
  assert.equal(result.classification, 'out-of-scope');
  assert.match(result.explanation, /atomic electron affinities/);
  assert.equal(model.evaluate({ ...base, molecularKind: 'molecule' }).classification, 'concern');
  assert.equal(model.evaluate({ ...base, affinity: '', molecularKind: 'atom' }).valid, false);
});

test('invalid input is rejected before evaluating surface scope', () => {
  const result = model.evaluate({ workFunction: '', affinity: 0, surfaceCondition: 'covered' });
  assert.equal(result.valid, false);
  assert.equal(result.classification, null);
  assert.ok(result.errors.length > 0);
  assert.equal(model.evaluate(null).valid, false);
  assert.equal(model.evaluate([]).valid, false);
});

test('curated records have unique identities, valid sources, units, and honest uncertainty values', () => {
  const sourceIds = new Set(data.sources.map((source) => source.id));
  assert.equal(sourceIds.size, data.sources.length);
  assert.equal(data.molecules.length, 8);
  assert.equal(data.surfaces.length, 47);
  assert.equal(new Set(data.molecules.map((record) => record.id)).size, data.molecules.length);
  assert.equal(new Set(data.surfaces.map((record) => record.id)).size, data.surfaces.length);
  for (const record of [...data.molecules, ...data.surfaces]) {
    assert.ok(sourceIds.has(record.sourceId));
    assert.match(record.sourceUrl, /^https:\/\//);
    assert.ok(record.uncertainty === null || (Number.isFinite(record.uncertainty) && record.uncertainty >= 0));
    assert.ok(record.note.length > 0);
  }
  assert.ok(data.molecules.every((record) => record.uncertainty === null));
  assert.equal(data.surfaces.find((record) => record.id === 'ru-0001').uncertainty, null);
  assert.equal(data.surfaces.find((record) => record.id === 'pt-211').uncertainty, null);
  assert.ok(data.surfaces.find((record) => record.id === 'pt-100-1x1'));
  assert.ok(data.surfaces.find((record) => record.id === 'pt-100-5x1'));
  const iron = data.surfaces.find((record) => record.id === 'fe-110');
  assert.equal(iron.workFunction, 5.07);
  assert.equal(iron.uncertainty, 0.04);
});

test('the original SI molecular numbers and explicitly exceptional methods are preserved', () => {
  const expected = { ch4: -5.75, h2: -3.155, o2: 0.463, hcl: -0.514, n2: -1.982, nh3: -0.897, h2o: -0.181, h2s: -1.162 };
  for (const [id, value] of Object.entries(expected)) assert.equal(data.molecules.find((record) => record.id === id).ea, value);
  assert.match(data.molecules.find((record) => record.id === 'hcl').method, /B97D3/);
  assert.match(data.molecules.find((record) => record.id === 'h2o').method, /CCSD\(T\)/);
  assert.match(data.molecules.find((record) => record.id === 'ch4').method, /metastable/);
});

test('both modules expose browser globals without requiring a bundler', () => {
  const context = vm.createContext({});
  for (const file of ['data.js', 'model.js']) {
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), context);
  }
  assert.equal(context.GGA_DATA.molecules.length, 8);
  close(context.GGAModel.evaluate(base).delta, 6.232);
});
