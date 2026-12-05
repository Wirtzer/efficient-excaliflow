import { createHash } from 'node:crypto';

export const MAX_MERMAID_LENGTH = 16_384;
const MAX_ELEMENTS = 500;
const MAX_ID_LENGTH = 48;
const ID_PATTERN = '[a-zA-Z0-9_](?:[a-zA-Z0-9_]|-(?!-*>|\\.-*>)){0,' + MAX_ID_LENGTH + '}';
const ID = new RegExp('^' + ID_PATTERN);
const ARROW = new RegExp('^(?:(' + ID_PATTERN + ')@)?(-->|-\\.->)');
const RESERVED_IDS = new Set([
  'accDescr', 'accTitle', 'class', 'classDef', 'click', 'direction', 'end',
  'flowchart', 'graph', 'linkStyle', 'style', 'subgraph'
]);
const SHAPES = [
  { open: '[', close: ']', type: 'rectangle' },
  { open: '((', close: '))', type: 'ellipse' },
  { open: '{', close: '}', type: 'diamond' }
];

function readLabel(statement, shape, maxLength, fail) {
  const body = statement.slice(shape.open.length);
  const quoted = /^\s*"([^"]*)"\s*/.exec(body);
  const end = quoted ? quoted[0].length : body.indexOf(shape.close);
  if (end < 0 || !body.startsWith(shape.close, end)) {
    fail('Close the label with ' + shape.close + '.');
  }
  const label = (quoted ? quoted[1] : body.slice(0, end)).trim();
  if (!label || label.length > maxLength) {
    fail('Use a label of 1 to ' + maxLength + ' characters.');
  }
  if ((!quoted && (/[[\]{}()"\\]/.test(label) || /^\/|\/$/.test(label))) ||
      /[\x00-\x08\x0b-\x1f\x7f]|<[/!a-z][^>]*>|(?:&|#)#?[a-z0-9]+;/i.test(label) ||
      label.includes('`')) {
    fail('Use plain-text labels and shapes such as a["Label"], a(("Label")), or a{"Label"}.');
  }
  return { label, rest: body.slice(end + shape.close.length).trimStart() };
}

function validateId(id, fail) {
  if (!id || id.length > MAX_ID_LENGTH || RESERVED_IDS.has(id)) {
    fail('Use an ID of up to 48 letters, digits, underscores, or hyphens, starting with a letter, digit, or underscore. Mermaid keywords are reserved.');
  }
}

export function parseMermaidFlowchart(source) {
  if (typeof source !== 'string' || source.length > MAX_MERMAID_LENGTH) {
    throw new Error('Pass Mermaid flowchart text of at most ' + MAX_MERMAID_LENGTH + ' characters.');
  }
  const lines = source.split(/\r\n?|\n/).map((text, index) => ({
    text: text.trim(), number: index + 1
  })).filter(line => line.text);
  if (lines[0]?.text === '```mermaid') {
    if (lines.at(-1).text !== '```') {
      throw new Error('Close the Mermaid code fence or pass the flowchart text directly.');
    }
    lines.shift();
    lines.pop();
  }

  const ids = new Set();
  const nodes = new Map();
  const edges = [];
  const zones = [];
  const zoneByNode = new Map();
  const implicitEdgeCounts = new Map();
  let direction;
  let activeZone;

  function reserveId(id, fail) {
    if (ids.has(id)) fail('Use a unique node, arrow, or subgraph ID. "' + id + '" is already in use.');
    ids.add(id);
  }

  function readNode(statement, fail) {
    const id = ID.exec(statement)?.[0];
    validateId(id, fail);
    let rest = statement.slice(id.length).trimStart();
    const shape = SHAPES.find(candidate => rest.startsWith(candidate.open));
    const previous = nodes.get(id);
    if (!previous) reserveId(id, fail);
    if (shape) {
      const parsed = readLabel(rest, shape, 72, fail);
      rest = parsed.rest;
      if (previous?.text && (previous.text !== parsed.label || previous.type !== shape.type)) {
        fail('Define the label and shape for "' + id + '" only once.');
      }
      nodes.set(id, { id, text: parsed.label, type: shape.type });
    } else if (!previous) {
      nodes.set(id, { id });
    }

    if (activeZone) {
      const existingZone = zoneByNode.get(id);
      if (existingZone && existingZone !== activeZone.id) {
        fail('Put node "' + id + '" in only one subgraph.');
      }
      zoneByNode.set(id, activeZone.id);
      activeZone.nodeIds.add(id);
    }
    return { id, rest };
  }

  for (const { text, number } of lines) {
    const fail = message => { throw new Error('Mermaid line ' + number + '. ' + message); };
    if (text.startsWith('%%')) {
      if (text.includes('%%{')) fail('Remove Mermaid directives.');
      continue;
    }
    const statement = text.endsWith(';') ? text.slice(0, -1).trimEnd() : text;
    if (!direction) {
      const header = /^(?:flowchart|graph)\s+(LR|TB|TD)$/.exec(statement);
      if (!header) fail('Start with flowchart LR, flowchart TB, or flowchart TD.');
      direction = header[1] === 'TD' ? 'TB' : header[1];
      continue;
    }
    if (statement === 'end') {
      if (!activeZone) fail('Use end to close a subgraph.');
      if (!activeZone.nodeIds.size) fail('Add at least one node to the subgraph.');
      activeZone = undefined;
      continue;
    }
    if (/^subgraph\s/.test(statement)) {
      if (activeZone) fail('Use flat subgraphs.');
      const body = statement.slice('subgraph'.length).trimStart();
      const id = ID.exec(body)?.[0];
      validateId(id, fail);
      const labelStatement = body.slice(id.length).trimStart();
      if (!labelStatement.startsWith('[')) fail('Use subgraph group["Label"].');
      const { label, rest } = readLabel(labelStatement, SHAPES[0], 48, fail);
      if (rest) fail('Start subgraph members on the following line.');
      reserveId(id, fail);
      activeZone = { id, label, nodeIds: new Set() };
      zones.push(activeZone);
      continue;
    }

    let from = readNode(statement, fail);
    while (from.rest) {
      const arrow = ARROW.exec(from.rest);
      if (!arrow) fail('Use standalone nodes or arrow chains with --> or -.->. For a stable arrow ID, use a edgeId@--> b.');
      const to = readNode(from.rest.slice(arrow[0].length).trimStart(), fail);
      if (from.id === to.id) fail('Connect two different nodes. Self-loops are unsupported.');
      let id = arrow[1];
      if (id) {
        validateId(id, fail);
      } else {
        const pair = from.id + '>' + to.id;
        const count = (implicitEdgeCounts.get(pair) || 0) + 1;
        implicitEdgeCounts.set(pair, count);
        id = 'edge_' + createHash('sha256').update(pair + ':' + count).digest('hex').slice(0, 16);
      }
      reserveId(id, fail);
      edges.push({ id, from: from.id, to: to.id, strokeStyle: arrow[2] === '-.->' ? 'dotted' : 'solid' });
      from = to;
    }
  }

  if (activeZone) throw new Error('Close subgraph "' + activeZone.id + '" with end.');
  if (!nodes.size) throw new Error('Pass a Mermaid flowchart with at least one node.');
  if (ids.size > MAX_ELEMENTS) {
    throw new Error('Use at most ' + MAX_ELEMENTS + ' Mermaid nodes, arrows, and subgraphs total.');
  }
  return {
    nodes: [...nodes.values()],
    edges,
    zones: zones.map(zone => ({ ...zone, nodeIds: [...zone.nodeIds] })),
    direction
  };
}
