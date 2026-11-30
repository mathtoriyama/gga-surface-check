'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const packageManifest = require('../data/cccbdb-package.json');
const sha256 = data => crypto.createHash('sha256').update(data).digest('hex');
function verifiedFile(entry) {
  const bytes = fs.readFileSync(path.join(root, 'data', entry.path));
  assert.equal(bytes.length, entry.bytes, entry.path);
  assert.equal(sha256(bytes), entry.sha256, entry.path);
  return bytes;
}
function unpack(entry) {
  const encoded = Buffer.concat(entry.parts.map(part => {
    assert.ok(part.bytes <= 300000, part.path);
    return verifiedFile(part);
  }));
  assert.equal(encoded.length, entry.encodedBytes);
  assert.equal(sha256(encoded), entry.encodedSha256);
  const bytes = entry.encoding === 'gzip' ? zlib.gunzipSync(encoded) : encoded;
  assert.equal(bytes.length, entry.bytes);
  assert.equal(sha256(bytes), entry.sha256);
  return bytes;
}
// A fresh checkout intentionally contains parts, not the expanded local files.
const raw = unpack(packageManifest.files.find(file => file.path === 'cccbdb-ea.json'));
const snapshot = JSON.parse(raw);
const browser = require('../data/cccbdb-ea.js');
const manifest = require('../data/cccbdb-manifest.json');
const catalog = require('../catalog.js').create(require('../data.js'), snapshot);

test('browser bundle is a lossless representation of the audited source snapshot', () => {
  assert.deepEqual(browser, snapshot);
  assert.equal(crypto.createHash('sha256').update(raw).digest('hex'), manifest.datasetSha256);
  assert.deepEqual(manifest.metadata, snapshot.metadata);
});

test('all packaged files restore exactly and stay within publishing size limits', () => {
  verifiedFile(packageManifest.auditManifest);
  assert.equal(packageManifest.datasetSha256, manifest.datasetSha256);
  for (const entry of packageManifest.files) {
    const restored = entry.path === 'cccbdb-ea.json' ? raw : unpack(entry);
    const local = path.join(root, 'data', entry.path);
    if (fs.existsSync(local)) assert.deepEqual(fs.readFileSync(local), restored, entry.path);
  }
  for (const entry of [packageManifest.browser.loader, packageManifest.browser.scriptSnippet,
    ...packageManifest.browser.parts]) {
    assert.ok(verifiedFile(entry).length <= 400000, entry.path);
  }
  assert.ok(packageManifest.auditManifest.bytes <= 450000);
});

test('ordered classic scripts decode the same data without CommonJS, fetch, or eval', () => {
  const context = vm.createContext({});
  const scripts = [...packageManifest.browser.parts, packageManifest.browser.loader];
  for (const entry of scripts) vm.runInContext(verifiedFile(entry).toString('utf8'), context, { filename: entry.path });
  // structuredClone crosses realms without JSON.stringify normalizing -0 to 0.
  assert.deepEqual(structuredClone(context.GGA_CCCBDB), snapshot);
  assert.equal(context.GGA_CCCBDB_PARTS, undefined);
  const markup = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const loaded = [...markup.matchAll(/<script src="\.\/data\/(cccbdb-ea[^" ]+)" defer><\/script>/g)].map(match => match[1]);
  assert.deepEqual(loaded, scripts.map(entry => entry.path));
  assert.ok(markup.indexOf('cccbdb-ea.js') < markup.indexOf('./catalog.js'));
  assert.ok(markup.indexOf('cccbdb-ea.js') < markup.indexOf('cccbdb-g4.js'));
  assert.ok(markup.indexOf('cccbdb-g4.js') < markup.indexOf('./catalog.js'));
});

test('published coverage counts agree with every included record and species', () => {
  const counts = snapshot.metadata.counts;
  const all = snapshot.species.flatMap(s => s.records);
  assert.equal(counts.species, snapshot.species.length);
  assert.equal(counts.records, all.length);
  assert.equal(counts.molecules, snapshot.species.filter(s => s.kind === 'molecule').length);
  assert.equal(counts.atoms, snapshot.species.filter(s => s.kind === 'atom').length);
  assert.equal(counts.calculatedRecords, all.filter(r => r.kind === 'calculated').length);
  assert.equal(counts.experimentalRecords, all.filter(r => r.kind === 'experimental').length);
  assert.equal(counts.extremeSourceRecords, all.filter(r => r.qualityFlags?.includes('extreme-source-value')).length);
  assert.equal(catalog.counts.calculated, counts.calculatedRecords);
  assert.equal(catalog.counts.experimental, counts.experimentalRecords);
});

test('every source value keeps its numeric text, correct species URL, and distinct identity', () => {
  const identities = new Set();
  for (const species of snapshot.species) {
    assert.ok(species.records.length > 0);
    for (const record of species.records) {
      const identity = species.id + '/' + record.id;
      assert.ok(!identities.has(identity), identity);
      identities.add(identity);
      assert.ok(Number.isFinite(record.ea), identity);
      assert.equal(Number(record.eaText), record.ea);
      const url = new URL(record.sourceUrl);
      assert.equal(url.hostname, 'cccbdb.nist.gov');
      assert.equal(url.searchParams.get('casno'), species.casDigits, identity);
      assert.ok(record.uncertainty === null || Number.isFinite(record.uncertainty) && record.uncertainty >= 0);
      if (record.kind === 'calculated') {
        assert.equal(record.uncertainty, null);
        assert.ok(record.method && record.basis);
        assert.equal(record.qualityFlags.includes('extreme-source-value'), Math.abs(record.ea) > 20);
      }
    }
  }
});

test('source anomalies cannot silently become screening defaults', () => {
  for (const species of catalog.species) {
    if (!species.defaultRecordId) continue;
    const selected = species.records.find(r => r.id === species.defaultRecordId);
    assert.ok(Math.abs(selected.ea) <= 20, species.id);
    assert.ok(!selected.qualityFlags?.includes('extreme-source-value'), species.id);
  }
  const h2s = catalog.species.find(s => s.id === 'h2s');
  assert.equal(h2s.records.find(r => r.id === h2s.defaultRecordId).ea, -1.162);
});

test('authoritative G4 dataset and UI catalogue agree record for record', () => {
  const g4 = require('../data/cccbdb-g4.js');
  const api = require('../catalog.js');
  const current = api.create(require('../data.js'), snapshot, g4);
  assert.equal(current.counts.g4Molecules, g4.metadata.counts.molecules);
  assert.equal(current.counts.usableG4Molecules, g4.metadata.counts.screeningEligibleMolecules);
  for (const species of g4.species) {
    const displayed = current.species.find(s => s.casDigits === species.casDigits);
    const source = species.records[0];
    const selected = api.defaultRecord(displayed);
    if (source.qualityFlags.includes('extreme-source-value')) {
      assert.equal(selected, null, species.cas);
      continue;
    }
    assert.equal(api.isG4(selected), true, species.cas);
    for (const key of ['ea','eaText','methodId','basisId','sourceUrl','zpe','retrievedOn']) assert.equal(selected[key], source[key], species.cas + ' ' + key);
  }
  for (const id of ['n2','h2o','hcl']) {
    const species = current.species.find(s => s.id === id);
    assert.equal(api.defaultRecord(species), null, id);
    assert.equal(api.defaultRecord(species, 'paper').kind, 'reference', id);
  }
});
