import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "playwright";

const publicDir = resolve(import.meta.dirname, "../public");
const logo = await readFile(resolve(publicDir, "logo.svg"), "utf8");
const mark = logo.match(/<g id="spotter">([\s\S]+?)<\/g>/)?.[1]?.trim();
if (!mark) throw new Error("No Spotter mark found in public/logo.svg");

// Installed artwork is fixed. The maskable glyph has extra padding so it
// stays inside the centered 80%-diameter safe zone under any OS crop.
function tile(radius: number, scale = 1) {
	return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">
  <title>OpenFit</title>
  <rect width="48" height="48" rx="${radius}" fill="#5937b4"/>
  <g fill="white" transform="translate(24 24) scale(${scale}) translate(-24 -24)">
    ${mark}
  </g>
</svg>`;
}

const browser = await chromium.launch();
try {
	const page = await browser.newPage({ deviceScaleFactor: 1 });
	for (const [name, size, radius, scale] of [
		["icon-192", 192, 10, 1],
		["icon-512", 512, 10, 1],
		["icon-maskable-512", 512, 0, 0.85],
		["apple-touch-icon", 180, 0, 1],
	] as const) {
		await page.setViewportSize({ width: size, height: size });
		await page.setContent(
			`<style>body { margin: 0 } svg { display: block; width: 100vw }</style>${tile(radius, scale)}`,
		);
		await page.screenshot({
			path: resolve(publicDir, `${name}.png`),
			omitBackground: true,
		});
	}
	await writeFile(resolve(publicDir, "favicon.svg"), `${tile(10)}\n`);
} finally {
	await browser.close();
}
