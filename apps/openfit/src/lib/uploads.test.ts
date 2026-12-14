import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	rmSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
	buildUploadFilename,
	buildUploadUrl,
	deleteUploadedFile,
	getUploadContentType,
	MAX_UPLOAD_SIZE_BYTES,
	readUploadedFile,
	resolveUploadPath,
	resolveUploadUrlPath,
	saveUploadedFile,
	UPLOAD_URL_PREFIX,
	UploadValidationError,
	unlinkOrphanedUploads,
	validateUploadFile,
} from "./uploads";

describe("validateUploadFile", () => {
	it("accepts supported image types and returns their stored extension", () => {
		expect(validateUploadFile({ size: 1_024, type: "image/png" })).toEqual({
			extension: "png",
			mimeType: "image/png",
		});
	});

	it("rejects unsupported file types", () => {
		expect(() =>
			validateUploadFile({ size: 128, type: "image/svg+xml" }),
		).toThrowError(UploadValidationError);
	});

	it("rejects files that exceed the maximum size", () => {
		expect(() =>
			validateUploadFile({
				size: MAX_UPLOAD_SIZE_BYTES + 1,
				type: "image/webp",
			}),
		).toThrowError("File too large. Maximum size is 5MB.");
	});
});

describe("buildUploadFilename", () => {
	it("uses the validated mime type extension instead of the user-supplied name", () => {
		expect(buildUploadFilename("image/jpeg", () => "file-id")).toBe(
			"file-id.jpg",
		);
	});

	it("rejects unsupported mime types", () => {
		expect(() =>
			buildUploadFilename("application/pdf", () => "file-id"),
		).toThrowError(UploadValidationError);
	});
});

describe("buildUploadUrl and resolveUploadUrlPath", () => {
	it("builds canonical upload URLs using UPLOAD_URL_PREFIX", () => {
		expect(UPLOAD_URL_PREFIX).toBe("/api/uploads/");
		expect(buildUploadUrl("bench.webp")).toBe("/api/uploads/bench.webp");
	});

	it("resolves valid upload URLs and normalizes relative segments within uploadsDir", () => {
		const uploadsDir = path.resolve("/tmp/uploads");
		expect(resolveUploadUrlPath(uploadsDir, "/api/uploads/bench.png")).toBe(
			path.join(uploadsDir, "bench.png"),
		);
		expect(resolveUploadUrlPath(uploadsDir, "/api/uploads/./bench.png")).toBe(
			path.join(uploadsDir, "bench.png"),
		);
		expect(
			resolveUploadUrlPath(uploadsDir, "/api/uploads/nested/bench.webp"),
		).toBe(path.join(uploadsDir, "nested/bench.webp"));
	});

	it("returns null for non-upload URLs and traversal paths", () => {
		const uploadsDir = path.resolve("/tmp/uploads");
		expect(
			resolveUploadUrlPath(uploadsDir, "https://cdn.example.com/bench.png"),
		).toBeNull();
		expect(resolveUploadUrlPath(uploadsDir, "/images/bench.png")).toBeNull();
		expect(
			resolveUploadUrlPath(uploadsDir, "/api/uploads/../secret.txt"),
		).toBeNull();
		expect(
			resolveUploadUrlPath(uploadsDir, "/api/uploads//etc/passwd"),
		).toBeNull();
		expect(resolveUploadUrlPath(uploadsDir, "/api/uploads/")).toBeNull();
	});
});

describe("resolveUploadPath", () => {
	it("resolves files within the upload directory", () => {
		const uploadDir = path.resolve("/tmp/uploads");
		expect(resolveUploadPath(uploadDir, "nested/file.webp")).toBe(
			path.join(uploadDir, "nested/file.webp"),
		);
	});

	it("rejects directory traversal attempts", () => {
		const uploadDir = path.resolve("/tmp/uploads");
		expect(resolveUploadPath(uploadDir, "../secrets.txt")).toBeNull();
		expect(resolveUploadPath(uploadDir, "/etc/passwd")).toBeNull();
		expect(resolveUploadPath(uploadDir, ".")).toBeNull();
		expect(resolveUploadPath(uploadDir, "///")).toBeNull();
	});
});

describe("getUploadContentType", () => {
	it("returns the stored mime type for supported files", () => {
		expect(getUploadContentType("example.gif")).toBe("image/gif");
	});

	it("falls back to application/octet-stream for unknown extensions", () => {
		expect(getUploadContentType("example.bin")).toBe(
			"application/octet-stream",
		);
	});
});

