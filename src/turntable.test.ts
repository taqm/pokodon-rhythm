import { describe, expect, test } from "bun:test";
import { BEAT_SEC } from "./conductor";
import {
	loopPosition,
	RotationSpeed,
	TURN_SEC,
	turnSeconds,
} from "./turntable";

describe("レコードの回転", () => {
	test("時計回りの 1 周で 8 拍進み、逆に半周回すと 4 拍ぶん戻る", () => {
		const angles = [0, Math.PI / 2, Math.PI, -Math.PI / 2, 0];
		let position = 0;
		let last = 0;
		for (const angle of angles) {
			position += turnSeconds(last, angle);
			last = angle;
		}
		expect(position).toBeCloseTo(8 * BEAT_SEC);
		position += turnSeconds(0, -Math.PI / 2);
		position += turnSeconds(-Math.PI / 2, -Math.PI);
		expect(position).toBeCloseTo(4 * BEAT_SEC);
	});

	test("盤の左端をまたいでも近い方に回る", () => {
		const angle = (179 / 180) * Math.PI;
		expect(turnSeconds(angle, -angle)).toBeCloseTo(TURN_SEC / 180, 6);
		expect(turnSeconds(-angle, angle)).toBeCloseTo(-TURN_SEC / 180, 6);
	});

	test("指の小さな揺れも正逆の回転量にそのまま反映する", () => {
		const elapsed = 1 / 60;
		let angle = 0;
		for (const rate of [1, 0.97, 1.03, 0.5, 2, -0.02, -1, 0]) {
			const next = angle + (2 * Math.PI * elapsed * rate) / TURN_SEC;
			expect(turnSeconds(angle, next) / elapsed).toBeCloseTo(rate, 9);
			angle = next;
		}
	});

	test("等速の円運動は座標の丸めと入力間隔の乱れがあっても音程が安定する", () => {
		for (const [fps, radius] of [
			[60, 80],
			[120, 50],
		] as const) {
			const speed = new RotationSpeed();
			let prev = 0;
			speed.add(0, 0);
			for (let i = 1; i <= 3 * fps; i++) {
				// 入力がときどき 2 フレーム抜け、時刻も最大 2ms ずれる
				if (i % 47 >= 45) continue;
				const t = i / fps;
				const angle = (t / TURN_SEC) * 2 * Math.PI;
				const x = Math.round(radius * Math.cos(angle));
				const y = Math.round(radius * Math.sin(angle));
				const next = Math.atan2(y, x);
				if (next === prev) continue;
				const rate = speed.add(
					turnSeconds(prev, next),
					t * 1000 + 2 * Math.sin(i * 1.707),
				);
				if (t > 0.4) expect(Math.abs(rate - 1)).toBeLessThan(0.025);
				prev = next;
			}
		}
	});

	test("等倍に固定せず、速度の違いと切り返しを反映する", () => {
		const speed = new RotationSpeed();
		let stamp = 0;
		speed.add(0, stamp);
		for (const rate of [0.5, 1.03, 2, -1]) {
			for (let i = 0; i < 30; i++) {
				stamp += 16;
				const measured = speed.add(rate * 0.016, stamp);
				if (rate < 0 && i === 9) expect(measured).toBeLessThan(0);
				if (i === 29) expect(measured).toBeCloseTo(rate, 6);
			}
		}
		expect(speed.add(0, stamp + 500)).toBe(0);
	});

	test("曲頭を越えて巻き戻せて、曲末からも先に進める", () => {
		const duration = BEAT_SEC * 64;
		expect(loopPosition(-BEAT_SEC, duration)).toBeCloseTo(BEAT_SEC * 63);
		expect(loopPosition(duration + TURN_SEC, duration)).toBeCloseTo(TURN_SEC);
		expect(loopPosition(duration, duration)).toBe(0);
	});
});
