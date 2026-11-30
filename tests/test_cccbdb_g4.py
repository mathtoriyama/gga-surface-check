"""Scientific and publication-integrity gates for the strict G4 importer.

All tests are offline. Synthetic pages model source failures; the bundled
snapshot test independently reads numeric G4 cells from the archived HTML.
"""
import contextlib
import hashlib
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from lxml import html

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import import_cccbdb_g4 as G4


def species(cas='7783064', formula='H2S', name='Hydrogen sulfide', kind='molecule'):
    return {
        'id': 'cccbdb-' + cas, 'casDigits': cas,
        'cas': cas[:-3] + '-' + cas[-3:-1] + '-' + cas[-1],
        'formula': formula, 'name': name, 'kind': kind,
        'sourceUrl': G4.BASE + 'elecaff2x.asp?casno=' + cas,
    }


def page(*, value='-1.162', method='G4', method_id=74, basis_id=0,
         family='composite', sp=None, linked=True, with_zpe=True,
         experimental=None):
    sp = sp or species()
    shown = (f'<a href="elecaff3x.asp?method={method_id}&amp;basis={basis_id}">'
             f'{value}</a>') if linked else value
    zpe = ('These calculated electron affinity energies have the vibrational '
           'zero-point energy included, but the zpe has NOT been scaled.') if with_zpe else ''
    experiment = f'Experimental Electron Affinity is {experimental} eV' if experimental is not None else ''
    return (f'<html><body>CCCBDB<h1>Calculated Electron Affinity for '
            f'{sp["formula"]} ({sp["name"]})</h1><p>{zpe}</p><p>{experiment}</p>'
            f'Electron Affinities in eV<table id="table1">'
            f'<caption>Methods with predefined basis sets</caption>'
            f'<tr><th>{family}</th><th>{method}</th><td>{shown}</td></tr>'
            f'</table></body></html>').encode('utf-8')


def index_page(items):
    rows = ''.join(f'<tr><td>{s["formula"]}</td><td><a href="elecaff2x.asp?casno='
                   f'{s["casDigits"]}">{s["name"]}</a></td></tr>' for s in items)
    return ('<html><body>CCCBDB<table id="Table1">' + rows +
            '</table></body></html>').encode('utf-8')


def populate_cache(folder, contents, *, retrieved_on='2026-11-28', manifest=True):
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    sources = []
    for name, content in contents.items():
        (folder / name).write_bytes(content)
        sources.append({'cacheFile': name, 'sha256': hashlib.sha256(content).hexdigest(),
                        'bytes': len(content), 'url': G4.BASE + name})
    if manifest:
        (folder / 'source-manifest.json').write_text(json.dumps({
            'metadata': {'retrievedOn': retrieved_on}, 'sources': sources,
        }), encoding='utf-8')


