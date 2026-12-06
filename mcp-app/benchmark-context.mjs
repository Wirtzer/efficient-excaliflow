import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.EXCALIFLOW_PLAYWRIGHT || 'playwright');
const mimeType = 'text/html;profile=mcp-app';
const appTools = new Set(['app_load_diagram', 'app_list_diagrams', 'app_save_diagram']);
const scenarios = [
  ['Retrieval pipeline', ['User', 'API gateway', 'Retriever', 'Vector store', 'Reranker', 'LLM']],
  ['Order processing', [
    'Buyer', 'Checkout', 'Order API', 'Order queue', 'Order worker', 'Payment gateway',
    'Payment ledger', 'Inventory API', 'Inventory queue', 'Warehouse', 'Pack order',
    'Carrier API', 'Shipment', 'Tracking', 'Email queue', 'Notifications', 'Support', 'Analytics'
  ]]
];

function serialize(value) {
  return JSON.stringify(value).replace(/http:\/\/127\.0\.0\.1:\d+/g, 'http://127.0.0.1:3000');
}

async function waitFor(callback, message) {
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    if (callback()) return;
    await new Promise(resolve => setTimeout(resolve, 25));
  }
  throw new Error(message);
}

async function runWorkflow(browser, client, html, title, labels, {
  reloadScene = false, verifyChatView = false, mermaidInput = false, verifyExpand = false
} = {}) {
  const inlineSize = { width: 960, height: 550 };
  const viewport = verifyExpand ? { width: 1160, height: 740 } :
    verifyChatView ? inlineSize : { width: 1360, height: 900 };
  const hostContext = verifyChatView
    ? { theme: 'light', displayMode: 'inline', containerDimensions: {
      width: inlineSize.width, ...(labels.length < 10 ? { maxHeight: inlineSize.height } : {})
    }, ...(verifyExpand ? { availableDisplayModes: ['inline', 'fullscreen'] } : {}) }
    : { theme: 'light', displayMode: 'fullscreen', containerDimensions: viewport };
  const page = await browser.newPage({ viewport });
  page.setDefaultTimeout(8000);
  const updates = [];
  const errors = [];
  let initialized = false;
  let declaredModes;
  const displayRequests = [];
  const declinesFirstExpand = verifyExpand && labels.length > 10;
  let popups = 0;
  let saves = 0;
  let loads = 0;
  page.on('pageerror', error => errors.push(error.message));
  page.on('popup', () => popups++);
  const notifyDisplayMode = (mode, { resize = true, availableDisplayModes = ['inline', 'fullscreen'] } = {}) => {
    return page.evaluate(({ mode, size, availableDisplayModes, resize }) => {
      const iframe = document.querySelector('iframe');
      if (resize) {
        iframe.style.width = size.width + 'px';
        iframe.style.height = size.height + 'px';
      }
      iframe.contentWindow.postMessage({
        jsonrpc: '2.0', method: 'ui/notifications/host-context-changed',
        params: { displayMode: mode, containerDimensions: size, availableDisplayModes }
      }, '*');
    }, { mode, size: mode === 'inline' ? inlineSize : viewport, availableDisplayModes, resize });
  };
  try {
    await page.exposeFunction('fromView', async ({ method, params }) => {
      if (method === 'ui/initialize') {
        declaredModes = params.appCapabilities?.availableDisplayModes;
        return {
          protocolVersion: params.protocolVersion,
          hostInfo: { name: 'Excaliflow benchmark', version: '1' },
          hostCapabilities: { serverTools: {}, updateModelContext: {} },
          hostContext
        };
      }
      if (method === 'ui/notifications/initialized') initialized = true;
      if (method === 'ui/update-model-context') updates.push(params);
      if (method === 'ui/request-display-mode') {
        assert(verifyExpand, 'Unexpected display-mode request from the canvas');
        assert(['fullscreen', 'inline'].includes(params.mode), 'Unexpected display mode');
        displayRequests.push(params.mode);
        if (declinesFirstExpand && displayRequests.length === 1) return { mode: 'inline' };
        await notifyDisplayMode(params.mode);
        return { mode: params.mode };
      }
      assert.notEqual(method, 'ui/open-link', 'The Expand control must stay within the chat');
      if (method === 'tools/call') {
        assert(appTools.has(params.name), `Expected an app-only tool, got ${params.name}`);
        const result = await client.callTool(params);
        assert(!result.isError, JSON.stringify(result.content));
        if (params.name === 'app_save_diagram') {
          assert.equal(result.structuredContent.staleRejected, false);
          saves++;
        }
        if (params.name === 'app_load_diagram') loads++;
        return result;
      }
      return {};
    });
    const origin = 'http://127.0.0.1';
    const hostUrl = origin + '/benchmark';
    const viewUrl = origin + '/canvas';
    await page.route(viewUrl, route => route.fulfill({ contentType: 'text/html', body: html }));
    const frameSize = verifyExpand ? 'width:960px;height:550px' : 'width:100vw;height:100vh';
    await page.route(hostUrl, route => route.fulfill({
      contentType: 'text/html',
      body: `<body style="margin:0"><iframe sandbox="allow-scripts" style="display:block;${frameSize};border:0"></iframe></body>`
    }));
    await page.goto(hostUrl);
    await page.evaluate(viewUrl => {
      const view = document.querySelector('iframe');
      window.addEventListener('message', async ({ source, data }) => {
        if (source !== view.contentWindow || data?.jsonrpc !== '2.0' || !data.method) return;
        try {
          const result = await window.fromView(data);
          if ('id' in data) source.postMessage({ jsonrpc: '2.0', id: data.id, result }, '*');
        } catch (error) {
          if ('id' in data) source.postMessage({
            jsonrpc: '2.0', id: data.id, error: { code: -32603, message: error.message }
          }, '*');
        }
      });
      view.src = viewUrl;
    }, viewUrl);
    await waitFor(() => initialized, 'Canvas did not complete the MCP Apps handshake');
    if (verifyExpand) {
      assert(declaredModes?.includes('inline') && declaredModes.includes('fullscreen'),
        'The app must advertise inline and fullscreen to the host');
    }
    const frame = await (await page.locator('iframe').elementHandle()).contentFrame();
    const models = [];
    async function call(name, args) {
      const result = await client.callTool({ name, arguments: args });
      assert(!result.isError, `${name} failed: ${JSON.stringify(result.content)}`);
      const viewResult = { ...result };
      if (reloadScene) delete viewResult._meta;
      models.push(result);
      await page.evaluate(result => document.querySelector('iframe').contentWindow.postMessage({
        jsonrpc: '2.0', method: 'ui/notifications/tool-result', params: result
      }, '*'), viewResult);
      return result.structuredContent;
    }

    const diagramId = labels.length < 10 ? 'retrieval' : 'orders';
    const nodes = labels.map((text, i) => ({
      id: `n${i + 1}`, text, type: i === 0 ? 'ellipse' : 'rectangle'
    }));
    const edges = nodes.slice(1).map(({ id }, i) => ({ id: `e${i + 1}`, from: nodes[i].id, to: id }));
    const zones = [{ id: 'entry', label: 'Entry', nodeIds: ['n1', 'n2'] }];
    const graph = mermaidInput ? {
      mermaid: [
        'flowchart TB',
        'subgraph entry["Entry"]',
        `n1((${JSON.stringify(nodes[0].text)}))`,
        `n2[${JSON.stringify(nodes[1].text)}]`,
        'end',
        ...nodes.slice(2).map(({ id, text }) => `${id}[${JSON.stringify(text)}]`),
        ...edges.map(({ id, from, to }) => `${from} ${id}@--> ${to}`)
      ].join('\n')
    } : { nodes, edges, zones };
    const drawn = await call('draw_diagram', { diagramId, title, ...graph });
    assert.equal(drawn.diagramId, diagramId);
    await frame.waitForFunction(n => window.state?.elements.length === n, nodes.length + edges.length + zones.length);

    const patched = await call('patch_diagram', {
      diagramId, updateNodes: [{ id: 'n2', text: 'Reviewed step' }],
      addNodes: [{ id: 'audit', text: 'Audit log' }],
      addEdges: [{ id: 'eaudit', from: nodes.at(-1).id, to: 'audit' }]
    });
    assert(patched.revision > drawn.revision);
    await frame.waitForFunction(() => window.state?.elements.some(el => el.id === 'audit'));
    assert.equal(await frame.locator('#staticCanvas').evaluate(canvas => canvas.width > 0 && canvas.height > 0), true);

    const pulsed = await call('pulse_flow', { diagramId, nodeIds: ['n1'] });
    assert.deepEqual(pulsed.pulseNodeIds, ['n1']);
    await frame.waitForFunction(() => window.state?.activePulses.some(pulse => pulse.arrowId === 'e1'));

    const reopened = await call('open_excaliflow', { diagramId });
    assert.equal(reopened.diagramId, diagramId);
    await frame.waitForFunction(() => window.state?.elements.some(el => el.id === 'n2' && el.text === 'Reviewed step'));
    await frame.waitForFunction(() => window.state?.activePulses.length === 0);
    if (verifyChatView) {
      if (mermaidInput) {
        const ink = await frame.locator('#interactiveCanvas').evaluate(canvas => canvas.toDataURL());
        await frame.waitForFunction(previous => {
          return window.state.flowEnabled && document.getElementById('interactiveCanvas').toDataURL() !== previous;
        }, ink, { timeout: 4000 });
      }
      const toolbars = frame.locator('#bottomToolDock:visible, #mcpInlineToolDock:visible');
      const edit = frame.getByRole('button', { name: 'Edit', exact: true });
      const done = frame.getByRole('button', { name: 'Done', exact: true });
      const editor = frame.locator('#inlineTextEditor');
      const canvas = frame.locator('#interactiveCanvas');
      const expand = frame.getByRole('button', { name: 'Expand', exact: true });
      const collapse = frame.getByRole('button', { name: 'Collapse', exact: true });
      await edit.waitFor({ timeout: 4000 });
      assert.equal(await toolbars.count(), 0, 'Chat card must open with drawing tools hidden');
      if (verifyExpand) {
        if (declinesFirstExpand) {
          await expand.click();
          await waitFor(() => displayRequests.length === 1, 'Expand did not ask the host for fullscreen');
          await frame.waitForFunction(() =>
            document.getElementById('mcpDisplayModeBtn').getAttribute('aria-disabled') === 'false');
          await frame.getByText('Could not expand the diagram.', { exact: true }).waitFor();
          assert(await frame.locator('body').evaluate(body => body.classList.contains('mcp-inline-compact')));
        }
        await expand.click();
        await collapse.waitFor();
        await frame.waitForFunction(width => document.getElementById('interactiveCanvas').clientWidth === width, viewport.width);
        assert.equal(await toolbars.count(), 0, 'Fullscreen must preserve View mode');
        assert(await edit.isVisible(), 'Fullscreen must keep Edit accessible');
        assert(await frame.evaluate(() => window.state.flowEnabled &&
          window.state.elements.some(el => el.id === 'n2' && el.text === 'Reviewed step')));
        const ink = await canvas.evaluate(element => element.toDataURL());
        await frame.waitForFunction(previous => document.getElementById('interactiveCanvas').toDataURL() !== previous, ink);
        await collapse.click();
        await expand.waitFor();
      }
      const zoom = await frame.locator('#zoomResetBtn').innerText();
      await frame.getByRole('button', { name: 'Zoom In', exact: true }).click();
      assert.notEqual(await frame.locator('#zoomResetBtn').innerText(), zoom);
      const count = await frame.evaluate(() => window.state.elements.length);
      const position = await canvas.boundingBox();
      const scrollX = await frame.evaluate(() => window.state.scrollX);
      await page.mouse.move(position.x + 120, position.y + 120);
      await page.mouse.down();
      await page.mouse.move(position.x + 150, position.y + 120, { steps: 4 });
      await page.mouse.up();
      assert.notEqual(await frame.evaluate(() => window.state.scrollX), scrollX);
      const blank = { x: 120, y: 120 };
      await canvas.dblclick({ position: blank });
      await page.keyboard.press('2');
      await canvas.dblclick({ position: blank });
      await page.keyboard.press('Delete');
      assert.equal(await editor.isVisible(), false, 'View mode must suppress canvas editing');
      assert.equal(await frame.evaluate(() => window.state.elements.length), count);
      const viewed = (await client.callTool({
        name: 'app_load_diagram', arguments: { diagramId }
      })).structuredContent;
      assert.equal(viewed.revision, reopened.revision);
      assert.equal(saves, 0, 'Viewing must never send a browser save');

      await edit.focus();
      await page.keyboard.press('Space');
      await done.waitFor();
      assert.equal(await toolbars.count(), 1, 'Edit must reveal the drawing controls');
      if (verifyExpand) {
        await expand.click();
        await collapse.waitFor();
        assert(await done.isVisible(), 'Fullscreen must preserve Edit mode');
      }
      await canvas.dblclick({ position: blank });
      await editor.fill('New node from chat', { timeout: 4000 });
      if (verifyExpand) {
        await collapse.click();
        await expand.waitFor();
        assert(await done.isVisible(), 'Returning inline must preserve Edit mode');
      }
      await done.click();
      await edit.waitFor();
      assert.equal(await toolbars.count(), 0, 'Done must hide the drawing tools again');
      await waitFor(() => saves > 0 && updates.at(-1)?.content[0].text.includes('New node from chat'),
        'Done did not save and sync the edit');
      const saved = (await client.callTool({
        name: 'app_load_diagram', arguments: { diagramId }
      })).structuredContent;
      assert(saved.revision > viewed.revision);
      assert.equal(saved.diagram.elements.length, count + 1);
      assert(saved.diagram.elements.some(el => el.text === 'New node from chat'));
      assert(saved.diagram.elements.some(el => el.id === 'n2' && el.text === 'Reviewed step'));
      assert.match(updates.at(-1).content[0].text, new RegExp(`rev: ${saved.revision}\\b`));
      const openedAfterEdit = await call('open_excaliflow', { diagramId });
      assert.equal(openedAfterEdit.revision, saved.revision);
      await edit.waitFor();
      assert.equal(await toolbars.count(), 0, 'A saved diagram must reopen in view mode');
      if (verifyExpand) {
        await notifyDisplayMode('inline', { availableDisplayModes: ['inline'] });
        await expand.waitFor({ state: 'hidden' });
        assert.equal(popups, 0, 'Expanding must never open a browser tab');
        assert.deepEqual(displayRequests, [
          ...(declinesFirstExpand ? ['fullscreen'] : []),
          'fullscreen', 'inline', 'fullscreen', 'inline'
        ]);
      }
      assert.deepEqual(errors, [], 'Canvas raised an uncaught error');
      return {
        title, saves, revision: saved.revision, maxHeight: hostContext.containerDimensions.maxHeight,
        ...(verifyExpand ? { displayRequests, declinedFirstExpand: declinesFirstExpand } : {})
      };
    }
    const edit = frame.getByRole('button', { name: 'Edit', exact: true });
    if (await edit.isVisible()) await edit.click();
    await frame.locator('#masterFlowBtn').click({ timeout: 4000 });
    await waitFor(() => saves === 1 && updates.length > 0, 'Browser edit did not persist and sync to model context');
    const persisted = await client.callTool({ name: 'app_load_diagram', arguments: { diagramId } });
    const { diagram, revision } = persisted.structuredContent;
    assert(revision > patched.revision);
    assert.equal(diagram.flowEnabled, false);
    assert.equal(diagram.elements.find(el => el.id === 'n2').text, 'Reviewed step');
    assert.match(updates.at(-1).content[0].text, new RegExp(`rev: ${revision}\\b`));
    assert(updates.at(-1).content[0].text.includes('Reviewed step'));
    assert.equal(diagram.elements.find(el => el.id === 'eaudit').endBinding.elementId, 'audit');
    assert.deepEqual(errors, [], 'Canvas raised an uncaught error');

    return {
      title, modelCalls: models.length, saves, sceneFetches: loads, nodeCount: nodes.length,
      resultsText: models.map(({ content }) => serialize(content)),
      resultsStructured: models.map(({ content, structuredContent }) => serialize({ content, structuredContent })),
      resultsWire: models.map(serialize),
      editorUpdates: updates.map(serialize)
    };
  } finally {
    await page.close();
  }
}

