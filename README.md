# Electron + Playwright 人工登录后请求接口

这个项目实现了以下流程：

1. 点击按钮后，Playwright 启动有头浏览器并打开登录页。
2. 你手动完成登录。
3. 回到 Electron 弹窗点击“已登录，继续请求”。
4. 程序复用当前登录会话，调用接口：
   - `POST https://gab.122.gov.cn/user/m/userinfo/vehs`

## 运行

```bash
yarn install
yarn start
```

## 说明

- 请求参数可在界面输入：`page`、`size`、`hpzl`。
- 请求结果会展示在界面下方的结果面板。
- 如果你要扩展更多接口，可以在 `main.js` 中复用同一个 `page.request` 调用模式。
