const pageInput = document.getElementById('page');
const sizeInput = document.getElementById('size');
const hpzlInput = document.getElementById('hpzl');
const runBtn = document.getElementById('runBtn');
const resultBox = document.getElementById('result');

function printResult(value) {
  resultBox.textContent = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
}

runBtn.addEventListener('click', async () => {
  runBtn.disabled = true;
  printResult('请在已自动弹出的登录窗口完成扫码登录，登录后将继续请求接口...');

  try {
    const payload = {
      page: Number(pageInput.value || 1),
      size: Number(sizeInput.value || 5),
      hpzl: String(hpzlInput.value || '52')
    };

    const res = await window.electronAPI.runLoginAndRequest(payload);
    printResult(res);
  } catch (error) {
    printResult({
      ok: false,
      message: error instanceof Error ? error.message : String(error)
    });
  } finally {
    runBtn.disabled = false;
  }
});