async function runSide(browser, directory, options) {
  const tmp = await mkdtemp(join(tmpdir(), 'excaliflow-token-bench-'));
  const client = new Client({ name: 'excaliflow-benchmark', version: '1' }, {
    capabilities: { extensions: { 'io.modelcontextprotocol/ui': { mimeTypes: [mimeType] } } }
  });
  try {
    await client.connect(new StdioClientTransport({
      command: process.execPath, args: [join(directory, 'server.mjs'), `--data_dir=${tmp}`], stderr: 'pipe'
    }));
    const { tools } = await client.listTools();
    const catalog = tools.filter(tool => !appTools.has(tool.name)).map(({ name, description, inputSchema }) => ({
      name, description, inputSchema
    }));
    assert.equal(catalog.length, 4);
    const resource = await client.readResource({ uri: 'ui://excaliflow/app.html' });
    const html = resource.contents[0].text;
    assert(html.includes('interactiveCanvas'));
    const workflows = [];
    for (const [title, labels] of scenarios) {
      workflows.push(await runWorkflow(browser, client, html, title, labels, options));
    }
    return { catalog: serialize(catalog), workflows };
  } finally {
    await client.close();
    await rm(tmp, { recursive: true, force: true });
  }
}

const [baseline, candidate = fileURLToPath(new URL('.', import.meta.url)), runs = '1'] = process.argv.slice(2);
const browserChecks = ['--verify-chat-view', '--verify-mermaid', '--verify-expand'];
assert(baseline, 'Usage: node benchmark-context.mjs BASELINE_MCP_DIR [CANDIDATE_MCP_DIR] [RUNS], or --verify-chat-view/--verify-mermaid/--verify-expand [MCP_DIR]');
assert(/^[1-9]\d*$/.test(runs), 'RUNS must be a positive integer');
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  if (browserChecks.includes(baseline)) {
    const { workflows } = await runSide(browser, resolve(candidate), {
      verifyChatView: true, mermaidInput: baseline !== '--verify-chat-view',
      verifyExpand: baseline === '--verify-expand'
    });
    console.log(JSON.stringify({ chatViewChecks: workflows }));
  } else {
    const samples = [];
    for (let run = 0; run < Number(runs); run++) {
      const before = await runSide(browser, resolve(baseline));
      const after = await runSide(browser, resolve(candidate));
      samples.push({ before, after });
      console.error(`Run ${run + 1}: both versions rendered, patched, pulsed, reopened and saved both fixtures`);
    }
    const fallback = await runSide(browser, resolve(candidate), { reloadScene: true });
    console.error(`Metadata-stripped host: candidate also passed both fixtures`);
    const fallbackChecks = fallback.workflows.map(({ title, modelCalls, saves, sceneFetches }) => ({
      title, modelCalls, saves, sceneFetches
    }));
    console.log(JSON.stringify({ samples, fallbackChecks }));
  }
} finally {
  await browser.close();
}
