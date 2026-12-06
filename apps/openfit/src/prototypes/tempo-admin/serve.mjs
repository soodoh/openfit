// Throwaway study. Standalone /admin with sample data, never the production route or API.
const paths = new Map([
	["/admin", "index.html"],
	["/studio.css", "studio.css"],
	["/studio.js", "studio.js"],
	[
		"/fonts/plus-jakarta-sans-latin-wght-normal.woff2",
		"fonts/plus-jakarta-sans-latin-wght-normal.woff2",
	],
]);
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 4198,
	fetch(request) {
		if (request.method !== "GET")
			return new Response("Read only", { status: 405 });
		const url = new URL(request.url);
		if (url.pathname === "/" || url.pathname === "/admin/") {
			return Response.redirect(new URL(`/admin${url.search}`, url));
		}
		if (url.pathname === "/phone") {
			const preview = url.searchParams.toString().replaceAll("&", "&amp;");
			return new Response(
				`<!doctype html>
        <html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
        <title>Phone · Tempo Admin study</title>
        <style>
          :root{color-scheme:dark}body{margin:0;background:#191525;color:#f6f0ff;font:14px system-ui;text-align:center}
          p{margin:10px 0}iframe{display:block;margin:auto;width:min(390px,100%);height:min(840px,calc(100dvh - 42px));border:0;outline:1px solid #8f82a6}
        </style>
        <p>390px phone preview · <a href="/admin?${preview}">Open full width</a></p>
        <iframe title="Admin in a phone-width viewport" src="/admin?${preview}"></iframe></html>`,
				{ headers: { "Content-Type": "text/html; charset=utf-8" } },
			);
		}
		const path = paths.get(url.pathname);
		return path
			? new Response(Bun.file(new URL(path, import.meta.url)))
			: new Response("Not found", { status: 404 });
	},
});
console.log(new URL("/admin", server.url).href);
