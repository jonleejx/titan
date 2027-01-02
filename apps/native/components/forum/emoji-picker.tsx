import Ionicons from "@expo/vector-icons/Ionicons";
import type { EmoteItem } from "@hype/contracts/chat";
import {
	type Emoji,
	type EmojiGroup,
	emojiNames,
	findEmoji,
	plainEmoji,
	SKIN_TONES,
	withTone,
} from "@hype/contracts/emoji-picker";
import type { EmoteLite } from "@hype/contracts/forum";
import { reactionName } from "@hype/contracts/reaction-state";
import { useThemeColor } from "heroui-native/hooks";
import { Input } from "heroui-native/input";
import { cn } from "heroui-native/utils";
import { useMemo, useState } from "react";
import { Pressable, Text, View } from "react-native";

import { DrawerFooter, DrawerPanel, Overlay } from "@/components/bottom-drawer";
import { SwipeTabs } from "@/components/swipe-tabs";
import { Segmented, StateView } from "@/components/ui";
import { useApi } from "@/hooks/use-api";
import { useEmojiHabits, useEmojiList } from "@/hooks/use-emoji";
import { paths } from "@/lib/query-keys";
import type { PickerCell, PickerGroup } from "@/lib/reactions";

import { Rows } from "./emoji-rows";

export const PICKER_TITLE = "Emotes and emoji";
const RECENT = "Recently used";
const FOUND_MAX = 90;

type Tab = "emoji" | "emotes";
const TABS: { label: string; value: Tab }[] = [
	{ label: "Emotes", value: "emotes" },
	{ label: "Emoji", value: "emoji" },
];
const TAB_ORDER = TABS.map(({ value }) => value);
/** The one that was open last, until the app closes. */
let lastTab: Tab = "emotes";

const emoteCell = ({ id, image, name }: EmoteItem): PickerCell => ({
	image,
	key: id,
	title: `:${name}:`,
});
const emojiCell = (
	{ emoji, name, toned }: Emoji,
	tone: string
): PickerCell => ({
	key: toned ? withTone(emoji, tone) : emoji,
	title: name,
});

/** The skin tone of every emoji that takes one, remembered. */
function SkinTones({
	onChange,
	tone,
}: {
	onChange: (tone: string) => void;
	tone: string;
}) {
	return (
		<View className="flex-row justify-center gap-1 py-1">
			{SKIN_TONES.map((one) => {
				const selected = one.tone === tone;
				return (
					<Pressable
						accessibilityLabel={`${one.name} skin tone`}
						accessibilityRole="button"
						accessibilityState={{ selected }}
						aria-pressed={selected}
						className={cn(
							"h-11 w-11 items-center justify-center rounded-md active:opacity-60",
							selected && "bg-default"
						)}
						key={one.name}
						onPress={() => onChange(one.tone)}
					>
						<Text style={{ fontSize: 24, lineHeight: 32 }}>
							{withTone("✋", one.tone)}
						</Text>
					</Pressable>
				);
			})}
		</View>
	);
}

const NO_EMOTES: readonly EmoteItem[] = [];

/** The two parts of the picker, and what a search finds in both. */
function usePickerGroups({
	emoji,
	emotes,
	exclude,
	q,
	recent,
	tab,
	tone,
}: {
	emoji: EmojiGroup[] | null;
	emotes: readonly EmoteItem[];
	exclude?: ReadonlySet<string>;
	q: string;
	/** As they were when the picker opened. */
	recent: readonly string[];
	tab: Tab;
	tone: string;
}): PickerGroup[] {
	return useMemo(() => {
		const free = emotes.filter(({ id }) => !exclude?.has(id));
		if (q) {
			const name = q.toLowerCase().replaceAll(":", "");
			return [
				{
					cells: free
						.filter((emote) => emote.name.toLowerCase().includes(name))
						.slice(0, FOUND_MAX)
						.map(emoteCell),
					title: "Emotes",
				},
				{
					cells: findEmoji(emoji ?? [], name, FOUND_MAX).map((one) =>
						emojiCell(one, tone)
					),
					title: "Emoji",
				},
			];
		}
		if (tab === "emoji") {
			const names = emojiNames(emoji ?? []);
			return [
				{
					cells: recent.map((key) => ({
						key,
						title: names.get(plainEmoji(key)) ?? key,
					})),
					title: RECENT,
				},
				...(emoji ?? []).map(({ items, name }) => ({
					cells: items.map((one) => emojiCell(one, tone)),
					title: name,
				})),
			];
		}
		return [
			{ cells: free.filter((e) => e.mine).map(emoteCell), title: "My Emotes" },
			{
				cells: free.filter((e) => e.isFavourite).map(emoteCell),
				title: "My Favourites",
			},
			{
				cells: free.filter((e) => !(e.mine || e.isFavourite)).map(emoteCell),
				title: "All Emotes",
			},
		];
	}, [emoji, emotes, exclude, q, recent, tab, tone]);
}

