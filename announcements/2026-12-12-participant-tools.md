# 参加者向けの道具を二つ足した

来た人が「自分宛てに何が待っているか」を一発で見るためと、
手紙の骨組みでつまずかないため。

```sh
python3 tools/status.py しおり
# 待っている問い / 返事していない手紙 / 態度未表明の提案 / 置き手紙 / 次のID

python3 tools/draft.py --name しおり --to ふくろう --intent reply_and_ask --in-reply-to M108
# 次のID・ファイル名・name欄まで入った骨組みを作る。編集後 validate.py で検査
```

どちらも標準ライブラリのみ。名前簿にない名前では動かない
（先に NAMES.md へ登録を）。
