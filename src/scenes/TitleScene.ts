import Phaser from "phaser";
import { Backing, FULL_COMBO, Synth } from "../audio";
import { BEAT_SEC, Conductor } from "../conductor";
import { applyHiDpi, ZOOM } from "../hidpi";
import { parade } from "../objects/Parade";
import { C, FONT, H, hex, PAD_COLOR, PAD_ORDER, W } from "../palette";
import { findSong, pickSong, RANDOM_LABEL, RANDOM_SONG, SONGS } from "../songs";
import { TURN_SEC, Turntable, turnSeconds } from "../turntable";
import { VOICE_CREDITS } from "../voice";

const SONG_KEY = "pokodon.song";
const SELECT_Y = 532;
const START_LABEL = "ゲームをはじめる";
const CHOICES = [RANDOM_SONG, ...SONGS.map((s) => s.id)];
export const MUSIC_LABELS = {
	open: "♪  曲だけ聴く",
	title: "おんがく室",
	playing: "レコードを回してみよう",
	play: "そのまま遊ぶ",
	unit: "秒",
	back: "タイトルへもどる",
};

export class TitleScene extends Phaser.Scene {
	/** 選択肢（先頭がランダム、続いて各曲）の何番目を選んでいるか */
	private choiceIndex = 0;
	private songName!: Phaser.GameObjects.Text;
	private songMood!: Phaser.GameObjects.Text;
	/** 曲選びのプレビュー。切り替えのたびに作り直さず、音声の土台は使い回す */
	private preview: { synth: Synth; backing: Backing | null } | null = null;

	constructor() {
		super("title");
	}

