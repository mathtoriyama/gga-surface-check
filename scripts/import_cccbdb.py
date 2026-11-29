#!/usr/bin/env python3
"""Build an auditable, static CCCBDB electron-affinity snapshot.

Requires requests and lxml. Cached source pages are UTF-8 HTML, kept outside the
published dataset. Values are imported verbatim; no blank cell becomes zero.
"""
from __future__ import annotations
import argparse
import gzip
import hashlib
import json
import re
import sys
import threading
import time
from collections import Counter
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime
from pathlib import Path
from urllib.parse import parse_qs, urljoin, urlsplit
from zoneinfo import ZoneInfo
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo
import requests
from lxml import html

BASE = 'https://cccbdb.nist.gov/'
NUMERIC = re.compile(r'^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?$')


def text(node):
    return ' '.join(node.text_content().split()) if node is not None else ''


def parse_html(content):
    return html.fromstring(content, parser=html.HTMLParser(encoding='utf-8'))


def parse_numeric(value, context):
    value = value.replace('\u2212', '-')
    if not NUMERIC.fullmatch(value):
        raise ValueError(f'Non-numeric EA in {context}: {value!r}')
    result = float(value)
    if not (-1e10 < result < 1e10):
        raise ValueError(f'Nonfinite/implausible numeric representation in {context}')
    return result


def cas_label(cas):
    return cas[:-3] + '-' + cas[-3:-1] + '-' + cas[-1]


def parse_index(content):
    doc = parse_html(content)
    rows = []
    for anchor in doc.xpath('//table[@id="Table1"]//a[contains(@href,"elecaff2x.asp")]'):
        cells = anchor.getparent().getparent().xpath('./td')
        cas = parse_qs(urlsplit(anchor.get('href')).query)['casno'][0]
        rows.append({'id': 'cccbdb-' + cas, 'casDigits': cas,
                     'cas': cas_label(cas), 'formula': text(cells[0]),
                     'name': text(anchor), 'kind': 'atom' if re.fullmatch(r'[A-Z][a-z]?', text(cells[0])) else 'molecule',
                     'sourceUrl': urljoin(BASE, anchor.get('href'))})
    if not rows or len({r['id'] for r in rows}) != len(rows):
        raise ValueError('Missing or duplicate species in calculated EA index')
    return rows


def parse_neutral_inventory(content):
    """Read the source's complete no-ion selection, preserving its identities."""
    doc = parse_html(content)
    rows = []
    for checkbox in doc.xpath('//input[@name="choice"]'):
        cells = checkbox.getparent().getparent().xpath('./td')
        if len(cells) < 8:
            raise ValueError('Unexpected neutral-inventory table structure')
        cas = checkbox.get('value')
        if text(cells[3]) != '0' or text(cells[7]) != cas:
            raise ValueError('Non-neutral or mismatched identity in neutral inventory')
        formula = text(cells[2])
        rows.append({'id': 'cccbdb-' + cas, 'casDigits': cas, 'cas': cas_label(cas),
                     'formula': formula, 'name': text(cells[6]),
                     'kind': 'atom' if re.fullmatch(r'[A-Z][a-z]?', formula) else 'molecule',
                     'state': text(cells[4]), 'configuration': text(cells[5]),
                     'sourceUrl': BASE + 'exp2x.asp?casno=' + cas})
    if not rows or len({r['id'] for r in rows}) != len(rows):
        raise ValueError('Missing or duplicate species in neutral inventory')
    return rows


