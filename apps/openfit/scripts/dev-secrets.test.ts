import { mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { ensureDevSecret } from "./dev-secrets";

let dir = "";
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("ensureDevSecret", () => {
	it("creates a random read-only secret once and then reuses it", () => {
		dir = mkdtempSync(join(tmpdir(), "openfit-dev-secrets-"));
		const secretsDir = join(dir, ".secrets");
		const file = ensureDevSecret("better_auth_secret", secretsDir);
		expect(file).toBe(join(secretsDir, "better_auth_secret"));
		expect(statSync(file).mode & 0o777).toBe(0o400);
		const value = readFileSync(file, "utf8");
		expect(value.trim()).toMatch(/^[\w-]{64}$/);
		expect(ensureDevSecret("better_auth_secret", secretsDir)).toBe(file);
		expect(readFileSync(file, "utf8")).toBe(value);
	});
});