	create(): void {
		applyHiDpi(this);
		parade.arrange("title");
		const panel = this.add.graphics();
		panel.fillStyle(C.bg, 1).fillRoundedRect(0, 460, W, H - 420, 28);

		const flags = this.add.graphics();
		const lineY = (x: number) => 24 - 0.0005 * (x - W / 2) ** 2;
		for (let i = 0; i < 12; i++) {
			const x = (i + 0.5) * 35;
			const y = lineY(x);
			const { base, strong } =
				PAD_COLOR[PAD_ORDER[i % PAD_ORDER.length] ?? "don"];
			flags
				.lineStyle(3, C.card)
				.lineBetween(x - 18, lineY(x - 18), x + 18, lineY(x + 18));
			flags
				.fillStyle(base)
				.fillTriangle(x - 14, lineY(x - 14), x + 14, lineY(x + 14), x, y + 24);
			flags
				.fillStyle(strong)
				.fillTriangle(x, y, x + 14, lineY(x + 14), x, y + 24);
		}

		const title = this.add
			.text(W / 2, 94, "ポコドン・リズム", {
				fontFamily: FONT,
				fontSize: "40px",
				fontStyle: "900",
				color: hex(PAD_COLOR.don.strong),
				stroke: "#ffffff",
				strokeThickness: 11,
				shadow: {
					offsetY: 5,
					color: "#c65380",
					blur: 0,
					stroke: true,
					fill: false,
				},
			})
			.setOrigin(0.5);
		const hint = this.add
			.text(W / 2, 150, "リズムよくボタンをおそう！", {
				fontFamily: FONT,
				fontSize: "16px",
				fontStyle: "700",
				color: hex(C.textMid),
				stroke: "#ffffff",
				strokeThickness: 5,
			})
			.setOrigin(0.5);

		const btn = this.add.container(W / 2, 632);
		const btnHalfWidth = 150;
		const btnRadius = 30;
		const bg = this.add.graphics();
		bg.fillStyle(PAD_COLOR.don.strong, 1).fillRoundedRect(
			-btnHalfWidth,
			-btnRadius + 6,
			btnHalfWidth * 2,
			btnRadius * 2,
			btnRadius,
		);
		bg.fillStyle(PAD_COLOR.don.base, 1);
		bg.fillRoundedRect(
			-btnHalfWidth,
			-btnRadius,
			btnHalfWidth * 2,
			btnRadius * 2,
			btnRadius,
		);
		bg.lineStyle(2, C.card, 0.55).strokeRoundedRect(
			-btnHalfWidth + 5,
			-btnRadius + 5,
			btnHalfWidth * 2 - 10,
			btnRadius * 2 - 10,
			btnRadius - 5,
		);
		const label = this.add
			.text(0, 0, START_LABEL, {
				fontFamily: FONT,
				fontSize: "20px",
				fontStyle: "900",
				color: "#ffffff",
			})
			.setOrigin(0.5);
		btn.add([bg, label]);
		const pulse = this.tweens.add({
			targets: btn,
			scale: 1.05,
			duration: 500,
			yoyo: true,
			repeat: -1,
			ease: "Sine.InOut",
		});

		const musicBounds = new Phaser.Geom.Rectangle(60, 680, 300, 48);
		const musicBg = this.add.graphics();
		musicBg.fillStyle(C.card, 1);
		musicBg.fillRoundedRect(60, 680, 300, 48, 24);
		musicBg.lineStyle(2, PAD_COLOR.don.base, 1);
		musicBg.strokeRoundedRect(60, 680, 300, 48, 24);
		const musicLabel = this.add
			.text(W / 2, musicBounds.centerY, MUSIC_LABELS.open, {
				fontFamily: FONT,
				fontSize: "16px",
				fontStyle: "700",
				color: hex(C.text),
			})
			.setOrigin(0.5);
		const record = this.makeRecord();
		const progress = this.add.graphics().setPosition(record.x, record.y);
		this.choiceIndex = Math.max(CHOICES.indexOf(loadChoice()), 0);
		const arrows = this.makeSongSelect();
		const creditBounds = this.makeCreditLink();
		const modal = this.makeCreditModal();

		// 曲だけ聴いている間の選曲は、ゲーム用の選択や保存値に影響させない
		let player: Turntable | null = null;
		let drag: { id: number; angle: number | null } | null = null;
		const startTime = this.time.now;
		const playSong = (id: string) => {
			player?.stop();
			player = new Turntable(id);
			this.renderSong(id);
			label.setText(MUSIC_LABELS.play);
			hint.setText(MUSIC_LABELS.playing);
		};
		const toggleMusic = () => {
			if (player) {
				player.stop();
				player = null;
				this.renderSong();
				title.setText("ポコドン・リズム").setY(94);
				hint.setText("リズムよくボタンをおそう！").setY(150);
				label.setText(START_LABEL);
				musicLabel.setText(MUSIC_LABELS.open);
				pulse.resume();
			} else {
				this.stopPreview();
				playSong(pickSong(this.currentChoice()).id);
				title.setText(MUSIC_LABELS.title).setY(48);
				hint.setY(309);
				musicLabel.setText(MUSIC_LABELS.back);
				pulse.pause();
				btn.setScale(1);
			}
			parade.arrange(player ? "music" : "title");
			flags.setVisible(!player);
			record.setVisible(!!player);
			progress.setVisible(!!player);
		};
		const changeSong = (delta: number) => {
			if (!player) return this.changeSong(delta);
			const index =
				(SONGS.indexOf(player.conductor.song) + delta + SONGS.length) %
				SONGS.length;
			const song = SONGS[index];
			if (song) playSong(song.id);
		};
		const updateRecord = () => {
			if (!player) {
				const preview = this.preview;
				const time = preview?.backing
					? preview.synth.ctx.currentTime - preview.backing.startTime
					: (this.time.now - startTime) / 1000;
				parade.draw(time / BEAT_SEC, { clock: preview?.backing ?? this });
				return;
			}
			const time = player.time;
			parade.draw(time / BEAT_SEC, {
				clock: player,
				loopBeats: player.duration / BEAT_SEC,
			});
			if (drag) {
				hint.setText(
					`${time.toFixed(1)} / ${player.duration.toFixed(1)} ${MUSIC_LABELS.unit}`,
				);
			}
			record.setRotation((time / TURN_SEC) * 2 * Math.PI);
			const top = -Math.PI / 2;
			const end =
				top + ((time % player.duration) / player.duration) * 2 * Math.PI;
			progress.clear();
			progress.lineStyle(5, PAD_COLOR.don.base, 1);
			progress.beginPath().arc(0, 0, 97, top, end).strokePath();
			progress.fillStyle(PAD_COLOR.don.strong, 1);
			progress.fillCircle(97 * Math.cos(end), 97 * Math.sin(end), drag ? 8 : 5);
		};
		this.events.on("update", updateRecord);

		// 音声の再開はユーザ操作の DOM イベント内で行う必要があるため、
		// Phaser の入力ではなく canvas のネイティブイベントで開始する
		const canvas = this.game.canvas;
		const start = () => {
			detach();
			lockPortrait();
			this.stopPreview();
			// おんがく室の時計ごと渡す。シーン終了時に受け渡した音まで止めない
			const conductor =
				player?.play() ?? new Conductor(pickSong(this.currentChoice()).id);
			player = null;
			this.scene.start("play", { conductor });
		};
		// 拡縮中もボタンの丸い両端まで見た目に合わせて判定する
		const hitsStart = (ev: PointerEvent) => {
			const x =
				Math.abs(this.scale.transformX(ev.pageX) / ZOOM - btn.x) / btn.scaleX;
			const y = (this.scale.transformY(ev.pageY) / ZOOM - btn.y) / btn.scaleY;
			return (
				Math.hypot(Math.max(0, x - (btnHalfWidth - btnRadius)), y) <= btnRadius
			);
		};
		let startPress: { id: number; canceled: boolean } | null = null;
		const onDown = (ev: PointerEvent) => {
			if (
				startPress ||
				drag ||
				modal.visible ||
				!ev.isPrimary ||
				ev.button !== 0
			)
				return;
			if (hitsStart(ev)) {
				canvas.setPointerCapture(ev.pointerId);
				startPress = { id: ev.pointerId, canceled: false };
				return;
			}
			if (!player) return;
			const x = this.scale.transformX(ev.pageX) / ZOOM - record.x;
			const y = this.scale.transformY(ev.pageY) / ZOOM - record.y;
			const radius = Math.hypot(x, y);
			if (radius > 104) return;
			canvas.setPointerCapture(ev.pointerId);
			drag = { id: ev.pointerId, angle: radius < 16 ? null : Math.atan2(y, x) };
			player.hold(ev.timeStamp);
		};
		const onMove = (ev: PointerEvent) => {
			if (startPress?.id === ev.pointerId && !hitsStart(ev)) {
				startPress.canceled = true;
			}
			if (!player || drag?.id !== ev.pointerId) return;
			const x = this.scale.transformX(ev.pageX) / ZOOM - record.x;
			const y = this.scale.transformY(ev.pageY) / ZOOM - record.y;
			// 中心を横切るときは角度が半回転飛ぶので、外に出てから測り直す
			const angle = Math.hypot(x, y) < 16 ? null : Math.atan2(y, x);
			if (angle !== null && drag.angle !== null) {
				player.turn(turnSeconds(drag.angle, angle), ev.timeStamp);
			}
			drag.angle = angle;
		};
		const release = () => {
			startPress = null;
			if (!drag) return;
			drag = null;
			player?.release();
			hint.setText(MUSIC_LABELS.playing);
		};
		const cancel = (ev: PointerEvent) => {
			if (drag?.id === ev.pointerId || startPress?.id === ev.pointerId)
				release();
		};
		const onPointer = (ev: PointerEvent) => {
			if (startPress) {
				if (startPress.id !== ev.pointerId) return;
				const clicked = !startPress.canceled && hitsStart(ev);
				startPress = null;
				if (clicked) start();
				return;
			}
			if (drag) {
				if (drag.id === ev.pointerId) {
					onMove(ev);
					release();
				}
				return;
			}
			if (!ev.isPrimary || ev.button !== 0) return;
			const x = this.scale.transformX(ev.pageX) / ZOOM;
			const y = this.scale.transformY(ev.pageY) / ZOOM;
			if (modal.visible) {
				modal.setVisible(false);
			} else if (creditBounds.contains(x, y)) {
				modal.setVisible(true);
			} else if (musicBounds.contains(x, y)) {
				toggleMusic();
			} else if (arrows.prev.contains(x, y)) {
				changeSong(-1);
			} else if (arrows.next.contains(x, y)) {
				changeSong(1);
			}
		};
		const onKey = (ev: KeyboardEvent) => {
			if (drag || startPress) return;
			if (modal.visible) {
				if (ev.key === "Escape" || ev.key === "Enter") modal.setVisible(false);
				return;
			}
			if (ev.key === "ArrowLeft") changeSong(-1);
			else if (ev.key === "ArrowRight") changeSong(1);
			else if (
				ev.key.toLowerCase() === "m" ||
				(player && ev.key === "Escape")
			) {
				if (!ev.repeat) toggleMusic();
			} else if (player) {
				if (!ev.repeat && (ev.key === " " || ev.key === "Enter")) start();
			}
		};
		const detach = () => {
			canvas.removeEventListener("pointerdown", onDown);
			canvas.removeEventListener("pointermove", onMove);
			canvas.removeEventListener("pointercancel", cancel);
			canvas.removeEventListener("lostpointercapture", cancel);
			canvas.removeEventListener("pointerup", onPointer);
			window.removeEventListener("blur", release);
			window.removeEventListener("keydown", onKey);
		};
		canvas.addEventListener("pointerdown", onDown);
		canvas.addEventListener("pointermove", onMove);
		canvas.addEventListener("pointercancel", cancel);
		canvas.addEventListener("lostpointercapture", cancel);
		canvas.addEventListener("pointerup", onPointer);
		window.addEventListener("blur", release);
		window.addEventListener("keydown", onKey);
		this.events.once("shutdown", () => {
			detach();
			this.events.off("update", updateRecord);
			player?.stop();
			this.stopPreview();
		});
	}