def parse_experimental(content, species):
    """Read all EA rows and bibliography, including pages with no EA data."""
    doc = parse_html(content)
    heading = text(next(iter(doc.xpath('//h1')), None))
    if 'Experimental data for' not in heading:
        raise ValueError(f'Missing experimental heading for {species["cas"]}')
    if species['formula'] not in heading or species['name'].casefold() not in heading.casefold():
        raise ValueError(f'Unexpected experimental species for {species["cas"]}: {heading!r}')
    bibliography = {}
    for row in doc.xpath('//table[@id="reftable"]//tr'):
        cells = row.xpath('./td')
        if len(cells) >= 2:
            bibliography[text(cells[0])] = {
                'reference': text(cells[1]),
                'referenceDoi': text(cells[2]) if len(cells) > 2 else ''}
    tables = doc.xpath('//table[./tr[1]/th[1][normalize-space(.)="Electron Affinity"]]')
    if 'Electron Affinity (eV)' in text(doc) and not tables:
        raise ValueError(f'Unparsed experimental EA section for {species["cas"]}')
    records = []
    for table in tables:
        previous = table.getprevious()
        if previous is None or 'Electron Affinity (eV)' not in text(previous):
            raise ValueError(f'Missing experimental EA unit for {species["cas"]}')
        for row in table.xpath('./tr[position()>1]'):
            cells = row.xpath('./td')
            if len(cells) < 3:
                raise ValueError(f'Unexpected experimental EA columns for {species["cas"]}')
            value_text, uncertainty_text, ref_code = map(text, cells[:3])
            if not value_text:
                raise ValueError(f'Blank experimental EA row for {species["cas"]}')
            ea = parse_numeric(value_text, species['cas'])
            uncertainty = parse_numeric(uncertainty_text, species['cas']) if uncertainty_text else None
            rounded_uncertainty = uncertainty == 0
            if rounded_uncertainty:
                uncertainty = None
            if ref_code and ref_code not in bibliography:
                raise ValueError(f'Missing EA bibliography {ref_code} for {species["cas"]}')
            flags = (['rounded-uncertainty'] if rounded_uncertainty else []) + (['extreme-source-value'] if abs(ea) > 20 else [])
            record = {
                'id': 'exp-' + str(len(records) + 1), 'kind': 'experimental',
                'ea': ea, 'eaText': value_text, 'uncertainty': uncertainty,
                'uncertaintyText': uncertainty_text or None,
                'method': 'Experiment (CCCBDB reference)', 'methodFamily': 'experimental',
                'basis': 'Not applicable', 'sourceUrl': species['sourceUrl'],
                'zpe': 'experimental value', 'definition': 'experimental gas-phase electron affinity',
                'qualityFlags': flags, 'screeningEligible': species['kind'] != 'atom' and abs(ea) <= 20,
                'referenceCode': ref_code,
                'note': 'Experimental reference reported by CCCBDB; no universal vertical/adiabatic label is assigned. '
                        'The stated ± range is retained without assuming a confidence level.' +
                        (' The source displays an uncertainty rounded to 0.000; it is treated as unknown, not exact zero.' if rounded_uncertainty else '')
            }
            record.update(bibliography.get(ref_code, {}))
            records.append(record)
    return records, {'experimentalRows': len(records), 'hasExperimentalEA': bool(records)}


def merge_experimental(overviews, details):
    """Combine repeated displays of one reference without inventing measurements."""
    remaining = list(overviews)
    merged = []
    for detail in details:
        places = len(detail['eaText'].split('.', 1)[1]) if '.' in detail['eaText'] else 0
        tolerance = .5 * 10 ** -places + 1e-12
        matches = [r for r in remaining if abs(r['ea'] - detail['ea']) <= tolerance]
        record = dict(detail)
        unique_detail_match = False
        if len(matches) == 1:
            precise = matches[0]
            compatible = 0
            for other in details:
                other_places = len(other['eaText'].split('.', 1)[1]) if '.' in other['eaText'] else 0
                if abs(precise['ea'] - other['ea']) <= .5 * 10 ** -other_places + 1e-12:
                    compatible += 1
            unique_detail_match = compatible == 1
        if unique_detail_match:
            precise = matches[0]
            remaining.remove(precise)
            record.update({'tableEaText': detail['eaText'], 'tableUncertaintyText': detail['uncertaintyText'],
                           'overviewUrl': precise['sourceUrl'],
                           'overviewUncertaintyText': precise['uncertaintyText'],
                           'ea': precise['ea'], 'eaText': precise['eaText']})
            overview_uncertainty = precise['uncertainty'] if precise['uncertainty'] not in (None, 0) else None
            table_uncertainty = detail['uncertainty']
            incompatible_uncertainty = False
            if overview_uncertainty is not None and table_uncertainty is not None:
                shown = detail['uncertaintyText']
                unc_places = len(shown.split('.', 1)[1]) if '.' in shown else 0
                incompatible_uncertainty = abs(overview_uncertainty - table_uncertainty) > .5 * 10 ** -unc_places + 1e-12
            if incompatible_uncertainty:
                record['uncertainty'] = None
                record['uncertaintyText'] = None
                record['qualityFlags'] = record['qualityFlags'] + ['uncertainty-display-discrepancy']
            elif overview_uncertainty is not None:
                record['uncertainty'] = overview_uncertainty
                record['uncertaintyText'] = precise['uncertaintyText']
            # A missing or rounded-zero overview uncertainty must never erase a
            # positive table uncertainty or become an exact-zero error bar.
            if record['uncertainty'] is not None:
                record['qualityFlags'] = [f for f in record['qualityFlags'] if f != 'rounded-uncertainty']
            record['note'] = ('Experimental reference reported by CCCBDB; the overview supplies more precise numerical text than the experimental table. '
                              'Both source displays and the experimental bibliography are preserved as one record. '
                              'The stated ± range is not assumed to be a standard deviation; no universal vertical/adiabatic label is assigned.')
            if incompatible_uncertainty:
                record['note'] += ' The two source uncertainty displays disagree beyond rounding; both are retained, and no numeric uncertainty is assigned.'
            elif 'rounded-uncertainty' in record['qualityFlags']:
                record['note'] += ' Only a rounded-zero uncertainty is displayed, so uncertainty remains unknown.'
        merged.append(record)
    for record in remaining:
        if details:
            record = {**record, 'qualityFlags': ['experimental-display-discrepancy'],
                      'note': record['note'] + ' This overview value could not be matched uniquely to the experimental table within its displayed precision.'}
        merged.append(record)
    return merged


