// Harness for the container smoke tests.
//
// Each Deployment is one Compose project built from the reference
// `deploy/compose.yaml` plus an optional override. Secret files and bind-mounted
// directories are staged on the Docker daemon's host through a short-lived root
// helper container, so ownership and modes are exact on any daemon (a Linux
// runner, or a VM that shares no host paths), and secret values never appear in
// a command line.

import { spawn } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { remoteDaemonHost } from "../remote-daemon";

export const REPO_ROOT = resolve(
	fileURLToPath(new URL(".", import.meta.url)),
	"../../../..",
);
export const REFERENCE_COMPOSE_FILE = join(REPO_ROOT, "deploy/compose.yaml");
export const SERVICE = "openfit";
export const CONTAINER_PORT = 3000;
export const RUNTIME_UID = 1000;
export const RUNTIME_GID = 1000;

/** Compose secret names the reference file mounts at `/run/secrets/<name>`. */
export const SECRET_NAMES = ["better_auth_secret"] as const;
export type SecretName = (typeof SECRET_NAMES)[number];

export const SMOKE_ORIGIN = "https://openfit.smoke.invalid";
const STAGE_ROOT = process.env.OPENFIT_SMOKE_STAGE_ROOT ?? "/tmp/openfit-smoke";

const REMOTE_HOST = remoteDaemonHost(process.env.DOCKER_HOST);

// Every deployment skips the exercise image downloads, so no test waits for
// 1,700 images from the network.
const BASE_OVERRIDE = [
	"services:",
	`  ${SERVICE}:`,
	"    environment:",
	'      OPENFIT_SKIP_EXERCISE_IMAGE_DOWNLOADS: "true"',
	// The reference file publishes on loopback, which is out of reach on a remote
	// daemon: there, publish a random port on its network interfaces instead.
	...(REMOTE_HOST
		? ["    ports: !override", `      - "${CONTAINER_PORT}"`]
		: []),
].join("\n");

export interface CommandResult {
	readonly exitCode: number;
	readonly stdout: string;
	readonly stderr: string;
}

export interface StagedFile {
	readonly content: string;
	readonly uid: number;
	readonly gid: number;
	/** Octal mode, e.g. "0400". */
	readonly mode: string;
}

export interface StagedDirectory {
	readonly uid: number;
	readonly gid: number;
	readonly mode: string;
}

export interface DeploymentOptions {
	readonly image: string;
	/** Replaces the default generated secret files (1000:1000, 0400, 48 random bytes). */
	readonly secrets?: Partial<Record<SecretName, StagedFile>>;
	/** Directories to stage under the project's stage path, e.g. a bind-mounted data dir. */
	readonly directories?: Readonly<Record<string, StagedDirectory>>;
	/** Files to stage under the project's stage path. */
	readonly files?: Readonly<Record<string, StagedFile>>;
	/** Compose override YAML applied after the reference file, given the project's stage path. */
	readonly override?: (stagePath: string) => string;
}

export function generateSecret(): string {
	return randomBytes(48).toString("base64url");
}

export function runCommand(
	cmd: readonly string[],
	options: {
		readonly env?: Record<string, string | undefined>;
		readonly stdin?: string;
		readonly timeoutMs?: number;
	} = {},
): Promise<CommandResult> {
	return new Promise((resolvePromise, reject) => {
		const [file = "", ...args] = cmd;
		const child = spawn(file, args, {
			env: options.env ?? process.env,
			stdio: [options.stdin === undefined ? "ignore" : "pipe", "pipe", "pipe"],
			timeout: options.timeoutMs,
		});
		let stdout = "";
		let stderr = "";
		child.stdout?.on("data", (chunk: Buffer) => {
			stdout += chunk.toString();
		});
		child.stderr?.on("data", (chunk: Buffer) => {
			stderr += chunk.toString();
		});
		child.once("error", reject);
		child.once("close", (code) => {
			resolvePromise({ exitCode: code ?? 1, stdout, stderr });
		});
		if (options.stdin !== undefined) {
			child.stdin?.end(options.stdin);
		}
	});
}