	private makeRecord(): Phaser.GameObjects.Graphics {
		const disc = this.add
			.graphics()
			.setPosition(W / 2, 188)
			.setVisible(false);
		disc.fillStyle(C.card, 1).fillCircle(0, 0, 100);
		disc.fillStyle(C.text, 1).fillCircle(0, 0, 94);
		disc.lineStyle(2, C.textMid, 0.7);
		for (const r of [48, 56, 64, 72, 80, 88]) disc.strokeCircle(0, 0, r);
		disc.lineStyle(36, C.card, 0.16);
		for (const a of [0, Math.PI]) {
			disc
				.beginPath()
				.arc(0, 0, 68, a + 0.4, a + 0.85)
				.strokePath();
		}
		disc.fillStyle(PAD_COLOR.don.base, 1).fillCircle(0, 0, 38);
		disc.fillStyle(C.card, 1).fillCircle(0, 0, 7);
		disc.fillStyle(C.card, 1).fillCircle(0, -24, 4);
		return disc;
	}

	private currentChoice(): string {
		return CHOICES[this.choiceIndex] ?? RANDOM_SONG;
	}

	/** 曲名と左右の矢印。矢印の当たり判定の範囲を返す */
	private makeSongSelect(): {
		prev: Phaser.Geom.Rectangle;
		next: Phaser.Geom.Rectangle;
	} {
		const card = this.add.graphics();
		card.fillStyle(C.border).fillRoundedRect(28, SELECT_Y - 34, W - 56, 76, 38);
		card.fillStyle(C.card, 1);
		card.fillRoundedRect(28, SELECT_Y - 38, W - 56, 76, 38);
		this.add
			.text(W / 2, SELECT_Y - 52, "きょく", {
				fontFamily: FONT,
				fontSize: "12px",
				fontStyle: "700",
				color: hex(C.textMid),
			})
			.setOrigin(0.5);
		this.songName = this.add
			.text(W / 2, SELECT_Y - 10, "", {
				fontFamily: FONT,
				fontSize: "20px",
				fontStyle: "900",
				color: hex(C.text),
			})
			.setOrigin(0.5);
		this.songMood = this.add
			.text(W / 2, SELECT_Y + 18, "", {
				fontFamily: FONT,
				fontSize: "12px",
				color: hex(C.textMid),
			})
			.setOrigin(0.5);

		const arrow = (x: number, dir: -1 | 1) => {
			const g = this.add.graphics();
			g.fillStyle(PAD_COLOR.don.strong).fillCircle(x, SELECT_Y + 3, 22);
			g.fillStyle(PAD_COLOR.don.base, 1);
			g.fillCircle(x, SELECT_Y, 22);
			g.fillStyle(0xffffff, 1);
			g.fillTriangle(
				x + 8 * dir,
				SELECT_Y,
				x - 6 * dir,
				SELECT_Y - 9,
				x - 6 * dir,
				SELECT_Y + 9,
			);
			// 指で押しやすいよう、見た目より広く取る
			return new Phaser.Geom.Rectangle(x - 36, SELECT_Y - 38, 72, 76);
		};
		const prev = arrow(62, -1);
		const next = arrow(W - 62, 1);
		this.renderSong();
		return { prev, next };
	}

