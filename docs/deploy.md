# デプロイ（AWS Amplify Gen 3）

静的ファイルだけの配信。データベース・ログイン・サーバー処理は使わない。

## 用意するもの

- AWS CLI v2（`aws amplifygen3 help` が動く版）と、Amplify を操作できる AWS の権限
- Node.js 24 以降（Amplify の公式手順の前提）
- rustup（Rust の版は `rust-toolchain.toml` で決まる）

アクセスキーは作らず、`aws login`（IAM Identity Center なら `aws sso login`）を使う。認証情報やアカウント ID をこのリポジトリに書かない。

## 手順

```bash
aws login
aws sts get-caller-identity        # 送り先のアカウントを確かめる
git switch main && git pull --ff-only
./build.sh

# 1. preview に出す（初回はここでアプリが作られる）
aws amplifygen3 deploy --prebuilt dist --region ap-northeast-1

# 2. 下の確認が済んだら本番へ
aws amplifygen3 deploy --prebuilt dist --env production --region ap-northeast-1
```

preview も、アクセス制御を有効にするまでは URL を知っている人が開ける。

## 確認

- 起動して刻印・画像保存ができる
- 開発者ツールの Console に CSP の違反が出ていない
- Network の通信先が自分のドメインだけである
- `medal.wasm` が 200 で返る

## 戻し方

前の版のコミットに切り替えて `./build.sh` をやり直し、同じコマンドで送り直す。

## 安全面の判断

Amplify Gen 3 の静的サイトは、カスタムヘッダー（`customHttp.yml` を含む）を設定できない。そのため CSP と参照元の制限は `web/index.html` の meta に書いている。

| 項目 | 状態 |
|---|---|
| CSP（スクリプト・通信先・書体を自分のドメインだけに制限） | meta で有効 |
| 参照元を送らない | meta で有効 |
| 他サイトの枠内表示を禁じる（`frame-ancestors`） | meta では効かない。ログインや決済がないため影響は小さいと判断 |
| `X-Content-Type-Options` / HSTS | 自分では設定できない。preview の応答で既定値を確かめる |

ログインや保存機能を足すときは、ヘッダーを設定できる構成（従来の Amplify Hosting、または対応フレームワーク）を先に検討する。
