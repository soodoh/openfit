import { expect, type Locator, type Page } from "@playwright/test";

/** Moves between pages with the app's own links: a page load would empty the cache. */
export async function follow(
	page: Page,
	link: "Dashboard" | "Exercises" | "Logs" | "Routines",
): Promise<void> {
	await page
		.getByRole("navigation", { name: "Primary" })
		.getByRole("link", { name: link })
		.click();
	await expect(page).toHaveURL(
		link === "Dashboard" ? "/" : `/${link.toLowerCase()}`,
	);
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

/**
 * Focus a field, then reveal a lower control the way mobile WebKit does above the soft
 * keyboard, scrolling every scrollable ancestor. The sheet's title and Close must not move,
 * the surface must not scroll, and the revealed control must be in view and hit where drawn.
 */
export async function expectHeaderStaysWhileRevealing(
	sheet: Locator,
	title: string,
	field: Locator,
	reveal: Locator = field,
): Promise<void> {
	const pinned = [
		sheet.getByRole("heading", { name: title, exact: true }),
		sheet.locator("[data-dialog-close]"),
	];
	const before = await Promise.all(
		pinned.map((target) => target.boundingBox()),
	);
	await field.focus();
	// WebKit scrolls a focused field into view a frame later, which would undo a
	// reveal made in the same frame. A user can't scroll that soon.
	await field.evaluate(
		() =>
			new Promise((resolve) =>
				requestAnimationFrame(() => requestAnimationFrame(resolve)),
			),
	);
	await reveal.evaluate((node) => node.scrollIntoView({ block: "end" }));
	await expect(field).toBeFocused();
	await expect(reveal).toBeInViewport();
	expect(
		await reveal.evaluate((node) => {
			const { left, top, right, bottom } = node.getBoundingClientRect();
			return node.contains(
				document.elementFromPoint((left + right) / 2, (top + bottom) / 2),
			);
		}),
	).toBe(true);
	// Nothing else may scroll the surface either, such as a live region below the fold.
	expect(
		await sheet.evaluate((node) => {
			node.scrollTop = node.scrollHeight;
			return node.scrollTop;
		}),
	).toBe(0);
	for (const [index, target] of pinned.entries()) {
		await expect(target).toBeInViewport();
		expect((await target.boundingBox())?.y).toBe(before[index]?.y);
	}
}
