import { Settled } from "@/components/site/settled";
import { mapSources } from "@/lib/art-src";
import "@/servers-list.css";

/**
 * A playlist's key art, filling the tile or the bar around it. The `first` one
 * is the largest thing a phone shows, so it comes right after the HTML: a lazy
 * picture waits for the styles, then stands behind the page's code (#3118).
 */
export function Art({ first = false, src }: { first?: boolean; src: string }) {
	return (
		<Settled>
			{/* biome-ignore lint/performance/noImgElement: staff map thumbnails are outside https pictures of any size; a plain img keeps them off the image optimizer */}
			<img
				alt=""
				className="playlist-art"
				decoding="async"
				fetchPriority={first ? "high" : undefined}
				height={360}
				loading={first ? "eager" : "lazy"}
				{...mapSources(src, 640)}
				width={640}
			/>
		</Settled>
	);
}