describe("filesystem upload operations", () => {
	let rootDir: string;
	let uploadsDir: string;

	beforeEach(() => {
		rootDir = mkdtempSync(path.join(tmpdir(), "openfit-uploads-test-"));
		uploadsDir = path.join(rootDir, "uploads");
	});

	afterEach(() => {
		rmSync(rootDir, { recursive: true, force: true });
	});

	function writeUpload(relativePath: string, contents = "image-bytes") {
		const target = path.join(uploadsDir, relativePath);
		mkdirSync(path.dirname(target), { recursive: true });
		writeFileSync(target, contents);
		return target;
	}

	describe("saveUploadedFile", () => {
		it("creates uploadsDir, writes validated file bytes, and returns url + filename", async () => {
			const file = new File([Buffer.from("png-bytes")], "original.exe", {
				type: "image/png",
			});

			const saved = await saveUploadedFile(file, {
				uploadsDir,
				createId: () => "saved-123",
			});

			expect(saved).toEqual({
				path: "/api/uploads/saved-123.png",
				filename: "saved-123.png",
			});
			expect(existsSync(path.join(uploadsDir, "saved-123.png"))).toBe(true);
			const readBack = await readUploadedFile("saved-123.png", { uploadsDir });
			expect(readBack).toEqual({
				body: Buffer.from("png-bytes"),
				contentType: "image/png",
			});
		});

		it("rejects invalid file types and oversized files without creating uploadsDir", async () => {
			const badType = new File([Buffer.from("pdf")], "doc.pdf", {
				type: "application/pdf",
			});
			await expect(
				saveUploadedFile(badType, { uploadsDir }),
			).rejects.toMatchObject({
				name: "UploadValidationError",
				status: 400,
			});

			const oversized = new File(
				[Buffer.alloc(MAX_UPLOAD_SIZE_BYTES + 1)],
				"huge.webp",
				{ type: "image/webp" },
			);
			await expect(
				saveUploadedFile(oversized, { uploadsDir }),
			).rejects.toMatchObject({
				name: "UploadValidationError",
				status: 413,
			});
			expect(existsSync(uploadsDir)).toBe(false);
		});

		it("throws when generated id escapes the uploads directory", async () => {
			const file = new File([Buffer.from("png-bytes")], "avatar.png", {
				type: "image/png",
			});

			await expect(
				saveUploadedFile(file, {
					uploadsDir,
					createId: () => "../escape",
				}),
			).rejects.toThrow("Failed to prepare upload destination");
		});
	});

	describe("readUploadedFile", () => {
		it("reads an existing file with its inferred content type", async () => {
			writeUpload("nested/photo.webp", "webp-data");

			const result = await readUploadedFile("nested/photo.webp", {
				uploadsDir,
			});

			expect(result).toEqual({
				body: Buffer.from("webp-data"),
				contentType: "image/webp",
			});
		});

		it("returns null for missing files and path traversal inputs", async () => {
			mkdirSync(uploadsDir, { recursive: true });
			writeFileSync(path.join(rootDir, "secret.txt"), "top-secret");

			expect(await readUploadedFile("missing.png", { uploadsDir })).toBeNull();
			expect(
				await readUploadedFile("../secret.txt", { uploadsDir }),
			).toBeNull();
		});
	});

	describe("deleteUploadedFile", () => {
		it("deletes an existing file and reports deleted", async () => {
			const filePath = writeUpload("avatars/avatar.png");

			expect(
				await deleteUploadedFile("avatars/avatar.png", { uploadsDir }),
			).toBe("deleted");
			expect(existsSync(filePath)).toBe(false);
		});

		it("returns not_found when the file does not exist and invalid for traversal paths", async () => {
			mkdirSync(uploadsDir, { recursive: true });
			const outsidePath = path.join(rootDir, "outside.txt");
			writeFileSync(outsidePath, "keep");

			expect(await deleteUploadedFile("missing.png", { uploadsDir })).toBe(
				"not_found",
			);
			expect(await deleteUploadedFile("../outside.txt", { uploadsDir })).toBe(
				"invalid",
			);
			expect(existsSync(outsidePath)).toBe(true);
		});

		it("rethrows non-ENOENT errors such as attempting to unlink a directory", async () => {
			mkdirSync(path.join(uploadsDir, "subdir"), { recursive: true });

			await expect(
				deleteUploadedFile("subdir", { uploadsDir }),
			).rejects.toThrow();
		});
	});

	describe("unlinkOrphanedUploads", () => {
		it("unlinks orphaned uploads while preserving shared and normalized references", async () => {
			writeUpload("orphan.png");
			writeUpload("shared.png");
			writeUpload("normalized.png");

			await unlinkOrphanedUploads(
				[
					"/api/uploads/orphan.png",
					"/api/uploads/shared.png",
					"/api/uploads/./normalized.png",
				],
				["/api/uploads/shared.png", "/api/uploads/normalized.png"],
				{ uploadsDir },
			);

			expect(existsSync(path.join(uploadsDir, "orphan.png"))).toBe(false);
			expect(existsSync(path.join(uploadsDir, "shared.png"))).toBe(true);
			expect(existsSync(path.join(uploadsDir, "normalized.png"))).toBe(true);
		});

		it("ignores missing files, non-upload URLs, and traversal paths", async () => {
			const outsidePath = path.join(rootDir, "outside.txt");
			writeFileSync(outsidePath, "keep");
			writeUpload("present.png");

			await unlinkOrphanedUploads(
				[
					"/api/uploads/missing.png",
					"https://cdn.example.com/pic.png",
					"/images/static.png",
					"/api/uploads/../outside.txt",
					"/api/uploads//etc/passwd",
					"/api/uploads/present.png",
				],
				[],
				{ uploadsDir },
			);

			expect(existsSync(outsidePath)).toBe(true);
			expect(existsSync(path.join(uploadsDir, "present.png"))).toBe(false);
		});

		it("propagates non-ENOENT unlink errors like EISDIR", async () => {
			mkdirSync(path.join(uploadsDir, "dir-entry"), { recursive: true });

			await expect(
				unlinkOrphanedUploads(["/api/uploads/dir-entry"], [], { uploadsDir }),
			).rejects.toThrow();
		});
	});
});