class StrictG4ParserTests(unittest.TestCase):
    def test_exact_g4_preserves_negative_value_source_precision_and_unknown_uncertainty(self):
        record, audit = G4.parse_g4(page(), species())
        self.assertEqual(record['ea'], -1.162)
        self.assertEqual(record['eaText'], '-1.162')
        self.assertEqual(record['method'], 'G4')
        self.assertEqual((record['methodId'], record['basisId']), (74, 0))
        self.assertIsNone(record['uncertainty'])
        self.assertEqual(record['zpe'], 'unscaled ZPE included')
        self.assertEqual(record['provenance'], 'published-overview')
        self.assertTrue(record['screeningEligible'])
        self.assertEqual(audit['numericCalculatedCells'], 1)

    def test_positive_and_zero_are_values_not_missing_sentinels(self):
        for shown, expected in [('0.463', .463), ('0.000', 0), ('\u22121.162', -1.162)]:
            with self.subTest(value=shown):
                record, _ = G4.parse_g4(page(value=shown), species())
                self.assertIsNotNone(record)
                self.assertEqual(record['ea'], expected)
                self.assertEqual(record['eaText'], shown)

    def test_g4mp2_other_composites_and_experiment_are_not_fallbacks(self):
        for method in ['G4MP2', 'G4(MP2)', 'G3', 'G3MP2']:
            with self.subTest(method=method):
                record, _ = G4.parse_g4(page(method=method, method_id=99,
                                             experimental='4.321'), species())
                self.assertIsNone(record)

    def test_method_name_id_basis_and_family_mismatch_fail(self):
        changes = [dict(method='G4MP2'), dict(method_id=99), dict(basis_id=1),
                   dict(family='semi-empirical')]
        for change in changes:
            with self.subTest(change=change), self.assertRaisesRegex(ValueError, 'identity mismatch'):
                G4.parse_g4(page(**change), species())

    def test_blank_link_and_absent_g4_never_become_zero(self):
        record, audit = G4.parse_g4(page(value=''), species())
        self.assertIsNone(record)
        self.assertEqual(audit['numericCalculatedCells'], 0)
        self.assertEqual(audit['blankLinkedCells'], 1)
        record, audit = G4.parse_g4(page(method='G3', method_id=98), species())
        self.assertIsNone(record)
        self.assertEqual(audit['numericCalculatedCells'], 1)
        self.assertEqual(audit['blankLinkedCells'], 0)

    def test_visible_unlinked_g4_number_cannot_be_reported_as_absent(self):
        # A changed link layout must not silently erase an actually displayed EA.
        with self.assertRaises(ValueError):
            G4.parse_g4(page(linked=False), species())

    def test_wrong_species_units_or_zpe_convention_fail(self):
        with self.assertRaisesRegex(ValueError, 'Unexpected species'):
            G4.parse_g4(page(sp=species('7782447', 'O2', 'Oxygen diatomic')), species())
        with self.assertRaisesRegex(ValueError, 'Missing eV unit'):
            G4.parse_g4(page().replace(b'Electron Affinities in eV', b'Electron Affinities in hartree'), species())
        with self.assertRaisesRegex(ValueError, 'ZPE convention'):
            G4.parse_g4(page(with_zpe=False), species())

    def test_atoms_rejected_and_duplicate_numeric_entries_fail(self):
        with self.assertRaisesRegex(ValueError, 'Atomic species'):
            G4.parse_g4(page(), species('12385136', 'H', 'Hydrogen atom', 'atom'))
        raw = page()
        start, stop = raw.index(b'<tr>'), raw.index(b'</tr>') + len(b'</tr>')
        duplicate = raw.replace(b'</table>', raw[start:stop] + b'</table>')
        with self.assertRaisesRegex(ValueError, 'Duplicate|Ambiguous'):
            G4.parse_g4(duplicate, species())

    def test_invalid_numeric_value_stops_import(self):
        for value in ['ERROR', 'NaN', 'Infinity', '1.2 or 1.3']:
            with self.subTest(value=value), self.assertRaises(ValueError):
                G4.parse_g4(page(value=value), species())

    def test_extreme_value_retained_verbatim_but_quarantined(self):
        record, _ = G4.parse_g4(page(value='-188469.105'), species())
        self.assertEqual(record['ea'], -188469.105)
        self.assertEqual(record['eaText'], '-188469.105')
        self.assertEqual(record['qualityFlags'], ['extreme-source-value'])
        self.assertFalse(record['screeningEligible'])
        self.assertIsNone(record['uncertainty'])