async function mustRun(
	cmd: readonly string[],
	options?: Parameters<typeof runCommand>[1],
): Promise<CommandResult> {
	const result = await runCommand(cmd, options);
	if (result.exitCode !== 0) {
		throw new Error(
			`\`${cmd.join(" ")}\` exited ${result.exitCode}:\n${result.stderr}`,
		);
	}
	return result;
}

let smokeImage: Promise<string> | undefined;

/**
 * Returns the image under test: `OPENFIT_SMOKE_IMAGE` when set (CI builds it with
 * a layer cache), otherwise a fresh `docker build` of this checkout tagged per
 * worktree. Built once per test process.
 */
export function ensureSmokeImage(): Promise<string> {
	smokeImage ??= resolveSmokeImage();
	return smokeImage;
}

async function resolveSmokeImage(): Promise<string> {
	const provided = process.env.OPENFIT_SMOKE_IMAGE;
	if (provided) {
		await mustRun([
			"docker",
			"image",
			"inspect",
			"--format",
			"{{.Id}}",
			provided,
		]);
		return provided;
	}
	const worktreeId = createHash("sha256")
		.update(REPO_ROOT)
		.digest("hex")
		.slice(0, 12);
	const tag = `openfit-smoke:local-${worktreeId}`;
	await mustRun(
		[
			"docker",
			"build",
			"--tag",
			tag,
			"--file",
			join(REPO_ROOT, "apps/openfit/Dockerfile"),
			REPO_ROOT,
		],
		{ timeoutMs: 900_000 },
	);
	return tag;
}

export class Deployment {
	readonly project: string;
	/** The project's stage path on the Docker daemon host. */
	readonly stagePath: string;
	readonly secretValues: Readonly<Record<SecretName, string>>;
	readonly #helperImage: string;
	readonly #composeFiles: string[];
	readonly #env: Record<string, string | undefined>;
	readonly #clientDir: string;
	/** Values that `redactedLogs` never prints. */
	readonly #sensitive: Set<string>;

	private constructor(fields: {
		project: string;
		image: string;
		composeFiles: string[];
		env: Record<string, string | undefined>;
		clientDir: string;
		secretValues: Record<SecretName, string>;
	}) {
		this.project = fields.project;
		this.stagePath = `${STAGE_ROOT}/${fields.project}`;
		this.#helperImage = fields.image;
		this.#composeFiles = fields.composeFiles;
		this.#env = fields.env;
		this.#clientDir = fields.clientDir;
		this.secretValues = fields.secretValues;
		this.#sensitive = new Set(Object.values(fields.secretValues));
	}

