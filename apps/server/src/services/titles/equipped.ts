// The title a player wears (#945): the item in the Title slot (77) of their
// active loadout preset, and nothing else. An empty slot means no title.
// Every place that shows a title (the game tag, the level HUD, the chip next
// to names on the site) reads it from here.
//
// The slot remembers the item definition and the copy (like every loadout
// slot); the player must still own a copy of it. Ended, revoked, sold or traded copies
// leave the inventory, so they never count. A Paint Can's colour (#1357) on
// the worn copy replaces the item's own, a Title Resizer's size (#1676) scales
// it, and an Unusual copy (#1449) brings its effect. Of several copies the one
// the player picked is worn; ../inventory/worn-copy.ts chooses when that one is
// gone or the slot does not say. Its styles (#1678) stop the colours, leave the
// effect out or show the player's real level; that level is read only for the
// copies that show it.
//
// In a preset that differs per class, a class can have a title of its own
// (#6957): `classTitlesOf`, for the game only. The site shows the shared one.
//
// `equippedTitles` / `equippedTitleOf` read the database. The site's player
// references are built by synchronous mappers, so every worn title is also
// kept in memory (`wornTitleOf`, ./worn-cache.ts), reloaded every 30 seconds
// by the request middleware (titles/holders.ts) and by code outside a request
// that awaits `loadTitleChips()` there. `forgetEquippedTitle` drops a player's
// entry after a change of their title slot or their active preset (inventory
// loadout services), so the next read shows it.
import {
	type ItemPaint,
	paintColour,
	paintGradient,
} from "@hype/contracts/item-paint";
import { styleLevelSource } from "@hype/contracts/item-styles";
import { normalizeQuality, qualityHex } from "@hype/contracts/items";
import {
	TITLE_ITEM_TYPE,
	TITLE_SLOT_ID,
	titleText,
} from "@hype/contracts/player-titles";
import { classOfLayer, presetOfLayer } from "@hype/contracts/preset-ids";
import { liftForGame } from "@hype/contracts/title-colour";
import {
	formatTitleGradient,
	titleGradientOf,
} from "@hype/contracts/title-gradient";
import { shownTitleSize, TITLE_SIZE_NORMAL } from "@hype/contracts/title-size";
import { unusualView } from "@hype/contracts/unusual-effect-list";
import type { UnusualEffectView } from "@hype/contracts/unusual-effects";
import {
	cleanItemName,
	InventoryItemModel,
	LoadoutSlotModel,
	mongoose,
	ProfileModel,
	StoreItemModel,
} from "@hype/db";
import { outsideTransaction } from "@hype/db/lib/tx";

import { readPresets } from "../inventory/presets/list";
import { readStyleLevels } from "../inventory/style-levels";
import { hasStyle } from "../inventory/style-view";
import { type WornCandidate, wornCopyOf } from "../inventory/worn-copy";
import { NOT_WRAPPED } from "../inventory/wrapped";
import { createWornCache } from "./worn-cache";

type ObjectId = mongoose.Types.ObjectId;

export interface EquippedTitle {
	/** Colour as picked, "RRGGBB": the item's own colour, else its rarity's. */
	color: string;
	/** Colour the game draws, "RRGGBB" (lifted to read on black). */
	gameColor: string;
	/**
	 * Gradient spec (#1343, contracts/title-gradient.ts): a gradient paint on
	 * the worn copy (#1357), the key's preset (Titan+, a title of the day) or
	 * the item's own spec in `function`. Absent on a solid title.
	 */
	gradient?: string;
	/** The worn copy (../inventory/worn-copy.ts). */
	inventoryId: string;
	/** The store item. */
	itemId: string;
	/** Registry key of a role or result title ("plus"); absent on other titles. */
	key?: string;
	/** The player's real level in the role, only while the copy shows it (#1678). */
	level?: number;
	/** The words shown ("Admin", not "Title: Admin"), without the level. */
	name: string;
	/** Percent of the normal size above the head (#1676); absent at 100. */
	size?: number;
	/** The copy's style stops colours that would move (#1678): no `gradient`. */
	still?: true;
	/** The effect of an Unusual copy (#1449); absent on a normal or quiet one. */
	unusual?: UnusualEffectView;
}

interface TitleItem {
	_id: ObjectId;
	function?: string | null;
	name?: string | null;
	quality?: string | null;
	titleKey?: string | null;
}

