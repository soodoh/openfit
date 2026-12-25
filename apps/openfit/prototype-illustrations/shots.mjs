// PROTOTYPE (issue #167). node shots.mjs A,B,C "frames=slides&surface=lifted" tag

import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";

const { chromium } = createRequire(new URL("../package.json", import.meta.url))(
	"@playwright/test",
);
const [keys = "A,B,C,D,E", extra = "", tag = "base"] = process.argv.slice(2);
const out = "/tmp/of167-shots";
mkdirSync(out, { recursive: true });
const b = await chromium.launch();
await Promise.all(
	keys.split(",").map(async (k) => {
		const p = await (
			await b.newContext({
				viewport: { width: 1200, height: 900 },
				colorScheme: "light",
			})
		).newPage();
		const errs = [];
		p.on("pageerror", (e) => errs.push(e.message));
		p.on(
			"response",
			(r) => r.status() >= 400 && errs.push(r.status() + " " + r.url()),
		);
		await p.goto(`http://localhost:3167/exercises?variant=${k}&${extra}`, {
			waitUntil: "networkidle",
			timeout: 45000,
		});
		await p.waitForSelector("[data-proto-sheet] img", { timeout: 20000 });
		await p.waitForTimeout(500);
		await p.addStyleTag({
			content: "[data-proto-bar]{display:none!important}",
		});
		await p
			.locator("[data-proto-sheet]")
			.screenshot({ path: `${out}/${tag}-${k}-sheet.png` });
		console.log(
			k,
			await p.locator("ul[aria-label=Exercises] li").count(),
			"rows",
			errs,
		);
	}),
);
await b.close();
