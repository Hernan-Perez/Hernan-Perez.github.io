// Live chroma key over a photo of the AW109 cockpit.
// Mask: red = where the key may act (instrument screens are excluded),
// green = a light leak in the screen that has to be keyed by brightness instead.
const VERT = `attribute vec2 p; varying vec2 v;
void main(){ v = p * .5 + .5; v.y = 1. - v.y; gl_Position = vec4(p, 0., 1.); }`;
const FRAG = `precision mediump float;
varying vec2 v;
uniform sampler2D photo, mask, worldA, worldB;
uniform vec2 res, look;
uniform float keyA, keyB, wipe;
vec3 world(sampler2D t, vec2 uv){
  vec2 w = vec2(uv.x, uv.y / .7);           // horizon sits behind the panel
  w = (w - .5) * .92 + .5 + look;
  w.y = w.y > 1. ? 2. - w.y : w.y;          // mirror into the lower windows
  return texture2D(t, clamp(w, .002, .998)).rgb;
}
void main(){
  float ra = res.x / res.y, rp = 4. / 3.;
  vec2 uv = ra > rp ? vec2(v.x, v.y * rp / ra) : vec2((v.x - .5) * ra / rp + .5, v.y);
  vec3 c = texture2D(photo, uv).rgb;
  vec2 m = texture2D(mask, uv).rg;
  float k = smoothstep(.10, .26, c.g - max(c.r * .92, c.b)) * m.r;
  k = max(k, m.g * smoothstep(.25, .45, c.g));
  vec3 fg = c;
  fg.g -= max(c.g - max(c.r, c.b) * 1.02, 0.) * m.r;      // despill
  float shade = .8 + .25 * min(c.g * 1.15, 1.);            // keep the folds' light
  vec3 A = mix(c, mix(fg, world(worldA, uv) * shade, k), keyA);
  vec3 B = mix(c, mix(fg, world(worldB, uv) * shade, k), keyB);
  float edge = smoothstep(wipe - .06, wipe + .06, uv.x);
  gl_FragColor = vec4(mix(B, A, edge), 1.);
}`;

const stage = document.querySelector('.stage');
const canvas = stage.querySelector('canvas');
const buttons = [...document.querySelectorAll('.switch button')];
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const gl = canvas.getContext('webgl', { antialias: false });

const load = src => new Promise((ok, no) => {
  const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src;
});

function giveUp() {               // the static composite underneath stays visible
  canvas.remove();
  document.querySelector('.switch').hidden = true;
}

async function start() {
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.bindAttribLocation(prog, 0, 'p');
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = n => gl.getUniformLocation(prog, n);
  const u = Object.fromEntries(['photo', 'mask', 'worldA', 'worldB', 'res', 'look', 'keyA', 'keyB', 'wipe'].map(n => [n, U(n)]));

  const texture = img => {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
    for (const [k, val] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]])
      gl.texParameteri(gl.TEXTURE_2D, k, val);
    return t;
  };
  const bind = (unit, t, name) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u[name], unit); };

  const dir = new URL('../img/', import.meta.url).href;
  const [photo, mask, city] = (await Promise.all(['cockpit.jpg', 'cockpit-mask.png', 'world-city.jpg'].map(f => load(dir + f)))).map(texture);

  let from = 'green', to = 'green', wipe = 1.1, visible = true, queued = false;
  const look = [0, 0], aim = [0, 0];
  let last = 0;

  function draw(now) {
    queued = false;
    const dt = Math.min((now - last) / 1000, .2); last = now;
    if (wipe < 1.1) wipe = Math.min(1.1, wipe + dt * 1.25);
    look[0] += (aim[0] - look[0]) * .06; look[1] += (aim[1] - look[1]) * .06;
    const drift = calm ? 0 : now / 1000;
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = Math.round(stage.clientWidth * dpr), h = Math.round(stage.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
    bind(0, photo, 'photo'); bind(1, mask, 'mask');
    bind(2, city, 'worldA'); bind(3, city, 'worldB');
    gl.uniform2f(u.res, w, h);
    gl.uniform2f(u.look, look[0] + Math.sin(drift * .31) * .012, look[1] + Math.sin(drift * .47) * .008);
    gl.uniform1f(u.keyA, from === 'green' ? 0 : 1);
    gl.uniform1f(u.keyB, to === 'green' ? 0 : 1);
    gl.uniform1f(u.wipe, wipe);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (visible && (!calm || wipe < 1.1)) tick();
  }
  function tick() { if (!queued) { queued = true; requestAnimationFrame(draw); } }

  function show(name) {
    if (name === to) return;
    buttons.forEach(b => b.setAttribute('aria-pressed', b.dataset.world === name));
    from = to; to = name; wipe = calm ? 1.1 : -.1;
    tick();
  }

  buttons.forEach(b => b.addEventListener('click', () => { clearTimeout(opening); show(b.dataset.world); }));
  if (!calm) stage.addEventListener('pointermove', e => {
    const r = stage.getBoundingClientRect();
    aim[0] = ((e.clientX - r.left) / r.width - .5) * .05;
    aim[1] = ((e.clientY - r.top) / r.height - .5) * .03;
  });
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) tick(); }).observe(stage);
  addEventListener('resize', tick);
  canvas.addEventListener('webglcontextlost', giveUp);

  tick();
  canvas.hidden = false;
  const opening = setTimeout(() => show('city'), calm ? 0 : 1100);   // raw green first, then the key
}

if (gl) start().catch(e => { console.warn('Chroma view off:', e); giveUp(); }); else giveUp();
