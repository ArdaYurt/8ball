(() => {
'use strict';
const $ = id => document.getElementById(id);
const canvas = $('gl'), live = $('live');
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const forced = Number(new URLSearchParams(location.search).get('test')) || 0; // ?test=53 shows answer 53

/* ---------- answer texture: text set inside a triangle ---------- */
const SPAN = 1.5, TEX = 2048, DIE = 0.72, WIN = 0.62;
const tc = document.createElement('canvas'); tc.width = tc.height = TEX;
const ctx = tc.getContext('2d');
const FONT = '"Avenir Next","Segoe UI",system-ui,sans-serif';

function roomAt(top, bottom) { // half width free for a line between two heights
  const tri = (DIE - top) / Math.sqrt(3);
  const far = Math.max(Math.abs(top), Math.abs(bottom));
  const circle = Math.sqrt(Math.max(0, 0.585 * 0.585 - far * far));
  return Math.min(tri - 0.085, circle - 0.03);
}
function layout(text) {
  const words = text.split(' '), px = TEX / SPAN;
  for (let size = 0.15; size >= 0.04; size -= 0.002) {
    ctx.font = `600 ${size * px}px ${FONT}`;
    const lh = size * 1.16, w = s => ctx.measureText(s).width / px;
    let best = null;
    for (let n = 1; n <= 7; n++) for (let cy = 0.06; cy >= -0.14; cy -= 0.02) {
      const top = cy + n * lh / 2;
      if (top - n * lh < -DIE / 2 + 0.035) continue;
      const lines = []; let i = 0, slack = 0;
      for (let k = 0; k < n && i < words.length; k++) {
        const room = 2 * roomAt(top - k * lh, top - (k + 1) * lh);
        let line = '';
        while (i < words.length && w(line ? line + ' ' + words[i] : words[i]) <= room) line = line ? line + ' ' + words[i++] : words[i++];
        if (!line) break;
        lines.push(line); slack = room - w(line);
      }
      if (i === words.length && lines.length === n && (!best || slack < best.slack)) best = { size, lines, top, lh, slack };
    }
    if (best) return best;
  }
  return null;
}
function drawAnswer(text) {
  const px = TEX / SPAN;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, TEX, TEX);
  const l = layout(text); if (!l) return null;
  ctx.font = `600 ${l.size * px}px ${FONT}`;
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  l.lines.forEach((s, k) => ctx.fillText(s, TEX / 2, TEX / 2 - (l.top - (k + 0.5) * l.lh) * px));
  return l;
}

/* ---------- shader ---------- */
const VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
const FS = `
precision highp float;
uniform vec2 uRes,uPos; uniform float uR,uTime,uFlow,uDepth,uSpin,uTurb,uNight,uListen; uniform mat3 uM; uniform sampler2D uTex;
const float WIN=${WIN.toFixed(3)}; const float DIE=${DIE.toFixed(3)};
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*noise(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return v;}
float tri(vec2 p,float r){ // equilateral, point up, r = circumradius
 float k=.8660254; return max(abs(p.x)*k+p.y*.5,-p.y)-r*.5; }
vec3 backdrop(vec2 f){
 float g=length(f-vec2(-.25,.35));
 vec3 day=mix(vec3(.80,.88,.94),vec3(.46,.58,.70),smoothstep(0.,1.25,g));
 vec3 night=mix(vec3(.012,.085,.36),vec3(.002,.014,.075),smoothstep(0.,1.1,g));
 night+=vec3(.01,.05,.16)*pow(fbm(f*3.+uFlow*.15),3.)*2.;
 return mix(day,night,uNight);}
void main(){
 vec2 f=(gl_FragCoord.xy-.5*uRes)/min(uRes.x,uRes.y);
 float px=1./(min(uRes.x,uRes.y)*uR);
 vec3 col=backdrop(f);
 vec2 d=(f-uPos)/uR; float r=length(d);
 // sound ripples while listening
 float o=(r-1.)*1.6; float ring=smoothstep(.16,0.,abs(fract(o-uTime*.55)-.5)-.02);
 col=mix(col,vec3(.03,.16,.62),ring*uListen*.34*exp(-max(o,0.)*1.5)*step(0.,o));
 // soft shadow
 vec2 s=d-vec2(.1,-1.13); s.y*=3.4; col*=1.-.5*exp(-dot(s,s)*1.5)*(1.-uNight);
 float cover=smoothstep(1.,1.-2.*px,r);
 if(cover>0.){
  vec3 n=vec3(d,sqrt(max(0.,1.-dot(d,d))));
  vec3 p=n*uM, v=vec3(0.,0.,-1.)*uM;
  vec3 b=vec3(.0035,.004,.006); float gloss=1.;
  // number side
  if(p.z>0.){
   float l=length(p.xy);
   float disc=smoothstep(.45,.45-3.*px,l);
   float e=min(abs(length(p.xy-vec2(0.,.125))-.098),abs(length(p.xy-vec2(0.,-.095))-.122))-.036;
   vec3 face=mix(vec3(.01,.011,.015),vec3(.86,.87,.85),smoothstep(0.,3.*px,e));
   b=mix(b,face*(.55+.45*n.y*.6+.2),disc);
  } else {
   // window side: look down into the liquid
   vec3 q=vec3(p.x,-p.y,-p.z), w=vec3(v.x,-v.y,-v.z);
   float l=length(q.xy);
   if(l<WIN+.07){
    float zf=max(-w.z,.25);
    vec2 h=q.xy+w.xy*.75*(q.z-.785+.22)/zf;
    vec2 wp=h*2.6+vec2(fbm(h*2.2+uFlow*.30),fbm(h*2.2-uFlow*.26+7.))*1.7;
    float m=fbm(wp+uFlow*.2);
    vec3 liq=mix(vec3(.001,.010,.075),vec3(.012,.13,.62),smoothstep(.25,.78,m));
    liq*=.65+.55*smoothstep(-.6,.6,h.y);
    liq+=vec3(.05,.22,.6)*uTurb*smoothstep(.5,.85,m)*.8;
    // answer die
    vec2 a=q.xy+w.xy*.75*(q.z-.785+uDepth)/zf;
    float c=cos(uSpin),sn=sin(uSpin); a=mat2(c,-sn,sn,c)*a/(1.-uDepth*.35);
    float t=tri(a,DIE-.03)-.015;
    float soft=.004+uDepth*.10;
    float mask=smoothstep(soft,-soft,t);
    float bevel=smoothstep(-.035,-.012,t);
    vec3 die=mix(vec3(.018,.12,.60),vec3(.035,.20,.80),smoothstep(-.35,.6,a.y));
    die+=bevel*vec3(.05,.20,.50)*(.35+.65*smoothstep(-.3,.4,a.y));
    float ink=texture2D(uTex,a/${SPAN.toFixed(2)}+.5,uDepth*7.).r;
    die=mix(die,vec3(.94,.97,1.),ink);
    float fog=exp(-uDepth*4.2);
    liq=mix(liq,die,mask*fog);
    liq+=vec3(.01,.05,.16)*smoothstep(.55,.9,m)*mask*(1.-ink)*.6;
    // bubbles
    for(int i=0;i<12;i++){float k=float(i);
     float life=fract(uFlow*.16+hash(vec2(k,3.)));
     vec2 c2=vec2((hash(vec2(k,1.))-.5)*1.05+sin(life*9.+k)*.02,life*1.5-.75);
     float rr=.008+.018*hash(vec2(k,9.)); float bd=length(h-c2);
     liq+=vec3(.35,.6,.95)*uTurb*smoothstep(.006,0.,abs(bd-rr))*.8*(1.-mask*fog);}
    liq*=mix(.12,1.,smoothstep(WIN,WIN-.13,l));
    float lip=smoothstep(WIN,WIN+.012,l);
    vec3 bez=vec3(.012)+vec3(.16,.19,.24)*pow(max(0.,1.-abs(l-WIN-.035)/.035),2.)*(.35+.65*smoothstep(-.6,.6,n.y-n.x*.5));
    b=mix(mix(liq,bez,lip),b,smoothstep(WIN+.064,WIN+.07,l));
    gloss=mix(.18,1.,lip);
   }
  }
  // clear coat: soft box, floor bounce, rim
  vec3 R=vec3(2.*n.z*n.xy,2.*n.z*n.z-1.);
  vec2 e=R.xy/(R.z+1.25);
  vec2 bx=abs(e-vec2(-.40,.60))-vec2(.21,.12);
  float box=1.-smoothstep(-.03,.07,length(max(bx,0.))+min(max(bx.x,bx.y),0.)); box*=smoothstep(-.75,-.35,R.z);
  float fr=.012+.75*pow(1.-n.z,4.5);
  vec3 sky=mix(vec3(.5,.62,.74),vec3(.01,.07,.30),uNight);
  b+=box*vec3(.80,.86,.92)*gloss*mix(1.,.55,uNight);
  b+=sky*fr*(.35+.65*smoothstep(-.9,.8,n.y));
  b+=sky*.018*smoothstep(-.2,-1.,R.y)*gloss;
  col=mix(col,b,cover);
 }
 col=pow(max(col,0.),vec3(1./2.2))+(hash(gl_FragCoord.xy)-.5)/255.;
 gl_FragColor=vec4(col,1.);
}`;

const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'high-performance' });
const U = {};
if (gl) {
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s)); return s; };
  const pr = gl.createProgram();
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) console.error(gl.getProgramInfoLog(pr));
  gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1,3,-1,-1,3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.bindAttribLocation(pr, 0, 'a');
  const loc = gl.getAttribLocation(pr, 'a'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  for (const k of ['uRes','uPos','uR','uTime','uFlow','uDepth','uSpin','uTurb','uNight','uListen','uM','uTex']) U[k] = gl.getUniformLocation(pr, k);
  gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); setTimeout(() => location.reload(), 500); });
} else document.body.classList.add('nogl');
function upload() {
  if (!gl) return;
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, tc); gl.generateMipmap(gl.TEXTURE_2D);
}
drawAnswer('Evet.'); upload();

