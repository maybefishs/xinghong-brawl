// mobile.js — 瀏覽器開啟方式與主畫面安裝
window.Q = window.Q || {};
(function (Q) {
  const dialog = document.getElementById('mobileInstall');
  const find = (id) => document.getElementById(id);
  const line = /\bLine\//i.test(navigator.userAgent);
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(navigator.userAgent);
  const installBrowser = ios ? 'Safari' : 'Chrome';
  const appMode = matchMedia('(display-mode: standalone), (display-mode: fullscreen)');
  const alreadyOpen = () => navigator.standalone === true || (appMode.matches && !document.fullscreenElement);
  const status = find('installStatus');
  const instructions = dialog.querySelector('.installContent');
  let installPrompt = null;
  let joining = null;

  function showStatus(message) {
    status.textContent = message;
    status.scrollIntoView({ block: 'nearest' });
  }

  function externalUrl(hash = location.hash) {
    const url = new URL(location.href);
    url.searchParams.set('openExternalBrowser', '1');
    url.hash = hash;
    return url.href;
  }

  function render() {
    const installed = alreadyOpen();
    find('installApp').hidden = installed;
    find('lineOpenHint').hidden = !line || installed;
    find('bootOpen').hidden = installed || !(line || ios);
    find('lineSteps').hidden = !line || installed;
    find('lineSteps').textContent = ios
      ? '先切到 Safari。若仍在 LINE，請複製網址並貼到 Safari。'
      : '先切到 Chrome。若外開後還在 LINE，請複製網址，再貼到 Chrome。';
    find('openExternal').hidden = !line;
    find('copyExternal').hidden = !line;
    find('safariSteps').hidden = installed || !ios;
    find('chromeSteps').hidden = installed || !android;
    find('otherSteps').hidden = line || installed || ios || android;
    find('nativeInstall').hidden = line || installed || !installPrompt;
    find('fullScreen').hidden = line || installed || !document.fullscreenEnabled || !!document.fullscreenElement;
    find('installDone').textContent = joining ? '留在 LINE 加入房間' : line ? '留在 LINE 繼續' : '關閉';
  }

  function open() {
    const url = externalUrl();
    find('openExternal').href = url;
    find('copyExternalValue').value = url;
    find('manualCopy').hidden = true;
    status.textContent = '';
    render();
    if (!dialog.open) dialog.showModal();
    instructions.scrollTop = 0;
  }

  addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    installPrompt = event;
    render();
  });
  addEventListener('appinstalled', () => {
    installPrompt = null;
    render();
    if (dialog.open) showStatus('已安裝。下次可從裝置的主畫面開啟遊戲。');
  });
  appMode.addEventListener('change', render);
  document.addEventListener('fullscreenchange', render);
  find('installApp').addEventListener('click', open);
  find('bootOpen').addEventListener('click', open);
  find('nativeInstall').addEventListener('click', async () => {
    const prompt = installPrompt;
    if (!prompt) return;
    installPrompt = null;
    render();
    try {
      const response = await prompt.prompt();
      if (response.outcome === 'accepted') showStatus('安裝完成後，可從裝置的主畫面開啟遊戲。');
    } catch {
      showStatus('請依安裝指引從瀏覽器選單安裝。');
    }
  });
  find('fullScreen').addEventListener('click', async () => {
    try {
      await document.documentElement.requestFullscreen();
      dialog.close();
    } catch {
      showStatus('此瀏覽器無法切換全螢幕，可安裝後從主畫面開啟。');
    }
  });
  find('copyExternal').addEventListener('click', async () => {
    const field = find('copyExternalValue');
    try {
      await navigator.clipboard.writeText(field.value);
      showStatus(`已複製網址，請貼到 ${installBrowser} 開啟。`);
    } catch {
      status.textContent = '';
      find('copyExternalHelp').textContent = `長按網址複製，再貼到 ${installBrowser}`;
      find('manualCopy').hidden = false;
      field.focus({ preventScroll: true });
      field.select();
      instructions.scrollTop = instructions.scrollHeight;
    }
  });
  dialog.addEventListener('close', () => {
    const join = joining;
    joining = null;
    if (join) join();
  });

  Q.mobile = {
    roomUrl: (code) => externalUrl(String(code)),
    offerLineJoin(join) {
      if (!line || alreadyOpen()) return false;
      joining = join;
      open();
      return true;
    },
  };
  render();
})(window.Q);
