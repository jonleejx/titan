// The picture of every Taunt Music track (#5173), by item name: files in
// apps/web/public/art/items, drawn by apps/web/scripts/item-art
// (taunt-music-scene.js, disco-music-scene.js). On the old site all of them
// shared one picture of a magician's hat. The server swaps that picture for
// the track's own (services/commerce/item-gaps.ts), and the item editor
// refuses a new track without one (services/inventory/staff-items/rules.ts).
import { chemistrySetOf } from "./item-art";
import { NO_ITEM_PICTURE } from "./items";

export const MUSIC_ITEM_ART: Readonly<Record<string, string>> = {
	"Disco Fever: Aurea Carmina": "art/items/taunt-music-aurea-carmina.webp",
	"Disco Fever: Smooth Fever": "art/items/taunt-music-smooth-fever.webp",
	"Disco Fever: Stayin' Alive": "art/items/taunt-music-stayin-alive.webp",
	"Disco Fever: Who Like to Party!":
		"art/items/taunt-music-who-like-to-party.webp",
	Explosion: "art/items/taunt-music-explosion.webp",
	"Shred Alert: All Star": "art/items/taunt-music-all-star.webp",
	"Shred Alert: Brutal Legend": "art/items/taunt-music-brutal-legend.webp",
	"Shred Alert: Don't Fear The Reaper":
		"art/items/taunt-music-dont-fear-the-reaper.webp",
	"Shred Alert: F-Zero": "art/items/taunt-music-f-zero.webp",
	"Shred Alert: Metal Fortress": "art/items/taunt-music-metal-fortress.webp",
	"Shred Alert: No Name 1": "art/items/taunt-music-no-name-1.webp",
	"Shred Alert: No Name 2": "art/items/taunt-music-no-name-2.webp",
	"Shred Alert: No Name 3": "art/items/taunt-music-no-name-3.webp",
	"Shred Alert: No Name 4": "art/items/taunt-music-no-name-4.webp",
	"Shred Alert: No Name 5": "art/items/taunt-music-no-name-5.webp",
	"Shred Alert: No Name 6": "art/items/taunt-music-no-name-6.webp",
	"Shred Alert: No Name 7": "art/items/taunt-music-no-name-7.webp",
	"Shred Alert: No Name 8": "art/items/taunt-music-no-name-8.webp",
	"Shred Alert: No Name 9": "art/items/taunt-music-no-name-9.webp",
	"Shred Alert: No Name 10": "art/items/taunt-music-no-name-10.webp",
	"Shred Alert: No Name 11": "art/items/taunt-music-no-name-11.webp",
	"Shred Alert: No Name 12": "art/items/taunt-music-no-name-12.webp",
	"Shred Alert: No Name 13": "art/items/taunt-music-no-name-13.webp",
	"Shred Alert: No Name 14": "art/items/taunt-music-no-name-14.webp",
	"Shred Alert: No Name 16": "art/items/taunt-music-no-name-16.webp",
	"Shred Alert: No Name 17": "art/items/taunt-music-no-name-17.webp",
	"Shred Alert: No Name 18": "art/items/taunt-music-no-name-18.webp",
	"Shred Alert: No Name 19": "art/items/taunt-music-no-name-19.webp",
	"Shred Alert: No Name 20": "art/items/taunt-music-no-name-20.webp",
	"Shred Alert: No Name 21": "art/items/taunt-music-no-name-21.webp",
	"Shred Alert: No Name 22": "art/items/taunt-music-no-name-22.webp",
	"Shred Alert: No Name 23": "art/items/taunt-music-no-name-23.webp",
	"Shred Alert: No Name 24": "art/items/taunt-music-no-name-24.webp",
	"Shred Alert: No Name 26": "art/items/taunt-music-no-name-26.webp",
	"Shred Alert: Reimu Hakurei": "art/items/taunt-music-reimu-hakurei.webp",
	"Shred Alert: Seven Nation Army":
		"art/items/taunt-music-seven-nation-army.webp",
	"Shred Alert: Skolldir": "art/items/taunt-music-skolldir.webp",
};

/** The item types whose every item has a picture of its own. */
const OWN_PICTURE_TYPES: ReadonlySet<string> = new Set(["Taunt Reaction"]);

/** The pictures the tracks shared: taunt_effect.png, taunt_effect_3.png... */
export const SHARED_MUSIC_PICTURE =
	/^\/*(?:assets\/)?images\/items\/taunt_effect(?:_\d+)?\.png$/;

interface MusicItem {
	image?: string | null;
	name?: string | null;
	type?: string | null;
}

/** The picture of a track, or of a Chemistry Set that shows the shared one. */
export function musicItemPicture(item: MusicItem): string | null {
	const name = item.name ?? "";
	const isMusic =
		OWN_PICTURE_TYPES.has(item.type ?? "") ||
		SHARED_MUSIC_PICTURE.test(item.image ?? "");
	return isMusic
		? (MUSIC_ITEM_ART[chemistrySetOf(name)?.target ?? name] ?? null)
		: null;
}

/** Whether a track would show no picture, or one it shares with another. */
export function lacksOwnMusicPicture(item: MusicItem): boolean {
	if (!OWN_PICTURE_TYPES.has(item.type ?? "")) {
		return false;
	}
	const image = (item.image ?? "").trim();
	const own = musicItemPicture(item);
	if (
		!image ||
		NO_ITEM_PICTURE.test(image) ||
		SHARED_MUSIC_PICTURE.test(image)
	) {
		return own === null;
	}
	return image !== own && Object.values(MUSIC_ITEM_ART).includes(image);
}