/* ---------- state ---------- */
let state = 'idle', since = performance.now(), timers = [];
const later = (fn, ms) => timers.push(setTimeout(fn, ms));
function go(next) {
  timers.forEach(clearTimeout); timers = [];
  state = next; since = performance.now(); document.body.className = next + (gl ? '' : ' nogl');
}
const setPrompt = (t, h) => { $('title').textContent = t; $('hint').textContent = h; };

const recent = [];
function pick() {
  if (forced) return ANSWERS[(forced - 1) % ANSWERS.length];
  let i; do { i = crypto.getRandomValues(new Uint32Array(1))[0] % ANSWERS.length; } while (recent.includes(i));
  recent.push(i); if (recent.length > 12) recent.shift();
  return ANSWERS[i];
}

const HOLD = 3000, FLIP = reduced ? 700 : 1700;
function idle(nudge) {
  live.textContent = '';
  setPrompt('Aklından bir soru tut', nudge ? 'Parmağını topun üzerinde tut, bırakma' : 'Hazır olunca topa basılı tut');
  go('idle');
  if (nudge) later(() => setPrompt('Aklından bir soru tut', 'Hazır olunca topa basılı tut'), 4000);
}
function hold() {
  setPrompt('Sorunu düşün…', 'Parmağını çekme'); go('holding');
  later(reveal, HOLD);
}
function reveal() {
  const answer = pick(); drawAnswer(answer); upload();
  go('shaking');
  later(() => { go('answer'); later(() => { live.textContent = answer; }, 1200); later(idle, 12500); }, FLIP);
}

