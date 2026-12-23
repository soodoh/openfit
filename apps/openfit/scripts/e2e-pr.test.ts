import { execFileSync, spawnSync } from "node:child_process";
import {
	chmodSync,
	copyFileSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

// Runs the real e2e-pr.sh with Docker, curl and Playwright replaced by fakes, so
// each test sees which image and port a run would use.

const scripts = path.dirname(fileURLToPath(import.meta.url));
const realBun = execFileSync("bash", ["-c", "command -v bun"], {
	encoding: "utf8",
}).trim();

// `docker build` produces $FAKE_BUILD_ID; the first $FAKE_TAKEN_STARTS
// containers find their port taken.
const fakeDocker = `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$FAKE_STATE/docker"
case $1 in
  build)
    while (( $# )); do
      if [[ $1 == --iidfile ]]; then printf '%s' "$FAKE_BUILD_ID" > "$2"; fi
      shift
    done
    ;;
  create) echo container ;;
  start)
    echo start >> "$FAKE_STATE/starts"
    if (( $(wc -l < "$FAKE_STATE/starts") <= \${FAKE_TAKEN_STARTS:-0} )); then
      echo 'Bind for 127.0.0.1 failed: port is already allocated' >&2
      exit 1
    fi
    ;;
esac
`;
const fakeBun = `#!/usr/bin/env bash
if [[ $1 == run ]]; then
  printf '%s %s\\n' "$E2E_BASE_URL" "$OPENFIT_ORIGIN" >> "$FAKE_STATE/playwright"
  exit 0
fi
exec "$REAL_BUN" "$@"
`;

const directories: string[] = [];
afterEach(() => {
	for (const directory of directories.splice(0)) {
		rmSync(directory, { recursive: true, force: true });
	}
});

function temporaryDirectory(): string {
	const directory = mkdtempSync(path.join(tmpdir(), "openfit-e2e-pr-"));
	directories.push(directory);
	return directory;
}

/** A checkout of its own holding the runner, as each worktree does. */
function createWorktree(): string {
	const root = temporaryDirectory();
	const target = path.join(root, "apps/openfit/scripts");
	mkdirSync(target, { recursive: true });
	for (const file of ["e2e-pr.sh", "remote-daemon.ts"]) {
		copyFileSync(path.join(scripts, file), path.join(target, file));
	}
	execFileSync("git", ["init", "--quiet", root]);
	return root;
}

function run(
	args: string[] = [],
	options: { worktree?: string; env?: Record<string, string> } = {},
) {
	const worktree = options.worktree ?? createWorktree();
	const state = temporaryDirectory();
	const bin = temporaryDirectory();
	for (const [name, body] of [
		["docker", fakeDocker],
		["bun", fakeBun],
		["curl", "#!/usr/bin/env bash\n"],
		// The WebKit launch check succeeds, so the browsers stay on the host.
		// scripts/tests/e2e-pr.test.sh covers the browser container.
		["node", "#!/usr/bin/env bash\n"],
	] as const) {
		writeFileSync(path.join(bin, name), body);
		chmodSync(path.join(bin, name), 0o755);
	}
	const result = spawnSync(
		"bash",
		[path.join(worktree, "apps/openfit/scripts/e2e-pr.sh"), ...args],
		{
			cwd: worktree,
			encoding: "utf8",
			timeout: 20_000,
			env: {
				PATH: `${bin}:${process.env.PATH}`,
				HOME: state,
				FAKE_STATE: state,
				FAKE_BUILD_ID: "sha256:this-build",
				REAL_BUN: realBun,
				...options.env,
			},
		},
	);
	const lines = (name: string): string[] => {
		try {
			return readFileSync(path.join(state, name), "utf8").trim().split("\n");
		} catch {
			return [];
		}
	};
	const docker = lines("docker");
	const calls = (command: string) =>
		docker.filter((line) => line.startsWith(`${command} `));
	return {
		status: result.status,
		stdout: result.stdout,
		stderr: result.stderr,
		builds: calls("build"),
		/** The image and published port of every container created. */
		containers: calls("create").map((line) => ({
			image: line.split(" ").at(-1),
			publish: /--publish (\S+)/.exec(line)?.[1] ?? "",
		})),
		/** The `E2E_BASE_URL OPENFIT_ORIGIN` pairs Playwright ran with. */
		playwright: lines("playwright"),
	};
}

const reuseReference = (stdout: string) =>
	/--image (\S+)/.exec(stdout)?.[1] ?? "";

describe("e2e-pr.sh image", () => {
	it("tests the image its own build produced, not whatever a tag now names", () => {
		const result = run();

		expect(result.status, result.stderr).toBe(0);
		expect(result.containers.map(({ image }) => image)).toEqual([
			"sha256:this-build",
		]);
	});

	it("prints a reuse reference that belongs to this worktree alone", () => {
		const worktree = createWorktree();
		const first = run([], { worktree });
		const again = run([], { worktree });
		const other = run();

		const reference = reuseReference(first.stdout);
		expect(first.builds[0]).toContain(`--tag ${reference} `);
		expect(reuseReference(again.stdout)).toBe(reference);
		expect(reuseReference(other.stdout)).not.toBe(reference);
		expect(reference).toMatch(/^openfit:e2e-local-\d+$/);
	});

	it("uses an explicit --image without building", () => {
		const result = run(["--image", "openfit:e2e"]);

		expect(result.status, result.stderr).toBe(0);
		expect(result.builds).toEqual([]);
		expect(result.containers.map(({ image }) => image)).toEqual([
			"openfit:e2e",
		]);
	});
});

describe("e2e-pr.sh port", () => {
	/** The local port each run used, checked against every place that names it. */
	function localPort(result: ReturnType<typeof run>): number {
		const port = /:(\d+) /.exec(result.playwright[0] ?? "")?.[1];
		const url = `http://127.0.0.1:${port}`;
		expect(result.playwright).toEqual([`${url} ${url}`]);
		return Number(port);
	}

	const remote = { DOCKER_HOST: "tcp://192.0.2.1:2376" };

	const daemons = [
		["a local daemon", {}, "127.0.0.1:"],
		["a remote daemon", remote, ""],
	] as const;

	it.each(daemons)("chooses a free port with %s", (_, env, address) => {
		const result = run([], { env });

		expect(result.status, result.stderr).toBe(0);
		const port = localPort(result);
		expect(port).not.toBe(3100);
		expect(result.containers.at(-1)?.publish).toBe(`${address}${port}:3000`);
	});

	it.each(daemons)(
		"chooses another port when %s has that one taken",
		(_, env) => {
			const result = run([], { env: { ...env, FAKE_TAKEN_STARTS: "3" } });

			expect(result.status, result.stderr).toBe(0);
			const published = result.containers.map(({ publish }) => publish);
			expect(published).toHaveLength(4);
			// Random, so one repeat is possible; four alike are not.
			expect(new Set(published).size).toBeGreaterThan(1);
			expect(published.at(-1)).toContain(`${localPort(result)}:3000`);
		},
	);

	it("gives up when every port it chooses is taken", () => {
		const result = run([], { env: { FAKE_TAKEN_STARTS: "100" } });

		expect(result.status).toBe(1);
		expect(result.containers).toHaveLength(5);
		expect(result.playwright).toEqual([]);
	});

	it("keeps an explicit --port, and fails if it is taken", () => {
		const free = run(["--port", "3110"]);
		const taken = run(["--port", "3110"], {
			env: { FAKE_TAKEN_STARTS: "1" },
		});

		expect(localPort(free)).toBe(3110);
		expect(taken.status).toBe(1);
		expect(taken.containers).toHaveLength(1);
		expect(taken.stderr).toContain("port is already allocated");
	});
});
