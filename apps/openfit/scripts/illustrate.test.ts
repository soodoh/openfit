import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";
import { afterEach, describe, expect, it } from "vitest";
import { cutOut } from "./illustrations/image";

const scripts = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.dirname(scripts);
const script = path.join(scripts, "illustrate.ts");

const directories: string[] = [];
afterEach(() => {
	for (const directory of directories.splice(0)) {
		rmSync(directory, { recursive: true, force: true });
	}
});

function temporaryDirectory(): string {
	const directory = mkdtempSync(path.join(tmpdir(), "openfit-illustrate-"));
	directories.push(directory);
	return directory;
}

async function writeFixture(filePath: string): Promise<void> {
	await sharp(
		Buffer.from(
			'<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360">' +
				'<rect width="100%" height="100%" fill="#00ff00"/>' +
				'<rect x="280" y="100" width="80" height="200" fill="#a79db8"/>' +
				"</svg>",
		),
	)
		.png()
		.toFile(filePath);
}

function run(args: string[]) {
	return spawnSync("bun", [script, ...args], {
		cwd: appDir,
		encoding: "utf8",
	});
}

describe("illustrate CLI", () => {
	it.each([-50, 50])(
		"shifts an image by %i pixels without needing --",
		async (distance) => {
			const dir = temporaryDirectory();
			const input = path.join(dir, "in.png");
			const output = path.join(dir, "out.jpg");
			await writeFixture(input);

			const result = run(["shift", input, output, String(distance)]);

			expect(result.status).toBe(0);
			expect(result.stderr).toBe("");
			const moved = await cutOut(output);
			expect(moved.subject.left).toBeCloseTo(280 + distance, -1);
		},
	);

	it.each(["foo", "", "   ", "0x10"])(
		"reports a descriptive error when shift receives invalid distance %j",
		async (distance) => {
			const dir = temporaryDirectory();
			const input = path.join(dir, "in.png");
			const output = path.join(dir, "out.jpg");
			await writeFixture(input);

			const result = run(["shift", input, output, distance]);

			expect(result.status).toBe(1);
			expect(result.stderr).toContain("shift distance must be an integer");
		},
	);

	it("keeps hyphenated unquoted correction tokens in prompt", () => {
		const result = run([
			"prompt",
			"barbell-back-squat",
			"1",
			"-5",
			"degrees",
			"--no-lines",
		]);

		expect(result.status).toBe(0);
		expect(result.stderr).toBe("");
		expect(result.stdout).toContain("-5 degrees --no-lines");
	});

	it("parses --out for finish and writes webp assets", async () => {
		const dir = temporaryDirectory();
		const start = path.join(dir, "start.png");
		const end = path.join(dir, "end.png");
		const out = path.join(dir, "out");
		await writeFixture(start);
		await writeFixture(end);

		const result = run([
			"finish",
			"barbell-back-squat",
			start,
			end,
			"--out",
			out,
		]);

		expect(result.status).toBe(0);
		expect(result.stderr).toBe("");
		expect(existsSync(path.join(out, "barbell-back-squat", "1.webp"))).toBe(
			true,
		);
		expect(existsSync(path.join(out, "barbell-back-squat", "2.webp"))).toBe(
			true,
		);
		expect(existsSync(path.join(out, "barbell-back-squat", "thumb.webp"))).toBe(
			true,
		);
	});

	it("exits 2 with usage when finish has no image arguments", () => {
		const result = run(["finish", "barbell-back-squat"]);

		expect(result.status).toBe(2);
		expect(result.stderr).toContain("Usage:");
	});

	it("exits 1 when finish receives an unknown option", async () => {
		const dir = temporaryDirectory();
		const start = path.join(dir, "start.png");
		await writeFixture(start);

		const result = run(["finish", "barbell-back-squat", start, "--unknown"]);

		expect(result.status).toBe(1);
		expect(result.stderr).toContain("Unknown option");
	});
});
