// SPDX-License-Identifier: Apache-2.0
// The moving colour behind the glass: slow blue streaks that surge once when the step changes, then settle.
// It is decoration only. Without WebGL the panel keeps its plain background, and with reduced motion it is a still picture.
const VERT = "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}";
const FRAG = `precision highp float;
uniform vec2 r;uniform float t,w,l;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+1.),f.x),f.y);}
float f(vec2 p){return n(p)*.55+n(p*2.1+3.)*.3+n(p*4.3+7.)*.15;}
void main(){
  vec2 u=gl_FragCoord.xy/r.y;
  vec2 q=vec2(.68*u.x+.73*u.y,-.73*u.x+.68*u.y);
  vec2 b=vec2(f(q*vec2(.9,2.2)+t*.05),f(q*vec2(.8,2.)+9.-t*.04))-.5;
  q+=b*(.55+w*.5);
  float band=f(vec2(q.x*.8-t*.05,q.y*2.3+t*.03));
  float s=sin((q.y+b.x*.4)*70.+f(q*3.)*9.)*.5+.5;
  float v=smoothstep(.22,.72,band+w*.16*sin(u.y*7.-t*3.))+(s-.5)*.13;
  vec3 deep=vec3(.031,.051,.078),navy=vec3(.102,.361,.675),blue=vec3(.141,.459,.769),sky=vec3(.243,.639,.882),foam=vec3(.847,.961,.953);
  vec3 c=mix(deep,navy,smoothstep(.1,.38,v));
  c=mix(c,blue,smoothstep(.34,.52,v));c=mix(c,sky,smoothstep(.48,.7,v));c=mix(c,foam,smoothstep(.68,.98,v));
  vec3 day=mix(foam,sky,smoothstep(.25,.95,v));
  c=mix(c,day,l)+(h(gl_FragCoord.xy)-.5)*.03;
  gl_FragColor=vec4(c,1.);
}`;

export function createTide(canvas) {
  const gl = canvas.getContext("webgl", { antialias: false, powerPreference: "low-power" });
  const idle = { surge() {} };
  if (!gl) return idle;
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return idle;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, "p");
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const [size, time, wave, light] = ["r", "t", "w", "l"].map((k) => gl.getUniformLocation(program, k));

  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const began = performance.now();
  let swell = 0,
    last = 0,
    queued = 0;
  function draw(now) {
    queued = 0;
    // Thirty frames a second at half size is enough behind frosted glass, and is light on a phone.
    if (calm.matches || now - last > 32) {
      last = now;
      const w = Math.max(1, Math.round(canvas.clientWidth * 0.5)),
        h = Math.max(1, Math.round(canvas.clientHeight * 0.5));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
      swell *= 0.95;
      gl.uniform2f(size, w, h);
      gl.uniform1f(time, calm.matches ? 12 : 12 + (now - began) / 1000);
      gl.uniform1f(wave, calm.matches ? 0 : swell);
      gl.uniform1f(light, document.documentElement.dataset.theme === "dark" ? 0 : 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    if (!calm.matches) queue();
  }
  function queue() {
    if (!queued && !document.hidden) queued = requestAnimationFrame(draw);
  }
  document.addEventListener("visibilitychange", queue);
  calm.addEventListener("change", queue);
  new ResizeObserver(queue).observe(canvas);
  new MutationObserver(queue).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  queue();
  return {
    surge() {
      swell = 1;
      queue();
    },
  };
}
