// Container contract smoke test: runs the shipped image through the reference
// `deploy/compose.yaml` and checks the operator contract. Needs Docker; run it
// with `bun run test:smoke` (set OPENFIT_SMOKE_IMAGE to skip the image build).

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeAll, describe, expect, test } from "vitest";
import {
	type CommandResult,
	Deployment,
	type DeploymentOptions,
	ensureSmokeImage,
	generateSecret,
	REPO_ROOT,
	runCommand,
} from "./deployment";

let image = "";
const deployments: Deployment[] = [];

async function deploy(options: Omit<DeploymentOptions, "image"> = {}) {
	const deployment = await Deployment.create({ image, ...options });
	deployments.push(deployment);
	return deployment;
}

beforeAll(async () => {
	image = await ensureSmokeImage();
});

afterEach(async () => {
	for (const deployment of deployments.splice(0)) {
		await deployment.down();
	}
});

function expectNoSecretValues(output: string, values: Iterable<string>): void {
	for (const value of values) {
		expect(output).not.toContain(value);
	}
}

/** `Uid:` and `Gid:` lines of every process whose command line mentions `needle`. */
const PROCESS_IDS = `for p in /proc/[0-9]*; do
  if tr '\\0' ' ' < "$p/cmdline" 2>/dev/null | grep -q "$1"; then grep -E '^(Uid|Gid):' "$p/status"; fi
done`;

/** Runs a Bun script in the image with `input` as JSON on stdin, and parses what it prints. */
async function evalInImage(script: string, input: unknown): Promise<unknown> {
	const result = await runCommand(
		[
			"docker",
			"run",
			"--rm",
			"--interactive",
			"--network",
			"none",
			"--entrypoint",
			"bun",
			image,
			"-e",
			script,
		],
		{ stdin: JSON.stringify(input) },
	);
	expect(result.exitCode, result.stderr).toBe(0);
	return JSON.parse(result.stdout);
}

/** The version of each named package that `/app` resolves, or null when absent. */
const INSTALLED_VERSIONS = `
const { existsSync, readFileSync } = require("node:fs");
const versions = (await Bun.stdin.json()).map((name) => {
  const manifest = "/app/node_modules/" + name + "/package.json";
  return [name, existsSync(manifest) ? JSON.parse(readFileSync(manifest, "utf8")).version : null];
});
console.log(JSON.stringify(Object.fromEntries(versions)));
`;

/** The devDependencies installed although no production dependency depends on them. */
const STRAY_DEV_DEPENDENCIES = `
const { existsSync, readFileSync } = require("node:fs");
const { dirname, join } = require("node:path");
const { dependencies, devDependencies } = await Bun.stdin.json();
function findPackageDir(from, name) {
  for (let dir = from; ; dir = dirname(dir)) {
    const found = join(dir, "node_modules", name);
    if (existsSync(join(found, "package.json"))) return found;
    if (dir === "/") return null;
  }
}
const needed = new Set();
const queue = dependencies.map((name) => findPackageDir("/app", name));
for (const dir of queue) {
  if (!dir || needed.has(dir)) continue;
  needed.add(dir);
  const manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
  const names = Object.keys({ ...manifest.dependencies, ...manifest.optionalDependencies });
  queue.push(...names.map((name) => findPackageDir(dir, name)));
}
const stray = devDependencies.filter((name) => {
  const dir = findPackageDir("/app", name);
  return dir && !needed.has(dir);
});
console.log(JSON.stringify(stray));
`;

function readRepoFile(path: string): string {
	return readFileSync(join(REPO_ROOT, path), "utf8");
}

const appManifest = JSON.parse(readRepoFile("apps/openfit/package.json")) as {
	dependencies: Record<string, string>;
	devDependencies: Record<string, string>;
};

const productionDependencies = Object.keys(appManifest.dependencies);

/** The version `bun.lock` pins for each of OpenFit's direct production dependencies. */
function lockedVersions(): Record<string, string | undefined> {
	// bun.lock is JSON with trailing commas.
	const lock = JSON.parse(
		readRepoFile("bun.lock").replace(/,(?=\s*[}\]])/g, ""),
	) as { packages: Record<string, [specifier: string]> };
	return Object.fromEntries(
		productionDependencies.map((name) => {
			// A version that only OpenFit uses is keyed under its workspace.
			const [specifier] =
				lock.packages[`openfit/${name}`] ?? lock.packages[name] ?? [];
			return [name, specifier?.slice(specifier.lastIndexOf("@") + 1)];
		}),
	);
}

describe("image dependencies", () => {
	test("installs each direct production dependency at its bun.lock version", async () => {
		expect(
			await evalInImage(INSTALLED_VERSIONS, productionDependencies),
		).toEqual(lockedVersions());
	});

	test("installs no devDependency of its own accord", async () => {
		expect(
			await evalInImage(STRAY_DEV_DEPENDENCIES, {
				dependencies: productionDependencies,
				devDependencies: Object.keys(appManifest.devDependencies),
			}),
		).toEqual([]);
	});
});

