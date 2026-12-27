# Project-Level Rules

> Project-specific specialisation and corrections. Loaded after `org.md` and
> `team.md` as strict-additive guidance.
> Populated by practices-discovery and the self-learning loop.
>
> Use sparingly: most teams don't need a project layer. Reach for it
> only when this specific project needs stable, durable guidance beyond the
> team practice (for example, package-specific release checks or an additional
> regression suite for a legacy component).

## Way of Working

<!-- Project-specific specialisation. Example: -->
<!-- This monorepo requires package-scoped branch names and a package owner -->
<!-- review in addition to the team's normal merge policy. -->
<!-- A project that merges into another branch than team.md names says so on its own line, read before team.md's: -->
<!-- - **Integration branch**: develop -->

## Walking Skeleton

<!-- Project-specific specialisation. Example: -->
<!-- The walking skeleton must exercise the legacy service adapter as well -->
<!-- as the new service boundary. -->

## Testing Posture

<!-- Project-specific specialisation. -->

## Guard Policy

<!-- Project-specific. Mode: strict, relaxed, or off. Strict here holds for every intent, whatever one person asks in chat; relaxed or off here applies to every intent whose policy came from its scope, unless the person sets another; changing this line changes it. A section under the retired Change Control heading, written by an earlier release, is still read. -->

## Deployment

<!-- Project-specific specialisation. -->

## Code Style

<!-- Project-specific specialisation. -->

## Tech Stack

<!-- Technology choices locked for this project. -->

- コアは Rust。ブラウザでは WebAssembly（wasm32-unknown-unknown）として動かす

## Decided

<!-- Decisions made in earlier stages that should not be re-asked. -->
<!-- Format: DECIDED: [decision] (Stage [slug], [date]) -->

- DECIDED: 開発時は脆弱性対策を最優先にする（オーナー指示, 2026-12-27）
- DECIDED: 利用者は一般公開で誰でも。出力は画像で、X への投稿を想定する（オーナー回答, 2026-12-27）
- DECIDED: 図柄はプログラムで自動生成し、文字入れができる（オーナー回答, 2026-12-27）
- DECIDED: 記念メダルの刻印機の機能を、メインフレームのオンライン（CICS 風）の画面で見せる。実在の製品名・ロゴは画面に出さない（オーナー指示, 2026-12-27）

## Scope Overrides

<!-- Custom scope rules for this project. -->

## Forbidden

<!-- Populated by practices-discovery affirmation gate. -->
<!-- Format: - NEVER [behavior] (affirmed [date]) -->
<!-- Example: - NEVER throw exceptions across service layer boundaries (affirmed 2026-05-17) -->

- NEVER main に直接 push する。ブランチ → PR → オーナーのレビュー（affirmed 2026-12-27）
- NEVER 認証情報・個人情報・社名・顧客名をファイルやコミットに入れる。このリポジトリは公開（affirmed 2026-12-27）
- NEVER 出所不明のスクリプトを実行する、`curl | sh` を使う（affirmed 2026-12-27）

## Mandated

<!-- Populated by practices-discovery affirmation gate. -->
<!-- Format: - ALWAYS [behavior] (affirmed [date]) -->
<!-- Example: - ALWAYS use Result<T,E> for fallible operations in service layer (affirmed 2026-05-17) -->

- ALWAYS 依存・GitHub Actions の版を完全に固定し、公開から 7 日待つ（セキュリティ修正を除く）。lock ファイルをコミットする（affirmed 2026-12-27）
- ALWAYS 依存が変わったら SBOM を更新する（affirmed 2026-12-27）

## Corrections

<!-- Project-specific corrections from human feedback. -->
<!-- Format: NEVER/ALWAYS [behavior] (learned [date]) -->