	static async create(options: DeploymentOptions): Promise<Deployment> {
		const project = `openfit-smoke-${randomUUID().slice(0, 8)}`;
		const stagePath = `${STAGE_ROOT}/${project}`;
		const clientDir = await mkdtemp(join(tmpdir(), `${project}-`));
		const baseOverridePath = join(clientDir, "compose.smoke.yaml");
		await writeFile(baseOverridePath, BASE_OVERRIDE);
		const composeFiles = [REFERENCE_COMPOSE_FILE, baseOverridePath];
		if (options.override) {
			const overridePath = join(clientDir, "compose.override.yaml");
			await writeFile(overridePath, options.override(stagePath));
			composeFiles.push(overridePath);
		}

		const secretFiles = Object.fromEntries(
			SECRET_NAMES.map((name) => [
				name,
				options.secrets?.[name] ?? {
					content: generateSecret(),
					uid: RUNTIME_UID,
					gid: RUNTIME_GID,
					mode: "0400",
				},
			]),
		) as Record<SecretName, StagedFile>;

		// Only the variables Compose needs: the developer's own OPENFIT_* settings
		// must not leak into the deployment under test.
		const env: Record<string, string | undefined> = {
			PATH: process.env.PATH,
			HOME: process.env.HOME,
			DOCKER_HOST: process.env.DOCKER_HOST,
			DOCKER_TLS_VERIFY: process.env.DOCKER_TLS_VERIFY,
			DOCKER_CERT_PATH: process.env.DOCKER_CERT_PATH,
			DOCKER_CONTEXT: process.env.DOCKER_CONTEXT,
			DOCKER_CONFIG: process.env.DOCKER_CONFIG,
			OPENFIT_IMAGE: options.image,
			OPENFIT_ORIGIN: SMOKE_ORIGIN,
			OPENFIT_HTTP_PORT: "0",
			OPENFIT_SECRETS_DIR: `${stagePath}/secrets`,
		};

		const deployment = new Deployment({
			project,
			image: options.image,
			composeFiles,
			clientDir,
			env,
			secretValues: Object.fromEntries(
				SECRET_NAMES.map((name) => [name, secretFiles[name].content]),
			) as Record<SecretName, string>,
		});

		await deployment.#stage("", { uid: 0, gid: 0, mode: "0755" });
		await deployment.#stage("secrets", { uid: 0, gid: 0, mode: "0755" });
		for (const name of SECRET_NAMES) {
			await deployment.stageFile(`secrets/${name}`, secretFiles[name]);
		}
		for (const [path, dir] of Object.entries(options.directories ?? {})) {
			await deployment.#stage(path, dir);
		}
		for (const [path, file] of Object.entries(options.files ?? {})) {
			await deployment.stageFile(path, file);
		}
		return deployment;
	}

