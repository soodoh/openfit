// PROTOTYPE (issue #167). Green screen -> alpha, then 800x450 WebP + subject-fit 144px thumb.
// Run: node process.cjs [dir with sharp installed], so the repo gains no dependency
const sharp = require(
	`${process.argv[2] ?? "/tmp/of167-tools"}/node_modules/sharp`,
);
const fs = require("fs"),
	path = require("path");
const src = path.join(__dirname, "raw/full"),
	out = path.join(__dirname, "../public/prototype-illustrations");
async function one([file, f]) {
	const [style, move, frame] = f.split("-");
	const { data: d, info } = await sharp(file)
		.removeAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	const W = info.width,
		H = info.height;
	const px = [0, 1, 2].map((c) => {
		const v = [];
		for (let x = 4; x < W; x += 16) {
			v.push(d[(5 * W + x) * 3 + c], d[((H - 6) * W + x) * 3 + c]);
		}
		v.sort((a, b) => a - b);
		return v[v.length >> 1];
	});
	const range = px[1] - Math.max(px[0], px[2]);
	const o = Buffer.alloc(W * H * 4);
	let x0 = W,
		x1 = 0,
		y0 = H,
		y1 = 0;
	for (let i = 0; i < W * H; i++) {
		const r = d[i * 3],
			g = d[i * 3 + 1],
			b = d[i * 3 + 2];
		let a = 1 - (g - Math.max(r, b)) / range;
		a = Math.min(1, Math.max(0, (a - 0.12) / 0.82));
		const un = (p, k) =>
			a ? Math.min(255, Math.max(0, (p - (1 - a) * k) / a)) : 0;
		let R = un(r, px[0]),
			G = un(g, px[1]),
			B = un(b, px[2]);
		G = Math.min(G, Math.max(R, B));
		o[i * 4] = R;
		o[i * 4 + 1] = G;
		o[i * 4 + 2] = B;
		o[i * 4 + 3] = Math.round(a * 255);
		if (a > 0.5) {
			const x = i % W,
				y = (i / W) | 0;
			if (x < x0) x0 = x;
			if (x > x1) x1 = x;
			if (y < y0) y0 = y;
			if (y > y1) y1 = y;
		}
	}
	const dir = path.join(out, style);
	fs.mkdirSync(dir, { recursive: true });
	const raw = { raw: { width: W, height: H, channels: 4 } };
	const full = await sharp(o, raw)
		.resize(800, 450, { fit: "contain", background: "#0000" })
		.webp({ quality: 82, smartSubsample: true, effort: 6 })
		.toFile(path.join(dir, `${move}-${frame}.webp`));
	const w = x1 - x0 + 1,
		h = y1 - y0 + 1,
		s = Math.ceil(Math.max(w, h) * 1.08),
		l = Math.round((s - w) / 2),
		t = Math.round((s - h) / 2);
	const cut = await sharp(o, raw)
		.extract({ left: x0, top: y0, width: w, height: h })
		.extend({
			left: l,
			right: s - w - l,
			top: t,
			bottom: s - h - t,
			background: "#0000",
		})
		.png()
		.toBuffer();
	const th = await sharp(cut)
		.resize(144, 144)
		.webp({ quality: 82, smartSubsample: true, effort: 6 })
		.toFile(path.join(dir, `${move}-${frame}-thumb.webp`));
	// Share of subject width outside the central square = what a centre crop cuts off.
	const sl = (W - H) / 2,
		sr = (W + H) / 2;
	return {
		id: f,
		full: full.size,
		thumb: th.size,
		bboxW: +(w / H).toFixed(2),
		bboxH: +(h / H).toFixed(2),
		cutL: Math.max(0, Math.round(sl - x0)),
		cutR: Math.max(0, Math.round(x1 - sr)),
		bg: px.join(),
	};
}
(async () => {
	const ids = new Map();
	// Pilot squats stand in for squat-2 until a corrected frame exists in raw/full.
	for (const st of ["flat", "line", "sculpt"])
		ids.set(
			`${st}-squat-2`,
			path.join(__dirname, `raw/pilot/squat-${st}-gpt.png`),
		);
	for (const f of fs.readdirSync(src))
		if (f.endsWith(".png")) ids.set(f.replace(".png", ""), path.join(src, f));
	for (const f of fs.existsSync(path.join(__dirname, "raw/fix"))
		? fs.readdirSync(path.join(__dirname, "raw/fix"))
		: [])
		if (f.endsWith(".png"))
			ids.set(f.replace(".png", ""), path.join(__dirname, "raw/fix", f));
	const r = await Promise.all([...ids].map(([id, file]) => one([file, id])));
	fs.writeFileSync(
		path.join(__dirname, "../src/components/exercises/prototype/manifest.json"),
		JSON.stringify([...ids.keys()].sort(), null, "\t") + "\n",
	);
	console.table(r);
	const by = {};
	for (const x of r) {
		const s = x.id.split("-")[0];
		by[s] ??= [];
		by[s].push(x);
	}
	for (const s in by)
		console.log(
			s,
			"avg full KB",
			(by[s].reduce((a, x) => a + x.full, 0) / by[s].length / 1024).toFixed(1),
			"avg thumb KB",
			(by[s].reduce((a, x) => a + x.thumb, 0) / by[s].length / 1024).toFixed(1),
		);
})();
