import fs from "node:fs/promises";
import path from "node:path";
import { nanoid } from "nanoid";
import { getStorageConfig } from "@/lib/config";

const MIME_TYPES = {
	"image/gif": "gif",
	"image/jpeg": "jpg",
	"image/png": "png",
	"image/webp": "webp",
} as const;

const MIME_TYPES_BY_EXTENSION: Record<string, string> = Object.fromEntries(
	Object.entries(MIME_TYPES).map(([mimeType, extension]) => [
		extension,
		mimeType,
	]),
);

export const MAX_UPLOAD_SIZE_BYTES = 5 * 1024 * 1024;
export const UPLOAD_URL_PREFIX = "/api/uploads/";

export class UploadValidationError extends Error {
	constructor(
		message: string,
		public readonly status: number,
	) {
		super(message);
		this.name = "UploadValidationError";
	}
}

function getAllowedMimeType(mimeType: string): keyof typeof MIME_TYPES | null {
	return mimeType in MIME_TYPES ? (mimeType as keyof typeof MIME_TYPES) : null;
}

function isEnoentError(error: unknown): boolean {
	return error instanceof Error && "code" in error && error.code === "ENOENT";
}

function resolveUploadsDir(uploadsDir?: string): string {
	return uploadsDir ?? getStorageConfig().uploadsDir;
}

export function validateUploadFile(file: { size: number; type: string }): {
	extension: (typeof MIME_TYPES)[keyof typeof MIME_TYPES];
	mimeType: keyof typeof MIME_TYPES;
} {
	const mimeType = getAllowedMimeType(file.type);
	if (!mimeType) {
		throw new UploadValidationError(
			"Invalid file type. Only JPEG, PNG, GIF, and WebP images are allowed.",
			400,
		);
	}

	if (file.size > MAX_UPLOAD_SIZE_BYTES) {
		throw new UploadValidationError(
			"File too large. Maximum size is 5MB.",
			413,
		);
	}

	return {
		extension: MIME_TYPES[mimeType],
		mimeType,
	};
}

export function buildUploadFilename(
	mimeType: string,
	createId: () => string,
): string {
	const normalizedMimeType = getAllowedMimeType(mimeType);
	if (!normalizedMimeType) {
		throw new UploadValidationError(
			"Invalid file type. Only JPEG, PNG, GIF, and WebP images are allowed.",
			400,
		);
	}

	return `${createId()}.${MIME_TYPES[normalizedMimeType]}`;
}

export function buildUploadUrl(filename: string): string {
	return `${UPLOAD_URL_PREFIX}${filename}`;
}

export function resolveUploadPath(
	uploadDir: string,
	requestedPath: string,
): string | null {
	if (path.isAbsolute(requestedPath)) {
		return null;
	}

	const normalizedPath = requestedPath.replace(/^[/\\]+/, "");
	if (!normalizedPath || normalizedPath === ".") {
		return null;
	}

	const resolvedUploadDir = path.resolve(uploadDir);
	const resolvedPath = path.resolve(resolvedUploadDir, normalizedPath);
	const relativePath = path.relative(resolvedUploadDir, resolvedPath);

	if (
		!relativePath ||
		relativePath.startsWith("..") ||
		path.isAbsolute(relativePath)
	) {
		return null;
	}

	return resolvedPath;
}

export function resolveUploadUrlPath(
	uploadsDir: string,
	imageUrl: string,
): string | null {
	if (!imageUrl.startsWith(UPLOAD_URL_PREFIX)) {
		return null;
	}
	return resolveUploadPath(
		uploadsDir,
		imageUrl.slice(UPLOAD_URL_PREFIX.length),
	);
}

export function getUploadContentType(filename: string): string {
	const extension = path.extname(filename).slice(1).toLowerCase();
	return MIME_TYPES_BY_EXTENSION[extension] ?? "application/octet-stream";
}

export async function saveUploadedFile(
	file: File,
	options?: { uploadsDir?: string; createId?: () => string },
): Promise<{ path: string; filename: string }> {
	const { mimeType } = validateUploadFile(file);
	const filename = buildUploadFilename(mimeType, options?.createId ?? nanoid);
	const uploadsDir = resolveUploadsDir(options?.uploadsDir);
	const filepath = resolveUploadPath(uploadsDir, filename);
	if (!filepath) {
		throw new Error("Failed to prepare upload destination");
	}
	await fs.mkdir(uploadsDir, { recursive: true });
	const buffer = Buffer.from(await file.arrayBuffer());
	await fs.writeFile(filepath, buffer);
	return {
		path: buildUploadUrl(filename),
		filename,
	};
}

export async function readUploadedFile(
	filename: string,
	options?: { uploadsDir?: string },
): Promise<{ body: Buffer; contentType: string } | null> {
	const uploadsDir = resolveUploadsDir(options?.uploadsDir);
	const filepath = resolveUploadPath(uploadsDir, filename);
	if (!filepath) {
		return null;
	}
	try {
		const body = await fs.readFile(filepath);
		return {
			body,
			contentType: getUploadContentType(filename),
		};
	} catch (error) {
		if (isEnoentError(error)) {
			return null;
		}
		throw error;
	}
}

export async function deleteUploadedFile(
	filename: string,
	options?: { uploadsDir?: string },
): Promise<"deleted" | "invalid" | "not_found"> {
	const uploadsDir = resolveUploadsDir(options?.uploadsDir);
	const filepath = resolveUploadPath(uploadsDir, filename);
	if (!filepath) {
		return "invalid";
	}
	try {
		await fs.unlink(filepath);
		return "deleted";
	} catch (error) {
		if (isEnoentError(error)) {
			return "not_found";
		}
		throw error;
	}
}

export async function unlinkOrphanedUploads(
	candidateUrls: Iterable<string>,
	referencedUrls: Iterable<string>,
	options?: { uploadsDir?: string },
): Promise<void> {
	const uploadsDir = resolveUploadsDir(options?.uploadsDir);
	const candidateFilepaths = new Set<string>();
	for (const url of candidateUrls) {
		const resolved = resolveUploadUrlPath(uploadsDir, url);
		if (resolved !== null) {
			candidateFilepaths.add(resolved);
		}
	}
	if (candidateFilepaths.size === 0) {
		return;
	}

	const referencedFilepaths = new Set<string>();
	for (const url of referencedUrls) {
		const resolved = resolveUploadUrlPath(uploadsDir, url);
		if (resolved !== null) {
			referencedFilepaths.add(resolved);
		}
	}

	for (const filepath of candidateFilepaths) {
		if (referencedFilepaths.has(filepath)) {
			continue;
		}
		try {
			await fs.unlink(filepath);
		} catch (error) {
			if (!isEnoentError(error)) {
				throw error;
			}
		}
	}
}
