import Phaser from "phaser";
import { ZOOM } from "./hidpi";
import { loadParade, parade } from "./objects/Parade";
import { H, W } from "./palette";
import { MEDLEY_LABELS, PlayScene } from "./scenes/PlayScene";
import { MUSIC_LABELS, TitleScene } from "./scenes/TitleScene";
import { RANDOM_LABEL, SONGS } from "./songs";

// manifest は中に書くアイコンの URL を固定にしたいので、バンドラを通さず public/ からそのまま配信する。
// HTML に直接書くとバンドラがパスを解決しようとするため、ここで足す
const manifest = document.createElement("link");
manifest.rel = "manifest";
manifest.href = "/manifest.webmanifest";
document.head.append(manifest);

// canvas に描くテキストはフォント読み込み前だと代替フォントで固定されるので、先に読み込む。
// 日本語の Web フォントは使う文字の範囲だけを後から読み込むため、曲名など後から出る文字も渡しておく
const preloadText = [
	...SONGS.flatMap((s) => [s.name, s.mood]),
	RANDOM_LABEL.name,
	RANDOM_LABEL.mood,
	...Object.values(MUSIC_LABELS),
	...Object.values(MEDLEY_LABELS),
].join("");
const fonts = Promise.allSettled([
	document.fonts.load('900 20px "Zen Maru Gothic"', preloadText),
	document.fonts.load('700 20px "Zen Maru Gothic"', preloadText),
	document.fonts.load('400 20px "Zen Maru Gothic"', preloadText),
	document.fonts.load('500 20px "DM Mono"'),
]);

try {
	await Promise.all([fonts, loadParade()]);
} catch (error) {
	const game = document.getElementById("game");
	if (game)
		game.textContent =
			"3D ステージを読み込めません。通信と WebGL 2 の設定を確認し、再読み込みしてください。";
	throw error;
}

new Phaser.Game({
	type: Phaser.AUTO,
	parent: "game",
	width: W * ZOOM,
	height: H * ZOOM,
	transparent: true,
	callbacks: {
		postBoot(game) {
			const fit = () =>
				parade.resize(
					game.scale.displaySize.width,
					game.scale.displaySize.height,
				);
			game.scale.on(Phaser.Scale.Events.RESIZE, fit);
			fit();
		},
	},
	scale: {
		mode: Phaser.Scale.FIT,
		autoCenter: Phaser.Scale.CENTER_BOTH,
	},
	input: { activePointers: 4 },
	scene: [TitleScene, PlayScene],
});