/* ---------- input ---------- */
let lock = null, finger = null;
async function stayAwake() { try { if (!lock || lock.released) lock = await navigator.wakeLock.request('screen'); } catch (e) {} }
function onBall(e) {
  const m = Math.min(innerWidth, innerHeight);
  return Math.hypot(e.clientX - innerWidth / 2, innerHeight / 2 - e.clientY - now.y * m) < now.R * m * 1.12;
}
const ball = $('ball');
function press() {
  stayAwake();
  if (state === 'idle') hold();
  else if (state === 'answer' && performance.now() - since > 2500) idle();
}
const release = () => { if (state === 'holding') idle(true); };
ball.addEventListener('pointerdown', e => {
  if (finger !== null || e.button > 0 || (state === 'idle' && !onBall(e))) return;
  finger = e.pointerId; try { ball.setPointerCapture(finger); } catch (err) {}
  press();
});
for (const k of ['pointerup', 'pointercancel', 'lostpointercapture'])
  ball.addEventListener(k, e => { if (e.pointerId === finger) { finger = null; release(); } });
ball.addEventListener('touchstart', e => e.preventDefault(), { passive: false }); // no magnifier or callout on long press
const isKey = e => e.key === ' ' || e.key === 'Enter';
ball.addEventListener('keydown', e => { if (isKey(e)) { e.preventDefault(); if (!e.repeat) press(); } });
ball.addEventListener('keyup', e => { if (isKey(e)) release(); });
document.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('gesturestart', e => e.preventDefault());
document.addEventListener('visibilitychange', () => { finger = null; if (document.hidden && state !== 'idle') idle(); });

