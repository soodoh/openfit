// Throwaway studio. Only serve these fixtures, never the production Login flow.
const paths = new Map([
	["/signin", "index.html"],
	["/register", "index.html"],
	["/studio.css", "studio.css"],
	["/studio.js", "studio.js"],
	[
		"/fonts/plus-jakarta-sans-latin-wght-normal.woff2",
		"fonts/plus-jakarta-sans-latin-wght-normal.woff2",
	],
]);
const server = Bun.serve({
	hostname: "127.0.0.1",
	port: 4197,
	fetch(request) {
		const url = new URL(request.url);
		if (url.pathname === "/")
			return Response.redirect(new URL(`/signin${url.search}`, url));
		const path = paths.get(url.pathname);
		return path
			? new Response(Bun.file(new URL(path, import.meta.url)))
			: new Response("Not found", { status: 404 });
	},
});
console.log(new URL("/signin", server.url).href);
