// 伴奏の曲データ。どれも BPM 共通で、A メロ 8 小節 + B メロ 8 小節 = 16 小節で 1 曲として一周する。
// B メロの終わりは A メロの頭へ戻るコードで締め、ループしても曲がつながって聞こえるようにする。
// メロディ・コードはすべてこのゲームのためのオリジナル。

/** メロディを鳴らす楽器 */
export type LeadKind =
	| "marimba"
	| "steel"
	| "chip"
	| "brass"
	| "epiano"
	| "flute"
	| "saw"
	| "glide"
	| "musicBox"
	| "vibes"
	| "piano"
	| "whistle"
	| "nylon";
/** 伴奏の刻み方。none は伸びる和音だけ */
export type CompKind =
	| "stab"
	| "arp"
	| "power"
	| "chop"
	| "bounce"
	| "keys"
	| "piano"
	| "rolling"
	| "strum"
	| "picking"
	| "fingerstyle"
	| "none";
/** 打楽器のセット */
export type PercKind =
	| "pop"
	| "tropical"
	| "chip"
	| "funk"
	| "lofi"
	| "march"
	| "matsuri"
	| "rock"
	| "breaks"
	| "swing"
	| "half"
	| "folk"
	| "brush"
	| "bossa";
export type BassKind = "pluck" | "chip" | "round" | "synth" | "nylon" | "piano";

export interface SongSource {
	id: string;
	name: string;
	/** タイトル画面に出す一言 */
	mood: string;
	lead: LeadKind;
	comp: CompKind;
	perc: PercKind;
	bassKind: BassKind;
	/** 8 分の裏を遅らせる量（16 分音符に対する割合）。0 で跳ねない */
	swing: number;
	/**
	 * 4 小節ぶんのコード。1 小節に 1 つ、"F-G" と書くと 2 拍ずつ。
	 * A は A メロ（2 回くり返す）、B は B メロ（2 回くり返す）。
	 */
	chords: { A: string; B: string };
	/**
	 * 2 小節ぶんのメロディ。"ステップ:音名" をスペース区切りで並べる（ステップは 0〜31 の 16 分音符）。
	 * "0:E5:3" のように末尾で長さを指定できる（単位は 16 分音符、省略時は 1）。
	 * 曲は A1 A2 A1 A2 B1 B2 B1 B2 の順に並ぶ。
	 */
	phrases: { A1: string; A2: string; B1: string; B2: string };
	/** 各メロの 7〜8 小節目だけ、2 回目の A2・B2 を差し替える */
	endings?: { A: string; B: string };
	/** 1 小節ぶんのベースの刻み。[ステップ, コードのルートからの半音数, 長さ（ステップ数）] */
	bassPattern: [number, number, number][];
}

/** 再生用に展開した曲データ */
export interface Song {
	id: string;
	name: string;
	mood: string;
	lead: LeadKind;
	comp: CompKind;
	perc: PercKind;
	bassKind: BassKind;
	swing: number;
	/** 1 曲の長さ（16 分音符のステップ数） */
	steps: number;
	/** ステップごとのコード構成音（MIDI ノート番号） */
	chords: number[][];
	/** ステップ → [音高, 長さ] */
	melody: Map<number, [number, number]>;
	/** ステップ → [音高, 長さ] */
	bass: Map<number, [number, number]>;
}

export const BAR_STEPS = 16;
const SECTION_BARS = 4;
const ORDER = ["A1", "A2", "A1", "A2", "B1", "B2", "B1", "B2"] as const;

const PITCH_CLASS: Record<string, number> = {
	C: 0,
	D: 2,
	E: 4,
	F: 5,
	G: 7,
	A: 9,
	B: 11,
};

const CHORD_QUALITY: Record<string, number[]> = {
	"": [0, 4, 7],
	m: [0, 3, 7],
	"7": [0, 4, 7, 10],
	m7: [0, 3, 7, 10],
	maj7: [0, 4, 7, 11],
	m9: [0, 3, 7, 10, 14],
	maj9: [0, 4, 7, 11, 14],
	"5": [0, 7, 12],
};

function pitchClass(letter: string, accidental: string): number {
	const base = PITCH_CLASS[letter];
	if (base === undefined) throw new Error(`音名が不正: ${letter}`);
	const shift = accidental === "#" ? 1 : accidental === "b" ? -1 : 0;
	return (base + shift + 12) % 12;
}

/** "C#5" のような音名を MIDI ノート番号にする（C4 = 60） */
export function noteToMidi(name: string): number {
	const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
	if (!m) throw new Error(`音名が不正: ${name}`);
	const [, letter = "", accidental = "", octave = ""] = m;
	const pc = pitchClass(letter, accidental);
	// B#・Cb のようにオクターブをまたぐ表記は使わない前提
	return (Number(octave) + 1) * 12 + pc;
}

