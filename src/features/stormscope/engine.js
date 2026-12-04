/* StormScope 3D v2 (Fix list #43): real NEXRAD Level II (KTLX, El Reno 31 May 2013) at 300 m, with storm-relative
   velocity and azimuthal shear, plus the NOAA MRMS 3D mosaic. Two fields can be blended in one ray-march. Needs THREE r147. */
/* eslint-disable */
// Ported from docs/prototypes/fix43/site43/stormscope2.js (three r184 via createScope(THREE, el, opts)).
let THREE;

const TF = {
  reflectivity: [
    [-10, "#3a4048", 0],
    [15, "#5a6876", 0],
    [20, "#507484", 0.006],
    [30, "#22ac4c", 0.03],
    [40, "#ddc02c", 0.12],
    [50, "#cf4216", 0.5],
    [58, "#b0257a", 0.85],
    [65, "#f2e4ff", 0.95],
    [75, "#ffffff", 1],
  ],
  refl_faint: [
    [-10, "#3a4048", 0],
    [20, "#4f5a6c", 0],
    [30, "#5f6a80", 0.008],
    [40, "#8a8fa6", 0.025],
    [50, "#b9bdd0", 0.05],
    [65, "#e8eaf4", 0.08],
    [75, "#ffffff", 0.1],
  ],
  cross_correlation_ratio: [
    [0.2, "#4a6bff", 0.95],
    [0.6, "#3fa0ff", 0.9],
    [0.8, "#62e0ff", 0.6],
    [0.86, "#9fffe0", 0.02],
    [0.9, "#ffffff", 0],
    [1.05, "#ffffff", 0],
  ],
  srv: [
    [-45, "#c4fff6", 0.95],
    [-25, "#16ff8e", 0.85],
    [-12, "#00b84a", 0.45],
    [-8, "#0a5c2c", 0],
    [18, "#5c0a0a", 0],
    [26, "#d42020", 0.22],
    [34, "#ff4040", 0.75],
    [45, "#ffd0e0", 0.95],
  ],
  // Ground-relative velocity (AR builds and the AR example storms), same colors as SRV.
  velocity: [
    [-50, "#c4fff6", 0.95],
    [-32, "#16ff8e", 0.8],
    [-22, "#00b84a", 0.35],
    [-15, "#0a5c2c", 0],
    [15, "#5c0a0a", 0],
    [22, "#d42020", 0.3],
    [32, "#ff4040", 0.78],
    [50, "#ffd0e0", 0.95],
  ],
  azshear: [
    [-0.03, "#000000", 0],
    [0.0025, "#3b1a5a", 0],
    [0.004, "#8b2fc9", 0.18],
    [0.006, "#e040a0", 0.5],
    [0.008, "#ff7a50", 0.8],
    [0.0105, "#ffe08a", 0.95],
    [0.03, "#ffffff", 1],
  ],
};
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
function tfData(stops, lo, hi) {
  const d = new Uint8Array(256 * 4);
  for (let i = 0; i < 256; i++) {
    const v = lo + ((i - 1) / 254) * (hi - lo);
    let k = 0;
    while (k < stops.length - 2 && v > stops[k + 1][0]) k++;
    const [a, b] = [stops[k], stops[k + 1]],
      t = Math.max(0, Math.min(1, (v - a[0]) / (b[0] - a[0])));
    const ca = hex(a[1]),
      cb = hex(b[1]);
    for (let c = 0; c < 3; c++) d[i * 4 + c] = ca[c] + (cb[c] - ca[c]) * t;
    d[i * 4 + 3] = i === 0 ? 0 : 255 * (a[2] + (b[2] - a[2]) * t);
  }
  return d;
}
const VS = `out vec3 vOrigin; out vec3 vDir; uniform vec3 camLocal; uniform vec3 size;
    void main(){ vOrigin = camLocal; vDir = position * size - camLocal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const FS = `precision highp float; precision highp sampler3D;
    in vec3 vOrigin; in vec3 vDir; out vec4 outColor;
    uniform sampler3D vol; uniform sampler2D tf; uniform sampler3D vol2; uniform sampler2D tf2; uniform float use2;
    uniform vec3 size; uniform float nearT; uniform float steps; uniform float thresh; uniform float opac; uniform vec3 clipHi; uniform vec3 clipLo; uniform float shade; uniform vec3 texel;
    vec2 hitBox(vec3 o, vec3 d){ vec3 bmin=-size*0.5, bmax=size*0.5; vec3 inv=1.0/d; vec3 t0=(bmin-o)*inv, t1=(bmax-o)*inv; vec3 a=min(t0,t1), b=max(t0,t1); return vec2(max(max(a.x,a.y),a.z), min(min(b.x,b.y),b.z)); }
    vec3 toTex(vec3 p){ return vec3(p.x/size.x+0.5, -p.z/size.z+0.5, p.y/size.y+0.5); }
    float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
    void main(){
      vec3 d = normalize(vDir); vec2 b = hitBox(vOrigin, d); if (b.x > b.y) discard; b.x = max(b.x, nearT); if (b.x > b.y) discard;
      float dt = length(size) / steps; float t = b.x + dt * hash(gl_FragCoord.xy); vec4 acc = vec4(0.0);
      vec3 L = normalize(vec3(-0.5, 0.8, 0.35));
      for (int i = 0; i < 2048; i++) {
        if (t > b.y || acc.a > 0.985) break;
        vec3 uvw = toTex(vOrigin + d * t);
        if (all(lessThanEqual(uvw, clipHi)) && all(greaterThanEqual(uvw, clipLo))) {
          float v = texture(vol, uvw).r; vec4 c = vec4(0.0);
          if (v > thresh) {
            c = texture(tf, vec2(v, 0.5));
            if (shade > 0.5 && c.a > 0.001) {
              vec3 g = vec3(texture(vol, uvw + vec3(texel.x,0,0)).r - v, texture(vol, uvw + vec3(0,0,texel.z)).r - v, -(texture(vol, uvw + vec3(0,texel.y,0)).r - v));
              float lam = length(g) > 1e-4 ? 0.55 + 0.6 * max(dot(normalize(-g), L), 0.0) : 1.0; c.rgb *= lam; }
          }
          if (use2 > 0.5) { vec4 c2 = texture(tf2, vec2(texture(vol2, uvw).r, 0.5)); c2.rgb *= 1.6; float w = c2.a; c = vec4(mix(c.rgb, c2.rgb, w / max(w + c.a, 1e-4)), max(c.a, c2.a)); }
          if (c.a > 0.001) { float a = 1.0 - pow(1.0 - c.a, dt * opac * 60.0); acc.rgb += (1.0 - acc.a) * a * c.rgb; acc.a += (1.0 - acc.a) * a; }
        }
        t += dt;
      }
      if (acc.a < 0.01) discard; outColor = vec4(acc.rgb, acc.a);
    }`;

export async function createScope(three, el, opts) {
  THREE = three;
  // AR passes a volume made in the browser: its manifest (`man`) and fields (`data`, by file name).
  const base = opts.base || "vol/",
    man =
      opts.man ||
      (await (await fetch(base + (opts.manifest || "manifest.json"))).json());
  const [NZ, NY, NX] = man.shape,
    cols = man.atlas?.cols || 8;
  const W = el.clientWidth,
    H = el.clientHeight,
    mobile = Math.min(screen.width, screen.height) < 700;
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: !!opts.transparent,
    preserveDrawingBuffer: !!opts.capture,
  });
  renderer.setPixelRatio(
    opts.pixelRatio ||
      Math.min(window.devicePixelRatio || 1, mobile ? 1.25 : 2),
  );
  renderer.setSize(W, H);
  renderer.setClearColor(0x07080d, opts.transparent ? 0 : 1);
  el.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  if (!opts.transparent) scene.fog = new THREE.Fog(0x07080d, 3.2, 7);
  const camera = new THREE.PerspectiveCamera(opts.fov || 38, W / H, 0.005, 60);
  const footprint = man.km ? [1, man.km[1] / man.km[0]] : [1, 1];
  const zkm = man.km ? man.km[2] / man.km[0] : (NZ * man.dz) / (NX * man.dx);
  const st = {
    // Which scan of a loop (requests and history events can hold up to 24).
    frame: 0,
    field: "reflectivity",
    overlay: "",
    thresh: 26,
    opac: 1.2,
    ve: man.km ? 14 : 2.5,
    cutTop: 1,
    cutNS: 0,
    steps: mobile ? 260 : 900,
    shade: 1,
    theta: -0.55,
    phi: 1.08,
    r: 1.7,
    target: new THREE.Vector3(0.04, 0.1, -0.06),
    ...(opts.state || {}),
  };
  st.mark = st.mark ?? true;
  if (!(st.target instanceof THREE.Vector3))
    st.target = new THREE.Vector3(st.target.x, st.target.y, st.target.z);
  const group = new THREE.Group();
  scene.add(group);
  // A volume built without a map (live builds) borrows one from the viewer when it can.
  const groundSrc =
    (man.ground === "plain" && opts.groundUrl && opts.groundUrl(man)) ||
    base + (opts.ground || "ground.webp");
  // Over a camera (AR) there is no ground to draw, so none is fetched.
  const gtex = opts.transparent
    ? null
    : new THREE.TextureLoader().load(groundSrc, () => draw());
  if (gtex) {
    gtex.colorSpace = THREE.SRGBColorSpace;
    gtex.anisotropy = 8;
  }
  if (gtex && opts.groundCrop) {
    const c = opts.groundCrop;
    gtex.repeat.set(c, c);
    gtex.offset.set((1 - c) / 2, (1 - c) / 2);
  }
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(footprint[0], footprint[1]),
    new THREE.MeshBasicMaterial({
      map: gtex,
      transparent: !!opts.transparent,
      opacity: opts.transparent ? 0 : 1,
    }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.004;
  group.add(ground);
  const ll2xz = (lat, lon) => {
    const [olat, olon] = man.origin;
    return [
      ((lon - olon) * 111.32 * Math.cos((olat * Math.PI) / 180)) /
        ((NX * man.dx) / 1000),
      (-(lat - olat) * 110.95) / ((NY * man.dx) / 1000),
    ];
  };
  // Open aimed at the tornado, a little closer.
  if (man.couplet && !(opts.state && opts.state.target)) {
    const [x, z] = ll2xz(man.couplet.lat, man.couplet.lon);
    st.target.set(x, 0.06, z);
    st.r = Math.min(st.r, 1.3);
  }
  if (opts.track) {
    const [ax, az] = ll2xz(...opts.track[0]),
      [bx, bz] = ll2xz(...opts.track[1]);
    const tr = new THREE.Mesh(
      new THREE.PlaneGeometry(
        Math.hypot(bx - ax, bz - az),
        opts.track[2] / (NX * man.dx),
      ),
      new THREE.MeshBasicMaterial({
        color: 0xff5a7a,
        transparent: true,
        opacity: 0.6,
        depthWrite: false,
      }),
    );
    tr.rotation.x = -Math.PI / 2;
    tr.rotation.z = -Math.atan2(bz - az, bx - ax);
    tr.position.set((ax + bx) / 2, 0.002, (az + bz) / 2);
    group.add(tr);
  }
  const boxH = () => zkm * st.ve;
  // The tornado: a glowing line up the vortex column the builder tracked, and a ring under it.
  let mark = null;
  function placeMark() {
    if (mark) {
      group.remove(mark);
      mark.traverse((o) => {
        o.geometry?.dispose();
        o.material?.dispose();
      });
      mark = null;
    }
    const c = man.couplet;
    if (!c || !st.mark) return;
    const h = boxH(),
      topKm = (NZ * man.dz) / 1000;
    const col =
      c.column && c.column.length > 1
        ? c.column
        : [
            [c.lat, c.lon, 0.2],
            [c.lat, c.lon, Math.max(c.top_km || 2, 1)],
          ];
    const pts = [[col[0][0], col[0][1], 0], ...col].map(([la, lo, km]) => {
      const [x, z] = ll2xz(la, lo);
      return new THREE.Vector3(x, (Math.min(km, topKm) / topKm) * h, z);
    });
    const curve = new THREE.CatmullRomCurve3(pts);
    mark = new THREE.Group();
    const line = (r, color, opacity) =>
      new THREE.Mesh(
        new THREE.TubeGeometry(curve, 96, r, 10, false),
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity,
          depthTest: false,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
        }),
      );
    // AR draws it thinner: at true size the orbit view's tube is a kilometre wide.
    const ms = opts.markScale || 1;
    mark.add(
      line(0.018 * ms, 0xff3d8b, 0.28),
      line(0.0065 * ms, 0xffe1f0, 0.95),
    );
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.03 * ms, 0.04 * ms, 48),
      new THREE.MeshBasicMaterial({
        color: 0xff7ab0,
        transparent: true,
        opacity: 0.9,
        depthTest: false,
        side: THREE.DoubleSide,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(pts[0].x, 0.003, pts[0].z);
    mark.add(ring);
    mark.traverse((o) => (o.renderOrder = 5));
    group.add(mark);
  }
  const frameMat = new THREE.LineBasicMaterial({
    color: 0xd9b76f,
    transparent: true,
    opacity: opts.transparent ? 0 : 0.28,
  });
  let frameBox = null;
  const cache = {},
    tfc = {};
  async function bytes(file) {
    if (opts.data && opts.data[file]) return opts.data[file];
    if (cache["b" + file]) return cache["b" + file];
    const bm = await createImageBitmap(
      await (await fetch(base + file)).blob(),
      { colorSpaceConversion: "none", premultiplyAlpha: "none" },
    );
    const c = document.createElement("canvas");
    c.width = bm.width;
    c.height = bm.height;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(bm, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data,
      out = new Uint8Array(NX * NY * NZ);
    for (let z = 0; z < NZ; z++) {
      const ox = (z % cols) * NX,
        oy = Math.floor(z / cols) * NY;
      for (let y = 0; y < NY; y++) {
        const row = ((oy + y) * c.width + ox) * 4,
          o = (z * NY + y) * NX;
        for (let x = 0; x < NX; x++) out[o + x] = d[row + x * 4];
      }
    }
    return (cache["b" + file] = out);
  }
  const frameOf = () => man.frames[st.frame] ?? man.frames[0];
  async function tex(field) {
    const key = `${field}@${st.frame}`;
    if (cache[key]) return cache[key];
    const f = frameOf().fields[field];
    if (!f) return null;
    const t = new THREE.Data3DTexture(await bytes(f.file), NX, NY, NZ);
    t.format = THREE.RedFormat;
    t.type = THREE.UnsignedByteType;
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.unpackAlignment = 1;
    t.needsUpdate = true;
    return (cache[key] = t);
  }
  function tfTex(name, field) {
    const key = name + field;
    if (tfc[key]) return tfc[key];
    const f = man.frames[0].fields[field];
    const t = new THREE.DataTexture(tfData(TF[name], f.lo, f.hi), 256, 1);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return (tfc[key] = t);
  }
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: VS,
    fragmentShader: FS,
    transparent: true,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    uniforms: {
      vol: { value: null },
      tf: { value: null },
      vol2: { value: null },
      tf2: { value: null },
      use2: { value: 0 },
      size: { value: new THREE.Vector3(1, 1, 1) },
      nearT: { value: 0 },
      steps: { value: st.steps },
      thresh: { value: 0 },
      opac: { value: 1 },
      clipHi: { value: new THREE.Vector3(1, 1, 1) },
      clipLo: { value: new THREE.Vector3() },
      shade: { value: 1 },
      camLocal: { value: new THREE.Vector3() },
      texel: { value: new THREE.Vector3(1 / NX, 1 / NY, 1 / NZ) },
    },
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), mat);
  group.add(mesh);
  async function update() {
    const h = boxH(),
      fz = footprint[1];
    mesh.scale.set(1, h, fz);
    mesh.position.y = h / 2;
    mat.uniforms.size.value.set(1, h, fz);
    if (frameBox) group.remove(frameBox);
    frameBox = new THREE.LineSegments(
      new THREE.EdgesGeometry(new THREE.BoxGeometry(1, h, fz)),
      frameMat,
    );
    frameBox.position.y = h / 2;
    group.add(frameBox);
    placeMark();
    const f = frameOf().fields[st.field];
    mat.uniforms.vol.value = await tex(st.field);
    const tfName =
      st.overlay && st.field === "reflectivity" ? "refl_faint" : st.field;
    mat.uniforms.tf.value = tfTex(tfName, st.field);
    mat.uniforms.thresh.value =
      st.field === "reflectivity"
        ? (((st.thresh - f.lo) / (f.hi - f.lo)) * 254) / 255 + 1 / 255
        : 0.5 / 255;
    if (st.overlay) {
      mat.uniforms.vol2.value = await tex(st.overlay);
      mat.uniforms.tf2.value = tfTex(st.overlay, st.overlay);
      mat.uniforms.use2.value = 1;
    } else {
      mat.uniforms.vol2.value = mat.uniforms.vol.value;
      mat.uniforms.tf2.value = mat.uniforms.tf.value;
      mat.uniforms.use2.value = 0;
    }
    mat.uniforms.opac.value = st.opac;
    // AR: nothing drawn this close to the camera (volume units), so rain around you doesn't hide the storms.
    mat.uniforms.nearT.value = st.near || 0;
    mat.uniforms.steps.value = st.steps;
    mat.uniforms.shade.value = st.shade;
    mat.uniforms.clipHi.value.set(1, 1, st.cutTop);
    mat.uniforms.clipLo.value.set(0, st.cutNS, 0);
    draw();
  }
  // AR: the camera stands where the phone is and turns with it (set by `pose`), no orbit.
  let pose = null;
  function draw() {
    if (pose) {
      camera.position.copy(pose.p);
      camera.quaternion.copy(pose.q);
    } else {
      const t = st.target,
        sp = Math.sin(st.phi);
      camera.position.set(
        t.x + st.r * sp * Math.sin(st.theta),
        t.y + st.r * Math.cos(st.phi),
        t.z + st.r * sp * Math.cos(st.theta),
      );
      camera.lookAt(t);
    }
    mesh.updateMatrixWorld();
    mat.uniforms.camLocal.value
      .copy(camera.position)
      .applyMatrix4(new THREE.Matrix4().copy(mesh.matrixWorld).invert())
      .multiply(mesh.scale);
    renderer.render(scene, camera);
  }
  const P = new Map();
  let pin = 0,
    r0 = st.r,
    moving = false;
  const cv = renderer.domElement;
  if (opts.noControls) cv.style.pointerEvents = "none";
  cv.style.touchAction = "none";
  const fast = (on) => {
    if (moving === on) return;
    moving = on;
    mat.uniforms.steps.value = on ? Math.round(st.steps * 0.35) : st.steps;
    if (!on) draw();
  };
  cv.addEventListener("pointerdown", (e) => {
    cv.setPointerCapture(e.pointerId);
    P.set(e.pointerId, [e.clientX, e.clientY]);
    if (P.size === 2) {
      const [a, b] = [...P.values()];
      pin = Math.hypot(a[0] - b[0], a[1] - b[1]);
      r0 = st.r;
    }
  });
  cv.addEventListener("pointermove", (e) => {
    if (!P.has(e.pointerId)) return;
    const p = P.get(e.pointerId),
      dx = e.clientX - p[0],
      dy = e.clientY - p[1];
    P.set(e.pointerId, [e.clientX, e.clientY]);
    fast(true);
    if (P.size === 1) {
      st.theta -= dx * 0.008;
      st.phi = Math.max(0.1, Math.min(1.55, st.phi - dy * 0.006));
    } else if (P.size === 2 && pin) {
      const [a, b] = [...P.values()];
      st.r = Math.max(
        0.3,
        Math.min(5, (r0 * pin) / Math.hypot(a[0] - b[0], a[1] - b[1])),
      );
    }
    draw();
  });
  const up = (e) => {
    P.delete(e.pointerId);
    if (!P.size) fast(false);
  };
  cv.addEventListener("pointerup", up);
  cv.addEventListener("pointercancel", up);
  cv.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      st.r = Math.max(0.3, Math.min(5, st.r * (1 + e.deltaY * 0.0012)));
      fast(true);
      draw();
      clearTimeout(cv._t);
      cv._t = setTimeout(() => fast(false), 200);
    },
    { passive: false },
  );
  const ro = new ResizeObserver(() => {
    const w = el.clientWidth,
      h = el.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    draw();
  });
  ro.observe(el);
  await update();
  return {
    st,
    man,
    set: async (p) => {
      Object.assign(st, p);
      await update();
    },
    draw,
    /** AR: where the camera stands (volume units) and which way it faces; its vertical field of view. */
    pose: (p, q, fov) => {
      pose = pose || { p: new THREE.Vector3(), q: new THREE.Quaternion() };
      pose.p.set(p.x, p.y, p.z);
      pose.q.set(q.x, q.y, q.z, q.w);
      if (fov && Math.abs(camera.fov - fov) > 0.05) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
      draw();
    },
    /** The box's size in metres (x east, z north) and height in volume units, for placing the camera. */
    metres: () => ({
      x: NX * man.dx,
      z: NY * man.dx,
      h: boxH(),
    }),
    dispose: () => {
      ro.disconnect();
      renderer.dispose();
      el.innerHTML = "";
    },
  };
}
export { TF };