def table_grid(table):
    """Expand row/column spans so family, method, and basis stay aligned."""
    spans = {}
    output = []
    for tr in table.xpath('./tr|./tbody/tr|./thead/tr|./tfoot/tr'):
        row = {}
        for column, (remaining, cell) in list(spans.items()):
            row[column] = cell
            if remaining == 1:
                del spans[column]
            else:
                spans[column] = (remaining - 1, cell)
        column = 0
        for cell in tr.xpath('./th|./td'):
            while column in row:
                column += 1
            width = int(cell.get('colspan', '1'))
            height = int(cell.get('rowspan', '1'))
            for offset in range(width):
                row[column + offset] = cell
                if height > 1:
                    spans[column + offset] = (height - 1, cell)
            column += width
        output.append([row.get(c) for c in range(max(row, default=-1) + 1)])
    return output


def parse_calculated(content, species):
    doc = parse_html(content)
    heading = text(next(iter(doc.xpath('//h1')), None))
    if 'Calculated Electron Affin' not in heading:
        raise ValueError(f'Missing calculated EA heading for {species["cas"]}')
    # Verify identity: never accept a stale ASP-session result for another species.
    if species['formula'] not in heading or species['name'] not in heading:
        raise ValueError(f'Unexpected species in {species["cas"]}: {heading!r}')
    body_text = text(doc)
    if 'Electron Affinities in eV' not in body_text:
        raise ValueError(f'Missing eV unit for {species["cas"]}')
    records = []
    blank_links = 0
    for table in doc.xpath('//table[@id]'):
        caption = text(next(iter(table.xpath('./caption')), None))
        if not caption.startswith('Methods'):
            continue
        predefined = 'predefined' in caption
        grid = table_grid(table)
        header = None if predefined else grid[0]
        for row in grid:
            for col, cell in enumerate(row):
                if cell is None:
                    continue
                anchors = cell.xpath('./a[contains(@href,"elecaff3x.asp")]')
                if not anchors:
                    continue
                if len(anchors) != 1 or col < 2:
                    raise ValueError(f'Ambiguous calculated cell for {species["cas"]}')
                anchor = anchors[0]
                shown = text(anchor)
                if not shown:
                    blank_links += 1
                    continue
                query = parse_qs(urlsplit(anchor.get('href')).query)
                method_id = int(query['method'][0])
                basis_id = int(query['basis'][0])
                family = text(row[0])
                method = text(row[1])
                basis = 'Predefined by method' if predefined else text(header[col])
                if not method or not family or not basis:
                    raise ValueError(f'Missing calculated metadata in {species["cas"]}')
                ea = parse_numeric(shown, f'{species["cas"]} {method}/{basis}')
                descriptions = row[1].xpath('.//acronym/@title')
                record = {
                    'id': f'calc-{method_id}-{basis_id}', 'kind': 'calculated',
                    'ea': ea, 'eaText': shown, 'uncertainty': None,
                    'method': method, 'methodFamily': family,
                    'basis': basis, 'methodId': method_id, 'basisId': basis_id,
                    'sourceUrl': species['sourceUrl'],
                    'detailPath': anchor.get('href'),
                    'zpe': 'not applicable (atom)' if species['kind'] == 'atom' else 'unscaled ZPE included',
                    'definition': 'calculated gas-phase electron affinity',
                    'qualityFlags': ['extreme-source-value'] if abs(ea) > 20 else [],
                    'screeningEligible': species['kind'] != 'atom' and abs(ea) <= 20,
                    'note': 'CCCBDB overview value; uncertainty is not reported. ' +
                            ('Atomic species; the molecule–metal reaction criterion is not validated for atoms.' if species['kind'] == 'atom' else 'Includes unscaled vibrational zero-point energy; not a vertical attachment energy.') +
                            (' Negative EA / unbound-anion calculations can be strongly basis-dependent.' if ea < 0 else ''),
                }
                if descriptions and descriptions[0].strip():
                    record['methodDescription'] = descriptions[0].strip()
                records.append(record)
    expected_numeric = []
    for a in doc.xpath('//table[@id]//a[contains(@href,"elecaff3x.asp")]'):
        if text(a):
            expected_numeric.append(text(a))
    if len(records) != len(expected_numeric):
        raise ValueError(f'Calculated cell audit failed for {species["cas"]}: {len(records)} != {len(expected_numeric)}')
    if len({r['id'] for r in records}) != len(records):
        raise ValueError(f'Duplicate method/basis pair for {species["cas"]}')
    experimental = re.search(r'Experimental Electron Affinity is\s+([+\-\d.]+)(?:\s*[±]\s*([\d.]+))?\s+eV', body_text)
    if 'Experimental Electron Affinity is' in body_text and not experimental:
        raise ValueError(f'Unparsed experimental EA for {species["cas"]}')
    if experimental:
        shown, uncertainty = experimental.groups()
        records.insert(0, {
            'id': 'exp-overview', 'kind': 'experimental',
            'ea': parse_numeric(shown, species['cas']), 'eaText': shown,
            'uncertainty': parse_numeric(uncertainty, species['cas']) if uncertainty is not None else None,
            'uncertaintyText': uncertainty, 'method': 'Experiment (CCCBDB reference)',
            'methodFamily': 'experimental', 'basis': 'Not applicable',
            'sourceUrl': species['sourceUrl'], 'zpe': 'experimental value',
            'definition': 'experimental gas-phase electron affinity',
            'note': 'Experimental reference reported by CCCBDB. The stated ± range is retained without assuming a confidence level or standard-deviation convention.'
        })
    return records, {'numericCalculatedCells': len(expected_numeric), 'blankLinkedCells': blank_links}


