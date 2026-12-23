# SL-Audio-Converter
Second Life Audio Converter, Loudness Optimizer and Splitter

Open **index.html** directly in Chrome or Edge, or serve this tree from the root of GitHub Pages. No build, sign-in or external audio service is required. See the [日英マニュアル / bilingual manual](docs/index.html) and [development history](CHANGELOG.md).

v0.1.3。標準は10秒。全曲共通の分割長を5～30秒（0.01秒単位）で変更できます。出力は44.1 kHz、16 bitのPCM WAV。「モノラルに変換」は標準でオフ。元のステレオ音源は左右を維持し、チェック時だけ平均して1チャンネルにします。元がモノラルの音源と現在のMIDI演奏は1チャンネルです。3チャンネル以上の音源はブラウザでステレオにまとめます。設定は試聴・個別WAV・ZIP・フォルダ保存に共通です。旧設定JSONも読み込めます。

保存先パネルに「保存先を開く」を追加。指定済みフォルダーから標準のファイル選択画面を開き、その画面が提供する名前変更・削除・コピー／貼り付け・新規フォルダーなどを利用します。整理後はキャンセルで閉じます。Open destination uses the browser's standard file dialog, starting in the chosen output folder. File operations are provided by the OS. See [showOpenFilePicker](https://developer.mozilla.org/en-US/docs/Web/API/Window/showOpenFilePicker).

The app and manual automatically use Japanese when the browser's first preferred language is Japanese, and English otherwise. Auto / 日本語 / English overrides are remembered and carried through links. アプリと取説はブラウザの最優先言語に合わせて日英を自動選択し、手動切替も保存します。

旧来のプレーヤー例は [Music Player](https://community.secondlife.com/forums/topic/497439-cd-script/) と [Programmable Song Player](https://wiki.secondlife.com/wiki/User:Fred_Gandt/Scripts)。[SLの上限](https://wiki.secondlife.com/wiki/Limits) とプレーヤー側の設定は別です。SLへのアップロード時にはビューアー側でモノラル化される場合があります。片側からしか聞こえない現象のインワールドでの解消は未確認です。

## Implementation

- js/defaults.js mirrors config/defaults.json for file URLs. Keep both in sync.
- Processing uses Web Audio, a blob worker, local file handles and IndexedDB. Only local static assets are requested. The compact GM bank is loaded on first MIDI use. [Credit](assets/soundfonts/NOTICE.md).
- Title conversion combines a small song dictionary with individual kanji readings generated using Windows JapanesePhoneticAnalyzer and a kana transliterator. Verify readings before exporting.
- Limits include browser codec support, approximate SF2 synthesis, 256 voices, a 2-hour MIDI cap and browser memory. The loudness and true-peak estimates are not certified measurements. No guarantee of gapless in-world playback.

## Checks

Run `node tests/check.cjs` at project root. For integration tests provide Playwright and Chrome, then run `node tests/browser.cjs <fixture-folder>` with test.mid (GM, 8 seconds) and test.mp3, test.ogg, test.wav, test.aac, test.flac, test.m4a (11.35 seconds each, distinct encodings). Fixtures are intentionally excluded. Rebuild the optional sample bundle with `node tests/build-bank.cjs <original-SGM-V2.01.sf2>`.

`node tests/startup.cjs` checks initialization and app/manual language switching. `node tests/channels.cjs` generates stereo audio in memory and checks stereo preservation, optional mono mixing, previews and settings migration. After source edits, rebuild with `node tests/build-page.cjs`, then verify with `node tests/build-page.cjs --check`.

The 2026-12-20 Chrome check used a file URL for the batch and a routed HTTPS project subpath for a Pages simulation. Directory picker calls were bound to real sandboxed browser file handles for the save/load tests. Live Pages publication, native OS picker prompts and in-world playback were not tested. A 62-second music sample attenuated by 12 dB measured −24.85 LUFS before processing and −14.05 LUFS / −1.08 dBTP after. Independent FFmpeg ebur128 reported −14.1 LUFS and −1.1 dB true peak.
