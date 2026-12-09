import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { computeReleaseMetadata } from "./release-metadata";

const image = "ghcr.io/soodoh/openfit";
const sha = "0123456789abcdef0123456789abcdef01234567";
const created = "2026-01-01T00:00:00.000Z";

describe("computeReleaseMetadata", () => {
	it("tags an unreleased main build as edge, its commit, and main", () => {
		expect(
			computeReleaseMetadata({ image: `${image}/`, sha, created }),
		).toEqual({
			published: false,
			sha,
			shortSha: "0123456",
			version: "edge-0123456",
			created,
			tags: [`${image}:edge`, `${image}:sha-0123456`, `${image}:main`],
		});
	});

	it("adds the version, minor, major, and latest tags for a stable release", () => {
		const metadata = computeReleaseMetadata({
			image,
			sha: sha.toUpperCase(),
			releaseVersion: " 0.10.0 ",
			created,
		});
		expect(metadata.published).toBe(true);
		expect(metadata.version).toBe("0.10.0");
		expect(metadata.tags).toEqual([
			`${image}:edge`,
			`${image}:sha-0123456`,
			`${image}:main`,
			`${image}:0.10.0`,
			`${image}:0.10`,
			`${image}:0`,
			`${image}:latest`,
		]);
	});

	it("adds only the full version for a prerelease", () => {
		expect(
			computeReleaseMetadata({
				image,
				sha,
				releaseVersion: "1.2.3-rc.1+build.5",
			}).tags,
		).toEqual([
			`${image}:edge`,
			`${image}:sha-0123456`,
			`${image}:main`,
			`${image}:1.2.3-rc.1`,
		]);
	});

	it("defaults the creation time to now", () => {
		expect(
			Number.isNaN(Date.parse(computeReleaseMetadata({ image, sha }).created)),
		).toBe(false);
	});

	it.each([
		[{ image: " ", sha }, "Container image name must be non-empty."],
		[{ image, sha: "not-a-sha" }, 'Invalid git commit SHA "not-a-sha".'],
		[
			{ image, sha, branch: "feat/x" },
			'Branch "feat/x" is not a valid image tag.',
		],
		[
			{ image, sha, releaseVersion: "0.0.0" },
			"Refusing to publish unreleased placeholder version 0.0.0.",
		],
		[
			{ image, sha, releaseVersion: "v1.0" },
			'Invalid SemVer release version "v1.0".',
		],
	])("refuses %j", (input, message) => {
		expect(() => computeReleaseMetadata(input)).toThrow(message);
	});
});

describe("container base image", () => {
	it("pins the Bun version from the root package.json", () => {
		const root = new URL("../../../", import.meta.url);
		const packageManager = JSON.parse(
			readFileSync(new URL("package.json", root), "utf8"),
		).packageManager as string;
		const dockerfile = readFileSync(
			new URL("apps/openfit/Dockerfile", root),
			"utf8",
		);
		expect(dockerfile).toContain(
			`ARG BUN_VERSION=${packageManager.replace(/^bun@/, "")}\n`,
		);
	});
});
