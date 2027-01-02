// The rows of an export that name a copy by its serial or its id: while that
// copy is a present (#1351) somebody else wrapped, the row does not say which
// item it is (#6448).
import { BankItemModel, InventoryItemModel, mongoose } from "@hype/db";
import { isObjectIdString } from "@hype/db/lib/text";

import { unopenedPresents } from "../../inventory/unopened-presents";

type Row = Record<string, unknown>;

/** What a row knows of a copy: its held row, its inventory id, its serial. */
interface NamedCopy {
	bank?: unknown;
	copy?: unknown;
	serial?: unknown;
}

interface Rule {
	copiesOf: (row: Row) => NamedCopy[];
	hide: (row: Row, isPresent: (copy: NamedCopy) => boolean) => Row;
}

const without = (row: Row, fields: readonly string[]): Row =>
	Object.fromEntries(
		Object.entries(row).filter(([field]) => !fields.includes(field))
	);

/** A row about one copy, and its fields that tell which item that is. */
const oneCopy = (
	copyOf: (row: Row) => NamedCopy,
	fields: readonly string[]
): Rule => ({
	copiesOf: (row) => [copyOf(row)],
	hide: (row) => without(row, fields),
});

const bySerial = ({ serial }: Row): NamedCopy => ({ serial });
const byHeldRow = ({ bankItemId }: Row): NamedCopy => ({ bank: bankItemId });

/** A find names its copy in `ref` (packages/db inventory model). */
function foundCopy({ ref }: Row): NamedCopy {
	const { id, kind } = (ref ?? {}) as { id?: unknown; kind?: unknown };
	if (kind === "bank") {
		return { bank: id };
	}
	return kind === "item" ? { copy: id } : {};
}

const hasOf = ({ has }: Row): Row[] => (Array.isArray(has) ? has : []);

/** The item of a stake, as it was when it was put in. */
const STAKED_FIELDS = [
	"description",
	"image",
	"name",
	"price",
	"quality",
	"storeItemId",
];

const RULES: Readonly<Record<string, Rule>> = {
	casino_giveaway_items: oneCopy(byHeldRow, ["price"]),
	casino_lottery_items: oneCopy(byHeldRow, ["price"]),
	coinflip_items: oneCopy(byHeldRow, STAKED_FIELDS),
	found_entries: oneCopy(foundCopy, ["earned", "itemId"]),
	item_drops: oneCopy(bySerial, [
		"activity",
		"earned",
		"itemId",
		"notable",
		"quality",
		"qualityRank",
		"serial",
		"shiny",
		"sourceItemId",
	]),
	item_history: oneCopy(bySerial, [
		"earned",
		"itemId",
		"price",
		"serial",
		"sourceItemId",
	]),
	jackpot_items: oneCopy(byHeldRow, STAKED_FIELDS),
	mysterybox_items: oneCopy(byHeldRow, ["itemId"]),
	trade_items: oneCopy(
		({ inventoryItemId, serial }) => ({ copy: inventoryItemId, serial }),
		["agreed", "itemId", "serial"]
	),
	trade_posts: {
		copiesOf: (row) =>
			hasOf(row).map(({ inventoryItemId }) => ({ copy: inventoryItemId })),
		hide: (row, isPresent) => ({
			...without(row, ["hasItemIds", "hasQualities", "itemIds"]),
			has: hasOf(row).map((entry) =>
				isPresent({ copy: entry.inventoryItemId })
					? without(entry, ["itemId"])
					: entry
			),
		}),
	},
};

const idsOf = (values: readonly unknown[]): mongoose.Types.ObjectId[] =>
	[...new Set(values.map(String))]
		.filter(isObjectIdString)
		.map((id) => new mongoose.Types.ObjectId(id));

/** Tells which of `copies` are presents that the player may not look into. */
async function presentsAmong(
	copies: readonly NamedCopy[],
	userId: string
): Promise<(copy: NamedCopy) => boolean> {
	const me = new mongoose.Types.ObjectId(userId);
	const wrapped = {
		"wrap.by": { $ne: me, $type: "objectId" as const },
	};
	const ids = idsOf(copies.flatMap(({ copy }) => copy ?? []));
	const bankIds = idsOf(copies.flatMap(({ bank }) => bank ?? []));
	const [serials, owned, away, held] = await Promise.all([
		unopenedPresents(
			copies.map(({ serial }) => serial),
			userId
		),
		ids.length > 0
			? InventoryItemModel.find(
					{ ...wrapped, _id: { $in: ids } },
					{ _id: 1 }
				).lean()
			: [],
		// Their own present that a game or a giveaway holds now.
		ids.length > 0
			? BankItemModel.find(
					{
						...wrapped,
						deleted: false,
						sourceInventoryItemId: { $in: ids },
						userId: me,
					},
					{ sourceInventoryItemId: 1 }
				).lean()
			: [],
		bankIds.length > 0
			? BankItemModel.find(
					{ ...wrapped, _id: { $in: bankIds } },
					{ _id: 1 }
				).lean()
			: [],
	]);
	const hiddenIds = new Set([
		...owned.map((row) => String(row._id)),
		...away.map((row) => String(row.sourceInventoryItemId)),
	]);
	const hiddenBank = new Set(held.map((row) => String(row._id)));
	return ({ bank, copy, serial }) =>
		hiddenBank.has(String(bank)) ||
		hiddenIds.has(String(copy)) ||
		serials.has(Number(serial));
}

/** `rows` of `collection`, without the item inside the player's presents. */
export async function withoutPresents(
	collection: string,
	rows: Row[],
	userId: string
): Promise<Row[]> {
	const rule = RULES[collection];
	if (!rule) {
		return rows;
	}
	const isPresent = await presentsAmong(rows.flatMap(rule.copiesOf), userId);
	return rows.map((row) =>
		rule.copiesOf(row).some(isPresent) ? rule.hide(row, isPresent) : row
	);
}
