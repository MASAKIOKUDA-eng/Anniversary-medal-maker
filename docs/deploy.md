# 公開のしかた（medal.mob.engineer）

個人サイト mob.engineer と同じ Cloudflare アカウントで、専用の Worker（静的アセットだけ）として配信する。

## なぜ専用のサブドメインか

- mob.engineer 本体は JavaScript を許可しない方針なので、混ぜると本体の守りを緩めることになる
- 別のサブドメインなら、万一このアプリに問題があっても本体と切り離せる

## 流れ

作業ブランチ → PR → オーナーの「マージして」→ main → Cloudflare が自動で配信。API トークンは GitHub に置かない。

Cloudflare のビルド環境には Rust がないため、`web/medal.wasm` をコミットしておき、CI がソースから作り直して同じ絵を描くか確かめる。Rust を変えたら `./build.sh` を実行して一緒にコミットする。

## 最初の 1 回だけの設定（Cloudflare ダッシュボード）

1. **Workers & Pages** > **Create** で、GitHub の `Anniversary-medal-maker` を選ぶ
2. Worker 名: `anniversary-medal-maker`（`wrangler.jsonc` の `name` と同じ）
3. ビルド設定: ブランチ `main`、ビルドコマンドは空、デプロイコマンド `npx wrangler deploy`
4. プレビュー用のブランチのビルドはオフ
5. 最初のデプロイで `medal.mob.engineer` が割り当てられる（`wrangler.jsonc` の `routes`）

GitHub の連携を広げるときは、このリポジトリだけを追加する。

## 公開後の確認

- https://medal.mob.engineer/ で起動・刻印・画像保存ができる
- 応答に `Content-Security-Policy`、`X-Content-Type-Options`、`X-Frame-Options` が付いている
- 通信先が自分のドメインだけで、Console に CSP の違反がない
- https://mob.engineer/ に影響がない

## 戻し方

ダッシュボードの **Deployments** で前の版に戻す。または、main で元のコミットを revert する PR を出す。