/** A standard emoji, as the emotes are picked. */
function asEmote(
	key: string,
	groups: ReturnType<typeof useEmojiList>["groups"]
): EmoteLite {
	const names = emojiNames(groups ?? []);
	return {
		id: key,
		image: "",
		mine: false,
		name: names.get(plainEmoji(key)) ?? key,
	};
}

/**
 * The site's emotes and the standard emoji in two parts, with one search over
 * both (#6344). Stands in a drawer.
 */
export function EmojiPicker({
	exclude,
	onPick,
}: {
	/** Not offered: the reactions someone gave already. */
	exclude?: ReadonlySet<string>;
	onPick: (emote: EmoteLite) => void;
}) {
	const [tab, setTab] = useState(lastTab);
	const [q, setQ] = useState("");
	const emoji = useEmojiList();
	const emotes = useApi<{ items: EmoteItem[] }>(paths.emotes);
	const { recent, setTone, tone, used } = useEmojiHabits();
	// A pick must not move the others.
	const [last, setLast] = useState(recent);
	if (last.length === 0 && recent.length > 0) {
		setLast(recent);
	}
	const items = emotes.data?.items ?? NO_EMOTES;
	const asked = q.trim();
	const groups = usePickerGroups({
		emoji: emoji.groups,
		emotes: items,
		exclude,
		q: asked,
		recent: last,
		tab,
		tone,
	});

	const pick = (key: string) => {
		const emote = items.find(({ id }) => id === key);
		if (emote) {
			const { id, image, mine, name } = emote;
			onPick({ id, image, mine, name });
			return;
		}
		used(key);
		onPick(asEmote(key, emoji.groups));
	};

	const onEmoji = tab === "emoji" && !asked;
	const nothing = groups.every(({ cells }) => cells.length === 0);
	const emojiWait = !(emoji.groups || emoji.error);
	const loading = emotes.loading || emojiWait;
	const part = onEmoji
		? { ...emoji, loading: emojiWait }
		: { error: emotes.error, loading: emotes.loading, retry: emotes.refresh };
	const openTab = (next: Tab) => {
		lastTab = next;
		setTab(next);
	};
	const waits = asked ? nothing && loading : part.loading;
	return (
		<View className="flex-1 gap-2">
			<View className="gap-2 px-3">
				<Input
					accessibilityLabel="Search emotes and emoji"
					autoCapitalize="none"
					autoCorrect={false}
					className="android:[elevation:0]"
					maxLength={40}
					onChangeText={setQ}
					placeholder="Search emotes and emoji"
					returnKeyType="search"
					value={q}
				/>
				{asked ? null : (
					<Segmented onChange={openTab} options={TABS} value={tab} />
				)}
			</View>
			<SwipeTabs
				onChange={openTab}
				// What a search finds is of both.
				tabs={asked ? [] : TAB_ORDER}
				value={tab}
			>
				{nothing || waits || (part.error && !asked) ? (
					<View className="flex-1">
						<StateView
							compact
							empty={{
								icon: "happy-outline",
								title: asked
									? "Nothing found. Try another word."
									: "No emotes here yet.",
							}}
							error={asked ? null : part.error}
							loading={waits}
							onRetry={part.retry}
						/>
					</View>
				) : (
					<Rows
						groups={groups}
						key={asked || tab}
						onPick={pick}
						withBar={onEmoji}
					/>
				)}
			</SwipeTabs>
			{onEmoji ? (
				<DrawerFooter>
					<SkinTones onChange={setTone} tone={tone} />
				</DrawerFooter>
			) : null}
		</View>
	);
}

/** The button by a text box that puts an emote or emoji in it. */
export function EmojiButton({
	disabled,
	onInsert,
}: {
	disabled?: boolean;
	/** The emoji itself, or the `:name:` of an emote. */
	onInsert: (text: string) => void;
}) {
	const muted = useThemeColor("muted");
	const [open, setOpen] = useState(false);
	const close = () => setOpen(false);
	return (
		<>
			<Pressable
				accessibilityLabel="Add an emoji"
				accessibilityRole="button"
				accessibilityState={{ disabled, expanded: open }}
				className={cn(
					"h-11 w-11 items-center justify-center rounded-full active:opacity-60",
					disabled && "opacity-50"
				)}
				disabled={disabled}
				onPress={() => setOpen(true)}
			>
				<Ionicons color={muted} name="happy-outline" size={24} />
			</Pressable>
			{open ? (
				<Overlay onClose={close}>
					<DrawerPanel onClose={close} title={PICKER_TITLE}>
						<EmojiPicker
							onPick={(emote) => {
								close();
								onInsert(reactionName(emote));
							}}
						/>
					</DrawerPanel>
				</Overlay>
			) : null}
		</>
	);
}