interface SlotRow {
	inventoryId?: ObjectId | null;
	itemId: ObjectId;
	preset?: number | null;
	userId: ObjectId;
}

const HEX_COLOUR = /^#?([0-9a-f]{6})$/i;
/** Rarity colour of an item without a known rarity (Common's grey). */
const FALLBACK_COLOUR = "7E7E7E";

/** The colour a title item shows on the site, "RRGGBB". */
export function titleItemColour(item: {
	function?: string | null;
	quality?: string | null;
}): string {
	const own = HEX_COLOUR.exec((item.function ?? "").trim())?.[1];
	if (own) {
		return own.toUpperCase();
	}
	const quality = normalizeQuality(item.quality);
	return quality ? qualityHex(quality) : FALLBACK_COLOUR;
}

/**
 * A title item as shown, for the copy `inventoryId`. That copy's `paint`
 * (#1357) replaces the item's colour and gradient; `unusual` is its effect
 * (#1449) and `titleSize` its size in percent (#1676).
 */
export function toEquippedTitle(
	item: TitleItem,
	inventoryId: string,
	paint: ItemPaint | null = null,
	unusual: UnusualEffectView | null = null,
	titleSize: number | null = null
): EquippedTitle {
	const painted = paint ? paintColour(paint) : "";
	const color = painted || titleItemColour(item);
	const size = shownTitleSize(titleSize);
	const gradient =
		paint && painted
			? paintGradient(paint)
			: titleGradientOf({ gradient: item.function, key: item.titleKey });
	return {
		color,
		gameColor: liftForGame(color) ?? color,
		...(gradient ? { gradient: formatTitleGradient(gradient) } : {}),
		inventoryId,
		itemId: String(item._id),
		...(item.titleKey ? { key: item.titleKey } : {}),
		name: titleText(cleanItemName(item.name ?? "")),
		...(size === TITLE_SIZE_NORMAL ? {} : { size }),
		...(unusual ? { unusual } : {}),
	};
}

/** A worn title as the styles of its copy show it (#1678). */
function withStyles(
	title: EquippedTitle,
	copy: Pick<CopyRow, "styles">,
	level: number | null
): EquippedTitle {
	const { gradient, unusual, ...plain } = title;
	const still = gradient !== undefined && hasStyle(copy, "still");
	return {
		...plain,
		...(gradient && !still ? { gradient } : {}),
		...(level && hasStyle(copy, "level") ? { level } : {}),
		...(still ? { still: true as const } : {}),
		...(unusual && !hasStyle(copy, "quiet") ? { unusual } : {}),
	};
}

const toObjectIds = (userIds: string[]): ObjectId[] =>
	[...new Set(userIds.map(String))]
		.filter((id) => mongoose.isValidObjectId(id))
		.map((id) => new mongoose.Types.ObjectId(id));

// Every read below passes `session: undefined`: it must never join the
// ambient transaction of a game event (packages/db/src/lib/tx.ts), since the
// cache it fills is shared by every request.
const OUTSIDE_TX = { session: undefined };

/** Title slot rows holding an item: of `users`, or of everyone. */
function titleSlotRows(users?: ObjectId[]): Promise<SlotRow[]> {
	return LoadoutSlotModel.find(
		{
			itemId: { $ne: null },
			slot: TITLE_SLOT_ID,
			...(users ? { userId: { $in: users } } : {}),
		},
		{ inventoryId: 1, itemId: 1, preset: 1, userId: 1 },
		OUTSIDE_TX
	).lean<SlotRow[]>();
}

/** userId → the active preset of the owners of `slots`. */
async function activePresets(slots: SlotRow[]): Promise<Map<string, number>> {
	if (slots.length === 0) {
		return new Map();
	}
	const users = [...new Set(slots.map((s) => String(s.userId)))];
	const profiles = await ProfileModel.find(
		{ userId: { $in: toObjectIds(users) } },
		{ "gameSettings.loadoutPreset": 1, userId: 1 },
		OUTSIDE_TX
	).lean<
		{ gameSettings?: { loadoutPreset?: number | null }; userId: ObjectId }[]
	>();
	return new Map(
		profiles.map((p) => [String(p.userId), p.gameSettings?.loadoutPreset ?? 0])
	);
}

