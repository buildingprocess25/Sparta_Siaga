import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), "utf8");
const controls = () => read("components/map/map-controls.tsx");

test("map controls use the shadcn ToggleGroup", () => {
  assert.match(controls(), /from "@\/components\/ui\/toggle-group"/);
});

test("map controls have no dark hardcoded fills or hex colours", () => {
  const source = controls();
  assert.doesNotMatch(source, /\bbg-(black|slate-9\d\d|zinc-9\d\d|neutral-9\d\d)\b/);
  assert.deepEqual(source.match(/#[0-9a-fA-F]{6}\b/g) ?? [], []);
});

test("crisis zone and weather radar toggles announce their state", () => {
  const source = controls();
  for (const label of ["Zona Krisis", "Radar Cuaca"]) {
    const index = source.indexOf(label);
    assert.ok(index >= 0, `${label} missing`);
    const before = source.slice(Math.max(0, index - 900), index);
    assert.match(before, /<Toggle\b|aria-pressed=/, `${label} has no pressed state`);
  }
});

test("weather section loads with a skeleton", () => {
  assert.match(read("components/map/store-weather-section.tsx"), /from "@\/components\/ui\/skeleton"/);
});
