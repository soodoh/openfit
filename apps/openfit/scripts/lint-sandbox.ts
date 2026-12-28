/**
 * Runs Biome with the repository's own configuration over sample source, so a
 * Biome upgrade or a config change can't silently turn a plugin rule off.
 */
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterAll, beforeAll } from "vitest";

const repositoryRoot = resolve(import.meta.dirname, "../../..");
const biome = createRequire(import.meta.url).resolve(
	"@biomejs/biome/bin/biome",
);

/**
 * Sets up a copy of the lint configuration for the calling test file. The
 * returned function lints `lines` as `file` and gives the first line of each
 * statement or call reported under `category`, with the diagnostic's message.
 */
export function createRuleSandbox(
	file: string,
	category: string,
): (...lines: string[]) => { line: string; message: string }[] {
	let sandbox: string;

	beforeAll(() => {
		sandbox = mkdtempSync(join(tmpdir(), "rule-lint-"));
		for (const path of ["biome.json", "scripts/biome"]) {
			cpSync(join(repositoryRoot, path), join(sandbox, path), {
				recursive: true,
			});
		}
	});
	afterAll(() => rmSync(sandbox, { recursive: true, force: true }));

	return (...lines) => {
		mkdirSync(dirname(join(sandbox, file)), { recursive: true });
		writeFileSync(join(sandbox, file), lines.join("\n"));
		const { stdout } = spawnSync(
			process.execPath,
			[biome, "lint", "--vcs-enabled=false", "--reporter=json", file],
			{ cwd: sandbox, encoding: "utf8" },
		);
		const { diagnostics } = JSON.parse(stdout) as {
			diagnostics: {
				category: string;
				message: string;
				location: { start: { line: number } };
			}[];
		};
		return diagnostics
			.filter((diagnostic) => diagnostic.category === category)
			.map(({ location, message }) => ({
				line: lines[location.start.line - 1].trim(),
				message,
			}));
	};
}

/** `createRuleSandbox` for what the plugins report. */
export function createPluginSandbox(
	file: string,
): (...lines: string[]) => { line: string; message: string }[] {
	return createRuleSandbox(file, "plugin");
}

/** `createPluginSandbox`, for tests that only care which lines are reported. */
export function createLintSandbox(
	file: string,
): (...lines: string[]) => string[] {
	const diagnose = createPluginSandbox(file);
	return (...lines) => diagnose(...lines).map(({ line }) => line);
}