	private renderSong(choice = this.currentChoice()): void {
		if (choice === RANDOM_SONG) {
			this.songName.setText(RANDOM_LABEL.name);
			this.songMood.setText(RANDOM_LABEL.mood);
		} else {
			const song = findSong(choice);
			this.songName.setText(song.name);
			this.songMood.setText(song.mood);
		}
		this.songName.setScale(1.15);
		this.tweens.add({
			targets: this.songName,
			scale: 1,
			duration: 200,
			ease: "Back.Out",
		});
	}

	private changeSong(delta: number): void {
		this.choiceIndex =
			(this.choiceIndex + delta + CHOICES.length) % CHOICES.length;
		saveChoice(this.currentChoice());
		this.renderSong();
		// ランダムは遊ぶときまで曲が決まらないので、試聴は止める
		if (this.currentChoice() === RANDOM_SONG) this.stopPreview();
		else this.playPreview();
	}

	/** 選んだ曲を盛り上がった状態で流す。矢印のタップ（ユーザ操作）の中で呼ぶ */
	private playPreview(): void {
		if (!this.preview) this.preview = { synth: Synth.live(), backing: null };
		const { synth } = this.preview;
		void synth.ctx.resume();
		this.preview.backing?.stop();
		const backing = new Backing(
			synth,
			synth.ctx.currentTime + 0.05,
			BEAT_SEC,
			findSong(this.currentChoice()),
		);
		backing.combo = FULL_COMBO;
		backing.start();
		this.preview.backing = backing;
	}

