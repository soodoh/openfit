/**
 * Runs the unused-file check of the `lint` script, with the repository's own
 * configuration, over a sample app, so a Knip upgrade or a config change can't
 * silently stop it reporting a file that only tests import.
 */
import { spawnSync } from "node:child_process";
import {
	copyFileSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const workspace = resolve(import.meta.dirname, "..");

const sample = {
	"src/router.tsx": 'import "./routeTree.gen";',
	"src/routeTree.gen.ts": 'import "./routes/index";',
	"src/routes/index.tsx": 'import "@/components/Screen";',
	"src/server.ts": "export default {};",
	"src/lib/startup-plugin.ts": "export default () => {};",
	"src/components/Screen.tsx": "export const Screen = () => null;",
	"src/components/Orphan.tsx": "export const Orphan = () => null;",
	"src/components/Orphan.test.tsx": 'import "./Orphan";\nimport "@/test/fake";',
	"src/test/fake.ts": "export const fake = 1;",
};

describe("unused file check", () => {
	let sandbox: string;

	beforeAll(() => {
		sandbox = mkdtempSync(join(tmpdir(), "unused-files-lint-"));
		for (const file of [
			"package.json",
			"knip.jsonc",
			"tsconfig.json",
			"vite.config.ts",
		]) {
			copyFileSync(join(workspace, file), join(sandbox, file));
		}
		symlinkSync(join(workspace, "node_modules"), join(sandbox, "node_modules"));
		for (const [file, source] of Object.entries(sample)) {
			mkdirSync(dirname(join(sandbox, file)), { recursive: true });
			writeFileSync(join(sandbox, file), source);
		}
	});
	afterAll(() => rmSync(sandbox, { recursive: true, force: true }));

	it("fails, naming only the component that nothing but a test imports", () => {
		const { scripts } = JSON.parse(
			readFileSync(join(workspace, "package.json"), "utf8"),
		) as { scripts: { lint: string } };
		const command = scripts.lint
			.split("&&")
			.map((part) => part.trim())
			.find((part) => part.includes("knip"));
		expect(command).toBeDefined();

		const { status, stdout } = spawnSync(`${command} --reporter=json`, {
			cwd: sandbox,
			encoding: "utf8",
			env: {
				...process.env,
				PATH: `${join(workspace, "node_modules/.bin")}:${process.env.PATH}`,
			},
			shell: true,
		});

		expect(status).toBe(1);
		const { issues } = JSON.parse(stdout) as {
			issues: { file: string }[];
		};
		expect(issues.map(({ file }) => file)).toEqual([
			"src/components/Orphan.tsx",
		]);
	}, 60_000);
});
