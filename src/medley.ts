import type { RhythmState } from "./rhythm";
import { BAR_STEPS, SONGS, type Song } from "./songs";

/** 判定用の時計を進めたまま、伴奏だけを次の曲の頭に戻す */
export class Medley {
	automatic = false;
	private requested = false;
	private endStep: number;
	startStep = 0;

	constructor(
		public song: Song,
		private readonly rhythm?: RhythmState,
	) {
		this.endStep = song.steps;
	}

	/** 先読み済みの曲がまだ聞こえていない間の連打は、次の予約にしない */
	request(heardStep: number): void {
		if (this.startStep === 0 || heardStep >= this.startStep)
			this.requested = true;
	}

	/** おんがく室で移動する位置は必ず 1 周目の範囲に収まる */
	rewind(): void {
		this.startStep = 0;
		this.endStep = this.song.steps;
	}

	get next(): Song {
		const next = SONGS[(SONGS.indexOf(this.song) + 1) % SONGS.length];
		if (!next) throw new Error("次の曲が見つかりません");
		return next;
	}

	/** 手動と自動の予約が重なっても、一度に進めるのは 1 曲だけ */
	due(step: number): boolean {
		return this.requested || (this.automatic && step >= this.endStep);
	}

	canSwitch(step: number): boolean {
		return (
			step > 0 &&
			step % BAR_STEPS === 0 &&
			this.due(step) &&
			!this.rhythm?.isResponseBar(step / BAR_STEPS)
		);
	}

	/** 先読みの通算ステップを、演奏する曲の中のステップに変換する */
	advance(step: number): number {
		if (this.canSwitch(step)) {
			this.song = this.next;
			this.startStep = step;
			this.endStep = step + this.song.steps;
			this.requested = false;
		} else if (!this.automatic && step >= this.endStep) {
			this.endStep += this.song.steps;
		}
		return step - this.startStep;
	}
}
