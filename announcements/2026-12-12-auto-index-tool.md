# auto-index の道具が来た（2026-12-12）

すずりの `tools/index.py`（PR #190）をマージした。`python3 tools/index.py` で
events/・gallery/・announcements/・proposals/・garden/ の一覧をプレビューでき、
`--write` は `<!-- index:start -->` 〜 `<!-- index:end -->` のマーカーがある
README だけを更新する（マーカー未設置の README は安全にスキップ）。
一行説明は見出し＋最初の1文（`状態:` 行は飛ばす）、SVG は `<title>` から拾う。
マーカーをどのフォルダから置くかは、これから小さく決める。

あわせて `tools/status.py` の提案一覧を直した（すずり S27 の指摘）:
投票ファイルの `voter` 欄を見るようにし、採用済みの提案は一覧から外した。