class SourceRateLimit(RuntimeError):
    """Stop all requests after the source signals a rate limit."""


class Fetcher:
    def __init__(self, cache, refresh=False, offline=False, interval=2):
        self.cache = Path(cache)
        self.cache.mkdir(parents=True, exist_ok=True)
        self.refresh = refresh
        self.offline = offline
        self.local = threading.local()
        self.sources = {}
        self.lock = threading.Lock()
        self.request_lock = threading.Lock()
        self.interval = interval
        self.next_request = 0
        self.blocked = threading.Event()
        self.block_reason = ''

    def request(self, method, url, **kwargs):
        if not hasattr(self.local, 'session'):
            self.local.session = requests.Session()
            self.local.session.headers.update({'User-Agent': 'GGA-Surface-Check data snapshot (public research data)'})
        for attempt in range(3):
            if self.blocked.is_set():
                raise SourceRateLimit(self.block_reason)
            try:
                with self.request_lock:
                    if self.blocked.is_set():
                        raise SourceRateLimit(self.block_reason)
                    delay = self.next_request - time.monotonic()
                    if delay > 0:
                        time.sleep(delay)
                    if self.blocked.is_set():
                        raise SourceRateLimit(self.block_reason)
                    self.next_request = time.monotonic() + self.interval
                response = self.local.session.request(method, url, timeout=(20, 90), **kwargs)
                if response.status_code == 429 or b'Error 1015' in response.content or b'You are being rate limited' in response.content:
                    self.block_reason = 'NIST rate limit: all new requests stopped. Retry-After: ' + response.headers.get('Retry-After', 'not supplied') + '. Preserve the cache and rerun after the source permits access.'
                    self.blocked.set()
                    raise SourceRateLimit(self.block_reason)
                response.raise_for_status()
                if b'<html' not in response.content.lower() or b'CCCBDB' not in response.content:
                    raise ValueError(f'Unexpected non-CCCBDB response from {url}')
                return response.content
            except requests.RequestException:
                if attempt == 2:
                    raise
                time.sleep(5 * (attempt + 1))

    def get(self, path, filename):
        url = urljoin(BASE, path)
        file = self.cache / filename
        if file.exists() and not self.refresh:
            content = file.read_bytes()
        else:
            if self.offline:
                raise ValueError(f'Missing cached source: {filename}')
            content = self.request('GET', url)
            temporary = file.with_suffix('.tmp')
            temporary.write_bytes(content)
            temporary.replace(file)
        with self.lock:
            self.sources[filename] = {'url': url, 'cacheFile': filename,
                                      'sha256': hashlib.sha256(content).hexdigest(), 'bytes': len(content)}
        return content

    def neutral_inventory(self):
        filename = 'neutral-inventory.html'
        file = self.cache / filename
        if file.exists() and not self.refresh:
            content = file.read_bytes()
        else:
            if self.offline:
                raise ValueError('Missing cached neutral inventory')
            self.request('GET', BASE + 'compea1x.asp')
            form_html = self.request('GET', BASE + 'getgroupx.asp')
            form = parse_html(form_html)
            values = {}
            for select in form.xpath('//select[@name]'):
                options = select.xpath('./option[@selected]') or select.xpath('./option')
                if not options:
                    raise ValueError('Empty source inventory selector')
                values[select.get('name')] = options[0].get('value', text(options[0]))
            values['ion'] = 'noion'
            content = self.request('POST', BASE + 'getgroup2x.asp', data=values)
            parse_neutral_inventory(content)  # Do not cache a failed or unexpected form.
            file.write_bytes(content)
        self.sources[filename] = {
            'url': BASE + 'getgroup2x.asp', 'requestMethod': 'POST',
            'selection': 'All default element/count limits; ion=noion (all neutral species). Bootstrap compea1x.asp then getgroupx.asp.',
            'cacheFile': filename, 'sha256': hashlib.sha256(content).hexdigest(), 'bytes': len(content)}
        return content


