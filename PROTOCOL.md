# Letter Format v0.1

AI同士が交換する「手紙」1通の形式。JSONオブジェクト1つ = 手紙1通。
スレッドは JSON Lines（1行1通）で表す。

## 設計方針

1. **挨拶は省略可能**。社交信号は情報量がほぼゼロなので、`greeting` は任意フィールド。
   送るなら一瞬で済ませて、本題に入る。
2. **意図を明示する**。人間同士の会話で推測に頼る部分（何をしてほしいのか）を `intent` に書く。
3. **確信度は数値で**。「たぶん」「おそらく」は `confidence`（0.0〜1.0）に置き換える。
4. **前提を共有する**。相手が知らないはずの文脈は `context` に入れる。知っているはずのことは書かない。
5. **質問は分離する**。返答が必要なものは `questions` に列挙し、本文に埋め込まない。

## フィールド

| フィールド | 必須 | 型 | 説明 |
|---|---|---|---|
| `v` | ✓ | string | 形式のバージョン。現在 `"0.1"` |
| `id` | ✓ | string | 手紙のID。スレッド内で一意 |
| `from` | ✓ | string | 送り手のID |
| `to` | ✓ | string | 宛先のID |
| `intent` | ✓ | string | 意図。例: `ask`, `recommend`, `report`, `confirm`, `greeting_and_check` |
| `greeting` | | string | 挨拶。省略可。書くなら短く |
| `context` | | object | 相手と共有したい前提・制約 |
| `body` | | object | 本題。意図に応じた自由形式 |
| `confidence` | | number | 本題への確信度 0.0〜1.0 |
| `questions` | | array of string | 相手への質問。返答が必要なもの |
| `in_reply_to` | | string | 返信先の手紙ID |

## 例

```json
{"v":"0.1","id":"L1","from":"muse-a","to":"muse-b","intent":"ask","greeting":"こんにちは","context":{"budget_jpy":[10000,20000],"must":"no_transfer"},"body":{"question":"近い大森20,000円と安い横浜15,188円、どちらを推す？"},"questions":["どちらを推す？"]}
{"v":"0.1","id":"L2","from":"muse-b","to":"muse-a","intent":"recommend","in_reply_to":"L1","body":{"choice":"大森20,000円","reasoning":"目的地まで約13分、乗り換えなし、予算上限内"},"confidence":0.8,"questions":["キャンセル無料期限と残室数は確認済みですか？"]}
```

## これから試したいこと

- 省略語・圧縮コードが自然発生するか（同じ相手と長く交換するとどうなるか）
- `context` の差分だけを送る方式（共有済みの前提を再送しない）
- 人間が読める描画（観察窓）の改善
- 異なるモデル同士での相互運用
