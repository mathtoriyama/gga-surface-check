"""Meaningful regression tests for source-data extraction and completeness gates."""
import importlib.util
import json
import shutil
import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location('import_cccbdb', ROOT / 'scripts/import_cccbdb.py')
IMPORTER = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(IMPORTER)


def species(cas, formula, name, kind):
    return {'id': 'cccbdb-' + cas, 'casDigits': cas, 'cas': IMPORTER.cas_label(cas),
            'formula': formula, 'name': name, 'kind': kind,
            'sourceUrl': IMPORTER.BASE + 'elecaff2x.asp?casno=' + cas}


class SourceParserTests(unittest.TestCase):
    def load(self, cas):
        return (ROOT / 'tests/fixtures' / ('cccbdb-' + cas + '.html')).read_bytes()

    def test_rowspans_method_basis_alignment_and_linked_blanks(self):
        records, audit = IMPORTER.parse_calculated(self.load('12385136'), species('12385136', 'H', 'Hydrogen atom', 'atom'))
        self.assertEqual(audit['numericCalculatedCells'], 581)
        self.assertEqual(audit['blankLinkedCells'], 3)
        by_id = {r['id']: r for r in records}
        self.assertNotIn('calc-17-0', by_id)  # Blank AM1 link is not EA=0.
        self.assertEqual(by_id['calc-74-0']['method'], 'G4')
        self.assertEqual(by_id['calc-74-0']['ea'], .368)
        self.assertEqual(by_id['calc-74-0']['basis'], 'Predefined by method')
        self.assertEqual(by_id['exp-overview']['uncertainty'], .00002)
        self.assertEqual(by_id['exp-overview']['eaText'], '0.75419')
        self.assertEqual(len(records), len(by_id))

    def test_extreme_source_value_is_retained_and_flagged(self):
        records, _ = IMPORTER.parse_calculated(self.load('7440597'), species('7440597', 'He', 'Helium atom', 'atom'))
        rec = next(r for r in records if r['id'] == 'calc-1-1')
        self.assertEqual(rec['ea'], -37.003)
        self.assertIn('extreme-source-value', rec['qualityFlags'])
        self.assertFalse(rec['screeningEligible'])
        self.assertIsNone(rec['uncertainty'])

    def test_molecular_formula_subscripts_and_negative_values(self):
        records, audit = IMPORTER.parse_calculated(self.load('7783064'), species('7783064', 'H2S', 'Hydrogen sulfide', 'molecule'))
        self.assertEqual(audit['numericCalculatedCells'], 7)
        rec = next(r for r in records if r['method'] == 'G4')
        self.assertEqual(rec['ea'], -1.162)
        self.assertTrue(rec['screeningEligible'])
        self.assertEqual(rec['zpe'], 'unscaled ZPE included')
        self.assertEqual(next(r for r in records if r['id'] == 'calc-90-35')['basis'], 'daug-cc-pVTZ')

    def test_wrong_species_session_and_missing_units_fail(self):
        with self.assertRaisesRegex(ValueError, 'Unexpected species'):
            IMPORTER.parse_calculated(self.load('12385136'), species('7440597', 'He', 'Helium atom', 'atom'))
        bad = self.load('12385136').replace(b'Electron Affinities in eV', b'Unknown unit')
        with self.assertRaisesRegex(ValueError, 'Missing eV unit'):
            IMPORTER.parse_calculated(bad, species('12385136', 'H', 'Hydrogen atom', 'atom'))

    def test_unparsed_non_numeric_cell_fails(self):
        bad = self.load('12385136').replace(b'>0.368</a>', b'>error</a>')
        with self.assertRaisesRegex(ValueError, 'Non-numeric EA'):
            IMPORTER.parse_calculated(bad, species('12385136', 'H', 'Hydrogen atom', 'atom'))

    def test_blank_uncertainty_remains_unknown(self):
        raw = self.load('12385136').replace(b'0.75419 &plusmn; 0.00002', b'-0.600')
        records, _ = IMPORTER.parse_calculated(raw, species('12385136', 'H', 'Hydrogen atom', 'atom'))
        self.assertEqual(records[0]['ea'], -.6)
        self.assertIsNone(records[0]['uncertainty'])

    def test_experimental_reference_and_rounded_uncertainty(self):
        sp = species('12385136', 'H', 'Hydrogen atom', 'atom')
        sp['sourceUrl'] = IMPORTER.BASE + 'exp2x.asp?casno=12385136'
        fixture = (ROOT / 'tests/fixtures/cccbdb-exp-12385136.html').read_bytes()
        records, audit = IMPORTER.parse_experimental(fixture, sp)
        self.assertEqual(audit['experimentalRows'], 1)
        self.assertEqual(records[0]['ea'], .754)
        self.assertIsNone(records[0]['uncertainty'])
        self.assertIn('rounded-uncertainty', records[0]['qualityFlags'])
        self.assertEqual(records[0]['referenceDoi'], '10.1021/cr990044u')

    def test_overview_precision_merge_does_not_duplicate_experiment(self):
        sp = species('12385136', 'H', 'Hydrogen atom', 'atom')
        records, _ = IMPORTER.parse_calculated(self.load('12385136'), sp)
        sp['sourceUrl'] = IMPORTER.BASE + 'exp2x.asp?casno=12385136'
        details, _ = IMPORTER.parse_experimental((ROOT / 'tests/fixtures/cccbdb-exp-12385136.html').read_bytes(), sp)
        merged = IMPORTER.merge_experimental([r for r in records if r['kind'] == 'experimental'], details)
        self.assertEqual(len(merged), 1)
        self.assertEqual(merged[0]['ea'], .75419)
        self.assertEqual(merged[0]['uncertainty'], .00002)
        self.assertEqual(merged[0]['tableEaText'], '0.754')
        self.assertEqual(merged[0]['tableUncertaintyText'], '0.000')
        self.assertNotIn('rounded-uncertainty', merged[0]['qualityFlags'])

    def test_uncertainty_merge_preserves_known_values_and_flags_conflicts(self):
        sp = species('12385136', 'H', 'Hydrogen atom', 'atom')
        overviews, _ = IMPORTER.parse_calculated(self.load('12385136'), sp)
        overview = dict(next(r for r in overviews if r['kind'] == 'experimental'))
        sp['sourceUrl'] = IMPORTER.BASE + 'exp2x.asp?casno=12385136'
        details, _ = IMPORTER.parse_experimental((ROOT / 'tests/fixtures/cccbdb-exp-12385136.html').read_bytes(), sp)
        detail = {**details[0], 'uncertainty': .003, 'uncertaintyText': '0.003', 'qualityFlags': []}
        no_overview_range = {**overview, 'uncertainty': None, 'uncertaintyText': None}
        self.assertEqual(IMPORTER.merge_experimental([no_overview_range], [detail])[0]['uncertainty'], .003)
        rounded_overview_range = {**overview, 'uncertainty': 0, 'uncertaintyText': '0.000'}
        self.assertEqual(IMPORTER.merge_experimental([rounded_overview_range], [detail])[0]['uncertainty'], .003)
        conflict = IMPORTER.merge_experimental([overview], [detail])[0]
        self.assertIsNone(conflict['uncertainty'])
        self.assertIn('uncertainty-display-discrepancy', conflict['qualityFlags'])
        self.assertEqual(conflict['tableUncertaintyText'], '0.003')
        self.assertEqual(conflict['overviewUncertaintyText'], '0.00002')

    @unittest.skipUnless(shutil.which('node'), 'Node required for exact browser codec verification')
    def test_browser_codec_is_lossless(self):
        records, _ = IMPORTER.parse_calculated(self.load('12385136'), species('12385136', 'H', 'Hydrogen atom', 'atom'))
        payload = {'metadata': {'units': 'eV'}, 'species': [{'id': 'hydrogen', 'records': records}]}
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / 'data.cjs'
            path.write_text(IMPORTER.browser_payload(payload) + '\nprocess.stdout.write(JSON.stringify(module.exports));\n', encoding='utf-8')
            actual = json.loads(subprocess.check_output(['node', str(path)], text=True))
        self.assertEqual(actual, payload)

    def test_rate_limit_stops_subsequent_requests(self):
        with tempfile.TemporaryDirectory() as folder:
            fetcher = IMPORTER.Fetcher(folder, interval=1)
            session = Mock()
            response = Mock(status_code=429, content=b'Error 1015', headers={'Retry-After': '600'})
            session.request.return_value = response
            fetcher.local.session = session
            with self.assertRaises(IMPORTER.SourceRateLimit):
                fetcher.request('GET', IMPORTER.BASE + 'elecaff1x.asp')
            with self.assertRaises(IMPORTER.SourceRateLimit):
                fetcher.request('GET', IMPORTER.BASE + 'exp1x.asp')
            self.assertEqual(session.request.call_count, 1)


if __name__ == '__main__':
    unittest.main()
