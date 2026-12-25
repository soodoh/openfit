// PROTOTYPE (issue #167): crops of every knob for one style, tiled into one PNG; plus dialog + bar check.
import { createRequire } from "node:module";

const { chromium } = createRequire(new URL("../package.json", import.meta.url))(
	"@playwright/test",
);
const b = await chromium.launch();
const U = "http://localhost:3167/exercises?";
const cells = [
	["A flat", "variant=A"],
	["B ink outline", "variant=B"],
	["C sculpted", "variant=C"],
	["A, surface: current well", "variant=A&surface=well"],
	["A, surface: lifted well", "variant=A&surface=lifted"],
	["A, surface: light stage in both modes", "variant=A&surface=stage"],
	["A, frames: 2 slides (end shown)", "variant=A"],
	["A, frames: side by side", "variant=A&frames=pair"],
	["A, frames: ghosted start", "variant=A&frames=ghost"],
	["A, thumb: start pose, centre crop (today)", "variant=A&thumb=start"],
	["A, thumb: end pose, centre crop", "variant=A&thumb=peak"],
	["A, thumb: end pose, fitted", "variant=A&thumb=fit"],
];
const shots = await Promise.all(
	cells.map(async ([t, q]) => {
		const p = await (
			await b.newContext({
				viewport: { width: 1200, height: 900 },
				deviceScaleFactor: 2,
				colorScheme: "light",
			})
		).newPage();
		await p.goto(U + q, { waitUntil: "networkidle", timeout: 45000 });
		await p.waitForSelector("[data-proto-sheet] img");
		await p.addStyleTag({
			content: "[data-proto-bar]{display:none!important}",
		});
		const c = p.locator("[data-proto-sheet] > div");
		const r = [];
		for (const i of [0, 1])
			r.push(
				(await c.nth(i).locator(".grid > div").first().screenshot()).toString(
					"base64",
				),
			);
		return [t, r];
	}),
);
const m = await (
	await b.newContext({ viewport: { width: 1700, height: 900 } })
).newPage();
await m.setContent(
	`<body style="margin:0;padding:16px;font:600 15px sans-serif;display:grid;grid-template-columns:repeat(3,1fr);gap:18px;background:#fff">${shots.map(([t, r]) => `<div><div style="margin-bottom:6px">${t}</div><div style="display:flex">${r.map((s, i) => `<img style="width:50%;padding:8px;box-sizing:border-box;background:${i ? "#241e33" : "#fff"};border:1px solid #ccc" src="data:image/png;base64,${s}">`).join("")}</div></div>`).join("")}</body>`,
);
await m.screenshot({ path: "/tmp/of167-shots/options.png", fullPage: true });
const p = await (
	await b.newContext({
		viewport: { width: 1100, height: 900 },
		colorScheme: "dark",
	})
).newPage();
await p.goto(U + "variant=A", { waitUntil: "networkidle" });
await p.getByRole("button", { name: "Barbell Squat", exact: true }).click();
await p.waitForSelector("[role=dialog] [class*=aspect-video] img");
await p.getByLabel("Next style").click();
await p.waitForTimeout(300);
console.log(
	"dialog open after switch:",
	await p.locator("[role=dialog]").count(),
	p.url(),
);
await p.getByLabel("Previous style").click();
await p.waitForTimeout(500);
await p.screenshot({ path: "/tmp/of167-shots/dialog.png" });
await b.close();
