import { afterEach, describe, expect, it } from "vitest";
import { page } from "vitest/browser";
import { renderHook } from "vitest-browser-react";
import { useMediaQuery } from "./use-media-query";

describe("useMediaQuery", () => {
	afterEach(async () => {
		await page.viewport(1280, 800);
	});

	it("reports whether the query matches the current viewport", async () => {
		await page.viewport(390, 844);
		const { result } = await renderHook(() =>
			useMediaQuery("(min-width: 40rem)"),
		);
		expect(result.current).toBe(false);
	});

	it("updates when the viewport starts matching", async () => {
		await page.viewport(390, 844);
		const { result } = await renderHook(() =>
			useMediaQuery("(min-width: 40rem)"),
		);
		await page.viewport(1280, 800);
		await expect.poll(() => result.current).toBe(true);
	});
});
