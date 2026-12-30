// The download bar (Trunk calls this as it fetches and starts the game).
export default function () {
  const bar = document.querySelector("#bar div"), stage = document.getElementById("stage");
  return {
    onStart() {},
    onProgress({ current, total }) {
      const mb = (n) => (n / 1048576).toFixed(0);
      // (a compressed download only says its compressed size)
      if (total && current <= total) {
        bar.style.width = `${(100 * current) / total}%`;
        stage.textContent = `Downloading… ${mb(current)} of ${mb(total)} MB`;
      } else {
        bar.style.width = "100%";
        stage.textContent = `Downloading… ${mb(current)} MB`;
      }
    },
    onComplete() { stage.textContent = "Starting…"; },
    // (it goes once the game's own loading screen can be drawn: pipelines.js)
    onSuccess() {},
    onFailure(error) { window.trouble("The game couldn't start", String(error?.message ?? error)); },
  };
}
