import { expect, test } from "bun:test";
import { Box3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { LINEUP, Musician } from "./Musician";
import { MarchDistance, STRIDE, stepAt } from "./march";

test("左右交互に着地し、接地している足は道と同じ速さで後ろに流れる", () => {
	for (const side of [0, 1] as const) {
		for (let i = 0; i <= 10; i++) {
			const t = i / 10;
			const foot = stepAt(side + t, side);
			expect(foot.lift).toBeCloseTo(0);
			expect(foot.forward).toBeCloseTo((0.5 - t) * STRIDE);
		}
		expect(stepAt(side + 1.5, side).lift).toBeCloseTo(1);
	}
});

test("開始前やレコードの逆回転でも同じ拍の姿勢に戻る", () => {
	for (const side of [0, 1] as const) {
		expect(stepAt(-0.25, side)).toEqual(stepAt(63.75, side));
	}
});

test("試聴の切り替えやランダムへの復帰で背景が元の位置に戻らない", () => {
	const travel = new MarchDistance();
	const idle = {};
	const first = {};
	const next = {};
	travel.advance(0, 20, idle);
	expect(travel.advance(8, 20, idle)).toBe(160);
	expect(travel.advance(-0.1, 20, first)).toBe(160);
	expect(travel.advance(1.9, 20, first)).toBe(200);
	expect(travel.advance(0, 20, next)).toBe(200);
	expect(travel.advance(12, 20, idle)).toBe(200);
	expect(travel.advance(13, 20, idle)).toBe(220);
});

test("おんがく室で曲を替えても移動距離を保ち、レコードの端をまたいで正逆に動く", () => {
	const travel = new MarchDistance();
	const title = {};
	const record = {};
	travel.advance(0, 20, title);
	travel.advance(3, 20, title);
	expect(travel.advance(63.75, 10, record, 64)).toBe(60);
	expect(travel.advance(0.25, 10, record, 64)).toBe(65);
	expect(travel.advance(63.75, 10, record, 64)).toBe(60);
	expect(travel.advance(63.75, 10, record, 64)).toBe(60);
	expect(travel.advance(0, 10, {}, 64)).toBe(60);
});

test("配信する楽団モデルは歩くたびに軸足を替え、歌うときだけ両足で跳ぶ", async () => {
	const file = Bun.file(new URL("../../public/band.glb", import.meta.url));
	const { scene } = await new GLTFLoader().parseAsync(
		await file.arrayBuffer(),
		"",
	);
	for (const role of LINEUP) {
		const musician = new Musician(scene, role);
		const sole = (side: string) => {
			const boot = musician.view.getObjectByName(`${role.id}Boot${side}`);
			if (!boot) throw new Error("ブーツがありません");
			boot.updateWorldMatrix(true, false);
			return new Box3().setFromObject(boot, true).min.y;
		};
		musician.march(0.5, false, 0.88);
		expect(sole("L")).toBeCloseTo(0);
		expect(sole("R")).toBeGreaterThan(0.1);
		musician.march(1.5, true, 0.88);
		expect(sole("R")).toBeCloseTo(0);
		expect(sole("L")).toBeGreaterThan(0.1);
		musician.sing(2);
		musician.march(2.36, true, 0.88);
		expect(Math.min(sole("L"), sole("R"))).toBeGreaterThan(0.5);
		musician.march(3, true, 0.88);
		expect(sole("L")).toBeCloseTo(0);
		expect(sole("R")).toBeCloseTo(0);
	}
});

test("シンバルは拍頭で合わさり裏拍で離れる。ラッパは歌う間だけ下がる", async () => {
	const file = Bun.file(new URL("../../public/band.glb", import.meta.url));
	const { scene } = await new GLTFLoader().parseAsync(
		await file.arrayBuffer(),
		"",
	);
	const cymbals = new Musician(scene, { id: "cymbals", pad: "shaka" });
	const gap = (beat: number) => {
		cymbals.march(beat, false, 0);
		cymbals.view.updateMatrixWorld();
		const left = cymbals.view.getObjectByName("cymbalsArmL");
		const right = cymbals.view.getObjectByName("cymbalsArmR");
		if (!left || !right) throw new Error("シンバルがありません");
		return (
			new Box3().setFromObject(right, true).min.x -
			new Box3().setFromObject(left, true).max.x
		);
	};
	expect(Math.abs(gap(0))).toBeLessThan(0.02);
	expect(gap(0.5)).toBeGreaterThan(0.2);
	expect(Math.abs(gap(1))).toBeLessThan(0.02);
	const trumpet = new Musician(scene, { id: "trumpet", pad: "poko" });
	const bell = trumpet.view.getObjectByName("trumpetBell");
	if (!bell) throw new Error("ラッパがありません");
	trumpet.march(0.36, false, 0);
	const playing = bell.rotation.x;
	trumpet.sing(2);
	trumpet.march(2.36, false, 0);
	expect(bell.rotation.x).toBeGreaterThan(playing + 0.5);
	trumpet.march(4.36, false, 0);
	expect(bell.rotation.x).toBeCloseTo(playing);
});
