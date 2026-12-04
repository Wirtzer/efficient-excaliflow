"""Count tokens in the captured model-facing payload projections."""

import json
import statistics
import sys
from importlib.metadata import version
from pathlib import Path

import tiktoken


def measure(side, tokenizer):
    def count(payloads):
        return sum(len(tokenizer.encode_ordinary(payload)) for payload in payloads)

    rows = {"tool catalog": count([side["catalog"]])}
    for workflow in side["workflows"]:
        title = workflow["title"]
        rows[f"{title} / tool text"] = count(workflow["resultsText"])
        rows[f"{title} / tool text + structured"] = count(workflow["resultsStructured"])
        rows[f"{title} / latest canvas update"] = count(workflow["editorUpdates"][-1:])
    return rows


def describe(values):
    return f"{statistics.median(values):g} ({min(values)}–{max(values)})"


def report(capture):
    print(f'tiktoken {version("tiktoken")}, {len(capture["samples"])} paired runs')
    for name in ("o200k_base", "cl100k_base"):
        tokenizer = tiktoken.get_encoding(name)
        pairs = [
            (measure(pair["before"], tokenizer), measure(pair["after"], tokenizer))
            for pair in capture["samples"]
        ]
        print(f"\n{name}\n")
        print("| Payload | Upstream median (range) | Compact median (range) | Reduction |")
        print("|---|---:|---:|---:|")
        for scope in pairs[0][0]:
            before = [base[scope] for base, _ in pairs]
            after = [candidate[scope] for _, candidate in pairs]
            reduction = 1 - statistics.median(after) / statistics.median(before)
            print(f"| {scope} | {describe(before)} | {describe(after)} | {reduction:.1%} |")

    print("\nMedian full tool-result bytes, including UI metadata")
    for index, workflow in enumerate(capture["samples"][0]["before"]["workflows"]):
        def wire_bytes(side):
            return sum(len(payload.encode()) for payload in side["workflows"][index]["resultsWire"])

        before = [wire_bytes(pair["before"]) for pair in capture["samples"]]
        after = [wire_bytes(pair["after"]) for pair in capture["samples"]]
        print(f'{workflow["title"]}: {describe(before)} → {describe(after)}')
    print("\nMetadata-stripped host fallback")
    for workflow in capture["fallbackChecks"]:
        print(f'{workflow["title"]}: {workflow["sceneFetches"]} scene fetches, {workflow["saves"]} successful save')


if __name__ == "__main__":
    if len(sys.argv) != 2:
        raise SystemExit("Usage: python3 count-context-tokens.py CAPTURE.json")
    report(json.loads(Path(sys.argv[1]).read_text()))
