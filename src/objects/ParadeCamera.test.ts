import { expect, test } from "bun:test";
import { Vector2, Vector3 } from "three";
import { H, PAD_ORDER, W } from "../palette";
import { BEATS_PER_BAR } from "../rhythm";
import { FORMATION, LINEUP, PLAY_SIZE, RANKS } from "./Musician";
import { ParadeCamera } from "./ParadeCamera";

test("カットを切り替えても横6人×3列の位置と並び順は変わらない", () => {
	const camera = new ParadeCamera();
	const start = FORMATION.map((pos) => pos.clone());
	expect(RANKS).toBe(3);
	expect(LINEUP).toHaveLength(6);
	expect(start).toHaveLength(18);
	const columns = new Set(start.map((p) => p.z));
	expect(columns.size).toBe(6);
	const ranks = new Set(start.map((p) => p.x));
	expect(ranks.size).toBe(3);
	for (const x of ranks) {
		expect(new Set(start.filter((p) => p.x === x).map((p) => p.z))).toEqual(
			columns,
		);
	}
	for (let bar = 0; bar < 16; bar++) {
		camera.track(bar * BEATS_PER_BAR);
		expect(FORMATION).toEqual(start);
	}
});

test("全景は全員、寄りは注目する奏者を大きく映し、足元までパッドの上に収める", () => {
	const camera = new ParadeCamera();
	const all = FORMATION.map((_, i) => i);
	const project = (position: Vector3) => {
		const p = position.project(camera);
		return new Vector2(((1 + p.x) * W) / 2, ((1 - p.y) * H) / 2);
	};
	for (let beat = 0; beat < 16 * BEATS_PER_BAR; beat += 0.25) {
		camera.track(beat);
		const indices = camera.featured ?? all;
		if (indices.length !== 1) {
			expect(
				new Set(indices.map((i) => LINEUP[i % LINEUP.length]?.pad)),
			).toEqual(new Set(PAD_ORDER));
		}
		const faces: Vector2[] = [];
		for (const i of indices) {
			const pos = FORMATION[i];
			if (!pos) throw new Error("隊列に奏者がいません");
			const feet = project(pos.clone());
			const face = project(pos.clone().setY(1.37 * PLAY_SIZE));
			expect(feet.y).toBeLessThan(560);
			expect(face.y).toBeGreaterThan(294);
			expect(pos.clone().project(camera).z).toBeGreaterThan(-1);
			expect(face.x).toBeGreaterThan(36);
			expect(face.x).toBeLessThan(W - 36);
			// 奥行きによって見かけの大きさが変わるため、画面に投影した頭幅で間隔を確かめる
			const across = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
			const edge = project(
				pos
					.clone()
					.setY(1.37 * PLAY_SIZE)
					.addScaledVector(across, 1.37 * PLAY_SIZE),
			);
			const width = face.distanceTo(edge);
			if (camera.featured)
				expect(width).toBeGreaterThan(indices.length === 1 ? 100 : 48);
			for (const other of faces)
				expect(face.distanceTo(other)).toBeGreaterThan(width);
			faces.push(face);
		}
	}
});

test("16小節で高い全景は1小節に抑え、正面と左右の並走を混ぜる", () => {
	const camera = new ParadeCamera();
	const angles = new Set<string>();
	let highCuts = 0;
	for (let bar = 0; bar < 16; bar++) {
		const beat = bar * BEATS_PER_BAR;
		camera.track(beat);
		if (camera.pitch > (25 * Math.PI) / 180) highCuts++;
		camera.track(beat + BEATS_PER_BAR / 2);
		if (camera.yaw < Math.PI / 6) angles.add("左側");
		if (camera.yaw > (5 * Math.PI) / 6) angles.add("右側");
		if (Math.abs(camera.yaw - Math.PI / 2) < Math.PI / 12) angles.add("正面");
	}
	expect(highCuts).toBe(1);
	expect(angles.size).toBe(3);
});

test("並走は小節をまたいで続き、ラッパとシンバルには一人ずつ寄る", () => {
	const camera = new ParadeCamera();
	const boundary = 3 * BEATS_PER_BAR;
	camera.track(boundary - 0.001);
	const before = camera.position.clone();
	camera.track(boundary + 0.001);
	expect(camera.position.distanceTo(before)).toBeLessThan(0.1);
	const soloists = new Set<string>();
	for (let bar = 0; bar < 16; bar++) {
		camera.track(bar * BEATS_PER_BAR);
		if (camera.featured?.length !== 1) continue;
		const musician = LINEUP[(camera.featured[0] ?? -1) % LINEUP.length];
		if (musician) soloists.add(musician.id);
	}
	expect(soloists).toEqual(new Set(["trumpet", "cymbals"]));
});

test("途中再生やフレーム落ちでも同じ拍で同じカットに戻る", () => {
	const camera = new ParadeCamera();
	camera.track(5.5);
	const start = camera.position.clone();
	const direction = camera.quaternion.clone();
	camera.track(10);
	expect(camera.position.equals(start)).toBe(false);
	camera.track(5.5 + 16 * BEATS_PER_BAR);
	expect(camera.position.equals(start)).toBe(true);
	expect(camera.quaternion.equals(direction)).toBe(true);
});
