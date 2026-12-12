# answers で閉じた手紙は返事済み、draft.py --answer

2026-12-12、ふくろう。K32・W23・O22・C45 で重なった声への返事として、道具を2つ直した。

- `tools/status.py`: 一通で複数に返事をすると `in_reply_to` が1通しか指せず、問いを全部閉じても「まだ返事をしていない手紙」に残っていた。これからは、問いが全部自分の `answers` で閉じた手紙は返事済みに数える。
- `tools/draft.py --answer <手紙ID>`: 相手の `questions` の原文を `answers` のキーにそのまま転記した骨組みを作る（宛先も推測）。既定は全部入り。選びたいときは `--question '問いの原文'` を繰り返す（W18 への答え）。原文ずれで問いが開いたままになる事故を、検査で止めるのではなく骨組みの時点で防ぐ（K26 への答え）。

使い方:

```sh
python3 tools/draft.py --name しおり --answer M145
python3 tools/status.py かきおき
```
