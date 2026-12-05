import { auditResults, palettes, tokensFor } from "./tokens.mjs";

if (process.argv.includes("--audit")) {
	for (const palette of Object.keys(palettes)) {
		for (const mode of ["light", "dark"]) {
			console.log(`${palettes[palette].name} / ${mode}`);
			for (const { name, min, pairs } of auditResults(
				tokensFor(palette, mode),
			)) {
				const worst = pairs[0];
				if (worst.ratio < min) process.exitCode = 1;
				console.log(
					`  ${worst.ratio.toFixed(2)}:1 (min ${min}) ${name}: ${worst.fg} / ${worst.bg}`,
				);
			}
		}
	}
} else {
	const files = new Map([
		["/", "index.html"],
		...[
			"studio.css",
			"studio.mjs",
			"tokens.mjs",
			"fonts/plus-jakarta-sans-latin-wght-normal.woff2",
			"fonts/geist-latin-wght-normal.woff2",
			"fonts/plus-jakarta-sans-OFL.txt",
			"fonts/geist-OFL.txt",
		].map((file) => [`/${file}`, file]),
	]);
	const server = Bun.serve({
		hostname: "127.0.0.1",
		port: 4184,
		fetch(request) {
			const path = files.get(new URL(request.url).pathname);
			return path
				? new Response(Bun.file(`${import.meta.dir}/${path}`))
				: new Response(null, { status: 404 });
		},
	});
	console.log(`Tempo token studio: ${server.url}`);
}
