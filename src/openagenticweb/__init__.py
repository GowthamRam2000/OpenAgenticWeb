"""Command-line entry point for the OpenAgenticWeb source workspace."""
import argparse
import json
from pathlib import Path
import subprocess


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', nargs='?', default='status',
                        choices=['status','build','start','verify','test','collectors'])
    args = parser.parse_args()
    studio = Path(__file__).resolve().parents[2] / 'studio'
    if not (studio / 'package.json').is_file():
        parser.error('Run from the editable OpenAgenticWeb checkout.')
    if args.command == 'status':
        for profile in sorted((studio / 'projects').glob('*.json')):
            release = studio / json.loads(profile.read_text())['release']
            if not (release/'state.json').exists():
                print(profile.stem, 'awaiting verification')
                continue
            state = json.loads((release/'state.json').read_text())
            workflows = state['capabilities']
            enabled = sum(c['effect'] != 'manual' for c in workflows)
            print(f"{state['title']} {state['version']} | {enabled}/{len(workflows)} agent workflows | "
                  f"{len(state.get('checks', []))} checks passed | {release.relative_to(studio)}")
        return
    command = 'test:measurement' if args.command == 'collectors' else args.command
    raise SystemExit(subprocess.call(['npm', 'run', command], cwd=studio))
