import { describe, expect, test } from "bun:test";
import {
	BAR_STEPS,
	chordToMidi,
	compileSong,
	noteToMidi,
	pickSong,
	RANDOM_SONG,
	SONGS,
	type SongSource,
} from "./songs";

describe("曲データ", () => {
	test("音名とコード名を MIDI ノート番号にできる", () => {
		expect(noteToMidi("C4")).toBe(60);
		expect(noteToMidi("A#4")).toBe(70);
		expect(noteToMidi("Bb4")).toBe(70);
		expect(chordToMidi("Am")).toEqual([57, 60, 64]);
		expect(chordToMidi("G7")).toEqual([55, 59, 62, 65]);
		expect(chordToMidi("Em9")).toEqual([64, 67, 71, 74, 78]);
		expect(chordToMidi("Fmaj9")).toEqual([65, 69, 72, 76, 79]);
		expect(() => chordToMidi("Hm")).toThrow();
	});

	test("全曲が 16 小節の 1 曲として展開できる", () => {
		expect(SONGS.length).toBe(23);
		for (const song of SONGS) {
			expect(pickSong(song.id)).toBe(song);
			expect(song.steps).toBe(BAR_STEPS * 16);
			expect(song.chords.every((c) => c.length > 0)).toBe(true);
		}
	});

	test("メロディとベースは次の音やループの頭に食い込まない", () => {
		for (const song of SONGS) {
			for (const part of [song.melody, song.bass]) {
				let end = 0;
				for (const [step, [, len]] of part) {
					expect(step).toBeGreaterThanOrEqual(end);
					expect(len).toBeGreaterThan(0);
					end = step + len;
				}
				expect(end).toBeLessThanOrEqual(song.steps);
			}
		}
	});

	test("音の長さを保ち、各メロの最後の 2 小節だけを差し替える", () => {
		const src: SongSource = {
			id: "test",
			name: "テスト",
			mood: "",
			lead: "glide",
			comp: "none",
			perc: "breaks",
			bassKind: "synth",
			swing: 0,
			chords: { A: "C C C C", B: "G G G G" },
			phrases: { A1: "0:C5", A2: "0:D5:2", B1: "0:E5", B2: "0:F5:3" },
			endings: { A: "0:G5:4", B: "0:A5:5" },
			bassPattern: [],
		};
		const song = compileSong(src);
		expect([...song.melody.values()]).toEqual([
			[72, 1],
			[74, 2],
			[72, 1],
			[79, 4],
			[76, 1],
			[77, 3],
			[76, 1],
			[81, 5],
		]);
		for (const A of ["0:C5:0", "0:C5:1.5", "31:C5:2"]) {
			expect(() => compileSong({ ...src, endings: { A, B: "0:A5" } })).toThrow(
				"音の長さ",
			);
		}
	});

	test("ベースはドンの低域と重ならない高さに収まる", () => {
		for (const song of SONGS) {
			for (const [note] of song.bass.values()) {
				expect(note).toBeGreaterThanOrEqual(48);
			}
		}
	});

	test("メロディは掛け声の邪魔をしない高さに収まり、どのフレーズにも音がある", () => {
		for (const song of SONGS) {
			const notes = [...song.melody.values()].map(([note]) => note);
			expect(Math.min(...notes)).toBeGreaterThanOrEqual(noteToMidi("G4"));
			expect(Math.max(...notes)).toBeLessThanOrEqual(noteToMidi("F6"));
			for (let phrase = 0; phrase < song.steps / (BAR_STEPS * 2); phrase++) {
				const from = phrase * BAR_STEPS * 2;
				const has = [...song.melody.keys()].some(
					(s) => s >= from && s < from + BAR_STEPS * 2,
				);
				expect(has).toBe(true);
			}
		}
	});

	test("ランダムを選ぶと、どれかの曲になる", () => {
		const ids = new Set(SONGS.map((s) => s.id));
		for (let i = 0; i < 20; i++) {
			expect(ids.has(pickSong(RANDOM_SONG).id)).toBe(true);
		}
		expect(pickSong("rock").id).toBe("rock");
	});
});