class SourceIntegrityTests(unittest.TestCase):
    def test_cached_source_hash_and_date_are_preserved(self):
        with tempfile.TemporaryDirectory() as folder:
            populate_cache(folder, {'example.html': page()})
            source = G4.SourceCache(folder, offline=True)
            source.get('example.html', 'example.html', lambda raw: G4.parse_g4(raw, species()))
            self.assertEqual(source.sources['example.html']['retrievedOn'], '2026-11-28')
            (Path(folder) / 'example.html').write_bytes(page(value='-1.163'))
            with self.assertRaisesRegex(ValueError, 'SHA256 mismatch'):
                source.get('example.html', 'example.html', lambda raw: raw)

    def test_undated_cache_fails_without_actual_source_date(self):
        with tempfile.TemporaryDirectory() as folder:
            populate_cache(folder, {'example.html': page()}, manifest=False)
            with self.assertRaisesRegex(ValueError, 'Unknown cached source date'):
                G4.SourceCache(folder, offline=True).get('example.html', 'example.html', lambda raw: raw)
            source = G4.SourceCache(folder, offline=True, source_date='2026-11-27')
            source.get('example.html', 'example.html', lambda raw: raw)
            self.assertEqual(source.sources['example.html']['retrievedOn'], '2026-11-27')

    def test_source_date_cannot_override_known_collection_date(self):
        with tempfile.TemporaryDirectory() as folder:
            populate_cache(folder, {'example.html': page()})
            source = G4.SourceCache(folder, offline=True, source_date='2026-11-29')
            with self.assertRaisesRegex(ValueError, 'not the requested'):
                source.get('example.html', 'example.html', lambda raw: raw)

    def test_invalid_refresh_does_not_overwrite_valid_cached_page(self):
        with tempfile.TemporaryDirectory() as folder:
            populate_cache(folder, {'example.html': page()})
            source = G4.SourceCache(folder, refresh=True)
            source._download = Mock(return_value=page(with_zpe=False))
            with self.assertRaisesRegex(ValueError, 'ZPE convention'):
                source.get('example.html', 'example.html', lambda raw: G4.parse_g4(raw, species()))
            self.assertEqual((Path(folder) / 'example.html').read_bytes(), page())
            self.assertFalse((Path(folder) / 'g4-fetch-manifest.json').exists())

    def test_access_or_rate_limit_response_stops_without_retry(self):
        for status in [401, 403, 429]:
            with self.subTest(status=status), tempfile.TemporaryDirectory() as folder:
                source = G4.SourceCache(folder)
                response = Mock(status_code=status, headers={'Retry-After': '600'})
                source.session = Mock()
                source.session.get.return_value = response
                with self.assertRaisesRegex(RuntimeError, f'HTTP {status}'):
                    source.get('example.html', 'example.html', lambda raw: raw)
                self.assertEqual(source.session.get.call_count, 1)
                self.assertFalse((Path(folder) / 'example.html').exists())

    def test_incomplete_run_keeps_every_published_output_unchanged(self):
        with tempfile.TemporaryDirectory() as folder:
            cache, output = Path(folder) / 'cache', Path(folder) / 'output'
            first, second = species(), species('7782447', 'O2', 'Oxygen diatomic')
            populate_cache(cache, {G4.INDEX_CACHE: index_page([first, second]),
                                  'elecaff2-7783064.html': page()})
            output.mkdir()
            names = ['cccbdb-g4.json', 'cccbdb-g4.js', 'cccbdb-g4.csv', 'cccbdb-g4-audit.json']
            for name in names:
                (output / name).write_bytes(b'previous verified result')
            with contextlib.redirect_stderr(io.StringIO()), contextlib.redirect_stdout(io.StringIO()):
                code = G4.main(['--offline', '--cache', str(cache), '--output', str(output)])
            self.assertEqual(code, 1)
            self.assertEqual({p.name: p.read_bytes() for p in output.iterdir()},
                             {name: b'previous verified result' for name in names})

    def test_all_missing_g4_cannot_replace_a_working_dataset(self):
        with tempfile.TemporaryDirectory() as folder:
            populate_cache(folder, {G4.INDEX_CACHE: index_page([species()]),
                                   'elecaff2-7783064.html': page(method='G3', method_id=99)})
            with self.assertRaisesRegex(ValueError, 'No G4 molecular records'):
                G4.build_dataset(G4.SourceCache(folder, offline=True))

    def test_complete_offline_build_is_deterministic_and_its_files_are_hashed(self):
        with tempfile.TemporaryDirectory() as folder:
            cache = Path(folder) / 'cache'
            missing = species('7727379', 'N2', 'Nitrogen diatomic')
            atom = species('12385136', 'H', 'Hydrogen atom', 'atom')
            populate_cache(cache, {G4.INDEX_CACHE: index_page([species(), missing, atom]),
                                  'elecaff2-7783064.html': page(),
                                  'elecaff2-7727379.html': page(sp=missing, method='G3MP2', method_id=99)})
            directories = [Path(folder) / 'first', Path(folder) / 'second']
            for directory in directories:
                source = G4.SourceCache(cache, offline=True)
                data, audits = G4.build_dataset(source)
                G4.write_outputs(data, audits, source.sources, directory)
                self.assertEqual(data['coverage']['indexMolecules'], 2)
                self.assertEqual(data['coverage']['g4Molecules'], 1)
                self.assertEqual(data['coverage']['indexAtomsExcluded'], 1)
                self.assertEqual(len(data['coverage']['missingG4Molecules']), 1)
                self.assertEqual(data['metadata']['retrievedOn'], '2026-11-28')
                self.assertTrue(data['coverage']['complete'])
            first = {p.name: p.read_bytes() for p in directories[0].iterdir()}
            second = {p.name: p.read_bytes() for p in directories[1].iterdir()}
            self.assertEqual(first, second)
            audit = json.loads(first['cccbdb-g4-audit.json'])
            for entry in audit['files']:
                self.assertEqual(entry['sha256'], hashlib.sha256(first[entry['path']]).hexdigest())


