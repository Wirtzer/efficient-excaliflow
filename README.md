# ExcaliFlow Compact

**Hand-drawn system diagrams with live animated data flows** — available in two ways from the same single-file engine:

1. **Interactive MCP App** for any client that supports the [MCP Apps](https://github.com/modelcontextprotocol/ext-apps) (`ui://`) UI spec (such as **Claude**, **ChatGPT**, **Antigravity**, **VS Code**, and other MCP Apps–compatible clients).
2. **Zero-dependency Standalone Web Studio** running locally in any browser.

Sketch AI agents, RAG pipelines, and microservices with Excalidraw-style hand-drawn shapes, smooth S-curve routing, and live animated arrows — edit diagrams directly in chat with automatic sync, or export crisp 2x PNGs, Animated SVGs, and 60fps WebM videos.

---

## What changed from upstream

Alex Wirtzer's standalone adaptation of [the original ExcaliFlow](https://github.com/Shubhamsaboo/awesome-llm-apps/tree/b3b6915e897d44f2721144ba325d317938eb8cc0/advanced_llm_apps/excaliflow) uses less model context for the same canvas. The source snapshot is tagged `upstream-baseline`.

| Area | Original ExcaliFlow | ExcaliFlow Compact |
| --- | --- | --- |
| Tool definitions | Detailed descriptions and repeated design guidance | Shorter schemas with the same four tools and accepted arguments |
| Tool results | Scene data usually travels in `structuredContent` | Negotiated MCP Apps hosts receive the full scene in view metadata and a compact model summary. The canvas can fetch the scene through its existing app-only tool if the host strips metadata. |
| Live edit context | Edge entries repeat their endpoint labels | Compact entries retain IDs, topology, zones, selected items and position and style hints |
| Canvas | Hand-drawn browser editor and exports | Same `index.html`, byte for byte |

Five paired Chrome runs drew, patched, pulsed, reopened and saved six-node and eighteen-node diagrams on both versions. With OpenAI's `o200k_base` tokenizer, one catalog, four text results and one canvas update used **33–35% fewer tokens**. Counting `structuredContent` alongside text yielded **89–93% fewer tokens across the four result messages alone**. We tokenized the captured payloads offline. A live API bill also reflects user prompts, chat history, host formatting, the model, and caching.

| Workflow | Original | Compact | Fewer tokens |
| --- | ---: | ---: | ---: |
| Six-node retrieval pipeline | 4,794 | 3,129 | 34.7% |
| Eighteen-node order processing | 5,876 | 3,923 | 33.2% |

[See the code comparison](https://github.com/Wirtzer/excaliflow-compact/compare/upstream-baseline...main) · [Read and reproduce the A/B benchmark](mcp-app/CONTEXT-BENCHMARK.md) · [GitHub fork of the upstream repository](https://github.com/Wirtzer/awesome-llm-apps#excaliflow-ab-results-in-this-fork)

## Quick Start

Requires **Node.js 18+**.

### 1. Interactive MCP App (Any MCP Apps Client)

Works with any client that supports the [MCP Apps](https://github.com/modelcontextprotocol/ext-apps) (`ui://`) spec — including **Claude**, **ChatGPT**, **Antigravity**, **VS Code**, and others.

```sh
git clone https://github.com/Wirtzer/excaliflow-compact.git
cd excaliflow-compact/mcp-app
npm ci
npm run print-config
```

- `npm install` automatically builds the self-contained offline MCP App bundle (`dist/excaliflow-mcp-app.html`).
- `npm run print-config` prints a ready-to-paste JSON snippet using your exact local paths and Node runtime (works on macOS, Linux, Windows, and with `nvm` / `fnm` / `volta`):

```json
{
  "mcpServers": {
    "excaliflow": {
      "command": "/path/to/node",
      "args": ["/path/to/excaliflow-compact/mcp-app/server.mjs"]
    }
  }
}
```

Merge the `"excaliflow"` entry into your client's existing `"mcpServers"` config (or paste the whole block if empty), then restart your client. Keep the cloned folder in place (or re-run `npm run print-config` if you move it).

> **Antigravity shortcut:** Instead of editing JSON, run `npm run install-antigravity` to auto-install the plugin into `~/.gemini/config/plugins/excaliflow/` (no restart needed; also enables the live side pane and left sidebar). Remove anytime with `npm run uninstall-antigravity`.

**Try asking your agent:**
- *"Draw an animated RAG pipeline in ExcaliFlow and pulse a query from User."*
- *"Patch the diagram to add a Redis cache and a reranker."*
- *"Pulse the data flow starting from the API Gateway."*

---

### 2. Standalone Web Studio (Zero Dependencies)

No `npm install` required:

```sh
git clone https://github.com/Wirtzer/excaliflow-compact.git
cd excaliflow-compact
npm start
```

Open **http://localhost:3000** in your browser (or open `index.html` directly if you don't need AI suggestions; set `PORT=3001` if port 3000 is busy).

*(Optional)* Set `GEMINI_API_KEY` before running `npm start` to enable AI next-step node suggestions in the standalone studio (requires `npm start`, not `file://`):
```sh
# macOS / Linux
GEMINI_API_KEY="your-key" npm start

# Windows PowerShell
$env:GEMINI_API_KEY="your-key"; npm start
```

---

## Using the MCP App

Once connected, your AI agent gets four diagramming tools and renders an interactive canvas directly inside the conversation:

| Tool | What it does |
| --- | --- |
| `draw_diagram` | Creates a complete diagram from nodes, edges, and optional group zones with automatic layout, collision-free routing, and centered framing. |
| `patch_diagram` | Incrementally adds, updates, or removes nodes, edges, and zones on an existing diagram without redrawing from scratch. |
| `pulse_flow` | Fires a live causal data pulse starting from any node so you can watch how a request or event propagates through the system. |
| `open_excaliflow` | Opens the interactive studio canvas (or reloads any saved diagram by ID). |

### Always Editable, Auto-Synced
- **Edit directly in chat:** Drag shapes, double-click any label to rename it, or sketch new nodes right inside the interactive card — no manual "Edit" or "Sync" button needed.
- **Automatic chat sync:** Canvas edits auto-save and attach back to the conversation context so your next message (*"refactor the two boxes I just moved"*) immediately knows what you changed.
- **1-click full studio:** Click **Open in ExcaliFlow** on any diagram card to pop it out into a full browser tab with live two-way sync.

### Where Are Diagrams Saved?
- **MCP App:** Saved in `mcp-app/.data/diagrams` by default (gitignored). Pass `"--data_dir=/your/path"` in `args` or set `EXCALIFLOW_DATA_DIR` to store them elsewhere (plugin installs such as Antigravity store them in managed plugin data, preserved across updates and uninstalls).
- **Standalone Web Studio:** Stored in browser `localStorage` (independent from MCP storage); use **Export** to save `.excaliflow` / `.excalidraw` files to disk.

---

## Features

- **Excalidraw-grade hand-drawn look (100% offline):** Embedded `Excalifont` typography, crisp neutral ink labels, soft pastel fills, hachure textures, and smooth cubic S-curve connectors.
- **Smart auto-layout & collision-free routing:** Automatically picks horizontal (`LR`) or vertical (`TB`) orientation to fit the viewport, prevents overlapping zones, and routes feedback/skip arrows cleanly around nodes.
- **Live animated arrows:** Watch comets, pulses, neon streaks, or dashed streams travel along arrows in causal order.
- **Fast diagram building:** Press `Tab` or click a `+` port on any selected shape to add and connect the next step, or drop a shape onto an existing arrow to split it.
- **Multi-canvas tabs:** Work across multiple tabs in the standalone studio and fork diagrams side-by-side.
- **Warm white & dark black canvas + rich export:** Switch between warm white and dark black canvases; export **2x PNG**, **Animated SVG**, **60fps WebM video**, or `.excaliflow` / `.excalidraw` JSON.

---

## Keyboard Shortcuts (Standalone & Full Studio)

| Shortcut | Action |
| --- | --- |
| `V` or `1` | Select, move, resize shapes, or bend arrows |
| `H` or `Space + Drag` | Pan around the canvas |
| `R` or `2` | Rectangle |
| `D` or `3` | Diamond / Decision |
| `O` or `4` | Circle / Ellipse |
| `A` or `5` | Animated Arrow |
| `P` or `7` | Freehand Pen |
| `T` or `8` | Text |
| `N` or `9` | Sticky Note |
| `K` | Laser Pointer |
| `E` or `0` | Eraser |
| `Q` | Keep selected tool active (Tool Lock) |
| `Tab` | Add and connect the next shape |
| `Double-click` | Add a node on empty canvas, edit text, or straighten an arrow |
| `Alt / Option + Drag` | Duplicate selection while dragging |
| `⌥T` (`Alt + T`) | Create a new blank canvas tab (standalone) |
| `⌥[` / `⌥]` (`Alt + [` / `]`) | Step to previous / next canvas tab (standalone) |
| `⌥1` – `⌥9` (`Alt + 1..9`) | Switch directly to canvas tab 1–9 (standalone) |
| `Ctrl/⌘ + Z` / `Ctrl/⌘ + Shift + Z` | Undo / Redo |
| `Ctrl/⌘ + D` | Duplicate selection |
| `Ctrl/⌘ + \` | Show or hide the left style panel |

---

## Project Structure

```text
excaliflow/
├── index.html                        Single-file ExcaliFlow engine (shared by standalone + MCP App)
├── server.js                         Zero-dependency local server + optional Gemini /api/suggest-next
├── verify.js                         Standalone automated verification suite (12/12 checks)
├── package.json                      Standalone scripts (`npm start`, `npm test`)
├── README.md
└── mcp-app/
    ├── server.mjs                    Stdio MCP server + localhost two-way studio bridge
    ├── mcp-bridge.mjs                MCP Apps UI bridge (auto-sync, inline/fullscreen/pane modes)
    ├── build-app.mjs                 Single-file bundler (inlines ../index.html + bridge + Excalifont)
    ├── verify-mcp.mjs                MCP protocol, layout geometry & regression test suite
    ├── package.json                  MCP scripts (`build`, `verify`, `print-config`, `install-antigravity`)
    ├── assets/
    │   └── Excalifont-Regular.woff2  Offline hand-drawn font embedded into the MCP bundle
    └── plugin/
        ├── plugin.json               Plugin manifest & suggested prompts
        ├── assets/logo.svg           App icon
        └── install-antigravity.mjs   Cross-platform config printer & Antigravity plugin installer
```

---

## Troubleshooting

- **"MCP App bundle not found":** Run `npm run build` inside `mcp-app/` (this also runs automatically during `npm install` and `npm run print-config`).
- **Updated the repo with `git pull`?** Run `cd mcp-app && npm install` (updates dependencies and rebuilds the bundle), then restart your MCP client (in Antigravity, re-run `npm run install-antigravity` and restart `excaliflow_excaliflow` in **MCP Servers** settings).
- **Using `nvm` / `fnm` / Windows?** Always use `npm run print-config` (or `npm run install-antigravity`) — it writes the absolute path to your active Node binary so GUI apps never fail with `node: command not found`.

---

## Development & Verification

Run both verification suites after making changes:

```sh
# From advanced_llm_apps/excaliflow/ — standalone studio checks (12 suites)
npm test

# Rebuild MCP bundle + run MCP protocol, layout geometry & regression checks
cd mcp-app
npm run build && npm run verify
```

Code is licensed under [Apache-2.0](LICENSE). The bundled Excalifont is distributed under the [SIL Open Font License 1.1](mcp-app/assets/Excalifont-OFL.txt). Original ExcaliFlow code and assets are credited to the [upstream project](https://github.com/Shubhamsaboo/awesome-llm-apps/tree/b3b6915e897d44f2721144ba325d317938eb8cc0/advanced_llm_apps/excaliflow).
