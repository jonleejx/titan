import Ionicons from "@expo/vector-icons/Ionicons";
import {
	BottomSheetFlatList,
	type BottomSheetFlatListMethods,
} from "@gorhom/bottom-sheet";
import { useThemeColor } from "heroui-native/hooks";
import { memo, useEffect, useMemo, useRef } from "react";
import { Pressable, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useDrawerHeight } from "@/components/bottom-drawer";
import { LightImage } from "@/components/light-image";
import type { IconName } from "@/components/ui";
import { assetUrl } from "@/lib/api";
import {
	type PickerCell,
	type PickerGroup,
	type PickerRow,
	pickerRows,
} from "@/lib/reactions";

/** Finger-sized: 44 points and a little air. */
const CELL = 46;
const NAME_HEIGHT = 28;
const EDGE = 12;
const MAX_WIDTH = 560;

/** In the order of the list. */
const GROUP_ICONS: readonly IconName[] = [
	"happy-outline",
	"hand-left-outline",
	"paw-outline",
	"fast-food-outline",
	"car-outline",
	"trophy-outline",
	"bulb-outline",
	"text-outline",
	"flag-outline",
];

function Cell({
	cell: { image, key, title },
	onPick,
}: {
	cell: PickerCell;
	onPick: (key: string) => void;
}) {
	const uri = assetUrl(image);
	return (
		<Pressable
			accessibilityLabel={title}
			accessibilityRole="button"
			className="items-center justify-center rounded-md active:bg-default"
			onPress={() => onPick(key)}
			style={{ height: CELL, width: CELL }}
		>
			{uri ? (
				<LightImage
					art={{ original: uri, small: null }}
					resizeMode="contain"
					style={{ height: 30, width: 30 }}
				/>
			) : (
				<Text
					className="text-foreground"
					style={{ fontSize: 27, lineHeight: 36 }}
				>
					{key}
				</Text>
			)}
		</Pressable>
	);
}
const CellButton = memo(Cell);

const rowHeight = (row: PickerRow) => ("title" in row ? NAME_HEIGHT : CELL);

/** The buttons under the names of their groups, drawn as they scroll in. */
export function Rows({
	groups,
	onPick,
	withBar,
}: {
	groups: readonly PickerGroup[];
	onPick: (key: string) => void;
	/** A row of icons on top that go to each group. */
	withBar: boolean;
}) {
	const { width } = useWindowDimensions();
	const columns = Math.max(
		1,
		Math.floor((Math.min(width, MAX_WIDTH) - 2 * EDGE) / CELL)
	);
	const insets = useSafeAreaInsets();
	const list = useRef<BottomSheetFlatListMethods>(null);
	const { full, makeFull } = useDrawerHeight();
	/** The group to go to once the drawer is full: below that no list moves. */
	const wanted = useRef(-1);
	useEffect(() => {
		if (full && wanted.current >= 0) {
			list.current?.scrollToIndex({ animated: false, index: wanted.current });
		}
		wanted.current = -1;
	}, [full]);
	const { offsets, rows } = useMemo(() => {
		const all = pickerRows(groups, columns);
		let next = 0;
		return {
			offsets: all.map((row) => {
				const at = next;
				next += rowHeight(row);
				return at;
			}),
			rows: all,
		};
	}, [columns, groups]);
	return (
		<View className="flex-1 gap-2">
			{withBar ? (
				<GroupBar
					groups={groups}
					onGo={(title) => {
						const index = rows.findIndex((row) => row.key === title);
						if (index < 0) {
							return;
						}
						if (full) {
							list.current?.scrollToIndex({ animated: false, index });
							return;
						}
						wanted.current = index;
						makeFull();
					}}
				/>
			) : null}
			<BottomSheetFlatList
				contentContainerStyle={{
					// With the bar there is a footer under it, which has this space.
					paddingBottom: EDGE + (withBar ? 0 : insets.bottom),
					paddingHorizontal: EDGE,
				}}
				data={rows}
				getItemLayout={(data, index) => {
					const row = data?.[index];
					return {
						index,
						length: row ? rowHeight(row) : CELL,
						offset: offsets[index] ?? 0,
					};
				}}
				initialNumToRender={10}
				keyboardShouldPersistTaps="handled"
				keyExtractor={(row) => row.key}
				ref={list}
				renderItem={({ item }: { item: PickerRow }) =>
					"title" in item ? (
						<Text
							accessibilityRole="header"
							className="font-medium text-muted text-xs"
							numberOfLines={1}
							style={{ height: NAME_HEIGHT, lineHeight: NAME_HEIGHT }}
						>
							{item.title}
						</Text>
					) : (
						<View className="flex-row" style={{ height: CELL }}>
							{item.cells.map((cell) => (
								<CellButton cell={cell} key={cell.key} onPick={onPick} />
							))}
						</View>
					)
				}
				style={{ flex: 1 }}
			/>
		</View>
	);
}

function GroupBar({
	groups,
	onGo,
}: {
	groups: readonly PickerGroup[];
	onGo: (title: string) => void;
}) {
	const muted = useThemeColor("muted");
	const shown = groups.filter(({ cells }) => cells.length > 0);
	// The recently used ones stand before the nine groups of the list.
	const extra = shown.length - GROUP_ICONS.length;
	return (
		<View className="flex-row px-2">
			{shown.map(({ title }, index) => (
				<Pressable
					accessibilityLabel={title}
					accessibilityRole="button"
					className="h-11 flex-1 items-center justify-center rounded-md active:bg-default"
					key={title}
					onPress={() => onGo(title)}
				>
					<Ionicons
						color={muted}
						name={GROUP_ICONS[index - extra] ?? "time-outline"}
						size={20}
					/>
				</Pressable>
			))}
		</View>
	);
}