class BundledG4SnapshotTests(unittest.TestCase):
    @unittest.skipUnless((ROOT / '.cache/cccbdb/elecaff1x.asp.html').exists(),
                         'Restore the optional source cache to verify archived HTML')
    def test_snapshot_matches_all_independently_read_g4_cells_in_audited_pages(self):
        data = json.loads((ROOT / 'data/cccbdb-g4.json').read_text(encoding='utf-8'))
        audit = json.loads((ROOT / 'data/cccbdb-g4-audit.json').read_text(encoding='utf-8'))
        sources = {row['cacheFile']: row for row in audit['sources']}
        cache = ROOT / '.cache/cccbdb'
        actual = {s['casDigits']: s['records'][0]['eaText'] for s in data['species']}
        independently_read = {}
        for row in audit['speciesAudit']:
            name = 'elecaff2-' + row['casDigits'] + '.html'
            raw = (cache / name).read_bytes()
            self.assertEqual(hashlib.sha256(raw).hexdigest(), sources[name]['sha256'])
            doc = html.fromstring(raw, parser=html.HTMLParser(encoding='utf-8'))
            for tr in doc.xpath('//tr'):
                headers = [''.join(th.itertext()).strip() for th in tr.xpath('./th')]
                if 'G4' not in headers:
                    continue
                cells = tr.xpath('./td')
                if not cells:
                    continue
                shown = ''.join(cells[0].itertext()).strip()
                if shown:
                    self.assertNotIn(row['casDigits'], independently_read)
                    independently_read[row['casDigits']] = shown
        self.assertEqual(actual, independently_read)
        self.assertEqual(data['coverage']['molecularPagesParsed'], len(audit['speciesAudit']))
        self.assertEqual(len(actual) + len(data['coverage']['missingG4Molecules']), len(audit['speciesAudit']))
        self.assertTrue(all(r['uncertainty'] is None for s in data['species'] for r in s['records']))
        self.assertTrue(all(s['kind'] == 'molecule' for s in data['species']))
        self.assertEqual(data['coverage']['indexMolecules'] + data['coverage']['indexAtomsExcluded'],
                         data['coverage']['indexSpecies'])


if __name__ == '__main__':
    unittest.main()
