import fs from 'node:fs';
import { builtinModules } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { buildApp } from './build-app.mjs';

const sourceDir = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(sourceDir, 'dist');
const runtimeDir = path.join(distDir, 'node-runtime');
const generatedFiles = [
  'index.html',
  'LICENSE',
  'README.txt',
  'THIRD-PARTY-NOTICES.txt',
  'mcp-app/server.mjs',
  'mcp-app/dist/excaliflow-mcp-app.html'
];
const runtimeReadme = `Efficient ExcaliFlow MCP runtime

Use Node.js 18 or later. Keep this folder together.
In your MCP client's stdio server configuration, set the command to
the absolute path to Node, and pass the absolute path to
mcp-app/server.mjs as the first argument.

For a persistent store outside this folder, append an argument like
--data_dir=/absolute/path/to/excaliflow-data or set EXCALIFLOW_DATA_DIR.
Pass the same path as your existing installation to keep its diagrams.
The runtime defaults to mcp-app/.data/diagrams inside this folder.

See LICENSE and THIRD-PARTY-NOTICES.txt for licensing.

Original ExcaliFlow source
https://github.com/Shubhamsaboo/awesome-llm-apps/tree/b3b6915e897d44f2721144ba325d317938eb8cc0/advanced_llm_apps/excaliflow
`;

function bundledPackageDirs(...metafiles) {
  const packageDirs = new Set();
  for (const metafile of metafiles) {
    for (const output of Object.values(metafile.outputs)) {
      for (const [input, { bytesInOutput }] of Object.entries(output.inputs)) {
        if (!bytesInOutput) continue;
        const parts = path.resolve(sourceDir, input).split(path.sep);
        const marker = parts.lastIndexOf('node_modules');
        if (marker < 0) continue;
        const packageDepth = parts[marker + 1].startsWith('@') ? 2 : 1;
        packageDirs.add(parts.slice(0, marker + 1 + packageDepth).join(path.sep));
      }
    }
  }
  return [...packageDirs].sort();
}

function thirdPartyNotices(...metafiles) {
  const fontLicense = fs.readFileSync(path.join(sourceDir, 'assets', 'Excalifont-OFL.txt'), 'utf8').trim();
  const notices = ['Third-party notices for Efficient ExcaliFlow', `Excalifont\n\n${fontLicense}`];
  for (const dir of bundledPackageDirs(...metafiles)) {
    const { name, version, license } = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    const files = fs.readdirSync(dir).filter(file => /^(licen[cs]e|copying|notice|copyright)([._-]|$)/i.test(file)).sort();
    if (!files.length) throw new Error(`No license or notice files found for ${name}@${version}`);
    const texts = files.map(file => `--- ${file} ---\n${fs.readFileSync(path.join(dir, file), 'utf8').trim()}`);
    notices.push(`${name}@${version} (${license})\n\n${texts.join('\n\n')}`);
  }
  return notices.join('\n\n') + '\n';
}

function checkGeneratedDirectory(dir, prefix = '') {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const relativePath = prefix + entry.name;
    if (entry.isDirectory() && generatedFiles.some(file => file.startsWith(relativePath + '/'))) {
      checkGeneratedDirectory(path.join(dir, entry.name), relativePath + '/');
    } else if (!entry.isFile() || !generatedFiles.includes(relativePath)) {
      throw new Error(`Move the existing bundle out of ${runtimeDir} before rebuilding. Found ${relativePath}.`);
    }
  }
}

async function packRuntime() {
  fs.mkdirSync(distDir, { recursive: true });
  const stageDir = fs.mkdtempSync(path.join(distDir, '.node-runtime-'));
  const bundleDir = path.join(stageDir, 'bundle');
  const previousDir = path.join(stageDir, 'previous');
  const appDir = path.join(bundleDir, 'mcp-app');
  try {
    const browserMetadata = await buildApp(path.join(appDir, 'dist'));
    const { metafile: serverMetadata } = await esbuild.build({
      absWorkingDir: sourceDir,
      entryPoints: ['server.mjs'],
      outfile: path.join(appDir, 'server.mjs'),
      bundle: true,
      platform: 'node',
      format: 'esm',
      target: 'node18',
      minify: true,
      metafile: true,
      banner: {
        js: '/*! Efficient ExcaliFlow modifies the original ExcaliFlow. This server is bundled and minified. */\n'
          + 'import {createRequire as __bundleCreateRequire} from "node:module";const require=__bundleCreateRequire(import.meta.url);'
      }
    });
    for (const output of Object.values(serverMetadata.outputs)) {
      for (const dependency of output.imports) {
        if (dependency.external && !dependency.path.startsWith('node:') && !builtinModules.includes(dependency.path)) {
          throw new Error(`Unexpected external runtime dependency: ${dependency.path}`);
        }
      }
    }
    fs.copyFileSync(path.join(sourceDir, '..', 'index.html'), path.join(bundleDir, 'index.html'));
    const adjacentLicense = path.join(sourceDir, '..', 'LICENSE');
    const projectLicense = fs.existsSync(adjacentLicense)
      ? adjacentLicense
      : path.join(sourceDir, '..', '..', '..', 'LICENSE');
    fs.copyFileSync(projectLicense, path.join(bundleDir, 'LICENSE'));
    fs.writeFileSync(path.join(bundleDir, 'README.txt'), runtimeReadme);
    fs.writeFileSync(path.join(bundleDir, 'THIRD-PARTY-NOTICES.txt'), thirdPartyNotices(serverMetadata, browserMetadata));

    const existing = fs.lstatSync(runtimeDir, { throwIfNoEntry: false });
    if (existing) {
      if (!existing.isDirectory()) throw new Error(`Expected a bundle directory at ${runtimeDir}`);
      checkGeneratedDirectory(runtimeDir);
      fs.renameSync(runtimeDir, previousDir);
    }
    try {
      fs.renameSync(bundleDir, runtimeDir);
    } catch (error) {
      if (existing) fs.renameSync(previousDir, runtimeDir);
      throw error;
    }
    fs.rmSync(previousDir, { recursive: true, force: true });
    const size = generatedFiles.reduce((total, file) => total + fs.statSync(path.join(runtimeDir, file)).size, 0);
    console.log(`Packed ${runtimeDir} (${size} bytes)`);
  } finally {
    fs.rmSync(bundleDir, { recursive: true, force: true });
    if (!fs.existsSync(previousDir)) fs.rmdirSync(stageDir);
  }
}

await packRuntime();
