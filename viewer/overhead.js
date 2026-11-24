// The floor image and rover sprite were rendered from the same GLB as the 3D view.
// World-to-image calibration comes from that orthographic Blender camera.
export async function startOverhead(host) {
  const loadImage = async (url) => {
    const image = new Image();
    image.src = url;
    await image.decode();
    return image;
  };
  const [floor, sprite, calibration] = await Promise.all([
    loadImage("../assets/images/roomcast-overhead.webp"),
    loadImage("../assets/images/peter-overhead.webp"),
    fetch("../assets/drive/overhead.json").then(response => {
      if (!response.ok) throw Error("Room calibration is unavailable.");
      return response.json();
    })
  ]);

  const mount = host.querySelector("#drive-canvas");
  const canvas = document.createElement("canvas");
  canvas.tabIndex = 0;
  canvas.setAttribute("aria-label", "Overhead view of Peter in the reconstructed room. Use W, A, S, D or the arrow keys to drive.");
  mount.replaceChildren(canvas);
  const context = canvas.getContext("2d");
  if (!context) throw Error("Canvas is unavailable.");
  const camera = host.querySelector("#drive-camera");
  camera.replaceChildren(new Option("Whole room · overhead", "whole"), new Option("Follow rover · overhead", "follow"));
  document.querySelector("#sim-help").textContent = "Overhead view. Hold a direction button or select the scene and use W, A, S, D. Release to brake.";
  document.querySelector("#plan-link").hidden = true;

  const loading = host.querySelector("#drive-loading");
  const status = host.querySelector("#drive-status");
  const directions = new Map([["KeyW","forward"],["ArrowUp","forward"],["KeyS","reverse"],["ArrowDown","reverse"],["KeyA","left"],["ArrowLeft","left"],["KeyD","right"],["ArrowRight","right"]]);
  const controls = Array.from(host.querySelectorAll("[data-drive]"));
  const inputs = new Map();
  const trail = [];
  const worker = new Worker(new URL("./drive-worker.bundle.js", import.meta.url), { type: "module" });
  const speed = host.querySelector("#drive-speed");
  let state;
  let ready = false;
  let visible = !document.hidden;
  let width = 0;
  let height = 0;
  let lastTrailTime = -1;

  function toImage(pos) {
    return [
      calibration.origin[0] + calibration.xAxis[0]*pos[0] + calibration.yAxis[0]*pos[1],
      calibration.origin[1] + calibration.xAxis[1]*pos[0] + calibration.yAxis[1]*pos[1]
    ];
  }

  function draw() {
    if (!width || !height) return;
    context.fillStyle = "#e5eaec";
    context.fillRect(0,0,width,height);
    const position = state && toImage(state.bodies[0].position);
    const follow = camera.value === "follow" && position;
    const pixelsPerMeter = calibration.width / calibration.orthoWidth;
    const fit = Math.min(width / calibration.width, height / calibration.height);
    const scale = follow ? Math.min(width,height) / (3.1 * pixelsPerMeter) : fit;
    const center = follow ? position : [calibration.width/2, calibration.height/2];

    context.save();
    context.translate(width/2,height/2);
    context.scale(scale,scale);
    context.translate(-center[0],-center[1]);
    context.drawImage(floor,0,0,calibration.width,calibration.height);
    if (position) {
      if (trail.length > 1) {
        context.beginPath();
        context.moveTo(...trail[0]);
        for (const point of trail.slice(1)) context.lineTo(...point);
        context.strokeStyle = "#126790";
        context.lineWidth = 1.6/scale;
        context.stroke();
      }
      context.translate(...position);
      const radius = calibration.spriteSize * pixelsPerMeter / 2;
      context.beginPath();
      context.arc(0,0,radius*.88,0,Math.PI*2);
      context.strokeStyle = "rgba(21,94,133,.78)";
      context.lineWidth = 1.5/scale;
      context.stroke();
      context.rotate(calibration.spriteYaw - state.yaw * Math.PI/180);
      context.drawImage(sprite,-radius,-radius,2*radius,2*radius);
    }
    context.restore();
  }

  function resize() {
    const box = mount.getBoundingClientRect();
    width = box.width;
    height = box.height;
    const density = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * density);
    canvas.height = Math.round(height * density);
    context.setTransform(density,0,0,density,0,0);
    draw();
  }
  new ResizeObserver(resize).observe(mount);
  resize();
  camera.addEventListener("change", draw);

  function sendInput() {
    if (!ready || !visible) return;
    const held = new Set(inputs.values());
    const forward = Number(held.has("forward")) - Number(held.has("reverse"));
    const turn = Number(held.has("left")) - Number(held.has("right"));
    const left = forward-turn, right = forward+turn;
    const denominator = Math.max(1,Math.abs(left),Math.abs(right));
    const amplitude = Number(speed.value);
    worker.postMessage({type:"drive", left:amplitude*left/denominator, right:amplitude*right/denominator});
    for (const button of controls) button.classList.toggle("held", held.has(button.dataset.drive));
  }
  function stop() {
    inputs.clear();
    controls.forEach(button => button.classList.remove("held"));
    if (ready) worker.postMessage({type:"stop"});
  }
  function release(key) {
    inputs.delete(key);
    if (inputs.size) sendInput(); else stop();
  }
  canvas.addEventListener("keydown", event => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.code === "Space" || event.code === "Escape") { event.preventDefault(); stop(); return; }
    const direction = directions.get(event.code);
    if (direction) { event.preventDefault(); inputs.set(event.code,direction); sendInput(); }
  });
  window.addEventListener("keyup", event => { if (inputs.has(event.code)) release(event.code); });
  canvas.addEventListener("blur", stop);
  window.addEventListener("blur", stop);
  for (const button of controls) {
    button.addEventListener("pointerdown", event => {
      if (!ready) return;
      event.preventDefault();
      canvas.focus({preventScroll:true});
      button.setPointerCapture(event.pointerId);
      inputs.set(event.pointerId,button.dataset.drive);
      sendInput();
    });
    for (const type of ["pointerup","pointercancel","lostpointercapture"]) {
      button.addEventListener(type, event => release(event.pointerId));
    }
    button.addEventListener("keydown", event => {
      if (event.code === "Space" || event.code === "Enter") {
        event.preventDefault();
        inputs.set(event.code,button.dataset.drive);
        sendInput();
      }
    });
    button.addEventListener("blur", stop);
  }
  host.querySelector("#drive-stop").addEventListener("click", stop);
  host.querySelector("#drive-reset").addEventListener("click", () => {
    stop(); trail.length = 0; lastTrailTime = -1;
    worker.postMessage({type:"reset"});
  });
  host.querySelector("#drive-save").addEventListener("click", () => {
    stop(); worker.postMessage({type:"export"});
  });
  function setActive(value) {
    visible = value && !document.hidden;
    stop();
    if (ready) worker.postMessage({type:"active",value:visible});
  }
  document.addEventListener("visibilitychange", () => setActive(!document.hidden));
  const heartbeat = window.setInterval(() => { if (inputs.size) sendInput(); }, 65);

  function fail() {
    stop(); ready = false;
    window.clearInterval(heartbeat); worker.terminate();
    controls.forEach(button => button.disabled = true);
    host.querySelector("#drive-reset").disabled = true;
    host.querySelector("#drive-save").disabled = true;
    loading.hidden = false;
    loading.textContent = "The physics engine could not load. Reload to try again.";
    status.textContent = "Reconstructed room shown from above.";
  }
  worker.onerror = fail;
  worker.onmessage = ({data}) => {
    if (data.type === "error") { fail(); return; }
    if (data.type === "ready") {
      ready = true;
      loading.hidden = true;
      controls.forEach(button => button.disabled = false);
      host.querySelector("#drive-reset").disabled = false;
      host.querySelector("#drive-save").disabled = false;
      setActive(visible);
    }
    if (data.type === "export") {
      const url = URL.createObjectURL(new Blob([JSON.stringify(data.value,null,2)], {type:"application/json"}));
      const link = document.createElement("a");
      link.href=url; link.download="roomcast-drive-"+data.value.episode+".json"; link.click();
      setTimeout(() => URL.revokeObjectURL(url),1000);
      return;
    }
    if (!data.state) return;
    state = data.state;
    if (lastTrailTime === -1 || state.time - lastTrailTime > .16) {
      const next = toImage(state.bodies[0].position);
      const last = trail.at(-1);
      if (!last || Math.hypot(last[0]-next[0],last[1]-next[1]) > 1) trail.push(next);
      if (trail.length > 640) trail.shift();
      lastTrailTime = state.time;
    }
    host.querySelector("#drive-heading").textContent = Math.round(state.yaw)+"°";
    host.querySelector("#drive-time").textContent = state.time.toFixed(1)+" s";
    status.textContent = state.contacts.length ? "Contact · "+state.contacts.map(c => c.replaceAll("_"," ")).join(", ") : "Overhead view · Hold a direction to drive";
    status.classList.toggle("contact",!!state.contacts.length);
    draw();
  };
  worker.postMessage({type:"init"});
  return { setActive };
}