/* ---------- motion ---------- */
const now = { R: .29, y: .06, night: 0, listen: 0, turb: .1, depth: 1.4, flow: 0, pitch: 0, amp: 0 };
const ease = t => { t = Math.min(1, Math.max(0, t)); return t * t * t * (t * (t * 6 - 15) + 10); };
let last = performance.now(), scale = Math.min(devicePixelRatio || 1, 2), slow = 0;
function size() {
  const w = Math.round(innerWidth * scale), h = Math.round(innerHeight * scale);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
}
function frame(t) { requestAnimationFrame(frame); tick(t); }
function tick(t) {
  const raw = Math.max(0, t - last); last = t; const dt = Math.min(raw, 50) / 1000, T = t / 1000, age = performance.now() - since;
  if (raw < 200) { slow = slow * .97 + raw * .03; if (slow > 24 && scale > 1) { scale = Math.max(1, scale - .25); slow = 0; } }
  const to = (k, v, speed) => { now[k] += (v - now[k]) * (1 - Math.exp(-dt * speed)); };
  const ans = state === 'answer', shk = state === 'shaking', hld = state === 'holding', k = hld ? Math.min(1, age / HOLD) : 0;
  to('R', ans ? .62 : hld ? .29 + .035 * k : .29, ans ? 3 : 4);
  to('y', ans ? -.03 : .06, 4);
  to('night', ans ? 1 : 0, ans ? 2.6 : 4); to('listen', hld ? .35 + .65 * k : 0, 5);
  to('amp', reduced ? 0 : hld ? .04 + .96 * k * k : shk && age < FLIP * .3 ? 1 : 0, 7);
  to('turb', shk ? 1 : ans ? .12 : .1, shk ? 6 : 1.1);
  now.flow += dt * (.35 + now.turb * 2.6);

  let dx = 0, dy = Math.sin(T * 1.3) * .008 * (ans ? .3 : 1), yaw = Math.sin(T * .7) * .16, roll = Math.sin(T * .9) * .05, tilt = Math.sin(T * .8) * .06;
  const a = now.amp, ms = t % 1e6;
  dx += Math.sin(ms * .031) * .05 * a; dy += Math.sin(ms * .043 + 1) * .028 * a;
  yaw += Math.sin(ms * .031 + .6) * .45 * a; roll += Math.sin(ms * .027) * .25 * a; tilt += Math.sin(ms * .037) * .28 * a;
  if (shk) {
    now.pitch = Math.PI * ease((age / FLIP - .2) / .8);
    now.depth = 1.4;
  } else if (ans) {
    now.pitch = Math.PI; yaw *= .22; tilt *= .35; roll *= .4;
    now.depth = .02 + 1.38 * Math.pow(1 - ease((age - 350) / (reduced ? 900 : 2600)), 1.6);
  } else if (now.pitch > 0) {
    to('depth', 1.4, 6); now.pitch += (Math.PI * 2 - now.pitch) * (1 - Math.exp(-dt * 4));
    if (now.pitch > Math.PI * 2 - .004) now.pitch = 0;
  }
  if (!gl) return;
  size();
  const px = now.pitch + tilt, [cx, sx, cy, sy, cz, sz] = [Math.cos(px), Math.sin(px), Math.cos(yaw), Math.sin(yaw), Math.cos(roll), Math.sin(roll)];
  // Rz(roll) * Ry(yaw) * Rx(pitch), column major
  const m = [cz*cy, sz*cy, -sy,  cz*sy*sx - sz*cx, sz*sy*sx + cz*cx, cy*sx,  cz*sy*cx + sz*sx, sz*sy*cx - cz*sx, cy*cx];
  gl.uniformMatrix3fv(U.uM, false, m);
  gl.uniform2f(U.uRes, canvas.width, canvas.height); gl.uniform2f(U.uPos, dx, now.y + dy);
  gl.uniform1f(U.uR, now.R); gl.uniform1f(U.uTime, T % 1000); gl.uniform1f(U.uFlow, now.flow % 2000);
  gl.uniform1f(U.uDepth, now.depth); gl.uniform1f(U.uSpin, now.depth * 1.5 + Math.sin(T * .6) * .015);
  gl.uniform1f(U.uTurb, now.turb); gl.uniform1f(U.uNight, now.night); gl.uniform1f(U.uListen, now.listen);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}
requestAnimationFrame(frame);
if (location.protocol === 'https:' && 'serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
if (location.hostname === 'localhost') window.__ball = { layout, idle, gl, now, settle() { const t = last; for (let i = 0; i < 240; i++) tick(last + 16); last = t; }, get state() { return state; } };
})();
