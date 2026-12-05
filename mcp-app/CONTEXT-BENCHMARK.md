# Excaliflow model-context benchmark

Baseline `upstream-baseline` is the original ExcaliFlow subtree from upstream commit `b3b6915e897d44f2721144ba325d317938eb8cc0`. The candidate is the source alongside this report. Both versions used the same lockfile, Node 25.5.0, Playwright 1.59.1, Chrome 158.0.8127.108 and tiktoken 0.12.0.

## Results

Five paired runs produced identical normalized captures on each side. Each workflow drew a diagram, patched a node and added an edge, pulsed an arrow, reopened the diagram, and used the canvas Flow control to save a revision and update model context.

| Payload, in `o200k_base` tokens | Upstream | Compact | Reduction |
| --- | ---: | ---: | ---: |
| Four public tool definitions | 3,919 | 2,442 | 37.7% |
| Retrieval pipeline, six nodes. Four text results | 554 | 468 | 15.5% |
| Retrieval pipeline. Four text and structured results | 6,791 | 731 | 89.2% |
| Retrieval pipeline. Latest canvas update | 321 | 219 | 31.8% |
| Order processing, eighteen nodes. Four text results | 1,141 | 947 | 17.0% |
| Order processing. Four text and structured results | 18,374 | 1,198 | 93.5% |
| Order processing. Latest canvas update | 816 | 534 | 34.6% |

One catalog, four text results and one canvas update total 4,794 → 3,129 tokens for retrieval and 5,876 → 3,923 for order processing. That is 34.7% and 33.2% respectively. The same calculation with `cl100k_base` gives 35.7% and 34.1%.

The full four-result wire payload was 20,554 → 20,534 bytes for retrieval and 55,287 → 55,114 bytes for order processing. The browser still receives the scene. Negotiated MCP Apps hosts receive it in result metadata. When the test host removes result metadata, the canvas fetches the scene through `app_load_diagram`. Both fixtures rendered and saved in that check too. Each side made one startup scene fetch per workflow. The metadata-stripped run made four additional scene fetches per workflow, one per public result.

The tokenizer counts the exact compact JSON captured from the local protocol and browser host, with localhost ports normalized. The catalog includes only names, descriptions and input schemas for model-visible tools. The two result projections count `content` alone and `content` together with `structuredContent`. Both exclude view metadata. The update counts only the last `ui/update-model-context` payload. User prompts, tool arguments, provider envelopes, repeated context across turns and caching are outside these counts. Actual provider usage depends on host serialization and what it forwards. The [MCP Apps specification](https://github.com/modelcontextprotocol/ext-apps/blob/main/specification/2026-01-26/apps.mdx) describes the UI-only result fields.

## Reproduce

Run the commands from the candidate's `mcp-app` directory. Have Chrome, Node, npm and Python available. Use a fresh upstream copy for the baseline.

```sh
upstream=$(mktemp -d)
git archive upstream-baseline | tar -x -C "$upstream"
baseline="$upstream/mcp-app"
(cd "$baseline" && npm ci)
npm ci

runtime=$(mktemp -d)
npm install --prefix "$runtime" playwright@1.59.1
python3 -m venv "$runtime/python"
"$runtime/python/bin/pip" install tiktoken==0.12.0
EXCALIFLOW_PLAYWRIGHT="$runtime/node_modules/playwright" \
  node benchmark-context.mjs "$baseline" "$PWD" 5 > "$runtime/capture.json"
TIKTOKEN_CACHE_DIR="$runtime/tiktoken" \
  "$runtime/python/bin/python" count-context-tokens.py "$runtime/capture.json"
```

The benchmark uses a new temporary browser profile and diagram store. It launches real MCP servers and loads their registered UI resources into Chrome. The benchmark host supplies the declared MCP Apps capabilities and observes browser tool calls and context updates. The workflow assertions abort on a missing pulse, canvas edit, persistence result or model-context update. For the MCP compatibility suite, run `npm run verify` in `mcp-app`. For the standalone canvas suite, run `npm test` in the parent directory.

## Mermaid input A/B

This comparison holds ExcaliFlow at the Mermaid-enabled bundled build. Each of four diagrams was drawn once with structured arguments and once with Mermaid. The calls used the same title and diagram ID in separate stores. The test compared initial scene geometry, node and arrow IDs, labels, groups, and normalized model-visible draw responses. Both versions of every diagram animated, accepted an edit, saved, synced context, and reopened the edited revision in the packaged canvas running in Chrome.

The [captured fixture payloads](mermaid-benchmark-fixtures.json) preserve the compact JSON arguments and the matching draw response projection as strings. Counts include the Mermaid string's JSON escaping. The response counts include `content` and `structuredContent` with localhost ports normalized. The tokenizer reads the stored strings directly. Install `tiktoken==0.12.0` in a Python environment and run this from `mcp-app`.

```sh
python3 - <<'PY'
import json
from pathlib import Path
import tiktoken

cases = json.loads(Path("mermaid-benchmark-fixtures.json").read_text())
for name in ("o200k_base", "cl100k_base"):
    codec = tiktoken.get_encoding(name)
    print(name, "(JSON arguments, Mermaid arguments, draw response)")
    for case in cases:
        print(case["title"], *(len(codec.encode(case[key])) for key in
              ("json_arguments", "mermaid_arguments", "draw_response")))
PY
```

The main [README](../README.md#mermaid-input-ab) reports these counts separately from the upstream context benchmark above. Run `node benchmark-context.mjs --verify-mermaid` with Chrome and Playwright to check the native Mermaid tool and editable canvas in both inline layouts.
