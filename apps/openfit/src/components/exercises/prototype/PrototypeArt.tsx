// PROTOTYPE (issue #167), throwaway.
import type { ReactNode } from "react";
import {
	framesOf,
	frameUrl,
	type MoveName,
	type Proto,
	SURFACES,
	useProto,
} from "./prototype-state";

export function ProtoThumb({
	name,
	proto,
	className = "",
}: {
	name: MoveName;
	proto: Proto;
	className?: string;
}): ReactNode {
	if (!proto.variant) return null;
	const dir = proto.variant.dir;
	const available = framesOf(dir, name);
	const dynamic = available.includes(2);
	const src = frameUrl(
		dir,
		name,
		dynamic && (proto.thumb !== "start" || !available.includes(1)) ? 2 : 1,
		proto.thumb === "fit",
	);
	return (
		<span
			className={`block shrink-0 overflow-hidden ${SURFACES[proto.surface]} ${className}`}
		>
			<img src={src} alt="" className="size-full object-cover" />
		</span>
	);
}

export function ProtoStage({
	name,
	proto,
	slide = 1,
}: {
	name: MoveName;
	proto: Proto;
	slide?: 1 | 2;
}): ReactNode {
	if (!proto.variant) return null;
	const dir = proto.variant.dir;
	const available = framesOf(dir, name);
	const two = available.length === 2;
	const img = (frame: 1 | 2, cls: string) => (
		<img
			key={frame}
			src={frameUrl(dir, name, frame)}
			alt={`${name}, ${frame === 1 ? "start" : "end"} position`}
			className={cls}
		/>
	);
	return (
		<div
			className={`relative aspect-video overflow-hidden rounded-inset ${SURFACES[proto.surface]}`}
		>
			{two && proto.frames === "pair" ? (
				<div className="flex h-full">
					{img(1, "h-full w-1/2 object-cover")}
					{img(2, "h-full w-1/2 object-cover")}
				</div>
			) : two && proto.frames === "ghost" ? (
				<>
					{img(1, "absolute inset-0 size-full object-contain opacity-30")}
					{img(2, "absolute inset-0 size-full object-contain")}
				</>
			) : (
				img(two ? slide : (available[0] ?? 1), "size-full object-contain")
			)}
		</div>
	);
}

/** The same art in both modes at every real size, whatever mode the app is in. */
export function ProtoContactSheet({ names }: { names: MoveName[] }): ReactNode {
	const proto = useProto();
	if (!proto.variant) return null;
	return (
		<section
			className="mt-8 grid gap-4 pb-40 lg:grid-cols-2"
			data-proto-sheet=""
		>
			{(["proto-light", "dark"] as const).map((mode) => (
				<div
					key={mode}
					className={`${mode} rounded-raised border bg-[var(--card)] p-4 text-[var(--foreground)]`}
				>
					<h2 className="mb-3 font-semibold">
						{mode === "dark" ? "Dark" : "Light"}: detail gallery, 48px row, 40px
						picker
					</h2>
					<div className="grid grid-cols-2 gap-3">
						{names
							.filter((n) => framesOf(proto.variant?.dir ?? "", n).length > 0)
							.map((name) => (
								<div key={name} className="grid gap-2">
									<ProtoStage name={name} proto={proto} slide={2} />
									<div className="flex items-center gap-2">
										<ProtoThumb
											name={name}
											proto={proto}
											className="size-12 rounded-inset"
										/>
										<ProtoThumb
											name={name}
											proto={proto}
											className="size-10 rounded-full"
										/>
										<span className="min-w-0 text-xs text-[var(--muted-foreground)]">
											{name}
										</span>
									</div>
								</div>
							))}
					</div>
				</div>
			))}
		</section>
	);
}
