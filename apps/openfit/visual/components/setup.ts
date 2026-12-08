import { beforeEach } from "vitest";
import { userEvent } from "vitest/browser";

// Vitest keeps the pointer where the previous test, or the previous file in a
// reused page, left it. A capture rendered under a stale pointer gets its hover
// state from a deferred repaint that races the screenshot, so start every test
// with nothing hovered.
beforeEach(async () => {
	await userEvent.unhover(document.body);
});
