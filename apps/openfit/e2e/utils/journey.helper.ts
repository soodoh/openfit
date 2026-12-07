import { randomUUID } from "node:crypto";
import { expect, type Locator, type Page } from "@playwright/test";

/**
 * Replace the shared session with a new account, so a journey's data never leaks between tests.
 * Sign-up is rate limited, so parallel journeys wait for the window the server names.
 */
export async function registerFreshUser(
	page: Page,
	baseURL: string | undefined,
	prefix: string,
): Promise<void> {
	await page.context().clearCookies();
	const email = `${prefix}-${randomUUID()}@example.com`;
	for (let attempt = 0; ; attempt++) {
		const registration = await page.request.post("/api/auth/sign-up/email", {
			headers: { origin: baseURL ?? "" },
			data: {
				name: "Journey Tester",
				email,
				password: "journey-test-only-password",
			},
		});
		const retryAfter = Number(registration.headers()["x-retry-after"]);
		if (registration.status() !== 429 || attempt === 3 || !retryAfter) {
			await expect(registration).toBeOK();
			return;
		}
		await page.waitForTimeout(retryAfter * 1000);
	}
}

/** Measure actual hit areas: at least 44 × 44 CSS px, hit where drawn, and clear of each other. */
export async function expectSeparateTargets(targets: Locator[]): Promise<void> {
	const boxes = [];
	for (const target of targets) {
		const box = await target.boundingBox();
		if (!box) throw new Error(`${target} is not visible`);
		expect(box.width).toBeGreaterThanOrEqual(44);
		expect(box.height).toBeGreaterThanOrEqual(44);
		expect(
			await target.evaluate((node) => {
				// Sample each edge's midpoint, clear of rounded corners, and the center.
				const { left, top, right, bottom } = node.getBoundingClientRect();
				const x = (left + right) / 2;
				const y = (top + bottom) / 2;
				return [
					[x, y],
					[left + 3, y],
					[right - 3, y],
					[x, top + 3],
					[x, bottom - 3],
				].every(([pointX, pointY]) =>
					node.contains(document.elementFromPoint(pointX, pointY)),
				);
			}),
		).toBe(true);
		boxes.push(box);
	}
	for (const [index, a] of boxes.entries()) {
		for (const b of boxes.slice(index + 1)) {
			const overlaps =
				a.x < b.x + b.width &&
				b.x < a.x + a.width &&
				a.y < b.y + b.height &&
				b.y < a.y + a.height;
			expect(overlaps).toBe(false);
		}
	}
}
