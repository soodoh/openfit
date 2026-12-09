// Local development: runs a command with OPENFIT_BETTER_AUTH_SECRET_FILE pointing
// at a random secret in apps/openfit/.secrets/ (gitignored), created on first use.
// A value already set in the environment or .env.local wins.
//
//   bun scripts/dev-secrets.ts <command> [args...]
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SECRETS_DIR = fileURLToPath(new URL("../.secrets/", import.meta.url));

/** Creates the secret file if it is missing and returns its absolute path. */
export function ensureDevSecret(name: string, dir = SECRETS_DIR): string {
	const file = path.join(dir, name);
	if (!existsSync(file)) {
		mkdirSync(dir, { recursive: true, mode: 0o700 });
		writeFileSync(file, `${randomBytes(48).toString("base64url")}\n`, {
			mode: 0o400,
		});
	}
	return file;
}

if (import.meta.main) {
	const command = process.argv.slice(2);
	if (command.length === 0) {
		console.error("Usage: bun scripts/dev-secrets.ts <command> [args...]");
		process.exit(2);
	}
	const env = { ...process.env };
	if (env.NODE_ENV !== "production") {
		env.OPENFIT_BETTER_AUTH_SECRET_FILE ||=
			ensureDevSecret("better_auth_secret");
	}
	const [file = "", ...args] = command;
	const child = spawn(file, args, { env, stdio: "inherit" });
	for (const signal of ["SIGINT", "SIGTERM"] as const) {
		process.on(signal, () => child.kill(signal));
	}
	child.once("error", (error) => {
		console.error(error.message);
		process.exit(1);
	});
	child.once("exit", (code, signal) => {
		process.exit(code ?? (signal ? 1 : 0));
	});
}
