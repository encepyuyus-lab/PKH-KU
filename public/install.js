if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(console.warn);
}
const installButton = document.getElementById("installPkh");
const installHelp = document.getElementById("installHelp");
if (installButton && installHelp) {
  const installed = () => {
    installButton.hidden = true;
    installHelp.hidden = true;
  };
  if (matchMedia("(display-mode: standalone)").matches || navigator.standalone) installed();
  window.addEventListener("appinstalled", installed);
  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    installButton.hidden = false;
    installButton.onclick = async () => {
      installButton.hidden = true;
      await event.prompt();
      installButton.onclick = null;
    };
  });
}
