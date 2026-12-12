import { expect, test } from "bun:test";
import { pluckString } from "./nylon";

test("ナイロン弦は出力のサンプルレートが違っても音程を保ち、余韻が減衰する", () => {
	for (const rate of [44100, 48000]) {
		for (const freq of [130.81, 440, 783.99]) {
			const data = new Float32Array(rate);
			pluckString(data, rate, freq);
			let attack = 0;
			let tail = 0;
			let cycles = 0;
			for (const [i, value] of data.entries()) {
				if (i < rate / 5) attack += value ** 2;
				if (i >= rate * 0.8) tail += value ** 2;
				if ((data[i - 1] ?? 0) < 0 && value >= 0) cycles++;
			}
			expect(attack).toBeGreaterThan(0);
			expect(tail).toBeGreaterThan(0);
			expect(tail).toBeLessThan(attack / 30);
			expect(Math.abs(cycles - freq)).toBeLessThanOrEqual(1);
		}
	}
});
