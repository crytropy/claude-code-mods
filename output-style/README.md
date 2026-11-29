# output-style
Output style 顯示與切換

輸入框下方那列（`? for shortcuts` 那列），用灰字顯示目前的 output style（例如 `ELI5`）。終端機裡接在提示文字後面，桌面版 app 靠右。
`/style` 列出所有可用的 style，`/style <名稱>` 切換。切換後下方的字馬上變，下一回合就用新風格回答。

可用的 style 包含內建的 `default`、`Explanatory`、`Learning`，以及 `~/.claude/output-styles/` 和專案 `.claude/output-styles/` 裡的自訂 style。

## 安裝

在終端機的 Claude Code 裡：

```
/plugin marketplace add crytropy/claude-code-mods
/plugin install output-style@claude-code-mods
```

在桌面版 app：按輸入框旁的 +，選 Plugins，Add marketplace 填 `crytropy/claude-code-mods`，再 Add plugin 選 `output-style`。

要讓某個 repo 的 session（含雲端 session）自動載入，在那個 repo 的 `.claude/settings.json` 加上：

```json
{
  "extraKnownMarketplaces": {
    "claude-code-mods": { "source": { "source": "github", "repo": "crytropy/claude-code-mods" } }
  },
  "enabledPlugins": { "output-style@claude-code-mods": true }
}
```

## 使用

```
/style              列出 style，* 標出目前的
/style Learning     切換成 Learning
/style default      回到預設
```

## 限制

- 輸入框下方那列放不了可點的下拉選單，所以切換用指令。
- 不用 `$.ui.status` 釘狀態行：Claude Code 會把它畫成黃色的 `⚠ style: …`，看起來像警告（0.1.2 拿掉）。
- 終端機裡名稱接在提示文字後面，不靠右：那列前面還有 Claude Code 自己的模式標籤（`auto mode on` 等），整列自己畫會太寬，字被擠到下一行（0.1.3 修正）。桌面版 app 那列太窄時也一樣接在後面。
- 切換時先用內建的 `/output-style`；這版沒有的話，改寫專案的 `.claude/settings.local.json`。

## 開發

```
claude plugin validate output-style
claude plugin test output-style
```
