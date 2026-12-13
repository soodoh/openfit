import { Image, type ImageProps } from "@unpic/react";
import { type ReactNode, useState } from "react";

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown
	? Omit<T, K>
	: never;

export type ExerciseImageProps = DistributiveOmit<
	ImageProps,
	"src" | "onError" | "fallback"
> & {
	src: string | null | undefined;
	fallback: ReactNode;
};

export function ExerciseImage({
	src,
	fallback,
	...imageProps
}: ExerciseImageProps): ReactNode {
	const [failedSrc, setFailedSrc] = useState<string>();
	if (!src || failedSrc === src) {
		return fallback;
	}
	const props = {
		...imageProps,
		src,
		onError: () => setFailedSrc(src),
	} as ImageProps;
	return <Image key={src} {...props} />;
}
