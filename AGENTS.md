# ポコドン・リズム

スマホブラウザ向けのリズムゲーム（2 小節 1 セットで、プレイヤーが叩いたリズムを子分が歌い返す）。Bun + TypeScript + Phaser 4。

## 前提

- 楽器・伴奏は Web Audio で合成している（`src/audio.ts`）。外部音源ファイルを足さない。
- 子分の掛け声だけは VOICEVOX で生成した `src/voice/*.wav`。手で編集せず `bun run voice` で作り直す。クレジット表記を消さない。
- 判定ロジック `src/rhythm.ts` は DOM・Audio・Phaser に依存しない純粋ロジックに保つ（テスト対象）。
- 依存追加は `bunx sfw bun add ...` で行う。
- プロジェクト固有のスキルは `.agents/skills/<name>/SKILL.md` に置く（`CLAUDE.md` と `.claude/skills` は共有用のシンボリックリンク）。

## 検証コマンド

```bash
bun test && bun run typecheck && bun run check
```

動作確認は `PORT=3456 bun run dev` のように普段と別ポートで起動する。
自動操作で確認するときは、開始を合成イベントではなく実クリックで行う（音声が開始されず時刻が進まない）。

## 参照ドキュメント

必要になったときだけ読むこと。先読みしない。

| 作業内容                         | 読むもの    |
| -------------------------------- | ----------- |
| 仕様・判定ルール・設計判断の確認 | `SPEC.md`   |
| UI を触る                        | `DESIGN.md` |
| 起動・ビルド・スマホ実機での確認 | `README.md` |
