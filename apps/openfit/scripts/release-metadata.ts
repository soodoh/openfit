// Container image tags and OCI metadata for one Release workflow run.
//
//   IMAGE_NAME=ghcr.io/soodoh/openfit RELEASE_SHA=<sha> RELEASE_VERSION=<version or empty> \
//     bun apps/openfit/scripts/release-metadata.ts
//
// Writes published, sha, short_sha, version, created, and tags_json to $GITHUB_OUTPUT
// (or prints them when unset).
import { appendFileSync } from "node:fs";

export interface ReleaseMetadataInput {
	readonly image: string;
	readonly sha: string;
	/** The openfit version this run released, or empty when it released none. */
	readonly releaseVersion?: string;
	/** The branch the image is built from; it is also published as a tag. */
	readonly branch?: string;
	readonly created?: string;
}

export interface ReleaseMetadata {
	readonly published: boolean;
	readonly sha: string;
	readonly shortSha: string;
	readonly version: string;
	readonly created: string;
	readonly tags: readonly string[];
}

const HEX_SHA_RE = /^[0-9a-f]{7,40}$/i;
const SEMVER_RE =
	/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

/**
 * Every run tags `edge`, `sha-<7>`, and the branch (`main`). A stable release adds
 * `X.Y.Z`, `X.Y`, `X`, and `latest`; a prerelease adds only `X.Y.Z-pre`.
 */
export function computeReleaseMetadata(
	input: ReleaseMetadataInput,
): ReleaseMetadata {
	const image = input.image.trim().replace(/\/+$/, "");
	if (!image) {
		throw new Error("Container image name must be non-empty.");
	}
	const sha = input.sha.trim().toLowerCase();
	if (!HEX_SHA_RE.test(sha)) {
		throw new Error(`Invalid git commit SHA "${input.sha}".`);
	}
	const shortSha = sha.slice(0, 7);
	const created = input.created ?? new Date().toISOString();
	const branch = input.branch?.trim() || "main";
	if (!/^[A-Za-z0-9_][A-Za-z0-9_.-]{0,127}$/.test(branch)) {
		throw new Error(`Branch "${branch}" is not a valid image tag.`);
	}

	const tags = [
		`${image}:edge`,
		`${image}:sha-${shortSha}`,
		`${image}:${branch}`,
	];
	const rawVersion = input.releaseVersion?.trim() ?? "";
	if (!rawVersion) {
		return {
			published: false,
			sha,
			shortSha,
			version: `edge-${shortSha}`,
			created,
			tags,
		};
	}
	if (rawVersion === "0.0.0") {
		throw new Error(
			"Refusing to publish unreleased placeholder version 0.0.0.",
		);
	}
	const match = SEMVER_RE.exec(rawVersion);
	if (!match) {
		throw new Error(`Invalid SemVer release version "${rawVersion}".`);
	}
	const [, major, minor, patch, prerelease] = match;
	if (prerelease) {
		const version = `${major}.${minor}.${patch}-${prerelease}`;
		return {
			published: true,
			sha,
			shortSha,
			version,
			created,
			tags: [...tags, `${image}:${version}`],
		};
	}
	const version = `${major}.${minor}.${patch}`;
	return {
		published: true,
		sha,
		shortSha,
		version,
		created,
		tags: [
			...tags,
			`${image}:${version}`,
			`${image}:${major}.${minor}`,
			`${image}:${major}`,
			`${image}:latest`,
		],
	};
}

if (import.meta.main) {
	const metadata = computeReleaseMetadata({
		image: process.env.IMAGE_NAME ?? "",
		sha: process.env.RELEASE_SHA ?? "",
		releaseVersion: process.env.RELEASE_VERSION,
		branch: process.env.RELEASE_BRANCH,
	});
	const lines = [
		`published=${metadata.published}`,
		`sha=${metadata.sha}`,
		`short_sha=${metadata.shortSha}`,
		`version=${metadata.version}`,
		`created=${metadata.created}`,
		`tags_json=${JSON.stringify(metadata.tags)}`,
	].join("\n");
	const output = process.env.GITHUB_OUTPUT;
	if (output) {
		appendFileSync(output, `${lines}\n`);
	}
	console.log(lines);
}
