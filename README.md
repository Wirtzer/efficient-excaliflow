# Efficient ExcaliFlow

Efficient ExcaliFlow draws editable system diagrams with live animated flow directly in a compatible MCP Apps chat. You can also open the same saved diagram in the full standalone studio.

Mermaid used **33% fewer tool-argument tokens** in our four-diagram offline A/B (886 → 595).

![A website launch request becomes an animated Efficient ExcaliFlow diagram, then expands using the button beside Edit](assets/excaliflow-native-expand.gif)

*Staged chat preview with the live Efficient ExcaliFlow canvas. The card’s Expand button requests fullscreen from the chat host.*

[Run the chat demo](#run-the-demo-in-chat) · [See the A/B results](#mermaid-input-ab)

## What changed from upstream

Alex Wirtzer adapted [the original ExcaliFlow](https://github.com/Shubhamsaboo/awesome-llm-apps/tree/b3b6915e897d44f2721144ba325d317938eb8cc0/advanced_llm_apps/excaliflow) to reduce the model context needed for the same canvas. [Shubham Saboo introduced ExcaliFlow in Awesome LLM Apps](https://github.com/Shubhamsaboo/awesome-llm-apps/pull/1241). The original source snapshot is tagged `upstream-baseline`.

| Area | Original ExcaliFlow | Efficient ExcaliFlow |
| --- | --- | --- |
| Tool definitions | Detailed descriptions and repeated design guidance | Shorter schemas with the same four tools and accepted arguments |
| Tool results | Scene data usually travels in `structuredContent` | Negotiated MCP Apps hosts receive the full scene in view metadata and a compact model summary. The canvas can fetch the scene through its existing app-only tool if the host strips metadata. |
| Live edit context | Edge entries repeat their endpoint labels | Compact entries retain IDs, topology, zones, selected items and position and style hints |
| Canvas | Hand-drawn browser editor and exports | Same `index.html`, byte for byte |
| Diagram input | Structured nodes, edges, and zones | Structured input or Mermaid flowchart text. Both produce editable diagrams with animated arrows. |

Five paired Chrome runs drew, patched, pulsed, reopened and saved six-node and eighteen-node diagrams on both versions. With OpenAI's `o200k_base` tokenizer, one catalog, four text results and one canvas update used **33–35% fewer tokens**. Counting `structuredContent` alongside text yielded **89–93% fewer tokens across the four result messages alone**. We tokenized the captured payloads offline. A live API bill also reflects user prompts, chat history, host formatting, the model, and caching.

| Workflow | Original | Compact | Fewer tokens |
| --- | ---: | ---: | ---: |
| Six-node retrieval pipeline | 4,794 | 3,129 | 34.7% |
| Eighteen-node order processing | 5,876 | 3,923 | 33.2% |

[See the code comparison](https://github.com/Wirtzer/efficient-excaliflow/compare/upstream-baseline...main) · [Read and reproduce the A/B benchmark](mcp-app/CONTEXT-BENCHMARK.md) · [Upstream GitHub fork](https://github.com/Wirtzer/awesome-llm-apps/tree/main/advanced_llm_apps/excaliflow)

## Mermaid input A/B

The same four diagrams used **32.8% fewer tool-argument tokens** when described in Mermaid. Both inputs included the same node IDs, edge IDs, labels, layout direction, and groups.

| Diagram | Structured JSON | Mermaid | Reduction |
| --- | ---: | ---: | ---: |
| Two-step handoff | 61 | 46 | 24.6% |
| Approval branch | 161 | 103 | 36.0% |
| Retrieval pipeline | 187 | 126 | 32.6% |
| Order processing | 477 | 320 | 32.9% |
| **Total** | **886** | **595** | **32.8%** |

These are offline `o200k_base` counts of serialized tool arguments. Draw responses matched across both inputs. Counting the arguments and those responses together, the total was 1,791 versus 1,500 tokens, a **16.2% reduction**. The `cl100k_base` cross-check gave a 31.5% reduction for arguments. Provider usage also depends on what the host forwards, conversation context, and caching.

All four pairs produced the same initial scene and passed animation, edit, save, and reopen checks in a Chrome MCP Apps test host. The two input formats use ExcaliFlow's existing canvas. [Recount the fixture inputs](mcp-app/CONTEXT-BENCHMARK.md#mermaid-input-ab).

## Run the demo in chat

Use a desktop chat client that supports both [MCP Apps](https://github.com/modelcontextprotocol/ext-apps) UI and local stdio MCP servers. The canvas appears in the tool result inside the conversation.

1. [Build the bundle from this repository](#build-the-bundle-from-source) with Node.js 18 or later. Use the resulting `mcp-app/dist/node-runtime` folder.
2. Register `node-runtime/mcp-app/server.mjs` as the local `excaliflow` MCP server. In a trusted Codex workspace, use this example in `.codex/config.toml` and replace the absolute paths.

   ```toml
   [mcp_servers.excaliflow]
   command = "/absolute/path/to/node"
   args = [
     "/absolute/path/to/node-runtime/mcp-app/server.mjs",
     "--data_dir=/absolute/path/to/excaliflow-data",
   ]
   ```

   For a client that uses JSON, merge this server into its existing `mcpServers` object.

   ```json
   {
     "mcpServers": {
       "excaliflow": {
         "command": "/absolute/path/to/node",
         "args": [
           "/absolute/path/to/node-runtime/mcp-app/server.mjs",
           "--data_dir=/absolute/path/to/excaliflow-data"
         ]
       }
     }
   }
   ```

   If you already have diagrams, point `--data_dir` at your existing data directory, the parent of `diagrams/`. Keep the data directory outside the versioned runtime folder for future upgrades.

3. Open a new **local** chat in that workspace after the host loads the connection. Paste this prompt.

   ```text
   Use ExcaliFlow's draw_diagram tool with the mermaid argument below.
   Title it "Mermaid to animated canvas". Use pulses and start a pulse at source.
   Show the editable diagram in this chat.

   flowchart TB
     source(("Mermaid source")) --> convert["ExcaliFlow builds the diagram"]
     convert --> decide{"Edit needed?"}
     decide -.-> edit["Edit in chat"]
     decide --> save["Saved diagram"]
     edit --> save
   ```

4. Watch the pulse start at **Mermaid source**. If your chat host supports fullscreen, click **Expand** beside the zoom controls to open the same canvas inside the chat. Click **Collapse** to return to the message.
5. Click **Edit**, double-click **Saved diagram**, and change the label to **Saved revision**. Click **Done**, then ask ExcaliFlow to reopen the diagram to check that the label was saved.

If you see text results alone, check whether your chat host renders MCP Apps resources for local servers. You can check the server connection in Codex with `/mcp`. The browser studio is a separate editor for the same diagram when opened from the live MCP server.

### Build the bundle from source

```sh
git clone --depth 1 https://github.com/Wirtzer/efficient-excaliflow.git
cd efficient-excaliflow/mcp-app
npm ci
npm run pack:runtime
```

The build writes `dist/node-runtime/` with the server, both canvas assets, and license notices. Register the full path to `dist/node-runtime/mcp-app/server.mjs` in the setup above.

> For the original Antigravity plugin installation from source, use `npm run install-antigravity`. It installs the app into `~/.gemini/config/plugins/excaliflow/`.

## Final runtime A/B

In a separate local packaging A/B on an Apple Silicon Mac, median startup to tool discovery fell from 138.4 ms to 115.8 ms after bundling Node, about **16% less time**. The test ran 30 interleaved fresh processes per variant and compared the same full server and canvas before and after bundling.

The selected bundled Node runtime and the Rust + QuickJS prototype ran the same diagram logic and returned byte-identical canvas assets. The comparison used 30 paired process runs and 10 paired Chrome workflows on one Apple Silicon Mac. Times and sampled memory below are medians.

| Measurement | Bundled Node | Rust + QuickJS |
| --- | ---: | ---: |
| Startup to MCP ready | 116 ms | 12 ms |
| Startup to hydrated browser canvas | 299 ms | 192 ms |
| Installed app files | 1.67 MiB | 6.51 MiB |
| Server RSS after the browser workflow | 90.6 MiB | 13.8 MiB |
| Warm draw tool call | 0.62 ms | 2.43 ms |
| Warm patch tool call | 0.65 ms | 1.94 ms |
| Canvas edit to save and context acknowledgment | 549 ms | 552 ms |
| Standalone rename to saved revision | 602 ms | 605 ms |
| Focus refresh from in-chat canvas to standalone | 12.0 ms | 10.9 ms |
| Focus refresh from standalone to in-chat canvas | 22.5 ms | 19.9 ms |

Both passed the 12-case suite and equivalent draw, edit, save, clean restart, and two-way browser synchronization checks. Startup measures the local MCP process with Chrome already running. RSS describes the server process. The size comparison counts the app files and notices. Node uses a separately installed runtime. Rust embeds its JavaScript engine. Bundled Node is the default package in this repository.

## Optional standalone browser studio

No `npm install` required:

```sh
git clone --depth 1 https://github.com/Wirtzer/efficient-excaliflow.git
cd efficient-excaliflow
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

Once connected, your AI agent gets four diagramming tools. A host with MCP Apps support renders the linked canvas directly inside the conversation.

| Tool | What it does |
| --- | --- |
| `draw_diagram` | Creates a diagram from structured nodes, edges, and zones or a Mermaid flowchart. Both inputs use the same automatic layout and editable canvas. |
| `patch_diagram` | Incrementally adds, updates, or removes nodes, edges, and zones on an existing diagram without redrawing from scratch. |
| `pulse_flow` | Fires a live causal data pulse starting from any node so you can watch how a request or event propagates through the system. |
| `open_excaliflow` | Opens the interactive studio canvas (or reloads any saved diagram by ID). |

### Always Editable, Auto-Synced
- **View and edit in chat:** The card opens with drawing tools hidden. Pan or zoom to inspect the diagram. Choose **Edit** to drag shapes, rename labels, or sketch new nodes. Choose **Done** to return to the clean view.
- **Expand in chat:** On hosts that support fullscreen, choose **Expand** beside the zoom controls. **Collapse** returns the same canvas to the inline card.
- **Automatic chat sync:** Canvas edits auto-save. On hosts supporting MCP Apps context updates, the latest diagram summary is available to your next chat turn.
- **1-click full studio:** When your host offers **Open in ExcaliFlow**, use it to open the same diagram in the browser studio. Both views save to the same server store.

### Draw a Mermaid flowchart

Pass the flowchart text in the `mermaid` field of `draw_diagram`. For example, ask Codex to draw this with ExcaliFlow and pulse from `request`.

```mermaid
flowchart TB
  request(("Your request")) --> route{"Ready?"}
  route --> save["Saved diagram"]
  route -.-> edit["Edit in chat"]
  edit --> save
```

The Mermaid input supports left-to-right and top-to-bottom flowcharts with plain-text labels, rectangles, round nodes, diamonds, solid and dotted arrows, and flat groups. Use structured graph input for precise styling and positions. Optional `title`, `flowMode`, and `pulseNodeIds` work with either input.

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

### Check a workflow before sharing

In the studio, choose **More actions → Check Layout**. The check uses the geometry of arrows bound at both ends. It reports the first pair of overlapping connected cards, arrow passing through another connected card, a crossing between sampled arrow centerlines, or a bound arrow shorter than three arrowhead lengths. Move the named cards or reroute the named arrows, then check again. Animated SVG and WebM run the same check before export.

Card overlap checks cover connected rectangles and sticky notes. Arrow obstruction checks also cover connected diamonds and ovals. Arrow junctions at shared endpoints, shared segments, and freehand decorations are allowed. Preview the export to catch near misses, arrowhead and stroke clearance, and crossings between curve samples.

- Use rectangles for actions, diamonds for questions with labeled outcomes, and ovals for entry and terminal states. [ASQ flowchart symbols](https://asq.org/quality-resources/flowchart)
- Lay out the main flow left to right or top to bottom. Align adjacent cards so connectors can enter them straight, with room for both the shaft and arrowhead. Check that readers can follow every branch and where it rejoins. [NASA functional flow block diagrams](https://ntrs.nasa.gov/api/citations/20170007239/downloads/20170007239.pdf#page=167)
- Give each card a short, meaningful label and label arrows whose purpose is unclear. Use the same palette color for related stages and keep the labels understandable in grayscale. Check legibility at the size readers will see. [Microsoft architecture diagram practices](https://learn.microsoft.com/azure/well-architected/architect-role/design-diagrams)
- Give every failure branch a path to a named retry, correction, or human handoff. For MCP-generated diagrams, set `failureRecovery` on the outgoing failure edge to the destination node ID. The export check requires that the named node be reachable without taking another failure branch.
- Use motion only while it helps explain the flow. Make longer motion opt-in or give readers a pause control. Provide a text description that conveys the same information without playback. [Primer motion and animation guidance](https://primer.style/accessibility/design-guidance/motion-and-animation/)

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
├── verify.js                         Standalone automated verification suite
├── package.json                      Standalone scripts (`npm start`, `npm test`)
├── README.md
└── mcp-app/
    ├── server.mjs                    Stdio MCP server + localhost two-way studio bridge
    ├── mcp-bridge.mjs                MCP Apps UI bridge (auto-sync, inline/fullscreen/pane modes)
    ├── build-app.mjs                 Single-file bundler (inlines ../index.html + bridge + Excalifont)
    ├── pack-runtime.mjs              Portable Node runtime builder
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
# From the repository root: standalone studio checks (12 suites)
npm test

# Rebuild MCP bundle + run MCP protocol, layout geometry & regression checks
cd mcp-app
npm run build && npm run verify
```

To verify a portable copy from the `mcp-app/` source directory, set `EXCALIFLOW_VERIFY_SERVER_ENTRY` to its server entry point. The verifier still checks the source checkout's Antigravity installer in temporary plugin storage.

```sh
EXCALIFLOW_VERIFY_SERVER_ENTRY=/path/to/node-runtime/mcp-app/server.mjs npm run verify

# With Chrome and Playwright installed, verify the packaged chat canvas in both inline layouts
node benchmark-context.mjs --verify-chat-view /path/to/node-runtime/mcp-app
node benchmark-context.mjs --verify-mermaid /path/to/node-runtime/mcp-app
node benchmark-context.mjs --verify-expand /path/to/node-runtime/mcp-app
```

Code is licensed under [Apache-2.0](LICENSE). The bundled Excalifont is distributed under the [SIL Open Font License 1.1](mcp-app/assets/Excalifont-OFL.txt). Original ExcaliFlow code and assets are credited to the [upstream project](https://github.com/Shubhamsaboo/awesome-llm-apps/tree/b3b6915e897d44f2721144ba325d317938eb8cc0/advanced_llm_apps/excaliflow).
