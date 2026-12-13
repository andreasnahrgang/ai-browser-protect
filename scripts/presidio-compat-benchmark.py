#!/usr/bin/env python3
"""Presidio compatibility benchmark for the gateway /analyze facade.

Compares our Presidio-compatible facade against a live Presidio AnalyzerEngine
on the same corpus. Offsets are Unicode code points on both sides, so the
comparison also validates our offset contract against Python's string model.

Usage (gateway must be running without a token, e.g.
`PG_GATEWAY_NER=transformers node dist-gateway/gateway-service/src/server.js`):

    .venv/bin/python scripts/presidio-compat-benchmark.py \
        --gateway http://127.0.0.1:8787 --corpus conformance/corpus.json

Requires presidio-analyzer and a spaCy model in the active environment (the
project .venv). Presidio runs with language 'en'; German texts are analyzed by
the English model, which is a known limitation, not a property of our facade.
"""

import argparse
import json
import urllib.request
from collections import defaultdict


def fetch_ours(gateway, text):
    request = urllib.request.Request(
        gateway.rstrip('/') + '/analyze',
        data=json.dumps({'text': text, 'language': 'en'}).encode('utf-8'),
        headers={'content-type': 'application/json'},
    )
    with urllib.request.urlopen(request, timeout=120) as response:
        return json.load(response)


def as_tuple(result):
    return (result['entity_type'], result['start'], result['end'])


def check_offsets(label, results, text):
    problems = []
    for entity_type, start, end in results:
        if not (0 <= start < end <= len(text)):
            problems.append(f'{label}:{entity_type}:{start}-{end} outside 0..{len(text)}')
    return problems


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--gateway', default='http://127.0.0.1:8787')
    parser.add_argument('--corpus', default='conformance/corpus.json')
    args = parser.parse_args()

    from presidio_analyzer import AnalyzerEngine

    analyzer = AnalyzerEngine()
    entries = json.load(open(args.corpus, encoding='utf-8'))
    totals = defaultdict(lambda: {'ours': 0, 'presidio': 0, 'exact': 0})
    offset_problems = []

    for entry in entries:
        text = entry['text']
        ours = [as_tuple(r) for r in fetch_ours(args.gateway, text)]
        presidio = [
            (r.entity_type, r.start, r.end) for r in analyzer.analyze(text=text, language='en')
        ]
        offset_problems += check_offsets('ours', ours, text)
        offset_problems += check_offsets('presidio', presidio, text)

        ours_set, presidio_set = set(ours), set(presidio)
        exact = ours_set & presidio_set
        print(
            f"{entry['id']}: exact={len(exact)} only_ours={len(ours_set - presidio_set)} "
            f"only_presidio={len(presidio_set - ours_set)}"
        )
        for entity_type, _, _ in ours_set | presidio_set:
            row = totals[entity_type]
            row['ours'] += sum(1 for item in ours_set if item[0] == entity_type)
            row['presidio'] += sum(1 for item in presidio_set if item[0] == entity_type)
            row['exact'] += sum(1 for item in exact if item[0] == entity_type)

    print('\nentity_type           ours  presidio  exact')
    for entity_type in sorted(totals):
        row = totals[entity_type]
        print(f"{entity_type:<22}{row['ours']:>5} {row['presidio']:>9} {row['exact']:>6}")
    total_ours = sum(row['ours'] for row in totals.values())
    total_presidio = sum(row['presidio'] for row in totals.values())
    total_exact = sum(row['exact'] for row in totals.values())
    print(
        f"\naggregate: exact={total_exact} ours={total_ours} presidio={total_presidio} "
        f"precision_vs_presidio={total_exact / total_ours if total_ours else 0:.1%} "
        f"recall_vs_presidio={total_exact / total_presidio if total_presidio else 0:.1%}"
    )
    if offset_problems:
        print('\noffset problems:')
        for problem in offset_problems:
            print(' - ' + problem)
        raise SystemExit(1)
    print('offsets: all results are valid code-point ranges')


if __name__ == '__main__':
    main()
