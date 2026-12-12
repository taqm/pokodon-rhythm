import { expect, test } from "bun:test";
import { Medley } from "./medley";
import { BEATS_PER_BAR, BPM, RhythmState } from "./rhythm";
import { BAR_STEPS, findSong, SONGS } from "./songs";

const beat = 60 / BPM;

test("手動の曲送りは小節の途中で切り替えず、次の曲の先頭から始める", () => {
	const medley = new Medley(findSong("pop"));
	medley.request(0);
	for (let i = 0; i < BAR_STEPS; i++) {
		expect(medley.advance(i)).toBe(i);
		expect(medley.song.id).toBe("pop");
	}
	expect(medley.advance(BAR_STEPS)).toBe(0);
	expect(medley.song.id).toBe("tropical");
	expect(medley.advance(BAR_STEPS + 1)).toBe(1);
	expect(medley.due(2 * BAR_STEPS)).toBe(false);
});

test("歌い返しの直前の予約はみんなの番が終わるまで待ち、フィーバーを保つ", () => {
	const rhythm = new RhythmState(beat);
	const medley = new Medley(findSong("pop"), rhythm);
	for (const bar of [0, 2, 4]) {
		for (const i of [0, 1, 2])
			rhythm.tap("don", (bar * BEATS_PER_BAR + i) * beat);
	}
	expect(rhythm.fever).toBe(true);
	medley.request(4 * BAR_STEPS + 10);
	expect(medley.advance(5 * BAR_STEPS)).toBe(5 * BAR_STEPS);
	expect(medley.song.id).toBe("pop");
	expect(medley.advance(6 * BAR_STEPS)).toBe(0);
	expect(medley.song.id).toBe("tropical");
	expect(rhythm.combo).toBe(3);
	expect(rhythm.fever).toBe(true);
});

test("自動メドレーは初期オフ。オンなら全曲を順に 16 小節ずつ再生して先頭へ戻る", () => {
	const medley = new Medley(findSong("pop"));
	const length = medley.song.steps;
	for (let i = 0; i < length; i++) medley.advance(i);
	medley.advance(length);
	expect(medley.song.id).toBe("pop");
	medley.automatic = true;
	let step = length;
	for (const song of SONGS) {
		medley.advance(step);
		expect(medley.song).toBe(song);
		step += song.steps;
		medley.advance(step - 1);
		expect(medley.song).toBe(song);
	}
	expect(medley.advance(step)).toBe(0);
	expect(medley.song.id).toBe("pop");
});

test("曲末と歌い返しが重なったら次の小節で一度だけ切り替え、そこから 16 小節数える", () => {
	const rhythm = new RhythmState(beat);
	const medley = new Medley(findSong("pop"), rhythm);
	const length = medley.song.steps;
	medley.automatic = true;
	const bar = length / BAR_STEPS - 1;
	for (const i of [0, 2]) rhythm.tap("shaka", (bar * BEATS_PER_BAR + i) * beat);
	expect(medley.advance(length)).toBe(length);
	expect(medley.song.id).toBe("pop");
	medley.request(length + 1);
	expect(medley.advance(length + BAR_STEPS)).toBe(0);
	expect(medley.song.id).toBe("tropical");
	expect(medley.advance(2 * length)).toBe(length - BAR_STEPS);
	expect(medley.advance(2 * length + BAR_STEPS)).toBe(0);
	expect(medley.song.id).toBe("chip");
});

test("先読み中の連打や自動送りと手動送りの重複で曲を飛ばさない", () => {
	const medley = new Medley(findSong("pop"));
	const length = medley.song.steps;
	medley.automatic = true;
	medley.request(length - 2);
	medley.request(length - 1);
	expect(medley.advance(length)).toBe(0);
	medley.request(length - 0.5);
	medley.advance(length + BAR_STEPS);
	expect(medley.song.id).toBe("tropical");
	medley.request(length + BAR_STEPS);
	expect(medley.advance(length + 2 * BAR_STEPS)).toBe(0);
	expect(medley.song.id).toBe("chip");
});

test("自動送りを切っても手動の予約は残り、途中で再度オンにすると今の周の末尾で切り替える", () => {
	const medley = new Medley(findSong("pop"));
	const length = medley.song.steps;
	medley.automatic = true;
	expect(medley.due(length)).toBe(true);
	medley.automatic = false;
	medley.advance(length);
	expect(medley.song.id).toBe("pop");
	medley.automatic = true;
	expect(medley.due(length + BAR_STEPS)).toBe(false);
	expect(medley.due(2 * length)).toBe(true);
	medley.request(length + 1);
	medley.automatic = false;
	expect(medley.advance(length + BAR_STEPS)).toBe(0);
	expect(medley.song.id).toBe("tropical");
});