describe("reference Compose deployment", () => {
	test("serves the probes as non-root 1000:1000 on a named volume", async () => {
		const deployment = await deploy();
		await deployment.up();

		const ready = await deployment.waitForProbe("/health/ready");
		expect(ready.headers.get("cache-control")).toBe("no-store");
		expect(await ready.json()).toEqual({ status: "ok" });

		const live = await deployment.waitForProbe("/health/live");
		expect(live.headers.get("cache-control")).toBe("no-store");
		expect(await live.json()).toEqual({ status: "ok" });

		const alias = await deployment.waitForProbe("/api/health");
		expect(await alias.json()).toEqual({ status: "ok" });

		// PID 1 is tini; the server is the bun process running scripts/start.js.
		for (const needle of ["tini", "scripts/start.js"]) {
			const ids = await deployment.exec([
				"sh",
				"-c",
				PROCESS_IDS,
				"ids",
				needle,
			]);
			expect(ids).toMatch(/^Uid:\s+1000\s+1000\s+1000\s+1000$/m);
			expect(ids).toMatch(/^Gid:\s+1000\s+1000\s+1000\s+1000$/m);
			expect(ids).not.toMatch(/^Uid:\s+0\s/m);
		}

		expect(
			(
				await deployment.exec([
					"stat",
					"-c",
					"%u:%g",
					"/data",
					"/data/openfit.db",
				])
			).trim(),
		).toBe("1000:1000\n1000:1000");

		const secretMounts = (await deployment.exec(["cat", "/proc/self/mounts"]))
			.split("\n")
			.filter((line) => line.split(" ")[1]?.startsWith("/run/secrets/"));
		expect(secretMounts.map((line) => line.split(" ")[1])).toEqual([
			"/run/secrets/better_auth_secret",
		]);
		for (const line of secretMounts) {
			expect(line.split(" ")[3]?.split(",")).toContain("ro");
		}

		const logs = await deployment.logs();
		expect(logs).toContain("[openfit] Starting server");
		expectNoSecretValues(logs, Object.values(deployment.secretValues));
	});
});

describe("fail-closed startup", () => {
	function expectAbortedStartup(
		result: CommandResult,
		deployment: Deployment,
		lines: string[],
		extraSecrets: string[] = [],
	) {
		const output = `${result.stdout}${result.stderr}`;
		expect(result.exitCode, output).toBe(1);
		expect(output).toContain("[openfit] Startup aborted (fail-closed):");
		for (const line of lines) {
			expect(output).toContain(line);
		}
		expect(output).not.toContain("Starting server");
		expectNoSecretValues(output, [
			...Object.values(deployment.secretValues),
			...extraSecrets,
		]);
	}

	test("refuses to start when the secret file is missing", async () => {
		const deployment = await deploy({
			// The operator forgot to list the secret under the service.
			override: () =>
				["services:", "  openfit:", "    secrets: !reset []"].join("\n"),
		});

		expectAbortedStartup(await deployment.run(), deployment, [
			"- OPENFIT_BETTER_AUTH_SECRET_FILE: Secret file is missing or cannot be accessed by the runtime UID/GID.",
		]);
	});

	test("refuses to start when the secret is too short", async () => {
		const deployment = await deploy({
			secrets: {
				better_auth_secret: {
					content: "Sh0rt-s3cret",
					uid: 1000,
					gid: 1000,
					mode: "0400",
				},
			},
		});

		expectAbortedStartup(await deployment.run(), deployment, [
			"- OPENFIT_BETTER_AUTH_SECRET_FILE: Secret value is too short (minimum 32 characters required).",
		]);
	});

	test("refuses a raw secret in the environment without printing it", async () => {
		const deployment = await deploy();
		const raw = generateSecret();

		expectAbortedStartup(
			await deployment.run(["--env", `BETTER_AUTH_SECRET=${raw}`]),
			deployment,
			[
				"- BETTER_AUTH_SECRET: Raw secrets in environment variables are forbidden; mount a read-only secret file and point OPENFIT_BETTER_AUTH_SECRET_FILE to it instead.",
			],
			[raw],
		);
	});

	test("refuses a data directory UID 1000 cannot write, without repairing it", async () => {
		// Created by root and never chowned, as an old root-run volume or `mkdir` leaves it.
		const deployment = await deploy({
			directories: { data: { uid: 0, gid: 0, mode: "0755" } },
			// Compose merges volumes by target, so this bind mount replaces the named volume.
			override: (stagePath) =>
				[
					"services:",
					"  openfit:",
					"    volumes:",
					"      - type: bind",
					`        source: ${stagePath}/data`,
					"        target: /data",
				].join("\n"),
		});

		expectAbortedStartup(await deployment.run(), deployment, [
			'- OPENFIT_DATA_DIR: Data directory "/data" is not writable by UID 1000.',
			"docker run --rm -v <volume>:/data alpine chown -R 1000:1000 /data",
		]);
		expect(await deployment.inspectStaged("data")).toEqual({
			owner: "0:0:755",
			entries: [],
		});
	});

	test("refuses to start on an empty /data while the old /app/data layout holds a database", async () => {
		const deployment = await deploy({
			directories: { legacy: { uid: 0, gid: 0, mode: "0755" } },
			files: {
				"legacy/openfit.db": { content: "", uid: 0, gid: 0, mode: "0644" },
			},
			// The pre-0.10 mount point, left in place after the upgrade.
			override: (stagePath) =>
				[
					"services:",
					"  openfit:",
					"    volumes:",
					"      - type: bind",
					`        source: ${stagePath}/legacy`,
					"        target: /app/data",
				].join("\n"),
		});

		expectAbortedStartup(await deployment.run(), deployment, [
			"- OPENFIT_DATA_DIR: Found a database at /app/data/openfit.db",
			"Change the volume mount from /app/data to /data",
		]);
	});
});
