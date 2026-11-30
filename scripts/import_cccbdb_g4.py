#!/usr/bin/env python3
"""Import every published molecular G4 EA in CCCBDB's calculated-EA inventory.

This is a data import, not a quantum-chemistry calculation. It uses the source's
overview convention (unscaled ZPE), never an experimental fallback. Run with
--offline to reproduce the bundled snapshot or --refresh to retrieve a new one.
The companion import_cccbdb.py supplies the already-tested HTML table parser.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import re
import sys
import time
from datetime import date, datetime, timezone
from pathlib import Path
from urllib.parse import urljoin

import requests

from import_cccbdb import BASE, parse_calculated, parse_html, parse_index, table_grid, text

ROOT = Path(__file__).resolve().parents[1]
METHOD_ID = 74
BASIS_ID = 0
INDEX_PATH = 'elecaff1x.asp'
INDEX_CACHE = 'elecaff1x.asp.html'
SCOPE = ('Every displayed numeric molecular G4 electron-affinity entry in the '
         'calculated-EA index and its species overviews, using default CCCBDB '
         'method options and the overview unscaled-ZPE convention.')


def sha256(content):
    return hashlib.sha256(content).hexdigest()


def encoded_json(value, *, pretty=True):
    return (json.dumps(value, ensure_ascii=False, allow_nan=False,
                       indent=2 if pretty else None,
                       separators=None if pretty else (',', ':')) + '\n').encode('utf-8')


def atomic_write(path, content):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(path.suffix + '.tmp')
    temporary.write_bytes(content)
    temporary.replace(path)


def exact_g4(record):
    return (record.get('kind') == 'calculated' and record.get('method') == 'G4'
            and record.get('methodFamily') == 'composite'
            and record.get('methodId') == METHOD_ID
            and record.get('basisId') == BASIS_ID)


def parse_g4(content, species):
    """Return the verified G4 row, or None for a successfully checked absence."""
    if species['kind'] != 'molecule':
        raise ValueError('Atomic species are outside the molecular G4 import')
    doc = parse_html(content)
    # A numeric G4 cell whose link vanished must not be mistaken for an absent
    # G4 result. Method IDs are part of the contract, so fail on changed markup
    # instead of dropping the value and claiming complete coverage.
    for table in doc.xpath('//table[@id]'):
        for row in table_grid(table):
            if len(row) >= 3 and text(row[1]) == 'G4':
                for cell in row[2:]:
                    if cell is not None and text(cell) and not cell.xpath('./a[contains(@href,"elecaff3x.asp")]'):
                        raise ValueError(f'Unparsed G4 row / missing method link for {species["cas"]}')
    records, audit = parse_calculated(content, species)
    if not re.search(r'has\s+NOT\s+been\s+scaled', text(doc)):
        raise ValueError(f'Unverified overview ZPE convention for {species["cas"]}')
    candidates = [r for r in records if r.get('method') == 'G4'
                  or r.get('methodId') == METHOD_ID]
    if any(not exact_g4(r) for r in candidates):
        raise ValueError(f'G4 method/name/basis identity mismatch for {species["cas"]}')
    if len(candidates) > 1:
        raise ValueError(f'Ambiguous multiple G4 entries for {species["cas"]}')
    if not candidates:
        return None, audit
    record = dict(candidates[0])
    record.update({
        'sourceId': 'nist-cccbdb',
        'provenance': 'published-overview',
        'definition': 'CCCBDB tabulated gas-phase G4 electron affinity, with unscaled ZPE',
        'basis': 'Predefined by G4 composite method',
    })
    return record, audit


class SourceCache:
    """Sequential, rate-limited retrieval with hashes and per-page source dates."""
    def __init__(self, cache, *, offline=False, refresh=False, interval=2.0,
                 source_date=None, timeout=30):
        self.cache = Path(cache)
        self.cache.mkdir(parents=True, exist_ok=True)
        self.offline, self.refresh = offline, refresh
        self.interval, self.timeout = interval, timeout
        self.source_date = source_date
        self.next_request = 0.0
        self.sources = {}
        self.known = {}
        self.log_path = self.cache / 'g4-fetch-manifest.json'
        # The archive's original manifest is authoritative for its cached bytes;
        # successful later G4 downloads override it with their own provenance.
        for filename in ['source-manifest.json', 'g4-fetch-manifest.json']:
            path = self.cache / filename
            if path.exists():
                data = json.loads(path.read_text(encoding='utf-8'))
                inherited_date = data.get('metadata', {}).get('retrievedOn')
                for row in data.get('sources', []):
                    copy = dict(row)
                    if not copy.get('retrievedOn') and inherited_date:
                        copy['retrievedOn'] = inherited_date
                    self.known[copy['cacheFile']] = copy
        self.session = requests.Session()
        self.session.headers.update({
            'User-Agent': 'GGA-Surface-Check G4 data importer (public research data)'
        })

    def _download(self, url):
        for attempt in range(3):
            wait = self.next_request - time.monotonic()
            if wait > 0:
                time.sleep(wait)
            self.next_request = time.monotonic() + self.interval
            try:
                response = self.session.get(url, timeout=(10, self.timeout))
            except (requests.Timeout, requests.ConnectionError):
                if attempt == 2:
                    raise
                time.sleep(2 ** attempt)
                continue
            if response.status_code in (401, 403, 429):
                raise RuntimeError(
                    f'CCCBDB returned HTTP {response.status_code}; retrieval stopped. '
                    'The previous published dataset is unchanged. Keep the cache '
                    'and retry only when the source permits access. '
                    f'Retry-After: {response.headers.get("Retry-After", "not supplied")}.')
            if response.status_code >= 500 and attempt < 2:
                time.sleep(2 ** attempt)
                continue
            response.raise_for_status()
            content = response.content
            if b'Error 1015' in content or b'You are being rate limited' in content:
                raise RuntimeError('CCCBDB rate limit; retrieval stopped without publishing.')
            if b'<html' not in content.lower() or b'CCCBDB' not in content:
                raise ValueError(f'Unexpected non-CCCBDB response from {url}')
            return content
        raise RuntimeError('Retrieval failed')

    def get(self, path, filename, validator):
        url = urljoin(BASE, path)
        file = self.cache / filename
        downloaded = self.refresh or not file.exists()
        known = self.known.get(filename)
        if downloaded:
            if self.offline:
                raise FileNotFoundError(f'Missing cached source: {filename}')
            content = self._download(url)
            retrieved_on = datetime.now(timezone.utc).date().isoformat()
        else:
            content = file.read_bytes()
            if known and sha256(content) != known['sha256']:
                raise ValueError(f'Cached-source SHA256 mismatch: {filename}')
            retrieved_on = (known or {}).get('retrievedOn') or self.source_date
            if not retrieved_on:
                raise ValueError('Unknown cached source date: use --source-date YYYY-MM-DD '
                                 'with the actual collection date, or --refresh.')
            date.fromisoformat(retrieved_on)
            if self.source_date and retrieved_on != self.source_date:
                raise ValueError(f'Cached-source date for {filename} is {retrieved_on}, '
                                 f'not the requested {self.source_date}')
        result = validator(content)  # Validate before replacing any valid cache file.
        row = {'url': url, 'cacheFile': filename, 'bytes': len(content),
               'sha256': sha256(content), 'retrievedOn': retrieved_on}
        self.sources[filename] = row
        if downloaded:
            atomic_write(file, content)
            self.known[filename] = row
            atomic_write(self.log_path, encoded_json({
                'sources': [self.known[key] for key in sorted(self.known)]
            }))
        return result


def identity(species):
    return {key: species[key] for key in
            ['id', 'cas', 'casDigits', 'formula', 'name', 'kind', 'sourceUrl']}


def build_dataset(source, *, progress=False):
    index = source.get(INDEX_PATH, INDEX_CACHE, parse_index)
    molecules = [s for s in index if s['kind'] == 'molecule']
    atoms = [identity(s) for s in index if s['kind'] == 'atom']
    found, missing, audits = [], [], []
    for position, item in enumerate(molecules, 1):
        record, parsed = source.get(
            'elecaff2x.asp?casno=' + item['casDigits'],
            'elecaff2-' + item['casDigits'] + '.html',
            lambda raw, species=item: parse_g4(raw, species))
        entry = identity(item)
        if record is None:
            missing.append({**entry, 'status': 'no-published-g4-overview-ea',
                            'reason': 'No numeric G4 EA in the checked overview. '
                                      'This does not imply no underlying G4 calculation exists.'})
        else:
            record['retrievedOn'] = source.sources['elecaff2-' + item['casDigits'] + '.html']['retrievedOn']
            found.append({**entry, 'records': [record]})
        audits.append({**entry, 'status': 'published-g4' if record else 'no-published-g4-overview-ea',
                       'calculatedCellsAudited': parsed['numericCalculatedCells']})
        if progress and (position % 20 == 0 or position == len(molecules)):
            print(f'Checked {position}/{len(molecules)} molecular overview pages', file=sys.stderr)
    if not found:
        raise ValueError('No G4 molecular records found; refusing to replace a working dataset')
    found.sort(key=lambda s: (s['formula'], s['name'], s['casDigits']))
    missing.sort(key=lambda s: (s['formula'], s['name'], s['casDigits']))
    dates = sorted({row['retrievedOn'] for row in source.sources.values()})
    records = [s['records'][0] for s in found]
    flagged = [{**identity(s), 'ea': s['records'][0]['ea'],
                'eaText': s['records'][0]['eaText'],
                'qualityFlags': s['records'][0]['qualityFlags']}
               for s in found if not s['records'][0]['screeningEligible']]
    coverage = {
        'scope': SCOPE, 'complete': True,
        'indexSpecies': len(index), 'indexMolecules': len(molecules),
        'indexAtomsExcluded': len(atoms), 'molecularPagesParsed': len(molecules),
        'g4Molecules': len(found), 'screeningEligibleMolecules': len(found) - len(flagged),
        'missingG4Molecules': missing, 'flaggedG4Molecules': flagged,
        'excludedAtoms': atoms,
        'unparsedPages': [],
    }
    metadata = {
        'schemaVersion': 1, 'dataset': 'NIST CCCBDB published molecular G4 electron affinities',
        'sourceRelease': 'CCCBDB SRD 101; see the archived source pages for release identification',
        'retrievedOn': dates[-1], 'sourceDateRange': {'earliest': dates[0], 'latest': dates[-1]},
        'complete': True, 'completenessScope': SCOPE, 'units': 'eV',
        'method': 'G4', 'methodId': METHOD_ID, 'basisId': BASIS_ID,
        'basis': 'Predefined by the G4 composite model chemistry; G4 is not a basis set',
        'zpe': 'unscaled ZPE included, as printed in the CCCBDB EA overview',
        'signConvention': 'EA = E(neutral) - E(anion); positive EA favors a bound anion.',
        'sourceUrls': [BASE + INDEX_PATH],
        'counts': {'species': len(found), 'molecules': len(found), 'atoms': 0,
                   'records': len(records), 'calculatedRecords': len(records),
                   'experimentalRecords': 0, 'screeningEligibleMolecules': len(found) - len(flagged),
                   'flaggedRecords': len(flagged), 'negativeRecords': sum(r['ea'] < 0 for r in records)},
        'coverage': coverage,
        'limitations': [
            'Complete means all published G4 values in the checked default calculated-EA overviews; '
            'it does not claim every possible neutral/anion state pair or raw-energy-derived affinity.',
            'Missing published G4 affinities remain missing; no experiments, G4MP2, other methods, '
            'or paper-specific exceptions are substituted.',
            'Negative affinities may describe unbound or metastable anions and can be strongly method dependent.',
            'Values with |EA| > 20 eV are retained verbatim and flagged, but not used for screening. '
            'This software guard does not validate the physical accuracy of values inside the range.',
            'The three-decimal source display is numerical precision, not a calculated uncertainty.',
            'The paper is an empirical screening heuristic for molecule-metal reaction barriers; '
            'new species/surfaces are extrapolations and GGA suitability is not guaranteed.',
            'Detail-page links depend on CCCBDB species session state; start with each species overview.',
        ],
    }
    return {'metadata': metadata, 'species': found, 'coverage': coverage}, audits


def csv_bytes(dataset):
    stream = io.StringIO(newline='')
    fields = ['cas', 'formula', 'name', 'ea_eV', 'method', 'method_id', 'basis_id',
              'zpe', 'screening_eligible', 'quality_flags', 'source_url', 'source_retrieved_on']
    writer = csv.DictWriter(stream, fieldnames=fields, lineterminator='\n')
    writer.writeheader()
    for s in dataset['species']:
        r = s['records'][0]
        writer.writerow(dict(zip(fields, [s['cas'], s['formula'], s['name'], r['eaText'],
                         r['method'], r['methodId'], r['basisId'], r['zpe'],
                         str(r['screeningEligible']).lower(), ';'.join(r['qualityFlags']),
                         r['sourceUrl'], r['retrievedOn']])))
    return stream.getvalue().encode('utf-8')


def write_outputs(dataset, audits, sources, output):
    output = Path(output)
    payload = encoded_json(dataset)
    # A classic script keeps both GitHub Pages and local file:// use buildless.
    js_json = encoded_json(dataset, pretty=False).decode('utf-8').replace('<', '\\u003c')
    js = ('/* Generated by scripts/import_cccbdb_g4.py; source values in eV. */\n'
          '(function(root){"use strict";var data=' + js_json.rstrip() + ';\n'
          'if(typeof module==="object"&&module.exports)module.exports=data;\n'
          'if(root)root.GGA_CCCBDB_G4=data;\n'
          '})(typeof globalThis!=="undefined"?globalThis:this);\n').encode('utf-8')
    files = {'cccbdb-g4.json': payload, 'cccbdb-g4.js': js, 'cccbdb-g4.csv': csv_bytes(dataset)}
    audit = {'metadata': dataset['metadata'], 'coverage': dataset['coverage'],
             'speciesAudit': audits, 'sources': [sources[k] for k in sorted(sources)],
             'files': [{'path': name, 'bytes': len(content), 'sha256': sha256(content)}
                       for name, content in files.items()]}
    files['cccbdb-g4-audit.json'] = encoded_json(audit)
    # No published file is touched until every source page has passed validation.
    for name, content in files.items():
        atomic_write(output / name, content)


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, default=ROOT / '.cache' / 'cccbdb')
    parser.add_argument('--output', type=Path, default=ROOT / 'data')
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--offline', action='store_true', help='Use only cached source HTML; fail if incomplete')
    mode.add_argument('--refresh', action='store_true', help='Re-fetch the index and every molecular page')
    parser.add_argument('--source-date', help='Actual date of an otherwise undated cache, YYYY-MM-DD')
    parser.add_argument('--request-interval', type=float, default=2.0, help='Seconds between requests (minimum 1)')
    parser.add_argument('--timeout', type=float, default=30, help='Read timeout in seconds, maximum 60')
    args = parser.parse_args(argv)
    if args.request_interval < 1 or args.request_interval > 60:
        parser.error('--request-interval must be between 1 and 60 seconds')
    if args.timeout <= 0 or args.timeout > 60:
        parser.error('--timeout must be greater than 0 and no more than 60 seconds')
    if args.source_date:
        try:
            date.fromisoformat(args.source_date)
        except ValueError:
            parser.error('--source-date must be YYYY-MM-DD')
    if args.refresh and args.source_date:
        parser.error('--refresh records actual download dates; do not use --source-date with it')
    try:
        source = SourceCache(args.cache, offline=args.offline, refresh=args.refresh,
                             interval=args.request_interval, source_date=args.source_date,
                             timeout=args.timeout)
        dataset, audits = build_dataset(source, progress=True)
        write_outputs(dataset, audits, source.sources, args.output)
    except (ValueError, OSError, RuntimeError, requests.RequestException) as exc:
        print(f'G4 import stopped: {exc}', file=sys.stderr)
        return 1
    c = dataset['coverage']
    print(f'Published {c["g4Molecules"]} molecular G4 records '
          f'({c["screeningEligibleMolecules"]} within screening bounds); '
          f'{len(c["missingG4Molecules"])} checked molecular overviews have no published G4 EA. '
          f'Checked {c["molecularPagesParsed"]}/{c["indexMolecules"]} molecular pages. '
          f'Source dates: {dataset["metadata"]["sourceDateRange"]}.')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
