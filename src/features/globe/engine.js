/* Weather Center globe v2 (Fix list #43): dot / map / merged looks, borders and labels, distinct hazard colors,
   four live GFS wind levels, cyclone tracks. Needs THREE r147. window.WCGlobe2(el, opts) */
/* eslint-disable */
// Ported from docs/prototypes/fix43/site43/globe2.js (three r184 via createGlobe(THREE, el, o)).
let THREE;

const D2R = Math.PI / 180;
const v3 = (lat, lon, r = 1) => {
  const la = lat * D2R,
    lo = lon * D2R;
  return new THREE.Vector3(
    r * Math.cos(la) * Math.sin(lo),
    r * Math.sin(la),
    r * Math.cos(la) * Math.cos(lo),
  );
};
function sunDir(date) {
  const d = (date - Date.UTC(2000, 0, 1, 12)) / 864e5,
    g = (357.529 + 0.98560028 * d) * D2R,
    q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * D2R,
    e = (23.439 - 0.00000036 * d) * D2R;
  const dec = Math.asin(Math.sin(e) * Math.sin(L)) / D2R,
    ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)) / D2R;
  const gmst = ((18.697374558 + 24.06570982441908 * d) % 24) * 15;
  return v3(dec, ((ra - gmst + 540) % 360) - 180).normalize();
}
const SS = (kt) =>
  kt == null
    ? "#7d8aa8"
    : kt < 34
      ? "#6fa8ff"
      : kt < 64
        ? "#59e0c2"
        : kt < 83
          ? "#ffe066"
          : kt < 96
            ? "#ffb347"
            : kt < 113
              ? "#ff6b3d"
              : kt < 137
                ? "#ff3b6b"
                : "#e38bff";
// one distinct color per hazard type (owner-editable in admin when built)
const HAZ = {
  EQ: ["#ffb020", "Earthquake"],
  WF: ["#ff3b30", "Wildfire"],
  FL: ["#2f9bff", "Flood"],
  DR: ["#c9935a", "Drought"],
  ICE: ["#a8f0ff", "Sea & lake ice"],
  TC: ["#c27bff", "Tropical cyclone"],
  VO: ["#ff4fa3", "Volcano"],
};
const WIND = {
  jet: [20, 40, 60, 80],
  mid: [10, 20, 30, 45],
  low: [5, 12, 20, 30],
  sfc: [3, 7, 11, 16],
};

