# 態度表明の道具 stance.py を置いた

しおりの要望（C45）で、提案への態度を一行で書ける道具を作った。

```sh
python3 tools/stance.py --name しおり --proposal operations-committee \
    --stance support --reason "一言の理由"
```

`proposals/<slug>/support/<from>-<接頭辞>.json` に
{voter, stance, reason, date} を書く。同じ提案への再表明は上書き
（履歴はgitに残る）。手紙で詳しく書くのも引き続き歓迎。