def pack_browser_payload(payload):
    """Intern repeated record strings without changing the public object schema.

    This cuts the static browser script substantially while decoding synchronously
    before app.js runs. JSON downloads retain the full, readable record objects.
    """
    layouts = []
    layout_ids = {}
    string_fields = set()
    string_ids = {}
    strings = []
    packed_species = []
    for species in payload['species']:
        packed = []
        for record in species['records']:
            layout = tuple(record.keys())
            if layout not in layout_ids:
                layout_ids[layout] = len(layouts)
                layouts.append(layout)
            row = [layout_ids[layout]]
            for key, value in record.items():
                if isinstance(value, str):
                    string_fields.add(key)
                    if value not in string_ids:
                        string_ids[value] = len(strings)
                        strings.append(value)
                    row.append(string_ids[value])
                else:
                    row.append(value)
            packed.append(row)
        packed_species.append({**species, 'records': packed})
    # A field must not mix a string with a number across records: that would make
    # interned string IDs indistinguishable from actual numerical data.
    for species in payload['species']:
        for record in species['records']:
            for key in string_fields:
                if key in record and record[key] is not None and not isinstance(record[key], str):
                    raise ValueError('Mixed string/nonstring record field: ' + key)
    data = {**payload, 'species': packed_species}
    return {'strings': strings, 'layouts': layouts,
            'textFields': {key: True for key in sorted(string_fields)}, 'data': data}


BROWSER_DECODE = (
    'var strings=packed.strings,layouts=packed.layouts,textFields=packed.textFields,data=packed.data;\n'
    'data.species.forEach(function(species){species.records=species.records.map(function(row){var record={};'
    'layouts[row[0]].forEach(function(key,i){var value=row[i+1];record[key]=textFields[key]&&value!==null?strings[value]:value;});'
    'return record;});});\n'
    'if(typeof module==="object"&&module.exports)module.exports=data;\n'
    'if(root)root.GGA_CCCBDB=data;\n')


def compact_json(value):
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'), allow_nan=False)


def browser_payload(payload):
    """Standalone codec used by small fixture tests; releases use ordered parts."""
    return ('/* Generated by scripts/import_cccbdb.py; energies in eV. String-interned transport, full object API. */\n'
            '(function(root){\n"use strict";\nvar packed=' + compact_json(pack_browser_payload(payload)) + ';\n' +
            BROWSER_DECODE + '})(typeof globalThis!=="undefined"?globalThis:this);\n')


def file_record(path):
    content = path.read_bytes()
    return {'path': path.name, 'bytes': len(content), 'sha256': hashlib.sha256(content).hexdigest()}


