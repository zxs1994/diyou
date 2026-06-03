const path = require('path');
const { app, BrowserWindow, ipcMain } = require('electron');
const { chromium } = require('playwright');

let mainWindow = null;
let pwBrowser = null;
let pwContext = null;
let pwPage = null;
const watchedPages = new WeakSet();

const LOGIN_URL = 'https://gab.122.gov.cn/m/login?t=2';

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 980,
    height: 720,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

function activateMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return;
  }

  if (mainWindow.isMinimized()) {
    mainWindow.restore();
  }

  app.focus({ steal: true });
  mainWindow.setAlwaysOnTop(true, 'screen-saver');
  mainWindow.show();
  mainWindow.focus();
  setTimeout(() => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setAlwaysOnTop(false);
    }
  }, 200);
}

async function minimizePlaywrightWindow(page) {
  try {
    if (!pwBrowser || !pwBrowser.isConnected()) {
      return false;
    }

    const browserSession = await pwBrowser.newBrowserCDPSession();
    const { targetInfos } = await browserSession.send('Target.getTargets');

    const currentUrl = page.url();
    const pageTarget = targetInfos.find(
      (t) => t.type === 'page' && (t.url === currentUrl || t.url === 'about:blank')
    );

    const { windowId } = await browserSession.send('Browser.getWindowForTarget', {
      targetId: pageTarget ? pageTarget.targetId : undefined
    });

    await browserSession.send('Browser.setWindowBounds', {
      windowId,
      bounds: {
        windowState: 'minimized'
      }
    });

    await browserSession.detach();
    return true;
  } catch (_err) {
    return false;
  }
}

function setupLoginSuccessAutoFocus(page) {
  if (watchedPages.has(page)) {
    return;
  }

  watchedPages.add(page);
  let previousUrl = page.url();

  page.on('framenavigated', (frame) => {
    if (frame !== page.mainFrame()) {
      return;
    }

    const currentUrl = page.url();
    const leftLoginPage = previousUrl.includes('/m/login') && !currentUrl.includes('/m/login');
    previousUrl = currentUrl;

    if (leftLoginPage) {
      void minimizePlaywrightWindow(page);
      activateMainWindow();
    }
  });
}

async function ensurePlaywrightLoginWindow() {
  if (!pwBrowser || !pwBrowser.isConnected()) {
    pwBrowser = await chromium.launch({ headless: false });
    pwContext = await pwBrowser.newContext();
    pwPage = await pwContext.newPage();
  }

  if (!pwPage || pwPage.isClosed()) {
    pwPage = await pwContext.newPage();
  }

  setupLoginSuccessAutoFocus(pwPage);

  const currentUrl = pwPage.url();
  if (!currentUrl || currentUrl === 'about:blank') {
    await pwPage.goto(LOGIN_URL, { waitUntil: 'domcontentloaded' });
  }

  return pwPage;
}

function isOnLoginPage(page) {
  return page.url().includes('/m/login');
}

async function waitForLoginSuccess(page, timeoutMs = 180000) {
  await page.waitForURL(
    (url) => {
      const href = url.toString();
      return !href.includes('/m/login');
    },
    { timeout: timeoutMs }
  );
}

async function requestWithSession(page, requestUrl, requestData) {
  const cookies = await page.context().cookies(requestUrl);
  const cookieHeader = cookies.map((c) => `${c.name}=${c.value}`).join('; ');

  const response = await page.request.post(requestUrl, requestData ? { data: requestData } : undefined);

  let bodyText = '';
  let bodyJson = null;

  try {
    bodyJson = await response.json();
  } catch (_err) {
    bodyText = await response.text();
  }

  return {
    ok: response.ok(),
    status: response.status(),
    statusText: response.statusText(),
    requestUrl,
    requestData: requestData || null,
    // cookieHeader,
    // cookies,
    body: bodyJson || bodyText
  };
}

async function closePlaywrightLoginWindow() {
  if (pwBrowser && pwBrowser.isConnected()) {
    await pwBrowser.close();
  }

  pwBrowser = null;
  pwContext = null;
  pwPage = null;
}

ipcMain.handle('run-login-and-request', async (_, payload) => {
  const requestData = {
    page: Number(payload?.page || 1),
    size: Number(payload?.size || 5),
    hpzl: String(payload?.hpzl || '52')
  };

  try {
    const page = await ensurePlaywrightLoginWindow();

    if (isOnLoginPage(page)) {
      await waitForLoginSuccess(page, 180000);
    }

    const selectedRequest = {
      requestUrl: 'https://gab.122.gov.cn/user/m/userinfo/vehs',
      requestData
    };

    const result = await requestWithSession(
      page,
      selectedRequest.requestUrl,
      selectedRequest.requestData
    );

    return {
      ok: result.ok,
      result
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const isTimeout = /Timeout|超时/i.test(message);

    return {
      ok: false,
      message: isTimeout
        ? '等待扫码登录超时（3分钟），请重新点击按钮再试。'
        : message
    };
  }
});

app.whenReady().then(() => {
  createWindow();

  ensurePlaywrightLoginWindow().catch(() => {
    // Ignore initial navigation failure and let user retry by clicking the button.
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }

    ensurePlaywrightLoginWindow().catch(() => {
      // Ignore navigation failure here.
    });
  });
});

app.on('before-quit', async () => {
  await closePlaywrightLoginWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