/** userId → the Title slot of their active preset. */
async function wornSlots(slots: SlotRow[]): Promise<Map<string, SlotRow>> {
	const worn = new Map<string, SlotRow>();
	const active = await activePresets(slots);
	for (const slot of slots) {
		const userId = String(slot.userId);
		if ((slot.preset ?? 0) === (active.get(userId) ?? 0)) {
			worn.set(userId, slot);
		}
	}
	return worn;
}

/** A copy of a worn title, with everything its owner did to it. */
interface CopyRow extends WornCandidate {
	_id: ObjectId;
	itemId: ObjectId;
	userId: ObjectId;
}

const copyKeyOf = (row: Pick<CopyRow, "itemId" | "userId">): string =>
	`${String(row.userId)}:${String(row.itemId)}`;

/**
 * The copies each owner holds of each title item, "<user>:<item>" → copies,
 * oldest first. A present is never worn, so a wrapped copy is none of them.
 */
async function heldTitles(
	userIds: ObjectId[],
	itemIds: ObjectId[]
): Promise<Map<string, CopyRow[]>> {
	const copies = await InventoryItemModel.find(
		{
			itemId: { $in: itemIds },
			quantity: { $ne: 0 },
			userId: { $in: userIds },
			...NOT_WRAPPED,
		},
		{
			itemId: 1,
			paint: 1,
			styles: 1,
			titleSize: 1,
			unusual: 1,
			userId: 1,
		},
		OUTSIDE_TX
	)
		.sort({ _id: 1 })
		.lean<CopyRow[]>();
	return Map.groupBy(copies, copyKeyOf);
}

/**
 * The titles in the slot rows of `worn`, each under the key of its row. A row
 * without a title to show (a copy no longer owned, an item that is not a
 * title) is left out.
 */
async function resolveTitles<K>(
	worn: Map<K, SlotRow>
): Promise<Map<K, EquippedTitle>> {
	const result = new Map<K, EquippedTitle>();
	if (worn.size === 0) {
		return result;
	}
	const itemIds = toObjectIds([...worn.values()].map((s) => String(s.itemId)));
	const [items, held] = await Promise.all([
		StoreItemModel.find(
			{ _id: { $in: itemIds }, type: TITLE_ITEM_TYPE },
			{ function: 1, name: 1, quality: 1, titleKey: 1 },
			OUTSIDE_TX
		).lean<TitleItem[]>(),
		heldTitles(
			toObjectIds([...worn.values()].map((s) => String(s.userId))),
			itemIds
		),
	]);
	const itemById = new Map(items.map((item) => [String(item._id), item]));
	const shown = [...worn].flatMap(([key, slot]) => {
		const item = itemById.get(String(slot.itemId));
		const copy = wornCopyOf(held.get(copyKeyOf(slot)) ?? [], slot.inventoryId);
		return item && copy
			? [{ copy, item, key, userId: String(slot.userId) }]
			: [];
	});
	const levelOf = await outsideTransaction(() =>
		readStyleLevels(
			shown.flatMap(({ copy, item, userId }) => {
				const source = hasStyle(copy, "level") ? styleLevelSource(item) : null;
				return source ? [{ source, userId }] : [];
			})
		)
	);
	for (const { copy, item, key, userId } of shown) {
		const paint =
			copy.paint?.key && copy.paint.spec
				? { key: copy.paint.key, spec: copy.paint.spec }
				: null;
		const title = toEquippedTitle(
			item,
			String(copy._id),
			paint,
			unusualView(copy.unusual),
			copy.titleSize?.percent ?? null
		);
		result.set(
			key,
			withStyles(title, copy, levelOf(userId, styleLevelSource(item)))
		);
	}
	return result;
}

/** The worn titles of the slot rows `slots`, by user id: of `preset`, or of each player's own. */
async function resolveWorn(
	slots: SlotRow[],
	preset: number | null = null
): Promise<Map<string, EquippedTitle>> {
	return await resolveTitles(
		preset === null
			? await wornSlots(slots)
			: new Map(
					slots
						.filter((slot) => (slot.preset ?? 0) === preset)
						.map((slot) => [String(slot.userId), slot] as const)
				)
	);
}

/**
 * The titles `userIds` wear now, by user id. Players without one (empty
 * slot, a copy they no longer own, an item that is not a title) are left
 * out. Four queries whatever the number of players, and the level reads of
 * those who show one.
 */
