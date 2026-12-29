/**
 * Giant words made of their own weather (upgrade 10.4, zzw11:22): snow gathers on the letters,
 * frost grows in from their edges, rain runs down them, wind pulls them sideways. One small
 * WebGL2 picture; the letters are drawn once and every effect is math over them.
 */
export type Mood =
  | "clear"
  | "night"
  | "rain"
  | "storm"
  | "snow"
  | "frost"
  | "heat"
  | "wind"
  | "fog"
  | "shift"
  | "cloud";
type RGB = [number, number, number];

const VERT = `#version 300 es
in vec2 a; void main(){ gl_Position = vec4(a, 0., 1.); }`;

const HEAD = `#version 300 es
precision highp float;
uniform sampler2D uT; uniform vec2 uS, uY; uniform float uR, uTime, uAge, uIn, uK; uniform vec3 uA, uB;
out vec4 o;
float h1(vec2 p){ p = fract(p * vec2(.1031, .1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x * 7.13); }
float no(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h1(i), h1(i+vec2(1,0)), f.x), mix(h1(i+vec2(0,1)), h1(i+vec2(1,1)), f.x), f.y); }
float fb(vec2 p){ float s = 0., a = .5; for (int i = 0; i < 4; i++){ s += a*no(p); p = mat2(1.6,1.2,-1.2,1.6)*p; a *= .5; } return s; }
float M(vec2 p){ return texture(uT, p/uS).r; }
float L(vec2 p, float px){ return textureLod(uT, p/uS, log2(px*uR)).r; }
/* How far up (or down) the nearest letter is, in steps; past the last step it says so. */
float away(vec2 p, float dir, float stepPx, int n){ for (int i = 0; i < n; i++){ float d = float(i)*stepPx; if (M(p + vec2(0, dir*d)) > .5) return d; } return 999.; }
float fall(vec2 p, float cell, float speed, float r, float sway){
  float id = floor(p.x/cell); float k = h1(vec2(id, cell)); p.y -= uTime*speed*(.7+.6*k) + k*500.;
  p.x += sin(uTime*.8 + k*40. + p.y*.01)*sway; vec2 c = vec2(id, floor(p.y/cell/1.6)); float j = h1(c*1.7+cell);
  vec2 f = vec2(p.x/cell - id, fract(p.y/cell/1.6)) - vec2(.25+.5*j, .3+.4*h1(c+9.)); f *= vec2(cell, cell*1.6);
  return step(.45, j) * smoothstep(r*(.6+j), r*.2, length(f)); }
float streaks(vec2 p, float cell, float speed, float len, float lean){
  p.x += p.y*lean; float id = floor(p.x/cell); float k = h1(vec2(id, cell)); float y = p.y - uTime*speed*(.8+.4*k) - k*700.;
  float f = fract(y/len/4.); return step(.4, k) * smoothstep(1.1, .2, abs(p.x - (id+.2+.6*k)*cell)) * smoothstep(.0, .22, f) * smoothstep(.26, .24, f); }
void main(){
  vec2 p = vec2(gl_FragCoord.x, uS.y*uR - gl_FragCoord.y)/uR, q = p; float t = uTime;
  float y = clamp((p.y-uY.x)/(uY.y-uY.x), 0., 1.);
  vec3 col = vec3(0); float al = 0.; vec3 deep = uB, pale = uA;
`;
/** Bends the letters before they are read. */
const BEND: Partial<Record<Mood, string>> = {
  heat: `q.x += sin(p.y*.11 - t*3.1)*1.5 + sin(p.y*.045 - t*1.7)*1.6; q.y += sin(p.x*.05 + t*2.)*.8;`,
  wind: `q += vec2(sin(p.y*.045 + p.x*.012 - t*2.3)*2.6, sin(p.x*.021 - t*3.1)*3.4);`,
};
const FACE = `
  float m = M(q), b = L(q, 7.); vec2 e = vec2(2.5, 0);
  vec2 g = vec2(L(q+e.xy, 4.)-L(q-e.xy, 4.), L(q+e.yx, 4.)-L(q-e.yx, 4.));
  vec3 n = normalize(vec3(-g*1.7, 1.)); float lit = dot(n, normalize(vec3(-.45,-.75,.62)));
  float rim = smoothstep(.12, .6, length(g)); float spec = pow(max(0., dot(reflect(vec3(0,0,-1), n), normalize(vec3(-.5,-.8,.75)))), 18.);
  vec3 face = mix(pale, deep, smoothstep(.0, 1.1, y))*(.62+.52*lit) + spec*.4;
  face += .42*m*(1.-M(q-vec2(.7,1.5))); face *= 1.-.34*m*(1.-M(q+vec2(.7,1.7)));
`;
const INSIDE: Record<Exclude<Mood, "night">, string> = {
  clear: `
  float w = p.x*.9 + p.y*.5; float at = mod(t*170., uS.x*2.4) - 80.; face += uA*exp(-pow((w-at)/34., 2.))*.7;
  face *= .94+.14*fb(p*.014 + t*.07);
  vec2 sun = vec2(uS.x*.86, -50.), d = normalize(sun-p); float ray = 0.; for (int i = 1; i < 12; i++) ray += L(p + d*float(i)*9., 5.)*(1.-float(i)/12.);
  col += uB*ray*.075*(.8+.3*no(vec2(atan(d.y,d.x)*26., t*.35)));
  vec2 c = floor(p/15.); float k = h1(c); float tw = pow(max(0., sin(t*1.6 + k*60.)), 14.)*step(.8, k); vec2 f = fract(p/15.)-.5;
  face += tw*(.012/(abs(f.x)+.03) * smoothstep(.45,.0,abs(f.y)) * .5 + .012/(abs(f.y)+.03)*smoothstep(.45,.0,abs(f.x))*.5)*3.;`,
  rain: `
  vec3 dr = vec3(0); for (int i = 0; i < 2; i++){ float s = i == 0 ? 1. : .62; vec2 c = vec2(19., 62.)*s; vec2 r = p + float(i)*31.; float ix = floor(r.x/c.x); float k = h1(vec2(ix, 3.+float(i)));
    r.y -= t*(16.+34.*k)*s + k*300.; vec2 id = vec2(ix, floor(r.y/c.y)); float j = h1(id+float(i)*5.); vec2 d = (fract(r/c)-.5-vec2((j-.5)*.5, (h1(id+7.)-.5)*.4))*c; float R = (2.6+3.*j)*s;
    float hit = smoothstep(R, R*.7, length(d*vec2(1., .82))); float tail = smoothstep(1.7*s, .2, abs(d.x))*smoothstep(-c.y*.6, 0., d.y)*step(d.y, 0.)*.5;
    dr += vec3(d/R*hit, hit*step(.3, j)); dr.z = max(dr.z, tail*step(.3, j)*.5); }
  float hi = smoothstep(.75, .1, length(dr.xy + vec2(.38,.42)))*step(.6, dr.z); face = mix(face, face*.5 + uB*.12, dr.z*.8) + hi*.9;
  float k1 = floor(p.x/8.); float kk = h1(vec2(k1, 2.)); float dd = pow(fract(t*(.22+.2*kk)+kk), 2.)*86.; float xc = (k1+.5)*8.;
  float dp = M(vec2(xc, p.y-dd-3.2))*(1.-M(vec2(xc, p.y-dd+3.2)))*smoothstep(2.1, .8, abs(p.x-xc))*step(.35, kk)*(1.-m)*(1.-dd/90.);
  col += mix(uA, vec3(1), .4)*dp*.9; al += dp*.5;
  float up = away(p, 1., 2., 5); vec2 sc = floor(p/3.4); col += uA*step(.955, h1(sc + floor(t*11.)*3.7))*step(1., up)*step(up, 9.)*(1.-m)*.75;
  col += uA*(streaks(p, 13., 760., 34., .1)*.34 + streaks(p+7., 9., 560., 22., .1)*.18)*(1.-m*.8);`,
  storm: `
  float c = floor(t/3.9), k = h1(vec2(c, 4.)); float ft = fract(t/3.9)*3.9 - k*2.; float fl = clamp(step(0., ft)*(exp(-ft*4.)*(.65+.35*sin(ft*64.)) + .6*exp(-abs(ft-.34)*14.)), 0., 1.);
  float roll = fb(p*.016 + vec2(t*.16, 0.)); vec3 steel = mix(vec3(.95,.96,1.), vec3(.3,.32,.55), smoothstep(-.1, 1.05, y + (roll-.5)*.7))*(.6+.52*lit) + spec*.4;
  float vein = 1.-abs(2.*fb(p*vec2(.013,.02) + c*7.3 + (no(p*.12)-.5)*.35)-1.); vein = pow(vein, 22.);
  face = steel + .42*(1.-M(q-vec2(.7,1.5))); face *= 1.-.34*(1.-M(q+vec2(.7,1.7))); face = mix(face, mix(uB, vec3(1), .45)*1.05, fl*.45) + mix(uA, vec3(1), .5)*vein*(.18+1.5*fl);
  vec2 wob = (vec2(no(p*.09 + t*7.), no(p*.09 - t*6. + 40.))-.5)*8.; float ed = L(p+wob, 2.6); float gate = smoothstep(.5, .74, no(p*.017 + vec2(t*1.1, floor(t*5.)*.9)));
  float arc = .06/(abs(ed-.5)+.045)*step(.03, ed)*step(ed, .97)*gate; float bz = max(0., arc-.12)*(.9+fl); col += mix(uB, vec3(1), .6)*bz; face += bz*.7; al += arc*.12;
  col += uB*L(p, 26.)*(.12+fl*1.1) + mix(uB, vec3(.7,.75,1.), .5)*fl*.1*smoothstep(uS.y, 0., p.y);
  col += vec3(.62,.72,1.)*(streaks(p, 12., 900., 40., .3)*.32 + streaks(p+5., 8., 700., 26., .3)*.16)*(1.-m*.85);`,
  snow: `
  float grow = smoothstep(0., 7., uAge); float T = (3.5 + 11.*no(vec2(p.x*.055, 3.)) + 3.*no(vec2(p.x*.21, 8.)))*(.35+.65*grow)*uK;
  float d = away(p, 1., 1., 16); float side = smoothstep(.2, .62, L(p+vec2(0, T+5.), 9.)*1.6); T *= side; float cap = smoothstep(T+.9, T-.9, d)*(1.-m)*step(d, 900.);
  float over = (1.-smoothstep(1.5, 6.5, away(p, -1., 1.5, 1) + 0.))*0.; float lip = m*smoothstep(5.+4.*no(vec2(p.x*.16, 1.)), 1., 16.5-min(16.5, d < 1. ? 16.5*M(p-vec2(0,6.)) : 0.));
  vec3 snowy = mix(vec3(.7,.82,.97), vec3(1), smoothstep(0., T+.01, d)*.9+.1) ; face = mix(face, vec3(.97,.99,1.), lip*.0); 
  col = snowy*cap; al = cap; col += uB*L(p, 20.)*.12;
  float fk = fall(p, 46., 30., 1.9, 9.)*.6 + fall(p+20., 64., 46., 2.7, 12.)*.8; col += vec3(fk)*(1.-m)*(1.-cap); float fr = fall(p+80., 110., 74., 4.2, 16.);`,
  frost: `
  float grow = smoothstep(0., 6., uAge); vec2 w = p*.034 + 1.4*vec2(fb(p*.02), fb(p*.02+9.)); float fern = 1.-abs(2.*fb(w*2.2)-1.); fern = pow(fern, 3.)*.75 + .25*no(p*.36);
  float inn = L(p, 22.); float fro = smoothstep(-.12, .16, fern*1.05 + (1.-inn)*.95 + grow*.5 - 1.22); 
  face = mix(mix(uB*.55, uB*1.05, 1.-y)*(.75+.5*lit)+spec*.7+rim*.25*uA, vec3(.93,.975,1.)*(.8+.28*lit)+fern*.12, fro);
  vec2 c = floor(p/4.); float k = h1(c); face += step(.965, k)*fro*pow(max(0., sin(t*2.1 + k*300.)), 9.)*1.1;
  float ix = floor(p.x/6.5), kk = h1(vec2(ix, 5.)); float len = (5. + 30.*kk*kk)*uK*grow*step(.22, kk); float d = away(p, -1., 2.6, 14); float hw = 3.3*pow(max(0., 1.-d/(len+.01)), .8);
  float ic = smoothstep(hw+.6, hw-.5, abs(p.x-(ix+.5)*6.5))*step(d, len)*(1.-m)*step(.5, len); col = mix(uB, vec3(1), .45+.5*smoothstep(1.5, -1.5, p.x-(ix+.5)*6.5))*ic*.92; al = ic*.85;
  col += uB*L(p, 22.)*.16; float du = fall(p, 58., 12., 1.5, 6.); col += vec3(.8,.93,1.)*du*.5*(1.-m);`,
  heat: `
  float em = fb(p*vec2(.02,.026) + vec2(0., t*.55)); face = mix(face, mix(uB, vec3(1.,.93,.7), smoothstep(.32,.72, em)), .62)*(.86+.3*lit)+spec*.3;
  float fl = 0.; for (int i = 1; i < 9; i++){ float d = float(i)*5.; vec2 s = p + vec2((no(vec2(p.x*.05, p.y*.035 + t*2.6 + float(i)*.3))-.5)*d*.8, d); fl += M(s)*(1.-float(i)/9.); }
  float to = fl/3.4*smoothstep(.28, .8, fb(p*vec2(.05,.028) + vec2(0., t*1.5))); col += (uB*1.1 + vec3(.5,.22,0.)*to)*to*(1.-m)*.85; col += uB*L(p, 30.)*.42;
  vec2 c = vec2(p.x, p.y + t*46.); float sp = fall(vec2(c.x, -c.y), 52., -0., 1.3, 7.); col += vec3(1.,.7,.3)*sp*(1.-m)*.8;`,
  wind: `
  float tr = 0.; for (int i = 1; i < 15; i++){ float d = float(i)*8.; tr += M(q-vec2(d, sin(d*.05 - t*3.)*2.))*(1.-float(i)/15.); }
  float ln = smoothstep(.5, .85, no(vec2(p.x*.011 - t*2.6, floor(p.y/2.6)*.83))); float a1 = tr/5.*ln*(1.-m); col += mix(uA, uB, .35)*a1*.75; al += a1*.2;
  face *= .9+.2*smoothstep(.4, .8, no(vec2(p.x*.012 - t*2.2, p.y*.13)));
  float ix = floor(p.y/17.), k = h1(vec2(ix, 6.)); float x = p.x - t*(190.+230.*k) - k*900.; float f = fract(x/420.)*420.; float das = step(.35, k)*smoothstep(0., 60., f)*smoothstep(74., 70., f)*smoothstep(1.1, .3, abs(p.y-(ix+.3+.4*k)*17.-sin(p.x*.02+k*9.)*3.));
  col += uA*das*.55*(1.-m);`,
  fog: `
  float f = fb(p*vec2(.0085,.016) + vec2(t*.09, t*.012)), f2 = fb(p*vec2(.015,.03) + vec2(-t*.13, 3.)); float low = smoothstep(.32, 1.02, y*.92 + (f-.5)*1.25);
  m *= mix(1., .16, low); face = mix(face, uA, .25+.4*low); float bk = smoothstep(.42, .8, f*.65+f2*.45)*smoothstep(-.1, .5, y)*smoothstep(uS.y, uS.y-50., p.y); col += uA*bk*.34; al += bk*.22; col += uB*L(p, 26.)*.18;`,
  shift: `
  float x = uS.x*(.52+.1*sin(t*.45)) + (fb(vec2(p.y*.02, t*.3))-.5)*70.; float s = smoothstep(-26., 26., p.x-x); face = mix(uA, uB, s)*(.66+.48*lit)+spec*.5; face += exp(-pow((p.x-x)/7., 2.))*.65;
  col += mix(uA, uB, s)*L(p, 24.)*.3; col += vec3(.9)*exp(-pow((p.x-x)/2.2, 2.))*.16*smoothstep(0., .3, y)*(1.-m);`,
  cloud: `
  face *= .74 + .44*smoothstep(.25, .75, fb(p*vec2(.0075,.013) + vec2(t*.055, 0.))); col += uB*L(p, 26.)*.13;`,
};
const TAIL = (mood: Mood) => `
  face = max(face, 0.);
  col = mix(col, face, m); al = mix(al, 1., m); ${mood === "snow" ? "col = mix(col, vec3(1), fr*.85); al = max(al, fr*.85);" : ""}
  /* A soft dark bed keeps every word readable over a bright sky. */
  float bed = L(p + vec2(0., 5.), 13.)*.42*(1.-m); al = max(al, bed*(1.-al) + al);
  float th = no(p*.075)*.55 + p.x/uS.x*.45, cut = uIn*1.25 - .12; float show = smoothstep(cut+.06, cut-.06, th);
  col = col*show + mix(uA, vec3(1), .4)*m*exp(-pow((th-cut)/.035, 2.))*step(uIn, .995); al *= show;
  o = vec4(col, clamp(al, 0., 1.));
}`;

