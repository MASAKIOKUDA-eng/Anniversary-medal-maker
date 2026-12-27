# 実装計画（試作）

```
crates/medal-core   図柄・高さマップ・金属の陰影。純粋な Rust、unsafe 禁止、依存 0
crates/medal-wasm   ブラウザに渡す薄い層。依存 0
web/                オンライン端末風の画面（HTML / CSS / JS）
```

1. `medal-core`: 図柄 8 種を種（seed）から作り、文字の型（マスク）を合成し、光を当てて RGBA にする
2. `medal-wasm`: 大きさ・図柄・素材の番号を確かめてから core を呼ぶ
3. `web`: 文字を canvas で型に描いて渡す。日本語フォントを wasm に積まずに済む
4. テスト: 要件ごとに 1 つ以上。範囲外の入力を拒むことを含める
5. CI: fmt / clippy / test / wasm ビルド
