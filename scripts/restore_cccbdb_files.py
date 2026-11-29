#!/usr/bin/env python3
"""Restore and verify the full CCCBDB JSON/source ZIP using only Python's stdlib.

The versioned package manifest lists each ordered part, byte length, SHA256, and
the expected reconstructed file. No network access or third-party packages.
"""
from __future__ import annotations
import argparse
import gzip
import hashlib
import json
from pathlib import Path


def verified(content, expected, label):
    if len(content) != expected['bytes']:
        raise ValueError(f'{label}: byte length does not match the package manifest')
    if hashlib.sha256(content).hexdigest() != expected['sha256']:
        raise ValueError(f'{label}: SHA256 does not match the package manifest')
    return content


def local_file(directory, name):
    if not name or Path(name).name != name or name in ('.', '..'):
        raise ValueError('Unsafe package filename: ' + name)
    return directory / name


def restore(data_dir, output_dir):
    package = json.loads((data_dir / 'cccbdb-package.json').read_text(encoding='utf-8'))
    if package.get('schemaVersion') != 1:
        raise ValueError('Unsupported CCCBDB package schema')
    manifest = package['auditManifest']
    verified(local_file(data_dir, manifest['path']).read_bytes(), manifest, manifest['path'])
    restored = []
    # Verify all parts and full files before replacing any local convenience file.
    for entry in package['files']:
        encoded = b''.join(verified(local_file(data_dir, part['path']).read_bytes(), part, part['path'])
                           for part in entry['parts'])
        verified(encoded, {'bytes': entry['encodedBytes'], 'sha256': entry['encodedSha256']}, entry['path'] + ' transport')
        if entry['encoding'] == 'gzip':
            content = gzip.decompress(encoded)
        elif entry['encoding'] == 'identity':
            content = encoded
        else:
            raise ValueError('Unsupported file encoding: ' + entry['encoding'])
        verified(content, entry, entry['path'])
        if entry['path'] == 'cccbdb-ea.json' and entry['sha256'] != package['datasetSha256']:
            raise ValueError('Dataset hash does not agree with the package manifest')
        restored.append((entry, content))
    output_dir.mkdir(parents=True, exist_ok=True)
    for entry, content in restored:
        target = local_file(output_dir, entry['path'])
        temporary = target.with_name(target.name + '.tmp')
        temporary.write_bytes(content)
        temporary.replace(target)
        print(f'{target}: {len(content):,} bytes; SHA256 {entry["sha256"]}')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data-dir', type=Path, default=Path(__file__).resolve().parents[1] / 'data',
                        help='Folder containing cccbdb-package.json and its parts')
    parser.add_argument('--output', type=Path, help='Destination for full files; defaults to --data-dir')
    args = parser.parse_args()
    restore(args.data_dir, args.output or args.data_dir)


if __name__ == '__main__':
    main()
