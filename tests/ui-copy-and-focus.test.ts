import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8");

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) => {
    const rel = path.join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(rel);
    return /\.(tsx?)$/.test(entry.name) ? [rel] : [];
  });
}

// Lines that are only code comments are documentation, not copy shown to people.
const isCommentLine = (line: string) => /^\s*(\/\/|\*|\/\*|\{\/\*)/.test(line);

test("no em dash in user-facing copy under app/ and components/ (audit-001 No. 23)", () => {
  const offenders: string[] = [];
  for (const file of [...sourceFiles("app"), ...sourceFiles("components")]) {
    read(file)
      .split("\n")
      .forEach((line, i) => {
        if (line.includes("—") && !isCommentLine(line)) offenders.push(`${file}:${i + 1}`);
      });
  }
  assert.deepEqual(offenders, []);
});

test("no em dash in email subjects, approval labels or role descriptions", () => {
  for (const file of [
    "lib/approval-email-service.ts",
    "lib/distribution-service.ts",
    "lib/email-service.ts",
    "lib/notification-service.ts",
    "lib/role-catalog.ts",
  ]) {
    const offenders = read(file)
      .split("\n")
      .filter((line) => line.includes("—") && !isCommentLine(line));
    assert.deepEqual(offenders, [], file);
  }
});

test("controls with outline-none get a keyboard focus outline unless they draw their own (audit-001 No. 12)", () => {
  const css = read("app/globals.css");
  assert.match(
    css,
    /\.outline-none:focus-visible:not\(\[class\*="focus-visible:ring"\]\):not\(\[class\*="focus-visible:outline"\]\):not\(\[class\*="focus:ring"\]\) \{\s*outline: 2px solid var\(--ring\);/
  );
});