/** The first and second color each mood wears: a pale one up top, a deeper one below. */
const WEARS: Record<Mood, [string, string]> = {
  clear: ["#fff6da", "--wx-sun"],
  night: ["#ffffff", "--wx-moon"],
  rain: ["#e4f3ff", "--wx-rain"],
  storm: ["--wx-bolt", "#8f86ff"],
  snow: ["#ffffff", "#8dbdf4"],
  frost: ["#e6f7ff", "--wx-ice"],
  heat: ["#ffe9b0", "--wx-hot"],
  wind: ["#f1fbff", "--wx-wind"],
  fog: ["#eef1f6", "--wx-fog"],
  shift: ["--wx-ice", "--wx-hot"],
  cloud: ["#f6f8fc", "--wx-cloud"],
};
const SPARE: Record<string, string> = {
  "--wx-bolt": "#ffe14d",
  "--wx-moon": "#cfc6ff",
  "--wx-sun": "#ffc53d",
  "--wx-rain": "#4fa8ff",
  "--wx-ice": "#6cc6f2",
  "--wx-hot": "#ff6a2b",
  "--wx-wind": "#8fd6e8",
  "--wx-fog": "#aeb9cc",
  "--wx-cloud": "#9fb0cc",
};

export type Fit = { size: number; base: number }[];
/** Every line fills the box; the tallest give way until the whole answer fits its height. */
function fit(widths: number[], box: number, max = Infinity) {
  const fill = widths.map((w) => (box * 0.985) / Math.max(0.1, w));
  const room = box * (widths.length > 2 ? 0.76 : 0.62);
  let cap = Math.min(box * 0.38, max);
  const size = (f: number) => Math.min(cap, f);
  while (fill.reduce((sum, f) => sum + size(f), 0) > room) cap *= 0.98;
  let y = 0;
  const lines = fill.map((f, i) => {
    y += size(f) * (i ? 0.95 : 0.8);
    return { size: size(f), base: y };
  });
  return { lines, height: y + (lines.at(-1)?.size ?? 0) * 0.08 };
}