export async function equippedTitles(
	userIds: string[],
	preset: number | null = null
): Promise<Map<string, EquippedTitle>> {
	const users = toObjectIds(userIds);
	if (users.length === 0) {
		return new Map();
	}
	return await resolveWorn(await titleSlotRows(users), preset);
}

/** The title `userId` wears now, or null; with `preset` the one in that preset (#169). */
export async function equippedTitleOf(
	userId: unknown,
	preset: number | null = null
): Promise<EquippedTitle | null> {
	const key = String(userId);
	return (await equippedTitles([key], preset)).get(key) ?? null;
}

/**
 * The titles single classes of `userId` have of their own (#6957), by
 * `classType` 1 to 9: of their active preset, or of `preset` (#169). Empty
 * when that preset does not differ per class. A class whose title can't be
 * shown is left out, so it shows the shared one.
 */
export async function classTitlesOf(
	userId: unknown,
	preset: number | null = null
): Promise<Map<number, EquippedTitle>> {
	const key = String(userId);
	const slots = (await titleSlotRows(toObjectIds([key]))).filter(
		(slot) => classOfLayer(slot.preset ?? 0) > 0
	);
	if (slots.length === 0) {
		return new Map();
	}
	const shown = preset ?? (await activePresets(slots)).get(key) ?? 0;
	const { presets } = await outsideTransaction(() => readPresets(key));
	if (!presets.find((one) => one.id === shown)?.perClass) {
		return new Map();
	}
	return await resolveTitles(
		new Map(
			slots
				.filter((slot) => presetOfLayer(slot.preset ?? 0) === shown)
				.map((slot) => [classOfLayer(slot.preset ?? 0), slot] as const)
		)
	);
}

/**
 * The levels shown by the titles in everyone's active preset (#1678), by user
 * id: "0:5" for level 5 on the shared title, "3:5" on the one of class 3.
 * Titles of classes count also while the preset does not differ per class:
 * one refresh too many changes nothing.
 */
export async function wornTitleLevels(): Promise<Map<string, string>> {
	const slots = await titleSlotRows();
	const active = await activePresets(slots);
	const titles = await resolveTitles(
		new Map(
			slots
				.filter(
					(slot) =>
						presetOfLayer(slot.preset ?? 0) ===
						(active.get(String(slot.userId)) ?? 0)
				)
				.map((slot) => [slot, slot] as const)
		)
	);
	const levels = new Map<string, string[]>();
	for (const [slot, { level }] of titles) {
		if (level) {
			const userId = String(slot.userId);
			levels.set(userId, [
				...(levels.get(userId) ?? []),
				`${classOfLayer(slot.preset ?? 0)}:${level}`,
			]);
		}
	}
	return new Map(
		[...levels].map(([userId, shown]) => [userId, shown.sort().join(" ")])
	);
}

/* --------------------------------- cache ----------------------------------- */

const wornTitles = createWornCache<EquippedTitle>(async (userIds) =>
	resolveWorn(await titleSlotRows(userIds && toObjectIds(userIds)))
);

/**
 * Every worn title in memory, reloaded first when older than 30 seconds, and
 * the players forgotten since read again.
 */
export const loadEquippedTitleCache = (now?: Date): Promise<void> =>
	wornTitles.load(now);

/**
 * The same without the wait: a list past its 30 seconds is reloaded behind
 * the caller (./worn-cache.ts). `onError` hears of a reload that failed after
 * the answer. Awaited by every request, and by code outside one before it
 * calls `wornTitleOf` (titles/holders.ts).
 */
export const keepEquippedTitles = (
	onError: (error: unknown) => void,
	now?: Date
): Promise<void> => wornTitles.keep(onError, now);

/** The title `userId` wears, from memory (see the header). Null without one. */
export const wornTitleOf = (userId: unknown): EquippedTitle | null =>
	userId ? wornTitles.get(String(userId)) : null;

/**
 * Forget what `userId` wears: after any change of their title slot (equip,
 * None, a removed copy) or of their active preset. The next read loads that
 * player again.
 */
export const forgetEquippedTitle = (userId: unknown): void =>
	wornTitles.forget(userId ? String(userId) : null);

/** Drop the whole cache (tests). */
export const clearEquippedTitleCache = (): void => wornTitles.clear();
