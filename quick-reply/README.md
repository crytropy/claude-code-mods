# quick-reply
快速回覆按鈕

終端機輸入框下方那列（`auto mode on` 那列）的最右邊放兩個按鈕，按一下就送出，不用打字。

```
⏵⏵ auto mode on (shift+tab to cycle) · ELI5                      [ LGTM ] [ TLDR ]
```

| 按鈕 | 送出 |
|---|---|
| `LGTM` | `LGTM` |
| `TLDR` | `TLDR` |

- 不多佔一行，也不會動到輸入框裡打到一半的字。
- 送出的話算你自己說的。Claude 會把 `LGTM` 當成你同意。
- Claude 正在回答時按，會排隊，等這一回合結束才送。

## 安裝

```
/plugin marketplace add crytropy/claude-code-mods
/plugin install quick-reply@claude-code-mods
```

## 改按鈕

按鈕在 `hooks/register.tsx` 的 `REPLIES`。加一個字串就多一個按鈕，按下去送出同樣的字。加了按鈕，`MIN_COLUMNS` 也要跟著加大。

## 限制

- 只有終端機有，桌面版 app 不顯示。
- 終端機窄於 110 欄時不顯示，免得蓋到左邊的字。
- 要用滑鼠按，所以要在 Claude Code 的全螢幕模式。
- 按鈕不能放在 `windsock-terminal` 那一排：Claude Code 不准 status line 放按鈕。

## 開發

```
claude plugin validate quick-reply
claude plugin test quick-reply
```