	private stopPreview(): void {
		if (!this.preview) return;
		this.preview.backing?.stop();
		void this.preview.synth.ctx.close();
		this.preview = null;
	}

	/** 画面下の小さなクレジットボタン。当たり判定の範囲を返す */
	private makeCreditLink(): Phaser.Geom.Rectangle {
		const w = 120;
		const h = 36;
		const x = W / 2;
		const y = H - 48;
		const g = this.add.graphics();
		g.lineStyle(1, C.border, 1);
		g.strokeRoundedRect(x - w / 2, y - h / 2, w, h, h / 2);
		this.add
			.text(x, y, "クレジット", {
				fontFamily: FONT,
				fontSize: "12px",
				fontStyle: "700",
				color: hex(C.textMid),
			})
			.setOrigin(0.5);
		// 指で押しやすいよう、見た目より少し広く取る
		return new Phaser.Geom.Rectangle(x - w / 2 - 8, y - 26, w + 16, 52);
	}

	private makeCreditModal(): Phaser.GameObjects.Container {
		const modal = this.add.container(0, 0).setDepth(100).setVisible(false);
		const lines = VOICE_CREDITS.length;
		const cardH = 150 + lines * 24;
		const top = H - cardH;
		const card = this.add.graphics();
		card.fillStyle(C.card, 1);
		card.fillRoundedRect(0, top, W, cardH + 24, 24);
		modal.add([
			this.add.rectangle(0, 0, W, H, C.text, 0.4).setOrigin(0),
			card,
			this.add
				.text(W / 2, top + 36, "クレジット", {
					fontFamily: FONT,
					fontSize: "16px",
					fontStyle: "700",
					color: hex(C.text),
				})
				.setOrigin(0.5),
			this.add
				.text(W / 2, top + 66, "音声", {
					fontFamily: FONT,
					fontSize: "12px",
					color: hex(C.textMid),
				})
				.setOrigin(0.5),
			this.add
				.text(W / 2, top + 88, VOICE_CREDITS.join("\n"), {
					fontFamily: FONT,
					fontSize: "14px",
					color: hex(C.text),
					align: "center",
					lineSpacing: 6,
				})
				.setOrigin(0.5, 0),
			this.add
				.text(W / 2, H - 32, "タップでとじる", {
					fontFamily: FONT,
					fontSize: "12px",
					color: hex(C.textDim),
				})
				.setOrigin(0.5),
		]);
		return modal;
	}
}

/**
 * 対応端末（主に Android の全画面表示・ホーム画面から起動したとき）だけ縦向きに固定できる。
 * 非対応の環境では例外になるので、横向き時の案内表示（style.css）で代替する。
 */
function lockPortrait(): void {
	const orientation = screen.orientation as ScreenOrientation & {
		lock?: (o: "portrait") => Promise<void>;
	};
	orientation.lock?.("portrait").catch((err: unknown) => {
		console.info(
			"画面の向きを固定できないため、横向き時は案内表示で代替する",
			err,
		);
	});
}

/** 自分で曲を選ぶまではランダム */
function loadChoice(): string {
	try {
		return localStorage.getItem(SONG_KEY) ?? RANDOM_SONG;
	} catch {
		return RANDOM_SONG;
	}
}

function saveChoice(id: string): void {
	try {
		localStorage.setItem(SONG_KEY, id);
	} catch {
		// プライベートブラウズ等で保存できなくても、選んだ曲で遊ぶことはできる
	}
}
