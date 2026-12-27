import { spawnSync } from "node:child_process";
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

// Runs the real `db:generate` script through `bun run`, with drizzle-kit and
// Biome replaced by fakes that record the arguments each one was given.

const { scripts } = JSON.parse(
	readFileSync(new URL("../package.json", import.meta.url), "utf8"),
) as { scripts: Record<string, string> };

const directories: string[] = [];
afterEach(() => {
	for (const directory of directories.splice(0)) {
		rmSync(directory, { recursive: true, force: true });
	}
});

function generate(args: string[], drizzleExitCode = 0) {
	const directory = mkdtempSync(path.join(tmpdir(), "openfit-db-generate-"));
	directories.push(directory);
	writeFileSync(
		path.join(directory, "package.json"),
		JSON.stringify({ scripts: { "db:generate": scripts["db:generate"] } }),
	);
	const bin = path.join(directory, "node_modules/.bin");
	mkdirSync(bin, { recursive: true });
	for (const [name, exitCode] of [
		["drizzle-kit", drizzleExitCode],
		["biome", 0],
	] as const) {
		const file = path.join(bin, name);
		writeFileSync(
			file,
			`#!/bin/sh\nprintf '%s\\n' "$@" > ${name}.args\nexit ${exitCode}\n`,
		);
		chmodSync(file, 0o755);
	}

	const { status } = spawnSync("bun", ["run", "db:generate", ...args], {
		cwd: directory,
	});

	const argumentsOf = (name: string) => {
		const file = path.join(directory, `${name}.args`);
		return existsSync(file)
			? readFileSync(file, "utf8").trimEnd().split("\n")
			: undefined;
	};
	return { status, argumentsOf };
}

describe("db:generate", () => {
	it("passes its arguments to drizzle-kit, then formats the migration metadata", () => {
		const { status, argumentsOf } = generate(["--name", "tmp check"]);

		expect(status).toBe(0);
		expect(argumentsOf("drizzle-kit")).toEqual([
			"generate",
			"--name",
			"tmp check",
		]);
		expect(argumentsOf("biome")).toEqual([
			"check",
			"--write",
			"db/migrations/meta",
		]);
	});

	it("fails with drizzle-kit's status and leaves the metadata alone when drizzle-kit fails", () => {
		const { status, argumentsOf } = generate([], 3);

		expect(status).toBe(3);
		expect(argumentsOf("biome")).toBeUndefined();
	});
});