export class Words {
  static PAD = 46;
  static fit = fit;
  private gl: WebGL2RenderingContext;
  private made = new Map<Mood, WebGLProgram>();
  private mood: Mood = "cloud";
  private pen = document.createElement("canvas");
  private band: [number, number] = [0, 1];
  private born = 0;
  private w = 1;
  private h = 1;
  private r = 1;
  /** How big the letters are, so snow and icicles stay in proportion. */
  private k = 1;
  private hues: [RGB, RGB] = [
    [1, 1, 1],
    [1, 1, 1],
  ];

  constructor(private c: HTMLCanvasElement) {
    const gl = c.getContext("webgl2", {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      powerPreference: "low-power",
    });
    if (!gl) throw new Error("no webgl2");
    this.gl = gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      gl.LINEAR_MIPMAP_LINEAR,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  private program(mood: Mood) {
    const had = this.made.get(mood);
    if (had) return had;
    const { gl } = this;
    const p = gl.createProgram();
    for (const [type, src] of [
      [gl.VERTEX_SHADER, VERT],
      [
        gl.FRAGMENT_SHADER,
        HEAD +
          (BEND[mood] ?? "") +
          FACE +
          INSIDE[mood === "night" ? "clear" : mood] +
          TAIL(mood),
      ],
    ] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(p, s);
      gl.deleteShader(s);
    }
    gl.bindAttribLocation(p, 0, "a");
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS))
      throw new Error(gl.getProgramInfoLog(p) || "shader");
    this.made.set(mood, p);
    return p;
  }

  /** New words. `font` is a CSS font family; `box` the width they may fill; `r` pixels per CSS pixel. */
  say(
    lines: string[],
    mood: Mood,
    {
      font,
      box,
      r,
      now,
      max,
    }: { font: string; box: number; r: number; now: number; max?: number },
  ) {
    const { PAD } = Words;
    const g = this.pen.getContext("2d", { willReadFrequently: false })!;
    g.font = `100px ${font}`;
    const f = fit(
      lines.map((l) => g.measureText(l).width / 100),
      box,
      max,
    );
    this.w = box + PAD * 2;
    this.h = Math.ceil(f.height) + PAD * 2;
    this.r = r;
    this.pen.width = this.c.width = Math.round(this.w * r);
    this.pen.height = this.c.height = Math.round(this.h * r);
    g.setTransform(r, 0, 0, r, 0, 0);
    g.fillStyle = "#000";
    g.fillRect(0, 0, this.w, this.h);
    g.fillStyle = "#fff";
    g.textBaseline = "alphabetic";
    lines.forEach((l, i) => {
      g.font = `${f.lines[i].size}px ${font}`;
      g.fillText(l, PAD, PAD + f.lines[i].base);
    });
    this.band = [PAD, PAD + f.height];
    this.k = Math.max(
      0.4,
      Math.min(1.1, Math.min(...f.lines.map((l) => l.size)) / 105),
    );
    const { gl } = this;
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      this.pen,
    );
    gl.generateMipmap(gl.TEXTURE_2D);
    if (mood !== this.mood || !this.born) this.dress(mood);
    this.mood = mood;
    this.born = now;
    return f;
  }

  private dress(mood: Mood) {
    const css = getComputedStyle(this.c);
    const g = this.pen.getContext("2d")!;
    this.hues = WEARS[mood].map((c) => {
      const v = c.startsWith("--")
        ? css.getPropertyValue(c).trim() || SPARE[c]
        : c;
      g.fillStyle = "#fff";
      g.fillStyle = v;
      const hex = String(g.fillStyle);
      const n = parseInt(hex.slice(1, 7), 16);
      return hex.startsWith("#")
        ? [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
        : [0.8, 0.86, 1];
    }) as [RGB, RGB];
  }

  /** `now` in seconds. `still` shows the finished effect at rest. */
  draw(now: number, still = false) {
    const { gl } = this;
    const p = this.program(this.mood);
    const age = still ? 99 : now - this.born;
    gl.viewport(0, 0, this.c.width, this.c.height);
    gl.useProgram(p);
    const u = (n: string) => gl.getUniformLocation(p, n);
    gl.uniform2f(u("uS"), this.w, this.h);
    gl.uniform2f(u("uY"), ...this.band);
    gl.uniform1f(u("uR"), this.r);
    gl.uniform1f(u("uTime"), still ? 41.3 : (now % 900) + 20);
    gl.uniform1f(u("uK"), this.k);
    gl.uniform1f(u("uAge"), age);
    gl.uniform1f(u("uIn"), Math.min(1, age / 0.9));
    gl.uniform3f(u("uA"), ...this.hues[0]);
    gl.uniform3f(u("uB"), ...this.hues[1]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  free() {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
