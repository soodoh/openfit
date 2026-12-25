// PROTOTYPE (issue #167): every flat frame on the lifted Dark well, for QA.
const sharp = require("/tmp/of167-tools/node_modules/sharp"),
	path = require("path");
const d = path.join(__dirname, "../public/prototype-illustrations/flat");
const f = [
	"squat-1",
	"squat-2",
	"curl-1",
	"curl-2",
	"pulldown-1",
	"pulldown-2",
	"plank-1",
	"run-1",
	"stretch-1",
];
sharp({
	create: { width: 2400, height: 1350, channels: 3, background: "#3d3453" },
})
	.composite(
		f.map((n, i) => ({
			input: path.join(d, n + ".webp"),
			left: (i % 3) * 800,
			top: Math.floor(i / 3) * 450,
		})),
	)
	.png()
	.toFile("/tmp/of167-shots/frames.png");