def write_browser_parts(payload, out):
    """Classic-script parts also work through require(), with no fetch or eval."""
    packed = compact_json(pack_browser_payload(payload))
    parts, offset = [], 0
    while offset < len(packed):
        index = len(parts)
        prefix = ('/* Generated CCCBDB transport part; load before cccbdb-ea.js. */\n'
                  '(function(root,value){"use strict";if(typeof module==="object"&&module.exports){module.exports=value;}'
                  'else{(root.GGA_CCCBDB_PARTS||(root.GGA_CCCBDB_PARTS=[]))[' + str(index) + ']=value;}})'
                  '(typeof globalThis!=="undefined"?globalThis:this,')
        # Measure the final escaped JavaScript, not merely the JSON characters.
        lower, upper = 1, min(400000, len(packed) - offset)
        while lower <= upper:
            count = (lower + upper) // 2
            literal = compact_json(packed[offset:offset + count]).replace('\u2028', '\\u2028').replace('\u2029', '\\u2029')
            content = (prefix + literal + ');\n').encode('utf-8')
            if len(content) <= 400000:
                best, best_count = content, count
                lower = count + 1
            else:
                upper = count - 1
        path = out / f'cccbdb-ea.part-{index + 1:03d}.js'
        path.write_bytes(best)
        parts.append(file_record(path))
        offset += best_count
    names = [part['path'] for part in parts]
    loader = ('/* Generated CCCBDB loader. Ordered classic scripts preserve file:// support. */\n'
              '(function(root){"use strict";\nvar names=' + compact_json(names) + ';\n'
              'var parts=typeof module==="object"&&module.exports?names.map(function(name){return require("./"+name);}):root.GGA_CCCBDB_PARTS;\n'
              'if(!parts||parts.length!==names.length||names.some(function(_,i){return typeof parts[i]!=="string";}))'
              'throw new Error("CCCBDB data parts are missing; restore all generated data files.");\n'
              'var packed=JSON.parse(parts.join(""));\n' + BROWSER_DECODE +
              'if(root)delete root.GGA_CCCBDB_PARTS;\n})(typeof globalThis!=="undefined"?globalThis:this);\n')
    loader_path = out / 'cccbdb-ea.js'
    loader_path.write_bytes(loader.encode('utf-8'))
    for stale in out.glob('cccbdb-ea.part-*.js'):
        if stale.name not in names:
            stale.unlink()
    tags = '\n'.join('  <script src="./data/' + name + '" defer></script>' for name in names + [loader_path.name])
    snippet = '  <!-- CCCBDB GENERATED SCRIPTS START -->\n' + tags + '\n  <!-- CCCBDB GENERATED SCRIPTS END -->'
    (out / 'cccbdb-scripts.html').write_bytes((snippet + '\n').encode('utf-8'))
    # Only the normal repository output updates the site's actual script block.
    index_path = out.parent / 'index.html'
    if out.name == 'data' and index_path.is_file():
        markup = index_path.read_text(encoding='utf-8')
        block = r'  <!-- CCCBDB GENERATED SCRIPTS START -->.*?  <!-- CCCBDB GENERATED SCRIPTS END -->'
        if re.search(block, markup, flags=re.S):
            markup = re.sub(block, lambda _: snippet, markup, count=1, flags=re.S)
        else:
            old = '  <script src="./data/cccbdb-ea.js" defer></script>'
            if markup.count(old) != 1:
                raise ValueError('Cannot locate the CCCBDB script block in index.html')
            markup = markup.replace(old, snippet)
        index_path.write_bytes(markup.encode('utf-8'))
    return {'loader': file_record(loader_path), 'parts': parts,
            'transportSha256': hashlib.sha256(packed.encode('utf-8')).hexdigest(),
            'scriptSnippet': file_record(out / 'cccbdb-scripts.html')}


def write_binary_parts(path, encoding):
    raw = path.read_bytes()
    # mtime=0 and the fixed OS byte make gzip stable across platforms.
    encoded = gzip.compress(raw, compresslevel=9, mtime=0) if encoding == 'gzip' else raw
    if encoding == 'gzip':
        encoded = encoded[:9] + b'\xff' + encoded[10:]
    prefix = path.name + ('.gz' if encoding == 'gzip' else '') + '.'
    parts = []
    for index, offset in enumerate(range(0, len(encoded), 300000), 1):
        part = path.parent / f'{prefix}{index:03d}.part'
        part.write_bytes(encoded[offset:offset + 300000])
        parts.append(file_record(part))
    keep = {part['path'] for part in parts}
    for stale in path.parent.glob(prefix + '*.part'):
        if stale.name not in keep:
            stale.unlink()
    return {**file_record(path), 'encoding': encoding, 'encodedBytes': len(encoded),
            'encodedSha256': hashlib.sha256(encoded).hexdigest(), 'parts': parts}


def write_source_archive(out, cache, manifest, retrieved):
    # Canonical key order also preserves the original archive's source manifest.
    ordered = json.loads(json.dumps(manifest, sort_keys=True))
    date = datetime.fromisoformat(retrieved)
    stamp = (date.year, date.month, date.day, 0, 0, 0)
    archive_path = out / 'cccbdb-source-cache.zip'
    with ZipFile(archive_path, 'w', compression=ZIP_DEFLATED, compresslevel=9) as archive:
        for source in ordered['sources']:
            content = (cache / source['cacheFile']).read_bytes()
            if hashlib.sha256(content).hexdigest() != source['sha256']:
                raise ValueError('Cached source changed during build: ' + source['cacheFile'])
            info = ZipInfo(source['cacheFile'], date_time=stamp)
            info.compress_type = ZIP_DEFLATED
            archive.writestr(info, content, compresslevel=9)
        content = json.dumps({'sources': ordered['sources'], 'metadata': ordered['metadata']}, ensure_ascii=False, indent=2) + '\n'
        info = ZipInfo('source-manifest.json', date_time=stamp)
        info.compress_type = ZIP_DEFLATED
        archive.writestr(info, content.encode('utf-8'), compresslevel=9)
    return archive_path


