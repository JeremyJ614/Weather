/**
 * The two WebGL stingers (Distortion Wave, after the webgl-distortion-slider pen, and Liquid RGB,
 * after rgbKineticSlider), rewritten as one tiny WebGL1 program: a single full-screen triangle at
 * half resolution, procedural brand texture (no image loads), one draw per frame and only while
 * a transition plays. Runs smoothly on low-end phones.
 */
const VERT = `attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}`;

const FRAG = `precision mediump float;
varying vec2 v;
uniform float t,prog,aspect,kind;
float sq(float x){return x*x;}
vec3 sq3(vec3 x){return x*x;}
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
float fbm(vec2 p){return n(p)*.6+n(p*2.13+3.1)*.3+n(p*4.7+7.)*.1;}
vec3 brand(vec2 uv){
 vec2 q=vec2(uv.x*aspect,uv.y);
 vec3 c=mix(vec3(.016,.024,.05),vec3(.04,.06,.12),uv.y);
 float lines=smoothstep(.97,1.,fract((q.x+q.y*.6)*9.+t*.15))*.18;
 c+=vec3(.96,.78,.42)*lines;
 float glow=exp(-sq((uv.y-.5)*3.2))*.22;
 c+=vec3(.96,.78,.42)*glow*(.6+.4*fbm(q*3.+t*.2));
 c+=(h(uv*900.+t)-.5)*.025;
 return c;}
void main(){
 vec2 uv=v; vec2 q=vec2(uv.x*aspect,uv.y);
 float cover=prog<1.?prog:2.-prog;           // 0 -> 1 -> 0
 vec3 col; float a;
 if(kind<.5){
  // Distortion Wave: the panel melts in along a displaced edge, its texture warped by the same noise.
  float d=fbm(q*2.4+vec2(0.,t*.6));
  float edge=uv.y+(d-.5)*.55*sin(3.14159*cover);
  float front=prog<1.?prog*1.35-.2:(prog-1.)*1.35-.2;
  float m=prog<1.?1.-smoothstep(front-.02,front+.02,edge):smoothstep(front-.02,front+.02,edge);
  vec2 w=uv+vec2(0.,(d-.5)*.25*(1.-cover));
  col=brand(w);
  float rim=exp(-sq((edge-front)*55.));
  col+=vec3(1.,.82,.45)*rim*1.4;
  a=clamp(m+rim*.6,0.,1.);
 } else {
  // Liquid RGB: a wavy liquid front with an RGB split edge rises, then drains upward.
  float front=prog<1.?prog*1.3-.15:(prog-1.)*1.3-.15;
  float wave=sin(q.x*7.+t*3.)*.035+sin(q.x*13.-t*4.)*.018+(fbm(q*3.+t*.5)-.5)*.12;
  vec3 e=vec3(uv.y+wave)+vec3(-.018,0.,.018)*sin(3.14159*cover);
  vec3 m3=prog<1.?1.-smoothstep(front-.01,front+.01,e):smoothstep(front-.01,front+.01,e);
  col=brand(uv+vec2(wave*.4,0.));
  vec3 rim=exp(-sq3((e-front)*70.));
  col=col*m3+rim*vec3(1.,.55,.9)*vec3(1.,.8,.4)*1.2;
  a=clamp(max(max(m3.r,m3.g),m3.b)+max(rim.r,rim.b)*.7,0.,1.);
 }
 gl_FragColor=vec4(col*a,a);
}`;

export type Gl = {
  play: (kind: 0 | 1, ms: number, from: number, to: number) => Promise<void>;
  clear: () => void;
  dispose: () => void;
};

export function makeGl(canvas: HTMLCanvasElement): Gl | null {
  const gl = canvas.getContext("webgl", {
    premultipliedAlpha: true,
    antialias: false,
    alpha: true,
    powerPreference: "low-power",
  });
  if (!gl) return null;
  const sh = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  };
  const prog = gl.createProgram()!;
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW,
  );
  const loc = gl.getAttribLocation(prog, "p");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = (n: string) => gl.getUniformLocation(prog, n);
  const uT = U("t"),
    uP = U("prog"),
    uA = U("aspect"),
    uK = U("kind");
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  let raf = 0;
  const t0 = performance.now();

  const size = () => {
    const r = canvas.getBoundingClientRect();
    // Half resolution: the effect is soft by design, and it keeps every phone smooth.
    const w = Math.max(2, Math.round(r.width * 0.5));
    const hgt = Math.max(2, Math.round(r.height * 0.5));
    if (canvas.width !== w || canvas.height !== hgt) {
      canvas.width = w;
      canvas.height = hgt;
    }
    gl.viewport(0, 0, w, hgt);
    gl.uniform1f(uA, r.width / Math.max(1, r.height));
  };
  const draw = (p: number, kind: number) => {
    gl.uniform1f(uT, (performance.now() - t0) / 1000);
    gl.uniform1f(uP, p);
    gl.uniform1f(uK, kind);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const ease = (x: number) =>
    x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;

  return {
    play(kind, ms, from, to) {
      size();
      cancelAnimationFrame(raf);
      return new Promise((done) => {
        const s = performance.now();
        const step = () => {
          const k = Math.min(1, (performance.now() - s) / ms);
          draw(from + (to - from) * ease(k), kind);
          if (k < 1) raf = requestAnimationFrame(step);
          else done();
        };
        raf = requestAnimationFrame(step);
      });
    },
    clear() {
      cancelAnimationFrame(raf);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
    },
    dispose() {
      cancelAnimationFrame(raf);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
