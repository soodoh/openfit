import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
	type ConfigIssue,
	createConfigSource,
	InstanceConfigError,
	readSecretFromFile,
} from "./config-source";

const dir = mkdtempSync(join(tmpdir(), "openfit-config-source-"));
afterAll(() => {
	chmodSync(join(dir, "unreadable"), 0o600);
	rmSync(dir, { recursive: true, force: true });
});

function file(name: string, content: string | Buffer, mode = 0o400): string {
	const path = join(dir, name);
	writeFileSync(path, content);
	chmodSync(path, mode);
	return path;
}

function read(path: string, minLength = 1) {
	const issues: ConfigIssue[] = [];
	const value = readSecretFromFile("SECRET_FILE", path, { minLength }, issues);
	return { value, message: issues[0]?.message };
}

describe("readSecretFromFile", () => {
	it("strips trailing newlines only", () => {
		expect(read(file("newlines", "s3cret\r\n\n")).value).toBe("s3cret");
	});

	it.each([
		["relative/path", "Secret file path must be an absolute path."],
		[
			join(dir, "missing"),
			"Secret file is missing or cannot be accessed by the runtime UID/GID.",
		],
	])("refuses %s", (path, message) => {
		expect(read(path)).toEqual({ value: null, message });
	});

	it("refuses a directory", () => {
		const path = join(dir, "a-directory");
		mkdirSync(path);
		expect(read(path).message).toBe(
			"Secret file path must point to a regular file.",
		);
	});

	it("refuses a file without read permission bits", () => {
		expect(read(file("unreadable", "s3cret", 0o200)).message).toBe(
			"Secret file is not readable (no read permission bits set).",
		);
	});

	it("refuses a file over 64 KiB", () => {
		expect(read(file("huge", Buffer.alloc(64 * 1024 + 1, "a"))).message).toBe(
			"Secret file exceeds maximum allowed size (65536 bytes).",
		);
	});

	it.each([
		["empty", "\n", "Secret file is empty or contains only whitespace."],
		[
			"padded",
			" s3cret",
			"Secret file must not have leading or trailing whitespace.",
		],
		[
			"multiline",
			"line-one\nline-two",
			"Secret file must contain a single-line value with no control characters.",
		],
	])("refuses a %s value", (name, content, message) => {
		expect(read(file(name, content))).toEqual({ value: null, message });
	});

	it("enforces the minimum length without echoing the value", () => {
		const { value, message } = read(file("short", "short-value"), 32);
		expect(value).toBeNull();
		expect(message).toBe(
			"Secret value is too short (minimum 32 characters required).",
		);
	});
});

describe("createConfigSource", () => {
	it("treats blank values as unset and trims the rest", () => {
		const source = createConfigSource({ NEW: "  ", OTHER: " value " });
		expect(source.setting("NEW")).toBeUndefined();
		expect(source.setting("OTHER")).toBe("value");
		expect(source.names()).toEqual(["OTHER"]);
	});

	it("falls back to a deprecated name with a warning and remembers the source", () => {
		const source = createConfigSource({ OLD: "value" });
		expect(source.setting("NEW", "OLD")).toBe("value");
		expect(source.sourceOf("NEW")).toBe("OLD");
		expect(source.sourceOf("OTHER")).toBe("OTHER");
		expect(source.warnings).toHaveLength(1);
	});

	it("prefers the new name and accepts an identical old value silently", () => {
		const source = createConfigSource({ NEW: "value", OLD: "value" });
		expect(source.setting("NEW", "OLD")).toBe("value");
		expect(source.issues).toEqual([]);
		expect(source.warnings).toEqual([]);
	});

	it("requires a secret file only when asked to", () => {
		const source = createConfigSource({});
		expect(source.secret("OPTIONAL", { minLength: 1 })).toBeNull();
		expect(source.issues).toEqual([]);
		expect(
			source.secret("REQUIRED", { minLength: 1, required: true }),
		).toBeNull();
		expect(source.issues).toEqual([
			{
				variable: "REQUIRED_FILE",
				message: "Required secret file path is missing.",
			},
		]);
	});

	it("reads a secret through its *_FILE variable", () => {
		const source = createConfigSource({
			TOKEN_FILE: file("token", "token-value"),
		});
		expect(source.hasSecret("TOKEN")).toBe(true);
		expect(source.secret("TOKEN", { minLength: 1 })).toBe("token-value");
	});
});

describe("InstanceConfigError", () => {
	it("lists every issue and keeps the warnings", () => {
		const error = new InstanceConfigError(
			[
				{ variable: "A", message: "first" },
				{ variable: "B", message: "second" },
			],
			["warning"],
		);
		expect(error.message).toBe(
			"Invalid OpenFit configuration:\n- A: first\n- B: second",
		);
		expect(error.warnings).toEqual(["warning"]);
		expect(new InstanceConfigError([]).warnings).toEqual([]);
	});
});