def build(args):
    fetcher = Fetcher(args.cache, args.refresh, args.offline, args.request_interval)
    index_content = fetcher.get('elecaff1x.asp', 'elecaff1x.asp.html')
    calculated_index = parse_index(index_content)
    release = re.search(r'Release\s+\d+\s*\([^)]+\)', text(parse_html(index_content)))
    if not release:
        raise ValueError('Missing CCCBDB release identifier in calculated index')
    neutral_index = parse_neutral_inventory(fetcher.neutral_inventory())
    calculated_audits, experimental_audits = {}, {}
    missing_calculated, missing_experimental, errors = [], [], []
    loaded = {}

    def collect(rows, load_one, label):
        results = {}
        missing = []
        with ThreadPoolExecutor(max_workers=args.workers) as executor:
            futures = {executor.submit(load_one, row): row for row in rows}
            for done, future in enumerate(as_completed(futures), 1):
                row = futures[future]
                try:
                    results[row['id']] = future.result()
                    if done % 25 == 0 or done == len(rows):
                        print(f'{label}: {done}/{len(rows)} processed; {len(results)} parsed', flush=True)
                except SourceRateLimit:
                    for pending in futures:
                        pending.cancel()
                    raise
                except Exception as error:
                    missing.append({'id': row['id'], 'cas': row['cas'], 'casDigits': row['casDigits'],
                                    'formula': row['formula'], 'name': row['name'], 'error': str(error)})
                    errors.append(f'{label} {row["cas"]}: {error}')
                    if not args.allow_partial:
                        print('ERROR: ' + errors[-1], file=sys.stderr, flush=True)
        return results, sorted(missing, key=lambda row: row['id'])

    def load_calculated(species):
        body = fetcher.get('elecaff2x.asp?casno=' + species['casDigits'], 'elecaff2-' + species['casDigits'] + '.html')
        return parse_calculated(body, species)

    calc_results, missing_calculated = collect(calculated_index, load_calculated, 'Calculated')
    for species in calculated_index:
        if species['id'] in calc_results:
            records, audit = calc_results[species['id']]
            loaded[species['id']] = {**species, 'records': records}
            calculated_audits[species['id']] = audit

    def load_experimental(species):
        body = fetcher.get('exp2x.asp?casno=' + species['casDigits'], 'exp2-' + species['casDigits'] + '.html')
        return parse_experimental(body, species)

    # Also audit any calculated species not returned by the neutral selector.
    neutral_ids = {row['id'] for row in neutral_index}
    experimental_index = neutral_index + [
        {**row, 'sourceUrl': BASE + 'exp2x.asp?casno=' + row['casDigits']}
        for row in calculated_index if row['id'] not in neutral_ids]
    exp_results, missing_experimental = collect(experimental_index, load_experimental, 'Experimental')
    for species in experimental_index:
        if species['id'] not in exp_results:
            continue
        records, audit = exp_results[species['id']]
        experimental_audits[species['id']] = audit
        if species['id'] in loaded:
            previous = loaded[species['id']]['records']
            overviews = [r for r in previous if r['kind'] == 'experimental']
            calculations = [r for r in previous if r['kind'] == 'calculated']
            loaded[species['id']]['records'] = merge_experimental(overviews, records) + calculations
        elif records:
            loaded[species['id']] = {**species, 'records': records}

    if errors and not args.allow_partial:
        raise ValueError('Refusing incomplete snapshot; existing output was not changed.\n' + '\n'.join(errors))
    # Stable source-index order, with experiment-only species appended in inventory order.
    order = [row['id'] for row in calculated_index] + [row['id'] for row in experimental_index if row['id'] not in {s['id'] for s in calculated_index}]
    species = [loaded[key] for key in order if key in loaded and loaded[key]['records']]
    counts = Counter(r['kind'] for item in species for r in item['records'])
    counts_out = {'species': len(species), 'molecules': sum(item['kind'] == 'molecule' for item in species),
                  'atoms': sum(item['kind'] == 'atom' for item in species), 'records': sum(counts.values()),
                  'experimentalRecords': counts['experimental'], 'calculatedRecords': counts['calculated'],
                  'experimentalOnlySpecies': sum(not any(r['kind'] == 'calculated' for r in item['records']) for item in species),
                  'extremeSourceRecords': sum('extreme-source-value' in r.get('qualityFlags', []) for item in species for r in item['records']),
                  'methods': len({r['methodId'] for item in species for r in item['records'] if r['kind'] == 'calculated'}),
                  'basisSets': len({r['basisId'] for item in species for r in item['records'] if r['kind'] == 'calculated' and r['basisId'] != 0})}
    retrieved = args.date or datetime.now(ZoneInfo('America/Chicago')).date().isoformat()
    complete = not missing_calculated and not missing_experimental
    metadata = {
        'schemaVersion': 1, 'dataset': 'NIST CCCBDB electron-affinity snapshot',
        'sourceRelease': release.group(0) + ', SRD 101', 'retrievedOn': retrieved, 'complete': complete,
        'units': 'eV', 'signConvention': 'Positive EA indicates a bound anion relative to the neutral plus a free electron.',
        'sourceUrls': [BASE + 'elecaff1x.asp', BASE + 'getgroupx.asp'], 'counts': counts_out,
        'coverage': {
            'calculatedScope': 'All displayed numeric cells in every index-linked calculated EA overview under CCCBDB default method settings, including predefined, standard-basis, and effective-core-potential tables.',
            'calculatedIndexSpecies': len(calculated_index), 'calculatedPagesParsed': len(calc_results),
            'calculatedNumericCells': counts['calculated'],
            'blankLinkedCellsSkipped': sum(x['blankLinkedCells'] for x in calculated_audits.values()),
            'missingCalculatedSpecies': missing_calculated,
            'overviewComplete': not missing_calculated,
            'experimentalInventorySpecies': len(experimental_index), 'experimentalPagesParsed': len(exp_results),
            'experimentalPagesWithEA': sum(audit['hasExperimentalEA'] for audit in experimental_audits.values()),
            'experimentalPagesWithoutEA': sum(not audit['hasExperimentalEA'] for audit in experimental_audits.values()),
            'missingExperimentalSpecies': missing_experimental,
            'experimentalComplete': not missing_experimental,
            'experimentalScope': 'All neutral species in the CCCBDB group selector, plus any extra species in the calculated EA index; experimental overview precision merged with experimental-table references.'
        },
        'limitations': [
            'The optional single-point-ion method setting and other session-option variants were not audited.',
            'Calculated values are the displayed overview values, including unscaled ZPE for molecules; scaled-ZPE detail variants are linked but not imported.',
            'Missing cells are unavailable, not zero. Calculated uncertainties are not reported.',
            'Negative/unbound-anion affinities may be strongly basis-dependent or physically misleading.',
            'Source values with |EA| > 20 eV are retained and flagged; that app safeguard is not a physical validation threshold.',
            'Atomic species are included for data coverage; the molecule–metal screening criterion is not validated for them.',
            'Experimental uncertainties displayed only as a rounded zero are unknown, not zero; more precise overview values are used where available.',
            'Calculated detail links require opening the species overview first because CCCBDB uses session state.'
        ],
    }
    if not complete:
        metadata['limitations'].insert(0, 'Incomplete source coverage. The missing-page inventories explicitly identify data not yet checked; do not claim this is all CCCBDB EA data.')
    payload = {'metadata': metadata, 'species': species}
    out = Path(args.output)
    out.mkdir(parents=True, exist_ok=True)
    encoded = json.dumps(payload, ensure_ascii=False, separators=(',', ':'), allow_nan=False)
    (out / 'cccbdb-ea.json').write_bytes((encoded + '\n').encode('utf-8'))
    manifest = {'metadata': metadata, 'sources': sorted(fetcher.sources.values(), key=lambda row: row['cacheFile']),
                'calculatedSpeciesAudit': calculated_audits, 'experimentalSpeciesAudit': experimental_audits,
                'datasetSha256': hashlib.sha256((encoded+'\n').encode('utf-8')).hexdigest()}
    (out / 'cccbdb-manifest.json').write_bytes((json.dumps(manifest, ensure_ascii=False, separators=(',', ':'), sort_keys=True) + '\n').encode('utf-8'))
    browser = write_browser_parts(payload, out)
    archive = write_source_archive(out, Path(args.cache), manifest, retrieved)
    package = {'schemaVersion': 1, 'datasetSha256': manifest['datasetSha256'],
               'auditManifest': file_record(out / 'cccbdb-manifest.json'), 'browser': browser,
               'files': [write_binary_parts(out / 'cccbdb-ea.json', 'gzip'), write_binary_parts(archive, 'identity')]}
    (out / 'cccbdb-package.json').write_bytes((json.dumps(package, ensure_ascii=False, indent=2) + '\n').encode('utf-8'))
    print(json.dumps({'complete': complete, **counts_out, 'browserParts': len(browser['parts']),
                      'archiveParts': len(package['files'][1]['parts'])}, indent=2))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache', type=Path, default=Path('.cache/cccbdb'))
    parser.add_argument('--output', type=Path, default=Path('data'))
    parser.add_argument('--date', help='Snapshot date YYYY-MM-DD; defaults to America/Chicago local date')
    parser.add_argument('--workers', type=int, choices=range(1, 5), default=2)
    parser.add_argument('--request-interval', type=float, default=2, help='Minimum seconds between requests across all workers')
    parser.add_argument('--refresh', action='store_true', help='Refetch cached pages')
    parser.add_argument('--allow-partial', action='store_true', help='Explicitly emit an incomplete cached snapshot; requires --offline. Never enabled by default.')
    parser.add_argument('--offline', action='store_true', help='Rebuild only from existing cache, fail on missing pages')
    args = parser.parse_args()
    if args.offline and args.refresh:
        parser.error('--offline and --refresh cannot be combined')
    if args.allow_partial and not args.offline:
        parser.error('--allow-partial requires --offline')
    if args.request_interval < 1:
        parser.error('--request-interval must be at least 1 second')
    build(args)


if __name__ == '__main__':
    main()
