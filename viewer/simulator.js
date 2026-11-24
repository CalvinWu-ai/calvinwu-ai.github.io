const host = document.querySelector("#driving");
const loading = document.querySelector("#drive-loading");
let drive;

function supportsWebGL() {
  const probe = document.createElement("canvas").getContext("webgl2");
  if (!probe) return false;
  probe.getExtension("WEBGL_lose_context")?.loseContext();
  return true;
}

async function start() {
  if (new URLSearchParams(location.search).get("view") !== "plan" && supportsWebGL()) {
    try {
      const { RoomDrive } = await import("./drive.bundle.js");
      drive = new RoomDrive(host);
      drive.setActive(true);
      await drive.load();
      return;
    } catch {
      // Browsers without WebGL use the same MuJoCo worker and a rendered floor plan.
    }
  }
  const { startOverhead } = await import("./overhead.js");
  drive = await startOverhead(host);
}
try {
  await start();
} catch {
  loading.textContent = "The scene could not load. Reload to try again.";
  host.querySelector("#drive-status").textContent = "The matched room views are available on the Roomcast project page.";
}
window.addEventListener("pagehide", () => drive?.setActive(false));
window.addEventListener("pageshow", event => {
  if (event.persisted) drive?.setActive(true);
});