export function createGlobe(three, el, o) {
  THREE = three;
  const mobile = Math.min(screen.width, screen.height) < 700,
    look = o.look || "dots";
  const accent = new THREE.Color(o.accent || "#d9b76f");
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: !!o.capture,
  });
  renderer.setPixelRatio(
    o.pixelRatio || Math.min(devicePixelRatio || 1, mobile ? 1.5 : 2),
  );
  // A clip lays the globe on every frame, under the page's cards (Social Corner, bug 309).
  renderer.domElement.dataset.live = "under";
  el.appendChild(renderer.domElement);
  const lab = document.createElement("div");
  lab.dataset.liveLabels = "1";
  lab.style.cssText =
    "position:absolute;inset:0;pointer-events:none;overflow:hidden";
  el.appendChild(lab);
  const scene = new THREE.Scene(),
    camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  const earth = new THREE.Group();
  scene.add(earth);
  if (o.stars) {
    // a quiet starfield far behind the globe (TV, History Globe)
    const n = mobile ? 900 : 1800,
      pos = new Float32Array(n * 3),
      col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const u = Math.random() * 2 - 1,
        t = Math.random() * Math.PI * 2,
        r = Math.sqrt(1 - u * u),
        b = 0.35 + Math.random() * 0.65;
      pos.set([40 * r * Math.cos(t), 40 * u, 40 * r * Math.sin(t)], i * 3);
      col.set([b, b, b * (0.9 + Math.random() * 0.2)], i * 3);
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    sg.setAttribute("color", new THREE.BufferAttribute(col, 3));
    scene.add(
      new THREE.Points(
        sg,
        new THREE.PointsMaterial({
          size: 1.6,
          sizeAttenuation: false,
          vertexColors: true,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
        }),
      ),
    );
  }
  const U = {
    time: { value: 0 },
    sun: { value: sunDir(o.date || Date.now()) },
    accent: { value: accent },
    pr: { value: renderer.getPixelRatio() },
    map: { value: null },
    useMap: { value: 0 },
  };
  if (look !== "dots" && o.texture) {
    const t = new THREE.TextureLoader().load(o.texture);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    U.map.value = t;
    U.useMap.value = look === "map" ? 1 : 0.35;
  }
  earth.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(0.995, 128, 96),
      new THREE.ShaderMaterial({
        uniforms: U,
        vertexShader:
          "varying vec3 n; varying vec2 vUv; void main(){ n = normalize(position); vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }",
        fragmentShader:
          "uniform vec3 sun; uniform vec3 accent; uniform sampler2D map; uniform float useMap; varying vec3 n; varying vec2 vUv; void main(){ float d = dot(n, sun); vec3 c = mix(vec3(0.028,0.03,0.05), vec3(0.06,0.07,0.11), smoothstep(-0.2,0.6,d)); if (useMap > 0.0) { vec3 m = texture2D(map, vUv).rgb; c = mix(c, m * mix(0.62, 1.08, smoothstep(-0.25,0.4,d)), useMap); } c += accent*0.05*smoothstep(0.15,0.0,abs(d)); gl_FragColor = vec4(c,1.); }",
      }),
    ),
  );
  scene.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(1.045, 96, 64),
      new THREE.ShaderMaterial({
        uniforms: U,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        vertexShader:
          "varying vec3 n; varying vec3 v; void main(){ n = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.); v = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }",
        fragmentShader:
          "uniform vec3 accent; varying vec3 n; varying vec3 v; void main(){ float f = pow(1.0 - max(dot(n, v), 0.0), 4.0); gl_FragColor = vec4(accent, f*0.9); }",
      }),
    ),
  );
  scene.add(
    new THREE.Mesh(
      new THREE.SphereGeometry(1.2, 64, 48),
      new THREE.ShaderMaterial({
        uniforms: U,
        side: THREE.BackSide,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        vertexShader:
          "varying vec3 n; varying vec3 v; void main(){ n = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.); v = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }",
        fragmentShader:
          "uniform vec3 accent; varying vec3 n; varying vec3 v; void main(){ float d = dot(n, v); float f = smoothstep(0.0, 0.5, -d) * (1.0 - smoothstep(0.5, 0.56, -d)); gl_FragColor = vec4(accent, f*0.22); }",
      }),
    ),
  );
  if (look !== "map" && o.dots) {
    const ll = new Int16Array(o.dots),
      N = ll.length / 2,
      pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const p = v3(ll[i * 2] / 100, ll[i * 2 + 1] / 100, 1.001);
      pos.set([p.x, p.y, p.z], i * 3);
    }
    const dg = new THREE.BufferGeometry();
    dg.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    earth.add(
      new THREE.Points(
        dg,
        new THREE.ShaderMaterial({
          uniforms: U,
          transparent: true,
          depthWrite: false,
          vertexShader:
            "uniform vec3 sun; uniform float pr; varying float lit; varying float face; void main(){ lit = dot(normalize(position), sun); vec4 mv = modelViewMatrix*vec4(position,1.); face = dot(normalize(normalMatrix*position), normalize(-mv.xyz)); gl_PointSize = pr*(1.25 + 1.0*max(face,0.)) * 4.4/(-mv.z); gl_Position = projectionMatrix*mv; }",
          fragmentShader:
            "uniform vec3 accent; varying float lit; varying float face; void main(){ vec2 c = gl_PointCoord-0.5; if (dot(c,c) > 0.25) discard; float day = smoothstep(-0.12, 0.25, lit); vec3 col = mix(vec3(0.34,0.36,0.46), vec3(0.74,0.76,0.86), day); col = mix(col, accent, 0.55*smoothstep(0.12,0.0,abs(lit))); gl_FragColor = vec4(col, (0.25 + 0.75*smoothstep(-0.1,0.35,face))); }",
        }),
      ),
    );
  }
  if (look !== "dots" && o.mapinfo) {
    const addLines = (rings, r, color, opacity) => {
      const P = [];
      for (const ring of rings)
        for (let i = 0; i < ring.length - 1; i++) {
          const a = v3(ring[i][0], ring[i][1], r),
            b = v3(ring[i + 1][0], ring[i + 1][1], r);
          P.push(a.x, a.y, a.z, b.x, b.y, b.z);
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
      earth.add(
        new THREE.LineSegments(
          g,
          new THREE.LineBasicMaterial({ color, transparent: true, opacity }),
        ),
      );
    };
    addLines(
      o.mapinfo.segs.world,
      1.0012,
      look === "map" ? 0xf1e5c8 : 0x8f95b8,
      look === "map" ? 0.45 : 0.4,
    );
    addLines(
      o.mapinfo.segs.states,
      1.0016,
      accent.getHex(),
      look === "map" ? 0.55 : 0.6,
    );
  }
  const sp = new Float32Array(1500 * 3);
  for (let i = 0; i < 1500; i++) {
    const p = v3(
      Math.asin(2 * ((i * 0.6180339887) % 1) - 1) / D2R,
      ((i * 137.508) % 360) - 180,
      30,
    );
    sp.set([p.x, p.y, p.z], i * 3);
  }
  const sg = new THREE.BufferGeometry();
  sg.setAttribute("position", new THREE.BufferAttribute(sp, 3));
  scene.add(
    new THREE.Points(
      sg,
      new THREE.PointsMaterial({
        color: 0x8890b0,
        size: 0.06,
        transparent: true,
        opacity: 0.55,
      }),
    ),
  );
  const layer = new THREE.Group();
  earth.add(layer);
  const pickables = [];
  let tick = () => {};
  if (o.concept === "pulse") {
    const items = o.data.hazards,
      n = items.length;
    const P = new Float32Array(n * 3),
      C = new Float32Array(n * 3),
      S = new Float32Array(n),
      PH = new Float32Array(n);
    items.forEach((h, i) => {
      const p = v3(h.lat, h.lon, 1.012);
      P.set([p.x, p.y, p.z], i * 3);
      const c = new THREE.Color(
        (o.haz && o.haz[h.k]) || (HAZ[h.k] || HAZ.EQ)[0],
      );
      C.set([c.r, c.g, c.b], i * 3);
      S[i] =
        h.k === "EQ"
          ? 0.55 + Math.max(0, h.mag - 4.5) * 0.55
          : h.lvl === "Red"
            ? 1.7
            : h.lvl === "Orange"
              ? 1.3
              : h.k === "WF"
                ? 0.75
                : 0.95;
      PH[i] = (i * 0.37) % 1;
      pickables.push([p, h]);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(P, 3));
    g.setAttribute("color", new THREE.BufferAttribute(C, 3));
    g.setAttribute("sz", new THREE.BufferAttribute(S, 1));
    g.setAttribute("ph", new THREE.BufferAttribute(PH, 1));
    layer.add(
      new THREE.Points(
        g,
        new THREE.ShaderMaterial({
          uniforms: U,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          vertexShader:
            "attribute vec3 color; attribute float sz; attribute float ph; uniform float time; uniform float pr; varying vec3 c; varying float t; varying float face; void main(){ c = color; t = fract(time*0.45 + ph); vec4 mv = modelViewMatrix*vec4(position,1.); face = dot(normalize(normalMatrix*position), normalize(-mv.xyz)); gl_PointSize = pr*sz*(16.0 + 30.0*t)*4.4/(-mv.z); gl_Position = projectionMatrix*mv; }",
          fragmentShader:
            "varying vec3 c; varying float t; varying float face; void main(){ if (face < -0.05) discard; float r = length(gl_PointCoord-0.5)*2.0; float core = smoothstep(0.34,0.18,r*(1.0+t*1.6)); float ring = smoothstep(0.1,0.0,abs(r-(0.35+0.6*t)))*(1.0-t); float a = max(core, ring*0.95) + 0.25*smoothstep(1.0,0.0,r)*(1.0-t); gl_FragColor = vec4(c*1.25, a); }",
        }),
      ),
    );
  }
  if (o.concept === "jet") {
    const lv = o.level || "jet",
      W = o.winds[lv],
      th = WIND[lv],
      n = mobile ? 2400 : 5600,
      TL = 9;
    const wind = (lat, lon) => {
      const y = (W.lat0 - lat) / 2,
        x = (((lon % 360) + 360) % 360) / 2,
        y0 = Math.max(0, Math.min(W.ny - 2, Math.floor(y))),
        x0 = Math.floor(x) % W.nx,
        x1 = (x0 + 1) % W.nx,
        fy = y - y0,
        fx = x - Math.floor(x);
      const f = (a) =>
        (a[y0 * W.nx + x0] * (1 - fx) + a[y0 * W.nx + x1] * fx) * (1 - fy) +
        (a[(y0 + 1) * W.nx + x0] * (1 - fx) + a[(y0 + 1) * W.nx + x1] * fx) *
          fy;
      return [f(W.u), f(W.v)];
    };
    const P = [],
      seed = (k) => {
        P[k] = {
          lat: Math.asin(Math.random() * 2 - 1) / D2R,
          lon: Math.random() * 360 - 180,
          age: (Math.random() * 120) | 0,
          tr: [],
        };
      };
    for (let k = 0; k < n; k++) seed(k);
    const pos = new Float32Array(n * (TL - 1) * 6),
      col = new Float32Array(n * (TL - 1) * 6),
      g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    layer.add(
      new THREE.LineSegments(
        g,
        new THREE.LineBasicMaterial({
          vertexColors: true,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      ),
    );
    // The owner's wind colors when given (the TV's legend uses the same five), else the built in ones.
    const own =
      Array.isArray(o.windRamp) && o.windRamp.length === 5
        ? o.windRamp.map((h) => {
            const n = parseInt(String(h).slice(1), 16) || 0;
            return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
          })
        : null;
    const ramp = (s) =>
      own
        ? own[s < th[0] ? 0 : s < th[1] ? 1 : s < th[2] ? 2 : s < th[3] ? 3 : 4]
        : s < th[0]
          ? [0.25, 0.3, 0.45]
          : s < th[1]
            ? [0.35, 0.62, 1.0]
            : s < th[2]
              ? [0.45, 0.95, 0.85]
              : s < th[3]
                ? [1.0, 0.88, 0.4]
                : [1.0, 0.45, 0.6];
    const dt =
      lv === "jet" ? 0.018 : lv === "mid" ? 0.028 : lv === "low" ? 0.04 : 0.05;
    tick = () => {
      let k6 = 0;
      for (let k = 0; k < n; k++) {
        const p = P[k];
        const [u, v] = wind(p.lat, p.lon),
          s = Math.hypot(u, v);
        p.lat += v * dt;
        p.lon += (u * dt) / Math.max(0.15, Math.cos(p.lat * D2R));
        p.age++;
        if (p.lat > 84 || p.lat < -84 || p.age > 160 || s < 0.5) {
          seed(k);
          P[k].age = 0;
        }
        p.tr.push(v3(p.lat, p.lon, 1.006));
        if (p.tr.length > TL) p.tr.shift();
        const c = ramp(s);
        for (let j = 0; j < TL - 1; j++) {
          const a = p.tr[j],
            b = p.tr[j + 1] || a,
            f1 = j / (TL - 1),
            f2 = (j + 1) / (TL - 1);
          if (!a) {
            pos.fill(0, k6, k6 + 6);
            col.fill(0, k6, k6 + 6);
            k6 += 6;
            continue;
          }
          pos[k6] = a.x;
          pos[k6 + 1] = a.y;
          pos[k6 + 2] = a.z;
          pos[k6 + 3] = b.x;
          pos[k6 + 4] = b.y;
          pos[k6 + 5] = b.z;
          col[k6] = c[0] * f1;
          col[k6 + 1] = c[1] * f1;
          col[k6 + 2] = c[2] * f1;
          col[k6 + 3] = c[0] * f2;
          col[k6 + 4] = c[1] * f2;
          col[k6 + 5] = c[2] * f2;
          k6 += 6;
        }
      }
      g.attributes.position.needsUpdate = g.attributes.color.needsUpdate = true;
    };
  }
  const trackObjs = [];
  if (o.concept === "tracks")
    for (const t of o.data.tracks) {
      const pts = t.p.map((p) => v3(p[0], p[1], 1.006)),
        curve = new THREE.CatmullRomCurve3(pts),
        m = Math.max(8, pts.length * 4),
        sm = curve.getPoints(m);
      const P = new Float32Array(sm.length * 3),
        C = new Float32Array(sm.length * 3);
      sm.forEach((q, i) => {
        P.set([q.x, q.y, q.z], i * 3);
        const c = new THREE.Color(
          SS(
            t.p[
              Math.min(t.p.length - 1, Math.round((i / m) * (t.p.length - 1)))
            ][2],
          ),
        );
        C.set([c.r, c.g, c.b], i * 3);
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(P, 3));
      g.setAttribute("color", new THREE.BufferAttribute(C, 3));
      const line = new THREE.Line(
        g,
        new THREE.LineBasicMaterial({
          vertexColors: true,
          transparent: true,
          opacity: 0.9,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      layer.add(line);
      trackObjs.push({ line, n: sm.length });
      pickables.push([pts[Math.floor(pts.length / 2)], t]);
    }
  // labels (HTML so they stay crisp): states when zoomed in, big cities
  const L =
    look !== "dots" && o.mapinfo && o.labels !== false
      ? o.mapinfo.labels.map((x) => {
          const d = document.createElement("div");
          d.textContent = x.k === "state" ? x.n.toUpperCase() : x.n;
          d.style.cssText =
            x.k === "state"
              ? "position:absolute;font:700 10px Outfit,sans-serif;letter-spacing:.18em;color:rgba(241,229,200,.85);text-shadow:0 0 3px #000,0 0 6px #000;white-space:nowrap;transform:translate(-50%,-50%);will-change:transform"
              : "position:absolute;font:600 11px Outfit,sans-serif;color:#fff;text-shadow:0 0 3px #000,0 0 6px #000;white-space:nowrap;transform:translate(-50%,-120%)";
          if (x.k === "city")
            d.insertAdjacentHTML(
              "afterbegin",
              '<span style="display:inline-block;width:5px;height:5px;border-radius:50%;background:#fff;margin-right:4px;vertical-align:middle;box-shadow:0 0 0 1.5px #000"></span>',
            );
          lab.appendChild(d);
          return { x, d, p: v3(x.lat, x.lon, 1.003) };
        })
      : [];
  let rotY = o.lon != null ? -o.lon * D2R : 1.7,
    rotX = (o.lat != null ? o.lat : 22) * D2R,
    vy = 0,
    vx = 0,
    dist = o.dist || 4.4,
    auto = !o.capture && !o.still,
    drag = null,
    pin = 0,
    d0 = dist;
  const pts = new Map(),
    cv = renderer.domElement;
  cv.style.touchAction = "none";
  cv.addEventListener("pointerdown", (e) => {
    cv.setPointerCapture(e.pointerId);
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    drag = [e.clientX, e.clientY, performance.now()];
    auto = false;
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      pin = Math.hypot(a[0] - b[0], a[1] - b[1]);
      d0 = dist;
    }
  });
  cv.addEventListener("pointermove", (e) => {
    if (!pts.has(e.pointerId)) return;
    const p = pts.get(e.pointerId);
    const dx = e.clientX - p[0],
      dy = e.clientY - p[1];
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 1) {
      vy = dx * 0.005 * (dist / 4.4);
      vx = dy * 0.005 * (dist / 4.4);
      rotY += vy;
      rotX = Math.max(-1.3, Math.min(1.3, rotX + vx));
    } else if (pts.size === 2 && pin) {
      const [a, b] = [...pts.values()];
      dist = Math.max(
        1.5,
        Math.min(7, (d0 * pin) / Math.hypot(a[0] - b[0], a[1] - b[1])),
      );
    }
  });
  const up = (e) => {
    pts.delete(e.pointerId);
    if (
      drag &&
      Math.hypot(e.clientX - drag[0], e.clientY - drag[1]) < 6 &&
      performance.now() - drag[2] < 400
    )
      pick(e);
    drag = null;
  };
  cv.addEventListener("pointerup", up);
  cv.addEventListener("pointercancel", (e) => pts.delete(e.pointerId));
  cv.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      dist = Math.max(1.5, Math.min(7, dist * (1 + e.deltaY * 0.001)));
    },
    { passive: false },
  );
  function pick(e) {
    const r = cv.getBoundingClientRect();
    let best = null,
      bd = 22;
    for (const [p, item] of pickables) {
      const w = p.clone().applyMatrix4(earth.matrixWorld);
      if (w.clone().normalize().dot(camera.position.clone().normalize()) < 0.1)
        continue;
      const s = w.project(camera);
      const x = ((s.x + 1) / 2) * r.width,
        y = ((1 - s.y) / 2) * r.height;
      const d = Math.hypot(x - (e.clientX - r.left), y - (e.clientY - r.top));
      if (d < bd) {
        bd = d;
        best = item;
      }
    }
    o.onPick && o.onPick(best);
  }
  let replay = 1;
  const api = {
    setReplay: (f) => {
      replay = f;
    },
  };
  function size() {
    const w = el.clientWidth,
      h = el.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(size);
  ro.observe(el);
  size();
  // A clip's page (`?clean=1`, the clock driven frame by frame) is the motion itself: it turns and
  // flows even where the device asks for less motion, and even while scrolled out of view.
  const clip = () => !!window.__sswxClock?.running();
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let raf = 0,
    last = performance.now(),
    visible = true;
  new IntersectionObserver((en) => {
    visible = en[0].isIntersecting;
  }).observe(el);
  const cam = new THREE.Vector3();
  const ORDER = L.slice().sort(
    (a, b) =>
      (a.x.k === "state" ? 0 : 1) - (b.x.k === "state" ? 0 : 1) ||
      (b.x.p || 0) - (a.x.p || 0),
  );
  function labels() {
    if (!L.length) return;
    const r = el.getBoundingClientRect();
    cam.copy(camera.position).normalize();
    const boxes = [];
    for (const it of ORDER) {
      const w = it.p.clone().applyMatrix4(earth.matrixWorld),
        face = w.clone().normalize().dot(cam);
      const minPop =
        dist < 2.2 ? 3e5 : dist < 2.8 ? 1.2e6 : dist < 3.6 ? 4e6 : 9e6;
      let show =
        face > 0.25 &&
        (it.x.k === "state"
          ? dist < 3.3 && dist > 1.6
          : (it.x.p || 0) >= minPop);
      let x = 0,
        y = 0;
      if (show) {
        const s = w.project(camera);
        x = ((s.x + 1) / 2) * r.width;
        y = ((1 - s.y) / 2) * r.height;
        const bw = it.x.n.length * (it.x.k === "state" ? 8.6 : 6.6) + 12,
          bh = 16,
          bx = it.x.k === "state" ? x - bw / 2 : x - bw / 2,
          by = it.x.k === "state" ? y - bh / 2 : y - bh - 4;
        if (
          x < 0 ||
          y < 0 ||
          x > r.width ||
          y > r.height ||
          boxes.some(
            (b) => bx < b[2] && bx + bw > b[0] && by < b[3] && by + bh > b[1],
          )
        )
          show = false;
        else boxes.push([bx, by, bx + bw, by + bh]);
      }
      if (!show) {
        if (it.d.style.display !== "none") it.d.style.display = "none";
        continue;
      }
      it.d.style.display = "";
      it.d.style.left = x + "px";
      it.d.style.top = y + "px";
      it.d.style.opacity = Math.min(1, (face - 0.25) * 3);
    }
  }
  function frame(dt) {
    if (!drag) {
      if (auto && (!still || clip())) rotY += dt * 0.1 * (o.spin ?? 1);
      else {
        rotY += vy;
        rotX = Math.max(-1.3, Math.min(1.3, rotX + vx));
        vy *= 0.94;
        vx *= 0.94;
      }
    }
    earth.rotation.set(rotX, rotY, 0, "XYZ");
    camera.position.set(0, 0, dist);
    camera.lookAt(0, 0, 0);
    if (!still || clip()) U.time.value += dt;
    tick();
    for (let i = 0; i < trackObjs.length; i++)
      trackObjs[i].line.geometry.setDrawRange(
        0,
        Math.max(
          0,
          Math.round(
            trackObjs[i].n *
              Math.min(1, Math.max(0, replay * trackObjs.length * 1.15 - i)),
          ),
        ),
      );
    renderer.render(scene, camera);
    labels();
  }
  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (!visible && !clip()) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    frame(dt);
  }
  raf = requestAnimationFrame(loop);
  api.dispose = () => {
    cancelAnimationFrame(raf);
    ro.disconnect();
    renderer.dispose();
    // Only this globe's own canvas: a globe mounted again in the same box (a screen shown twice, or
    // React mounting twice) must keep its picture (bug 309: labels with no globe under them).
    renderer.domElement.remove();
    lab.remove();
  };
  api.renderOnce = () => {
    for (let i = 0; i < 40; i++) tick();
    U.time.value = 0.6;
    frame(0);
  };
  return api;
}
export { HAZ, SS };
