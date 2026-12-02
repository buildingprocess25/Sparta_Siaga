import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8");
const css = read("app/globals.css");

function block(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `missing ${selector} block`);
  return css.slice(start, css.indexOf("\n}", start));
}

function tokenNames(body: string): string[] {
  return [...body.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]);
}

function listSourceFiles(dir: string): string[] {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) return listSourceFiles(rel);
    return /\.(tsx?|css)$/.test(entry.name) ? [rel] : [];
  });
}

test("light tokens use the SIAGA navy palette", () => {
  const light = block(":root");
  assert.match(light, /--primary:\s*#1D5AA6;/i);
  assert.match(light, /--sidebar:\s*#123B6D;/i);
  assert.match(light, /--background:\s*#f5f7fa;/i);
  assert.match(light, /--accent:\s*#EAF2FB;/i);
  assert.match(light, /--brand-yellow:\s*#F6C800;/i);
  assert.match(light, /--brand-red:\s*#D9272E;/i);
});

test("dark block defines every light token", () => {
  const dark = new Set(tokenNames(block(".dark")));
  const missing = tokenNames(block(":root")).filter((name) => name !== "--radius" && !dark.has(name));
  assert.deepEqual(missing, []);
});

test("domain tokens are mapped to Tailwind colors", () => {
  const theme = block("@theme inline");
  for (const name of [
    "incident-red",
    "incident-amber",
    "incident-green",
    "status-approved-bg",
    "status-approved-fg",
    "status-rejected-bg",
    "status-rejected-fg",
    "status-revision-bg",
    "status-revision-fg",
    "status-submitted-bg",
    "status-submitted-fg",
    "primary-hover",
    "primary-active",
    "brand-yellow",
    "brand-red",
  ]) {
    assert.match(theme, new RegExp(`--color-${name}:\\s*var\\(--${name}\\)`), name);
  }
});

test("type scale tokens exist", () => {
  const theme = block("@theme inline");
  for (const name of ["display", "headline", "title", "body", "label"]) {
    assert.match(theme, new RegExp(`--text-${name}:`), name);
  }
});

test("no Maintenance blue anywhere in app or components", () => {
  const offenders = [...listSourceFiles("app"), ...listSourceFiles("components")].filter((file) =>
    /#(0069a7|005a8f|004b77|00375c)\b/i.test(read(file))
  );
  assert.deepEqual(offenders, []);
});

test("Geist fonts replace Inter", () => {
  const layout = read("app/layout.tsx");
  assert.match(layout, /import \{[^}]*\bGeist\b[^}]*\bGeist_Mono\b[^}]*\} from "next\/font\/google"/);
  assert.doesNotMatch(layout, /\bInter\b/);
});

test("app shell has no hardcoded hex colours", () => {
  const matches = read("components/layout/incident-app-shell.tsx").match(/#[0-9a-fA-F]{6}\b/g) ?? [];
  assert.deepEqual(matches, []);
});

test("shadcn icon library is lucide", () => {
  assert.equal(JSON.parse(read("components.json")).iconLibrary, "lucide");
});
