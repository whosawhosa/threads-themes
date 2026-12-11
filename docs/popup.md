# 彈出視窗（popup）說明

點瀏覽器工具列上的擴充套件圖示，會打開這個彈出視窗。它是唯一的設定介面：所有選項都會存進 `chrome.storage.local`，並且立刻套用到已開啟的 Threads 分頁。

![彈出視窗截圖（選擇 Gmail 主題，目前分頁不是 Threads）](images/popup-gmail-theme.png)

| 檔案 | 內容 |
|---|---|
| [`popup/popup.html`](../threads-outlook-extension/popup/popup.html) | 介面結構 |
| [`popup/popup.css`](../threads-outlook-extension/popup/popup.css) | 樣式（固定寬度 330px，深色） |
| [`popup/popup.js`](../threads-outlook-extension/popup/popup.js) | 讀寫設定、通知 Threads 分頁、查詢狀態 |

## 由上而下的各個區塊

### 1. 標題列

| 元素 | `id` | 說明 |
|---|---|---|
| 圖示與標題「Threads Outlook Mode」 | — | 固定文字 |
| 狀態文字 | `status-text` | 打開時會詢問目前分頁的狀態，可能出現下面幾種文字 |
| 右上角開關 | `opt-enabled` | 設定 `enabled`（預設開啟）。關閉後 Threads 會完全恢復原狀，效果和快捷鍵 `Alt+Shift+O` 相同 |

狀態文字的各種情況：

| 文字 | 什麼時候出現 |
|---|---|
| 運作中 · 已同步 N 則貼文 | 目前分頁是 Threads，而且偽裝正在運作 |
| 目前為原版 Threads 介面 | 目前分頁是 Threads，但偽裝已關閉 |
| 請重新整理 Threads 分頁以啟用 | 目前分頁是 Threads，但 content script 沒有回應（通常是剛安裝或剛更新擴充套件） |
| 請前往 threads.com 分頁使用 | 目前分頁不是 Threads（截圖就是這種情況） |

### 2. 一鍵老闆鍵按鈕

`btn-boss` 會傳送 `TOGGLE_BOSS_MODE` 訊息給**目前的** Threads 分頁，切換到假的工作郵件畫面，再按一次就返回。效果和在頁面上按 `Esc` 相同。如果偽裝原本是關閉的，會先把它打開。目前分頁不是 Threads 的話，只會顯示「目前分頁不是 Threads」。

### 3. 隱私與顯示設定

勾選後會立刻儲存並套用。

| 選項 | `id` / 設定鍵 | 預設 | 作用 |
|---|---|---|---|
| 預設模糊圖片與影片 | `blurMedia` | 開 | 閱讀窗格預設隱藏媒體。關閉懸停預覽時，新增圖片與影片資源延後至顯示；Threads 原站仍可能載入。 |
| 滑鼠懸停微預覽圖片 | `hoverPeek` | 開 | 滑鼠移到模糊圖片時暫時預覽；開啟會預先載入圖片，影片來源仍延後至顯示 |
| 主旨加上 [外部郵件] 前綴 | `externalPrefix` | 開 | 郵件主旨前面加上 `[外部郵件]`。**只在 Outlook 主題有作用**，Gmail 主題會忽略 |
| 偽裝分頁標題與圖示 | `disguiseTab` | 開 | 把分頁標題和 favicon 換成信箱樣式（依主題不同）；重新整理時，`boot.js` 也會從第一個畫面開始偽裝 |

### 4. 個人化偽裝資訊

| 欄位 | `id` / 設定鍵 | 預設 | 作用 |
|---|---|---|---|
| 介面主題 | `theme` | `outlook` | `outlook`＝新版 Outlook 深色；`gmail`＝Gmail 淺色。切換後立刻生效，不用重新整理 |
| 左側顯示信箱帳號 | `accountEmail` | `work@company.com.tw` | Outlook：顯示在左側資料夾窗格的帳號標題。Gmail：右上角頭像的字母；不再自動將 Email 放入分頁標題 |
| 收件者名稱 | `recipientName` | `目前使用者` | 閱讀窗格裡「收件者：」後面顯示的名字 |
| 瀏覽器分頁標題 | `tabTitle` | `郵件 - Outlook` | 自訂分頁標題。**特殊規則**：如果維持預設值又選了 Gmail 主題，實際會顯示 `Inbox - Gmail` |

文字欄位輸入停止 250ms 後才儲存。清空欄位等於恢復預設值。

### 5. 頁尾

只是快捷鍵提示：`Esc` 老闆鍵、`↑↓` 切換郵件、`Space` 顯示媒體。

## 設定怎麼傳到頁面

```
popup.js ──chrome.storage.local.set(patch)──► storage ──onChanged──► content.js
        └─chrome.tabs.sendMessage(SETTINGS_UPDATED)─────────────► content.js
                                                                    │ applySettings()
                                                                    ├─ syncBootCache()   → localStorage（給下次重新整理時的 boot.js 用）
                                                                    ├─ applyThemeClass() → <html class="to-theme-gmail">
                                                                    ├─ ui.updateSettings() → renderAll()
                                                                    └─ applyTabDisguise()
```

- 每次變更仍會寫入本機 storage 並通知分頁；相同設定的重複更新會被略過。
- 更新時會先將舊同步設定遷移到本機，成功保存後清除舊同步鍵。網站共用的啟動快取僅保留布林設定與主題，不保留自訂標題。請勿使用真實個人資料，因為顯示於 Threads DOM 的文字仍可被原站讀取。
- 擴充套件第一次安裝時，`background.js` 會把預設值寫進 storage。
- `DEFAULT_SETTINGS` 目前有三份（`background.js`、`content.js`、`popup.js`），新增設定時三份都要改。詳見 README 的「協作規則」。

## 已知問題與待改善

這些是從截圖和程式碼看出來的，還沒修：

1. **文字欄位共用同一個儲存計時器**（bug）。在一個欄位輸入後，250ms 內又改了另一個欄位，前一個欄位的修改就不會被儲存。應該讓每個欄位各自有一個計時器。
2. **選了 Gmail 主題，文字還是寫 Outlook**：標題「Threads Outlook Mode」、「將分頁改為 Outlook 圖示與標題」。
3. **[外部郵件] 前綴在 Gmail 主題沒有作用**，但選項看起來還是勾選、可以操作。應該在 Gmail 主題下停用或隱藏，並說明原因。
4. **分頁標題欄位容易誤會**：截圖裡欄位顯示「郵件 - Outlook」，但 Gmail 主題實際會用 Gmail 標題。這條規則只寫在 placeholder 裡，欄位有值時根本看不到。
5. **內容高度超過 Chrome 彈出視窗的上限（600px）**，所以會出現捲軸，截圖最底下的頁尾也被切掉了。