/** コード名を、ルートを G3〜F#4 に置いた構成音にする */
export function chordToMidi(name: string): number[] {
	const m = /^([A-G])([#b]?)(.*)$/.exec(name);
	const quality = m ? CHORD_QUALITY[m[3] ?? ""] : undefined;
	if (!m || !quality) throw new Error(`コード名が不正: ${name}`);
	const pc = pitchClass(m[1] ?? "", m[2] ?? "");
	const root = 55 + ((pc - 7 + 12) % 12);
	return quality.map((i) => root + i);
}

/** コードのルート音を、ベース用に C3〜B3 に置く */
function bassRoot(chord: number[]): number {
	const root = chord[0] ?? 48;
	return 48 + (root % 12);
}

function parsePhrase(src: string, where: string): Song["melody"] {
	const notes: Song["melody"] = new Map();
	for (const token of src.trim().split(/\s+/)) {
		const [stepText = "", name = "", lenText = "1", extra] = token.split(":");
		const step = Number(stepText);
		if (!Number.isInteger(step) || step < 0 || step >= BAR_STEPS * 2) {
			throw new Error(`${where} のステップが不正: ${token}`);
		}
		const len = Number(lenText);
		if (
			extra !== undefined ||
			!Number.isInteger(len) ||
			len < 1 ||
			step + len > BAR_STEPS * 2
		) {
			throw new Error(`${where} の音の長さが不正: ${token}`);
		}
		notes.set(step, [noteToMidi(name), len]);
	}
	return notes;
}

function parseSection(src: string, where: string): number[][] {
	const bars = src.trim().split(/\s+/);
	if (bars.length !== SECTION_BARS) {
		throw new Error(`${where} のコードは ${SECTION_BARS} 小節ぶん必要: ${src}`);
	}
	const steps: number[][] = [];
	for (const bar of bars) {
		const names = bar.split("-");
		if (names.length > 2)
			throw new Error(`${where} の 1 小節のコードは 2 つまで: ${bar}`);
		const chords = names.map(chordToMidi);
		for (let i = 0; i < BAR_STEPS; i++) {
			const half = names.length === 2 && i >= BAR_STEPS / 2 ? 1 : 0;
			steps.push(chords[half] ?? []);
		}
	}
	return steps;
}

export function compileSong(src: SongSource): Song {
	const sectionChords = {
		A: parseSection(src.chords.A, `${src.id} の A`),
		B: parseSection(src.chords.B, `${src.id} の B`),
	};
	const chords: number[][] = [];
	const melody: Song["melody"] = new Map();
	ORDER.forEach((key, i) => {
		const offset = i * BAR_STEPS * 2;
		// 各フレーズは 2 小節。所属するメロのコード 4 小節のうち、前半か後半かを使う
		const part = key[0] === "A" ? "A" : "B";
		const section = sectionChords[part];
		const half = key.endsWith("1") ? 0 : BAR_STEPS * 2;
		chords.push(...section.slice(half, half + BAR_STEPS * 2));
		const ending = i % 4 === 3 ? src.endings?.[part] : undefined;
		for (const [step, note] of parsePhrase(
			ending ?? src.phrases[key],
			`${src.id} の ${key}${ending ? " 終わり" : ""}`,
		)) {
			melody.set(offset + step, note);
		}
	});

	const bass = new Map<number, [number, number]>();
	for (let bar = 0; bar < chords.length / BAR_STEPS; bar++) {
		for (const [step, interval, len] of src.bassPattern) {
			const at = bar * BAR_STEPS + step;
			const chord = chords[at] ?? [];
			bass.set(at, [bassRoot(chord) + interval, len]);
		}
	}

	return {
		id: src.id,
		name: src.name,
		mood: src.mood,
		lead: src.lead,
		comp: src.comp,
		perc: src.perc,
		bassKind: src.bassKind,
		swing: src.swing,
		steps: chords.length,
		chords,
		melody,
		bass,
	};
}

const SOURCES: SongSource[] = [
	{
		id: "pop",
		name: "ハッピーポップ",
		mood: "明るく跳ねるマリンバ",
		lead: "marimba",
		comp: "stab",
		perc: "pop",
		bassKind: "pluck",
		swing: 0,
		chords: { A: "C G Am F-G", B: "F G Em-Am Dm-G" },
		phrases: {
			A1: "0:E5 2:G5 3:A5 4:G5 6:E5 8:C5 10:D5 11:E5 14:G5 16:B4 18:D5 19:G5 20:F5 22:D5 24:B4 26:D5 28:E5 30:D5",
			A2: "0:C5 2:E5 3:A5 4:G5 6:E5 8:A4 10:C5 11:E5 12:D5 14:C5 16:A4 18:C5 20:F5 22:E5 24:D5 26:B4 28:D5 30:G5",
			B1: "0:A5 2:C6 4:A5 6:F5 8:G5 10:A5 12:G5 14:F5 16:G5 18:B5 20:D6 22:B5 24:A5 26:G5 28:F5 30:D5",
			B2: "0:E5 2:G5 4:B5 6:G5 8:A5 10:C6 12:B5 14:A5 16:F5 18:A5 20:D6 22:C6 24:B5 26:A5 28:G5 30:D5",
		},
		bassPattern: [
			[0, 0, 2],
			[3, 12, 1],
			[6, 7, 2],
			[8, 0, 1],
			[10, 12, 1],
			[11, 7, 2],
			[14, 7, 2],
		],
	},
	{
		id: "tropical",
		name: "トロピカル",
		mood: "南国のスチールドラム",
		lead: "steel",
		comp: "stab",
		perc: "tropical",
		bassKind: "pluck",
		swing: 0,
		chords: { A: "F C Dm Bb-C", B: "Bb C Am-Dm Gm-C" },
		phrases: {
			A1: "0:C5 3:F5 6:A5 8:G5 10:F5 11:G5 14:A5 16:G5 19:E5 22:C5 24:D5 26:E5 27:G5 30:E5",
			A2: "0:D5 3:F5 6:A5 8:C6 10:A5 11:F5 14:A5 16:A#5 18:A5 19:F5 22:D5 24:E5 26:G5 28:C6 30:G5",
			B1: "0:D6 2:C6 3:A#5 6:F5 8:A#5 10:C6 11:D6 14:C6 16:E5 18:G5 19:C6 22:G5 24:A5 26:A#5 28:C6 30:G5",
			B2: "0:C6 2:A5 3:E5 6:A5 8:D6 10:A5 11:F5 14:A5 16:A#5 18:G5 19:D5 22:G5 24:E5 26:G5 27:A#5 30:C6",
		},
		// 3・3・2 で跳ねる
		bassPattern: [
			[0, 0, 2],
			[3, 0, 2],
			[6, 7, 2],
			[8, 0, 2],
			[11, 12, 2],
			[14, 7, 2],
		],
	},
	{
		id: "chip",
		name: "ピコピコ",
		mood: "8bit のゲーム音楽",
		lead: "chip",
		comp: "arp",
		perc: "chip",
		bassKind: "chip",
		swing: 0,
		chords: { A: "Am F C G", B: "F G Em Am-E" },
		phrases: {
			A1: "0:A5 2:E5 4:A5 6:B5 8:C6 10:B5 12:A5 14:E5 16:F5 18:A5 20:C6 22:A5 24:G5 26:F5 28:E5 30:C5",
			A2: "0:E5 2:G5 4:C6 6:G5 8:E5 10:G5 11:A5 12:G5 14:E5 16:D5 18:G5 20:B5 22:D6 24:B5 26:G5 28:D5 30:B4",
			B1: "0:C6 1:A5 2:F5 4:A5 6:C6 8:F6 10:E6 12:C6 14:A5 16:B5 17:G5 18:D5 20:G5 22:B5 24:D6 26:C6 28:B5 30:G5",
			B2: "0:B5 2:G5 4:E5 6:G5 8:B5 10:E6 12:D6 14:B5 16:C6 18:A5 20:E5 22:A5 24:G#5 26:B5 28:E6 30:B5",
		},
		// オクターブを行き来する 8 分
		bassPattern: [
			[0, 0, 2],
			[2, 12, 2],
			[4, 0, 2],
			[6, 12, 2],
			[8, 0, 2],
			[10, 12, 2],
			[12, 0, 2],
			[14, 7, 2],
		],
	},
	{
		id: "funk",
		name: "ファンキー",
		mood: "ノリノリのブラスとベース",
		lead: "brass",
		comp: "stab",
		perc: "funk",
		bassKind: "pluck",
		swing: 0,
		chords: { A: "Dm7 G7 Dm7 G7", B: "Bbmaj7 C7 Am7 Em7-A7" },
		phrases: {
			A1: "0:D5 3:F5 4:D5 6:C5 8:A4 11:C5 14:D5 16:F5 19:G5 20:F5 22:D5 24:B4 27:D5 30:F5",
			A2: "0:A5 3:G5 4:F5 6:D5 8:F5 10:G5 11:A5 14:C6 16:B5 19:A5 20:G5 22:F5 24:D5 27:F5 28:E5 30:D5",
			B1: "0:D6 2:C6 3:A#5 6:A5 8:F5 11:A5 14:A#5 16:C6 18:A#5 19:G5 22:E5 24:G5 27:A#5 30:C6",
			B2: "0:E6 2:C6 3:A5 6:G5 8:E5 11:G5 14:A5 16:G5 18:E5 19:B4 22:D5 24:C#5 26:E5 27:G5 30:A5",
		},
		bassPattern: [
			[0, 0, 1],
			[2, 12, 1],
			[3, 0, 1],
			[6, 7, 1],
			[7, 10, 1],
			[8, 12, 2],
			[11, 0, 1],
			[14, 10, 1],
			[15, 12, 1],
		],
	},
	{
		id: "lofi",
		name: "ゆったりローファイ",
		mood: "まったり揺れるエレピ",
		lead: "epiano",
		comp: "none",
		perc: "lofi",
		bassKind: "round",
		swing: 0.18,
		chords: { A: "Fmaj7 Em7-Am7 Dm7 Gm7-C7", B: "Bbmaj7 Am7 Gm7 C7" },
		phrases: {
			A1: "0:E5 4:F5 6:A5 10:G5 12:F5 16:E5 18:D5 20:E5 24:C5 26:E5 28:G5",
			A2: "0:F5 4:A5 6:C6 10:A5 12:G5 16:F5 18:D5 20:A#4 24:C5 26:E5 28:G5",
			B1: "0:D6 4:C6 6:A5 10:F5 12:A5 16:G5 18:E5 20:C5 24:E5 26:G5 28:A5",
			B2: "0:A#5 4:A5 6:F5 10:D5 12:F5 16:E5 18:G5 20:A#5 24:A5 26:G5 28:E5",
		},
		bassPattern: [
			[0, 0, 4],
			[6, 7, 2],
			[8, 0, 3],
			[14, 7, 2],
		],
	},
	{
		id: "march",
		name: "ごきげんマーチ",
		mood: "笛と小太鼓の行進",
		lead: "flute",
		comp: "stab",
		perc: "march",
		bassKind: "round",
		swing: 0,
		chords: { A: "G D G C-D", B: "C G Am-D G-D" },
		phrases: {
			A1: "0:D5 2:G5 4:B5 6:G5 8:D5 10:E5 11:F#5 12:G5 14:B5 16:A5 18:F#5 20:D5 22:F#5 24:A5 26:B5 27:A5 28:F#5 30:D5",
			A2: "0:B5 2:D6 4:B5 6:G5 8:A5 10:B5 12:G5 14:D5 16:E5 18:G5 20:C6 22:G5 24:F#5 26:A5 28:D6 30:C6",
			B1: "0:E6 2:D6 4:C6 6:G5 8:E5 10:G5 12:C6 14:E6 16:D6 18:B5 20:G5 22:D5 24:G5 26:B5 28:D6 30:B5",
			B2: "0:C6 2:A5 4:E5 6:A5 8:F#5 10:A5 12:D6 14:C6 16:B5 18:D6 20:G5 22:B5 24:A5 26:F#5 28:E5 30:F#5",
		},
		// ブン・チャッの行進
		bassPattern: [
			[0, 0, 2],
			[4, 7, 2],
			[8, 0, 2],
			[12, 7, 2],
		],
	},
	{
		id: "matsuri",
		name: "おまつり",
		mood: "笛と鉦のおまつり",
		lead: "flute",
		comp: "none",
		perc: "matsuri",
		bassKind: "round",
		swing: 0,
		chords: { A: "D5 D5 C5 D5", B: "Bb5 C5 D5 C5-A5" },
		phrases: {
			A1: "0:D5 2:F5 3:G5 4:A5 6:G5 8:F5 10:D5 12:C5 14:D5 16:F5 18:G5 20:A5 22:C6 24:A5 26:G5 28:F5 30:G5",
			A2: "0:C6 2:A5 3:G5 4:F5 6:G5 8:A5 10:G5 12:F5 14:C5 16:D5 18:F5 20:G5 22:F5 24:D5 26:C5 28:D5",
			B1: "0:D6 2:C6 3:A5 4:G5 6:A5 8:C6 10:D6 12:C6 14:A5 16:G5 18:A5 20:C6 22:A5 24:G5 26:F5 28:G5 30:A5",
			B2: "0:F6 2:D6 3:C6 4:A5 6:C6 8:D6 10:C6 12:A5 14:G5 16:A5 18:C6 20:G5 22:F5 24:E5 26:G5 28:A5 30:C6",
		},
		bassPattern: [
			[0, 0, 3],
			[4, 7, 2],
			[8, 0, 3],
			[12, 7, 2],
		],
	},
	{
		id: "rock",
		name: "ロックンロール",
		mood: "歪んだギターでかけぬける",
		lead: "saw",
		comp: "power",
		perc: "rock",
		bassKind: "pluck",
		swing: 0,
		chords: { A: "E5 E5 C5-D5 E5", B: "A5 A5 C5 D5" },
		phrases: {
			A1: "0:E5 2:G5 4:A5 6:B5 8:A5 10:G5 12:E5 14:D5 16:E5 18:E5 20:G5 22:B5 24:D6 26:B5 28:A5 30:G5",
			A2: "0:C6 2:B5 4:G5 6:E5 8:D6 10:C6 12:A5 14:F#5 16:G5 18:E5 20:B5 22:E5 24:G5 26:A5 28:B5 30:D6",
			B1: "0:E6 2:D6 4:C6 6:A5 8:C6 10:D6 12:E6 14:E6 16:D6 18:C6 20:A5 22:E5 24:G5 26:A5 28:C6 30:A5",
			B2: "0:E6 2:C6 4:G5 6:C6 8:E6 10:D6 12:C6 14:G5 16:F#5 18:A5 20:D6 22:A5 24:F#5 26:D5 28:E5 30:F#5",
		},
		// 8 分で刻み続ける
		bassPattern: [
			[0, 0, 2],
			[2, 0, 2],
			[4, 0, 2],
			[6, 0, 2],
			[8, 0, 2],
			[10, 0, 2],
			[12, 0, 2],
			[14, 12, 2],
		],
	},
	{
		id: "neon",
		name: "ネオンナイト",
		mood: "きらめくシンセの夜",
		lead: "saw",
		comp: "arp",
		perc: "pop",
		bassKind: "pluck",
		swing: 0,
		chords: { A: "Cm Ab Eb Bb", B: "Fm Ab Cm G" },
		phrases: {
			A1: "0:G5 3:D#5 4:C5 6:D#5 8:G5 11:A#5 12:G5 14:D#5 16:G#5 19:G5 20:D#5 22:C5 24:D#5 27:F5 28:G5 30:G#5",
			A2: "0:G5 3:A#5 4:G5 6:D#5 8:A#5 11:C6 12:A#5 14:G5 16:F5 19:D5 20:A#4 22:D5 24:F5 27:G5 28:F5 30:D5",
			B1: "0:C6 3:G#5 4:F5 6:G#5 8:C6 11:D#6 12:C6 14:G#5 16:D#6 19:C6 20:G#5 22:D#5 24:G#5 27:C6 28:D#6 30:C6",
			B2: "0:D#6 3:D6 4:C6 6:G5 8:D#5 11:G5 12:C6 14:D#6 16:D6 19:B5 20:G5 22:D5 24:F5 27:G5 28:B5 30:D6",
		},
		// 8 分で脈打つ
		bassPattern: [
			[0, 0, 2],
			[2, 12, 2],
			[4, 0, 2],
			[6, 12, 2],
			[8, 0, 2],
			[10, 12, 2],
			[12, 0, 2],
			[14, 12, 2],
		],
	},
	{
		id: "comet",
		name: "彗星ライダー",
		mood: "うなるシンセとブレイクビーツ",
		lead: "glide",
		comp: "chop",
		perc: "breaks",
		bassKind: "synth",
		swing: 0,
		chords: { A: "Em9 Cmaj7 Am7 B7", B: "Cmaj9 D Bm7-Em7 Am7-B7" },
		phrases: {
			A1: "0:B4 2:E5 3:G5:2 6:F#5:3 10:E5 11:B4:2 14:G4 16:B4:3 19:E5 22:D5:3 26:B4 27:G4:2",
			A2: "0:A4 2:E5 3:G5:2 6:E5:3 10:C5 11:A4:2 14:B4 16:D#5:3 19:F#5 22:A5:2 25:F#5 26:D#5:2 30:B4",
			B1: "0:G5:3 3:E5:2 6:B5:4 10:A5 11:G5:2 14:E5 16:F#5:3 19:D5:2 22:A5:4 26:F#5 27:E5:2",
			B2: "0:D5 2:F#5 3:A5:2 6:B5:2 8:G5:3 11:E5 14:B4 16:C5:3 19:E5 22:G5:2 24:F#5:3 27:D#5:2 30:E5",
		},
		endings: {
			A: "0:A4 2:E5 3:G5:2 6:A5:3 10:G5 11:E5:2 16:D#5:3 19:B4 22:D#5 23:F#5 24:A5:3 30:F#5",
			B: "0:D5 2:F#5 3:A5:2 6:B5:2 8:E6:3 11:D6 14:B5 16:A5:3 19:G5 22:E5:2 24:D#5:4 30:F#5 31:D#5",
		},
		// ベースとスネアが交互に前に出るように 2・4 拍目の頭を空ける
		bassPattern: [
			[0, 0, 3],
			[3, 12, 1],
			[6, 0, 2],
			[8, 0, 2],
			[11, 7, 1],
			[14, 0, 1],
			[15, 7, 1],
		],
	},
	{
		id: "soda",
		name: "ラムネステップ",
		mood: "はずむオルゴールと手拍子",
		lead: "musicBox",
		comp: "bounce",
		perc: "swing",
		bassKind: "round",
		swing: 0.32,
		chords: { A: "Fmaj7 D7 Gm7 C7", B: "Bbmaj7 Am7-D7 Gm7 C7" },
		phrases: {
			A1: "0:A5 2:A5 4:C6:3 8:G5 10:A5 12:F5:2 16:F#5 18:F#5 20:A5:3 24:D5 26:E5 28:F#5:2",
			A2: "0:G5 2:Bb5 4:D6:3 8:Bb5 10:A5 12:G5:2 16:E5 18:G5 20:C6:2 22:Bb5 24:G5:3 30:C5",
			B1: "0:D6:3 4:C6 6:Bb5 8:F5 10:Bb5 11:C6 14:D6 16:C6:3 20:A5 22:E5 24:F#5 26:A5 28:D5:2",
			B2: "0:Bb5 2:Bb5 4:A5 6:G5 8:D5 10:G5 12:Bb5:2 16:C6:2 18:G5 20:E5 22:G5 24:C5:3 30:C6",
		},
		endings: {
			A: "0:G5 2:Bb5 4:D6:3 8:Bb5 10:A5 12:G5:2 16:E5 18:G5 20:C6:2 22:F6 24:E6:3 30:C6",
			B: "0:Bb5 2:Bb5 4:A5 6:G5 8:D5 10:F5 12:G5:2 16:E5 18:G5 20:Bb5 22:C6 24:E6:2 26:C6 28:G5 30:C5",
		},
		bassPattern: [
			[0, 0, 5],
			[6, 7, 2],
			[8, 0, 4],
			[12, 7, 2],
			[14, 12, 2],
		],
	},
	{
		id: "tide",
		name: "月夜の入り江",
		mood: "波にゆれるビブラフォン",
		lead: "vibes",
		comp: "keys",
		perc: "half",
		bassKind: "round",
		swing: 0.16,
		chords: { A: "Fmaj9 Em7-Am7 Dm9 G7-Cmaj9", B: "Bbmaj9 Am7 Dm9 Gm7-C7" },
		phrases: {
			A1: "0:G5:5 6:E5:2 8:C5:4 14:A4 16:B4:4 22:D5 24:C5:5",
			A2: "2:A4:2 4:C5:2 6:E5:6 16:D5:3 20:B4:2 22:A4 24:G4:5 30:C5",
			B1: "0:A5:5 6:F5:2 8:D5:4 14:F5 16:G5:4 22:E5:2 24:C5:5",
			B2: "2:D5:2 4:F5:2 6:A5:6 16:Bb5:3 20:A5:2 22:G5 24:E5:5 30:F5",
		},
		endings: {
			A: "2:A4:2 4:C5:2 6:E5:6 16:D5:3 20:G5:2 22:F5 24:E5:4 30:C5",
			B: "2:D5:2 4:F5:2 6:A5:6 16:Bb5:3 20:G5:2 22:D5 24:E5:4 30:C5",
		},
		bassPattern: [
			[0, 0, 8],
			[8, 0, 5],
			[14, 7, 2],
		],
	},
	{
		id: "bossa",
		name: "木もれびボッサ",
		mood: "指弾きギターとシェイカー",
		lead: "nylon",
		comp: "fingerstyle",
		perc: "bossa",
		bassKind: "nylon",
		swing: 0.06,
		chords: { A: "Cmaj9 Am7 Dm9 G7", B: "Fmaj9 Fm7 Em7-A7 Dm9-G7" },
		phrases: {
			A1: "0:E5:3 4:G5 6:E5:4 10:D5 11:C5:3 16:B4:2 18:C5:3 22:E5:3 26:C5 28:A4:2",
			A2: "0:F5:3 4:A5 6:F5:4 10:E5 11:D5:3 16:B4:2 18:D5 20:F5:2 22:E5:3 26:D5:3 30:G4",
			B1: "0:A5:4 6:G5:2 8:E5:3 12:C5 14:F5:2 16:Ab5:4 22:G5:2 24:Eb5:4 30:C5",
			B2: "0:G5:3 4:E5:2 6:D5 8:C#5:3 12:A4:2 16:D5:2 18:F5 20:A5:3 24:G5:2 26:F5 28:D5:2",
		},
		endings: {
			A: "0:F5:3 4:A5 6:F5:4 10:E5 11:D5:3 16:B4:2 18:D5 20:F5:2 22:G5:5 30:E5",
			B: "0:G5:3 4:E5:2 6:D5 8:C#5:3 12:A4:2 16:D5:2 18:F5 20:E5:2 22:D5:2 24:B4:3 28:G4 30:D5",
		},
		bassPattern: [
			[0, 0, 6],
			[6, 0, 1],
			[8, 0, 5],
			[14, 7, 1],
		],
	},
	{
		id: "acorn",
		name: "どんぐりサルサ",
		mood: "木琴とコンガの追いかけっこ",
		lead: "marimba",
		comp: "fingerstyle",
		perc: "tropical",
		bassKind: "nylon",
		swing: 0,
		chords: { A: "Ebmaj7 Cm7 Fm7 Bb7", B: "Abmaj7 G7 Cm7-F7 Fm7-Bb7" },
		phrases: {
			A1: "0:G5 3:Bb5 4:G5 7:F5 8:Eb5 11:G5 14:Bb5 17:C6 19:G5 20:Eb5 23:C5 24:Eb5 27:G5 30:Eb5",
			A2: "0:Ab5 3:C6 4:Ab5 7:G5 8:F5 11:Ab5 14:C6 17:D6 19:Bb5 20:F5 23:D5 24:F5 27:Ab5 30:F5",
			B1: "0:C6 2:Bb5 3:Ab5 6:C6 8:Eb6 11:C6 14:Ab5 16:B5 18:A5 19:G5 22:B5 24:D6 27:B5 30:G5",
			B2: "0:Eb6 3:C6 4:G5 7:Eb5 8:A5 11:C6 14:Eb6 16:C6 19:Ab5 20:F5 23:C5 24:F5 27:Bb5 30:D6",
		},
		endings: {
			A: "0:Ab5 3:C6 4:Ab5 7:G5 8:F5 11:Ab5 14:C6 17:D6 19:Bb5 20:F5 23:D5 24:F5 26:G5 27:Ab5 30:Bb5",
			B: "0:Eb6 3:C6 4:G5 7:Eb5 8:A5 11:C6 14:Eb6 16:C6 19:Ab5 20:F5 23:D5 24:Bb4 27:D5 30:F5",
		},
		bassPattern: [
			[0, 0, 3],
			[5, 7, 1],
			[6, 0, 2],
			[8, 0, 3],
			[11, 7, 2],
			[14, 0, 2],
		],
	},
	{
		id: "mist",
		name: "雨音の手紙",
		mood: "雨だれみたいなピアノ",
		lead: "piano",
		comp: "picking",
		perc: "brush",
		bassKind: "nylon",
		swing: 0,
		chords: { A: "Bm9 Gmaj9 Dmaj7 Em7-F#7", B: "Gmaj9 A7 Dmaj9 Em7-F#7" },
		phrases: {
			A1: "0:B4:2 2:F#5 4:B5:5 10:A5:2 12:F#5:3 18:D5 20:F#5:6 28:E5:2 30:D5",
			A2: "0:C#5:4 6:D5 8:F#5:5 14:E5 16:G5:3 20:F#5:2 22:E5 24:C#5:4 30:A#4",
			B1: "0:B5:6 8:A5:2 10:B5 12:D6:3 16:C#6:6 24:A5:4 30:G5",
			B2: "0:F#5:4 6:A5 8:E5:4 12:D5:3 16:G5:4 22:B5 24:A#5:6",
		},
		endings: {
			A: "0:C#5:4 6:D5 8:F#5:5 14:E5 16:G5:3 20:B5:3 24:A#5:5 30:C#6",
			B: "0:F#5:4 6:A5 8:E5:4 12:D5:3 16:G5:3 20:E5:2 22:D5 24:C#5:4 30:A#4",
		},
		bassPattern: [
			[0, 0, 6],
			[6, 7, 1],
			[8, 0, 4],
		],
	},
	{
		id: "clover",
		name: "四つ葉のリール",
		mood: "笛と手拍子で踊るケルトの輪",
		lead: "whistle",
		comp: "strum",
		perc: "folk",
		bassKind: "nylon",
		swing: 0,
		chords: { A: "D G D-Bm Em-A7", B: "Bm G D-G Em7-A7" },
		phrases: {
			A1: "0:F#5:3 3:G5 4:A5:2 6:F#5:2 8:D5:3 11:E5 12:F#5:2 14:A5 16:B5:3 19:A5 20:G5:2 22:E5:2 24:D5:3 28:B4:2 30:D5:2",
			A2: "0:F#5:3 3:G5 4:A5:2 6:F#5:2 8:B5:3 11:A5 12:F#5:3 16:G5:2 18:B5:2 20:G5 21:F#5 22:E5:2 24:C#5:3 27:D5 28:E5:3",
			B1: "0:D6:3 3:E6 4:D6:2 6:B5:2 8:F#5:2 10:A5:2 12:B5:3 16:B5:2 18:D6:2 20:B5:2 22:A5:2 24:G5:4 30:E5",
			B2: "0:F#5:3 3:G5 4:A5:2 6:D6:2 8:B5:3 11:A5 12:G5:3 16:E5:2 18:G5:2 20:B5:3 24:C#6:2 26:B5:2 28:A5:2 30:C#6:2",
		},
		endings: {
			A: "0:F#5:3 3:G5 4:A5:2 6:F#5:2 8:B5:3 11:A5 12:F#5:3 16:G5:2 18:B5:2 20:G5 21:F#5 22:E5:2 24:A5:3 27:B5 28:C#6:3",
			B: "0:F#5:3 3:G5 4:A5:2 6:D6:2 8:B5:3 11:A5 12:G5:3 16:E5:2 18:G5:2 20:B5:3 24:C#6:3 27:B5 28:A5:2 30:E5:2",
		},
		bassPattern: [
			[0, 0, 3],
			[4, 7, 2],
			[7, 7, 1],
			[8, 0, 3],
			[12, 7, 2],
		],
	},
	{
		id: "cafe",
		name: "琥珀のカップ",
		mood: "ブラシに漂うビブラフォン",
		lead: "vibes",
		comp: "piano",
		perc: "brush",
		bassKind: "nylon",
		swing: 0.42,
		chords: { A: "Abmaj9 Dbmaj9 Cm7-F7 Bbm9-Eb7", B: "Fm9 Bb7 Bbm9 Eb7" },
		phrases: {
			A1: "2:C5 4:Eb5:3 8:G5:3 14:F5 16:Eb5:4 22:C5 24:Ab4:4",
			A2: "2:Bb4 4:Eb5:3 8:A4:3 14:C5 16:Db5:4 22:F5 24:G5:3 28:Bb4:2",
			B1: "0:C5:3 6:Ab5:4 12:G5:2 14:F5 16:D5:4 22:F5 24:Ab5:2 28:C6:3",
			B2: "0:Bb5:4 6:F5:3 12:Db5:3 18:Bb4 20:Eb5:2 24:G5:4 30:Bb4",
		},
		endings: {
			A: "2:Bb4 4:Eb5:3 8:A4:3 14:C5 16:Db5:2 19:F5 20:Ab5:2 24:G5:4 28:Db5:2",
			B: "0:Bb5:4 6:F5:3 12:Db5:2 14:C5 16:Bb4:3 20:Db5:2 24:G4:4 30:Ab4",
		},
		bassPattern: [
			[0, 0, 4],
			[5, 7, 2],
			[8, 0, 5],
			[14, 7, 1],
		],
	},
	{
		id: "oliva",
		name: "赤い靴のルンバ",
		mood: "手拍子と駆けるスペインギター",
		lead: "nylon",
		comp: "strum",
		perc: "folk",
		bassKind: "nylon",
		swing: 0,
		chords: { A: "Dm C Bb A7", B: "Dm7 Gm7 Bb-Gm A7" },
		phrases: {
			A1: "0:D5:2 3:A4 4:D5 5:E5 6:F5:3 10:E5 11:D5:2 14:A4 16:C5:2 19:G4 20:C5 21:D5 22:E5:3 26:D5 27:C5:2 30:A4",
			A2: "0:Bb4:2 3:F5 4:D5 5:E5 6:F5:3 10:D5 11:Bb4:2 14:G4 16:A4:2 19:Bb4 20:C#5:3 24:E5 25:D5 26:C#5:3 30:A4",
			B1: "0:A5:4 6:F5 7:G5 8:A5:2 11:C6:2 14:A5 16:Bb5:4 22:G5 23:A5 24:Bb5:2 27:D6:2 30:Bb5",
			B2: "0:F5:2 3:D5 4:F5 5:G5 6:A5 7:Bb5 8:G5:3 12:D5 14:Bb4 16:C#5:3 20:E5 22:G5:2 24:F5 25:E5 26:D5 27:C#5:2 30:E5",
		},
		endings: {
			A: "0:Bb4:2 3:F5 4:D5 5:E5 6:F5:3 10:D5 11:Bb4:2 14:G4 16:A4:2 19:Bb4 20:C#5:3 24:E5:2 27:G5:2 30:E5",
			B: "0:F5:2 3:D5 4:F5 5:G5 6:A5 7:Bb5 8:G5:3 12:Bb5 14:D6 16:C#6:3 20:A5 22:G5 23:F5 24:E5:3 28:Bb4 29:A4 30:C#5:2",
		},
		bassPattern: [
			[0, 0, 3],
			[3, 7, 2],
			[6, 0, 2],
			[8, 0, 3],
			[12, 7, 2],
			[15, 7, 1],
		],
	},
	{
		id: "moonpath",
		name: "蛍の渡し舟",
		mood: "夜の川にひびく五音の笛",
		lead: "whistle",
		comp: "picking",
		perc: "matsuri",
		bassKind: "nylon",
		swing: 0,
		chords: { A: "Dm Bbmaj7 Fmaj7 Am", B: "Bbmaj7 Dm F-Bb Am" },
		phrases: {
			A1: "0:A5:5 6:F5 7:E5 8:D5:6 16:F5:3 20:A5:2 22:Bb5:6",
			A2: "2:A5:2 4:F5:4 10:E5:4 16:A4:5 22:D5:2 24:E5:6",
			B1: "0:D6:6 8:Bb5 9:A5:5 16:F5:3 20:D5:2 22:F5 23:E5 24:D5:6",
			B2: "0:A5:5 6:F5:2 8:Bb5:4 14:A5:2 16:E5:6 24:A5:5",
		},
		endings: {
			A: "2:A5:2 4:F5:4 10:E5:4 16:A4:3 20:E5:3 24:A5:5 30:E5",
			B: "0:A5:5 6:F5:2 8:Bb5:4 14:F5:2 16:E5:5 22:D5:2 24:A4:6",
		},
		bassPattern: [
			[0, 0, 6],
			[8, 0, 4],
			[12, 7, 3],
		],
	},
	{
		id: "reef",
		name: "サンゴのパレード",
		mood: "島ではじけるスチールドラム",
		lead: "steel",
		comp: "strum",
		perc: "tropical",
		bassKind: "nylon",
		swing: 0.08,
		chords: { A: "Eb Gm7 Ab Bb7", B: "Cm7 Ab Eb-C7 Fm7-Bb7" },
		phrases: {
			A1: "0:G5 2:G5 5:Eb5 8:Bb4 11:Eb5 14:F5 16:G5 18:G5 21:F5 24:D5 27:Bb4 30:D5",
			A2: "0:Eb5 2:Eb5 5:C5 8:Ab4 10:C5 11:Eb5 14:Ab5 16:F5 19:D5 22:Bb4 24:D5 27:F5 30:Bb5",
			B1: "0:C6 3:G5 6:Bb5 8:C6 10:Bb5 11:G5 14:Eb5 16:C6 19:Ab5 22:G5 24:Eb5 27:C5 30:Ab4",
			B2: "0:Bb4 2:Eb5 5:G5 8:E5 11:G5 14:Bb5 16:Ab5 18:Ab5 21:F5 24:D5 27:F5 30:Bb5",
		},
		endings: {
			A: "0:Eb5 2:Eb5 5:C5 8:Ab4 10:C5 11:Eb5 14:Ab5 16:F5 19:D5 22:F5 24:Ab5 26:Bb5 27:D6 30:Bb5",
			B: "0:Bb4 2:Eb5 5:G5 8:E5 11:G5 14:C6 16:Ab5 18:Ab5 21:F5 24:Bb5 26:Ab5 27:F5 30:D5",
		},
		bassPattern: [
			[0, 0, 4],
			[5, 7, 2],
			[8, 0, 3],
			[11, 12, 2],
			[14, 7, 1],
		],
	},
	{
		id: "porch",
		name: "縁側の星あかり",
		mood: "そっと爪弾く夜のギター",
		lead: "nylon",
		comp: "picking",
		perc: "brush",
		bassKind: "nylon",
		swing: 0.1,
		chords: { A: "Dmaj9 F#m7 Gmaj7 Em7-A7", B: "Bm7 F#m7 Gmaj9 D-A7" },
		phrases: {
			A1: "2:A4 4:F#5:5 10:E5:2 14:C#5 16:A4:6 24:C#5:3 28:E5:3",
			A2: "2:B4 4:G5:5 10:F#5:2 14:D5 16:B4:5 22:A4 24:C#5:4",
			B1: "0:D5:3 4:F#5 6:A5:5 12:F#5:2 16:E5:5 22:C#5:2 26:A4:4",
			B2: "0:B4:3 4:D5 6:F#5:5 12:A5:2 16:F#5:4 22:D5 24:E5:5",
		},
		endings: {
			A: "2:B4 4:G5:5 10:F#5:2 14:D5 16:B4:5 22:D5 24:G5:3 28:E5:2 30:C#5",
			B: "0:B4:3 4:D5 6:F#5:5 12:A5:2 16:F#5:4 22:E5 24:C#5:3 28:A4:3",
		},
		bassPattern: [
			[0, 0, 6],
			[8, 0, 4],
			[12, 7, 3],
		],
	},
	{
		id: "rag",
		name: "猫のしっぽラグ",
		mood: "ころころ跳ねるピアノ",
		lead: "piano",
		comp: "piano",
		perc: "swing",
		bassKind: "piano",
		swing: 0.26,
		chords: { A: "Bb G7 C7 F7", B: "Eb Ebm Bb-G7 C7-F7" },
		phrases: {
			A1: "0:D5 2:F5 5:F#5 6:G5 8:F5:2 11:D5 12:Bb4:2 15:B4 16:D5 18:F5 21:F#5 22:G5 24:B5:2 27:G5 28:F5:2",
			A2: "0:E5:2 3:G5 4:Bb5 6:A5 8:G5:3 12:E5 14:C5 16:A4 18:C5 20:F5 23:Eb5 24:C5:2 27:A4 28:F5:2",
			B1: "0:Eb6:2 3:Bb5 4:G5 6:Bb5:3 10:C6 12:Bb5:2 16:Eb6:2 19:Bb5 20:Gb5 22:Bb5:3 26:A5 28:Bb5:2",
			B2: "0:D6:2 3:Bb5 4:F5 6:D5 8:G5 10:B5 12:D6:2 16:C6 18:Bb5 20:G5 22:E5 24:F5:2 27:A5 28:C6 30:D6",
		},
		endings: {
			A: "0:E5:2 3:G5 4:Bb5 6:A5 8:G5:3 12:E5 14:C5 16:A4 18:C5 20:F5 22:A5 24:C6:2 27:B5 28:C6 30:D6",
			B: "0:D6:2 3:Bb5 4:F5 6:D5 8:G5 10:B5 12:D6:2 16:C6 18:Bb5 20:G5 22:E5 24:F5 26:Eb5 28:C5 30:C#5",
		},
		bassPattern: [
			[0, 0, 2],
			[4, 7, 1],
			[8, 0, 2],
			[12, 7, 1],
		],
	},
	{
		id: "carousel",
		name: "おやすみ木馬",
		mood: "オルゴールと寄り添うピアノ",
		lead: "musicBox",
		comp: "rolling",
		perc: "brush",
		bassKind: "piano",
		swing: 0,
		chords: { A: "Amaj7 C#m7 Dmaj7 Bm7-E7", B: "F#m7 C#m7 Dmaj7-Dm7 A-E7" },
		phrases: {
			A1: "0:C#5:2 3:E5:2 6:B5:2 8:A5:4 14:E5 16:G#5:3 19:E5:2 22:B4:2 24:C#5:5",
			A2: "0:D5:2 3:F#5:2 6:C#6:2 8:A5:4 14:F#5 16:B5:3 19:A5:2 22:F#5:2 24:G#5:4 30:B4",
			B1: "0:A5:3 3:C#6:2 6:E6:2 8:C#6:5 14:B5 16:G#5:3 19:B5:2 22:C#6:2 24:E5:5",
			B2: "0:F#5:2 3:A5:2 6:C#6:2 8:C6:3 11:A5:2 14:F5 16:E5:4 20:C#5:2 22:B4 24:B5:4 30:G#5",
		},
		endings: {
			A: "0:D5:2 3:F#5:2 6:C#6:2 8:A5:4 14:F#5 16:B5:3 19:A5:2 22:F#5:2 24:E5:4 28:F#5 30:G#5",
			B: "0:F#5:2 3:A5:2 6:C#6:2 8:C6:3 11:A5:2 14:F5 16:E5:4 20:C#5:2 22:A4 24:B4:5 30:E5",
		},
		bassPattern: [
			[0, 0, 5],
			[6, 7, 2],
			[8, 0, 6],
		],
	},
];

export const SONGS: Song[] = SOURCES.map(compileSong);

/** タイトル画面の選択肢。曲 ID のほか、遊ぶたびに曲を選ぶ「ランダム」がある */
export const RANDOM_SONG = "random";

/** タイトル画面でランダムを選んでいるときの表示 */
export const RANDOM_LABEL = {
	name: "ランダム",
	mood: `遊ぶたびに ${SOURCES.length} 曲からえらぶ`,
};

export function findSong(id: string): Song {
	const song = SONGS.find((s) => s.id === id) ?? SONGS[0];
	if (!song) throw new Error("曲データが 1 曲もない");
	return song;
}

/** 選択肢（曲 ID または RANDOM_SONG）から、実際に遊ぶ曲を決める */
export function pickSong(choice: string): Song {
	if (choice !== RANDOM_SONG) return findSong(choice);
	const song = SONGS[Math.floor(Math.random() * SONGS.length)];
	if (!song) throw new Error("曲データが 1 曲もない");
	return song;
}