	/** Runs a shell script as root in a helper container with the stage root at `/stage`. */
	async #helper(script: string, stdin?: string): Promise<CommandResult> {
		return mustRun(
			[
				"docker",
				"run",
				"--rm",
				...(stdin === undefined ? [] : ["--interactive"]),
				"--user",
				"0:0",
				"--network",
				"none",
				"--entrypoint",
				"sh",
				"--volume",
				`${STAGE_ROOT}:/stage`,
				this.#helperImage,
				"-euc",
				script,
			],
			{ stdin },
		);
	}

	#stagedPath(relative: string): string {
		if (relative.split("/").some((part) => part === "..")) {
			throw new Error(`Stage path must stay inside the project: ${relative}`);
		}
		return relative
			? `/stage/${this.project}/${relative}`
			: `/stage/${this.project}`;
	}

	async #stage(relative: string, dir: StagedDirectory): Promise<void> {
		const path = this.#stagedPath(relative);
		await this.#helper(
			`mkdir -p '${path}' && chown ${dir.uid}:${dir.gid} '${path}' && chmod ${dir.mode} '${path}'`,
		);
	}

	/** Writes a file on the daemon host; the content travels over stdin only. */
	async stageFile(relative: string, file: StagedFile): Promise<void> {
		const path = this.#stagedPath(relative);
		await this.#helper(
			`mkdir -p "$(dirname '${path}')" && cat > '${path}' && chown ${file.uid}:${file.gid} '${path}' && chmod ${file.mode} '${path}'`,
			file.content,
		);
	}

	/** `uid:gid:octal-mode` of a staged path, then its entries if it is a directory. */
	async inspectStaged(
		relative: string,
	): Promise<{ owner: string; entries: string[] }> {
		const path = this.#stagedPath(relative);
		const { stdout } = await this.#helper(
			`stat -c '%u:%g:%a' '${path}'; if [ -d '${path}' ]; then ls -A '${path}'; fi`,
		);
		const [owner = "", ...entries] = stdout.trim().split("\n").filter(Boolean);
		return { owner, entries };
	}

	compose(
		args: readonly string[],
		options?: { stdin?: string; timeoutMs?: number },
	): Promise<CommandResult> {
		const files = this.#composeFiles.flatMap((file) => ["--file", file]);
		return runCommand(
			["docker", "compose", "--project-name", this.project, ...files, ...args],
			{ env: this.#env, ...options },
		);
	}

	/**
	 * Replaces the running service with `image` the way an upgrade does: the
	 * containers go, while the named volume and the secret files stay.
	 */
	async switchImage(image: string): Promise<void> {
		const stopped = await this.compose(["down"]);
		if (stopped.exitCode !== 0) {
			throw new Error(`compose down failed:\n${stopped.stderr}`);
		}
		this.#env.OPENFIT_IMAGE = image;
		await this.up();
	}

	async up(): Promise<void> {
		const result = await this.compose(["up", "--detach", "--quiet-pull"]);
		if (result.exitCode !== 0) {
			throw new Error(`compose up failed:\n${result.stderr}`);
		}
	}

	/**
	 * Runs the service once in the foreground (no restart policy) and returns its
	 * exit code and output: the way to observe a startup that must fail closed.
	 */
	run(extraArgs: readonly string[] = []): Promise<CommandResult> {
		return this.compose(["run", "--rm", "--no-TTY", ...extraArgs, SERVICE], {
			timeoutMs: 120_000,
		});
	}

	async baseUrl(): Promise<string> {
		const result = await this.compose([
			"port",
			SERVICE,
			String(CONTAINER_PORT),
		]);
		const hostPort = result.stdout.trim().split("\n")[0];
		if (result.exitCode !== 0 || !hostPort) {
			throw new Error(
				`Could not resolve the published port:\n${result.stderr}`,
			);
		}
		if (!REMOTE_HOST) {
			return `http://${hostPort}`;
		}
		// Compose prints the wildcard address it bound, not one to connect to.
		const { port } = new URL(`http://${hostPort}`);
		return `http://${REMOTE_HOST}:${port}`;
	}

	/** Polls a probe path until it answers 200, failing with the service logs after the deadline. */
	async waitForProbe(path: string, timeoutMs = 120_000): Promise<Response> {
		const url = `${await this.baseUrl()}${path}`;
		const deadline = Date.now() + timeoutMs;
		let last = "no response";
		while (Date.now() < deadline) {
			try {
				const response = await fetch(url, {
					signal: AbortSignal.timeout(2_000),
				});
				if (response.ok) {
					return response;
				}
				last = `HTTP ${response.status}`;
			} catch (error) {
				last = error instanceof Error ? error.message : String(error);
			}
			await new Promise((done) => setTimeout(done, 500));
		}
		throw new Error(
			`${path} did not answer 200 within ${timeoutMs}ms (last: ${last}).\n${await this.redactedLogs()}`,
		);
	}

	/** Runs a command in the running service container, feeding it `stdin`. */
	async exec(command: readonly string[], stdin?: string): Promise<string> {
		const result = await this.compose(
			["exec", "--no-TTY", SERVICE, ...command],
			{ stdin },
		);
		if (result.exitCode !== 0) {
			throw new Error(`exec ${command.join(" ")} failed:\n${result.stderr}`);
		}
		return result.stdout;
	}

	async logs(): Promise<string> {
		const result = await this.compose([
			"logs",
			"--no-color",
			"--no-log-prefix",
			SERVICE,
		]);
		return `${result.stdout}${result.stderr}`;
	}

	/** Keeps a value the test made, such as a password, out of `redactedLogs`. */
	redact(value: string): void {
		this.#sensitive.add(value);
	}

	/** The service logs without secrets, safe to print when a test fails. */
	async redactedLogs(): Promise<string> {
		let logs = await this.logs();
		for (const value of this.#sensitive) {
			logs = logs.replaceAll(value, "[redacted]");
		}
		return logs;
	}

	/** Removes containers, the named volume, the staged files, and the client overrides. */
	async down(): Promise<void> {
		await this.compose([
			"down",
			"--volumes",
			"--remove-orphans",
			"--timeout",
			"5",
		]);
		await this.#helper(`rm -rf '${this.#stagedPath("")}'`);
		await rm(this.#clientDir, { recursive: true, force: true });
	}
}
