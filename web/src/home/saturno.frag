#version 300 es
precision highp float;
uniform vec2 uRes;
uniform vec4 uCard;
uniform float uCorner;
uniform float uVer;
uniform vec2 uC;
uniform float uR;
uniform float uT;
uniform float uN;
uniform vec3 uU;
uniform vec3 uV;
uniform vec3 uW;
uniform float uS[28];
uniform vec4 uLuna[3];
uniform vec4 uFoco;
uniform sampler2D uHoras;
out vec4 o;

const float TAU = 6.2831853;
const float CAM = 9.;
const float GRUESO = .075;

float azar(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float ruido(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(azar(i), azar(i + vec2(1, 0)), f.x), mix(azar(i + vec2(0, 1)), azar(i + vec2(1, 1)), f.x), f.y);
}

vec3 cielo(vec2 p, float astros) {
  float seda = ruido(vec2(p.x * 1.6 - p.y * 1.1, p.y * 2.6 + p.x) + vec2(uT * .018, -uT * .012));
  float ancha = smoothstep(.55, 1.5, uCard.z / uCard.w);
  float g = p.x * mix(.26, .86, ancha) + p.y * mix(.90, .44, ancha) + (seda - .5) * .24;
  vec3 d = mix(vec3(.05, .27, .78), vec3(.22, .50, .95), smoothstep(.05, .58, g));
  d = mix(d, vec3(.62, .57, .83), smoothstep(.50, .78, g));
  d = mix(d, vec3(1., .56, .43), smoothstep(.70, 1.02, g));
  d = mix(d, vec3(1., .80, .60), smoothstep(1.0, 1.32, g));
  vec3 n = mix(vec3(.030, .042, .098), vec3(.065, .120, .310), smoothstep(.0, .62, g));
  n = mix(n, vec3(.29, .15, .30), smoothstep(.60, .92, g));
  n = mix(n, vec3(.83, .30, .20), smoothstep(.84, 1.12, g));
  n = mix(n, vec3(1., .62, .40), smoothstep(1.08, 1.34, g));
  vec2 q = p * vec2(uCard.z / uCard.w, 1.) * 34.;
  vec2 celda = floor(q);
  float h = azar(celda);
  vec2 lugar = fract(q) - .5 - (vec2(azar(celda + 7.), azar(celda + 13.)) - .5) * .7;
  float brillo = step(.86, h) * smoothstep(.055, .0, length(lugar)) * (.45 + .55 * sin(uT * (.6 + h) + h * 40.));
  n += astros * brillo * .8 * (1. - smoothstep(.7, 1., g));
  float medio = 4. * uN * (1. - uN);
  vec3 c = mix(d, n, smoothstep(0., 1., uN));
  return mix(c, mix(vec3(.30, .16, .42), vec3(1., .47, .27), smoothstep(.2, 1., g)), medio * .55);
}

vec2 aCielo(vec2 p) {
  return (vec2(uC.x + p.x * uR, uC.y - p.y * uR) - uCard.xy) / uCard.zw;
}

vec3 luz() { return normalize(vec3(-.55, .72, .66)); }

vec3 naranja() { return mix(vec3(.985, .43, .23), vec3(1., .50, .25), uN); }

float ranura(vec2 q, out float s, out vec2 lugar, out float n) {
  float radio = length(q);
  float f = (atan(q.y, q.x) / TAU + .5) * 28.;
  n = min(floor(f), 27.);
  s = uS[int(n)];
  lugar = vec2((f - n - .5) / 28. * TAU * 1.72, radio - 1.72);
  vec2 b = vec2(.174, .137);
  vec2 k = abs(lugar) - b + .072;
  return length(max(k, 0.)) + min(max(k.x, k.y), 0.) - .072;
}

vec4 capa(vec3 ro, vec3 rd, float h, float px, float letra) {
  float t = (h - dot(ro, uW)) / dot(rd, uW);
  vec3 x = ro + rd * t;
  vec2 q = vec2(dot(x, uU), dot(x, uV));
  float s, n;
  vec2 lugar;
  float d = ranura(q, s, lugar, n);
  float cubre = 1. - smoothstep(-px, px, d);
  if (cubre <= 0.) return vec4(0);
  float tibio = clamp(s * 2., 0., 1.);
  float lleno = clamp(s * 2. - 1., 0., 1.);
  vec3 l = luz();
  vec3 afuera = normalize(x - uW * dot(x, uW));
  float borde = smoothstep(-.036, -.004, d);
  float canto = borde * pow(max(0., dot(normalize(afuera * sign(lugar.y) + uW * .7), l)), 1.4);
  float barrido = pow(max(0., dot(reflect(rd, normalize(uW + afuera * .10)), normalize(vec3(.30, .84, .45)))), 22.);
  vec3 vidrio = mix(vec3(.90, .94, 1.), vec3(.48, .56, .78), uN);
  vec3 crema = mix(vec3(1., .865, .785), vec3(.93, .70, .60), uN);
  vec3 c = mix(mix(vidrio, crema, tibio), naranja() + vec3(.02, .10, .08) * (.5 - lugar.y * 3.), lleno);
  float alfa = mix(mix(.34, .20, uN), .95, tibio);
  if (letra < .5) return vec4(mix(vidrio * .86, c * vec3(.80, .64, .58), tibio), mix(.085, 1., tibio) * cubre);
  c += canto * mix(.42, .34, uN) + barrido * mix(.30, .22, uN);
  alfa = clamp(alfa + borde * mix(.30, .26, uN) * (1. - tibio) + canto * .3 + barrido * .2, 0., 1.);
  float tinta = texture(uHoras, (vec2(mod(n, 4.), floor(n / 4.)) + vec2(lugar.x / .348 + .5, lugar.y / .246 + .5)) / vec2(4., 7.)).r;
  tinta *= step(abs(lugar.x), .172) * step(abs(lugar.y), .118) * letra * smoothstep(.25, .5, s) * smoothstep(-.55, .15, x.z);
  c = mix(c, mix(mix(vec3(.74, .24, .08), vec3(.42, .11, .05), uN), vec3(1.), lleno), tinta);
  return vec4(c, alfa * cubre);
}

float aro(vec3 ro, vec3 rd, float r, float w) {
  float t = -dot(ro, uW) / dot(rd, uW);
  float l = length(ro + rd * t);
  float e = fwidth(l) * 1.1;
  if (t < 0. || l > r + .5) return 0.;
  return 1. - smoothstep(w, w + min(e, .2), abs(l - r));
}

float lejos(vec3 ro, vec3 rd, float h) {
  vec3 x = ro + rd * (h - dot(ro, uW)) / dot(rd, uW);
  return length(x - uW * dot(x, uW));
}

vec4 sobre(vec4 a, vec4 b) {
  float k = a.a + b.a * (1. - a.a);
  return vec4((a.rgb * a.a + b.rgb * b.a * (1. - a.a)) / max(k, 1e-4), k);
}

vec4 anillo(vec3 ro, vec3 rd, float px) {
  float cerca = lejos(ro, rd, 0.), bajo = lejos(ro, rd, -GRUESO);
  if (max(cerca, bajo) < 1.56 || min(cerca, bajo) > 1.88) return vec4(0);
  vec4 r = vec4(0);
  for (int j = 0; j < 7; j++) {
    vec4 p = capa(ro, rd, -GRUESO + float(j) * GRUESO / 7., px, 0.);
    r = sobre(p, r);
  }
  return sobre(capa(ro, rd, 0., px, 1.), r);
}

vec2 difuso(vec2 q) {
  float radio = length(q);
  float f = (atan(q.y, q.x) / TAU + .5) * 28. - .5;
  float i = floor(f), k = f - i;
  k = k * k * (3. - 2. * k);
  float s = mix(uS[int(mod(i + 28., 28.))], uS[int(mod(i + 1., 28.))], k);
  float g = (radio - 1.72) / .21;
  return vec2(smoothstep(.2, .9, s), 1.) * exp(-g * g);
}

vec3 planeta(vec3 rd, vec3 n, vec2 p, vec2 f) {
  vec3 l = luz();
  vec3 g = vec3(ruido(f * .55), ruido(f * .55 + 31.7), ruido(f * .55 + 77.1)) - .5;
  vec3 m = normalize(n + g * .10);
  float cosi = max(0., -dot(rd, n));
  float claro = dot(m, l) * .5 + .5;
  vec3 baja = mix(vec3(.93, .44, .35), vec3(.34, .12, .20), uN);
  vec3 media = mix(vec3(.99, .66, .52), vec3(.80, .36, .27), uN);
  vec3 alta = mix(vec3(1., .885, .80), vec3(1., .74, .58), uN);
  vec3 c = mix(baja, media, smoothstep(.06, .62, claro));
  c = mix(c, alta, smoothstep(.52, 1.0, claro));

  vec3 fondo = cielo(clamp(aCielo(p * 1.7 + g.xy * .10), vec2(-.1), vec2(1.15)), 0.);
  c = mix(c, fondo * mix(1.04, 1.2, uN) + mix(.10, .02, uN), mix(.34, .22, uN));
  c += vec3(1., .50, .27) * uN * .20 * pow(cosi, 1.6);

  vec3 rl = normalize(vec3(p * .84 + g.xy * .016, -CAM));
  vec3 x = vec3(0, 0, CAM) + rl * (-uW.z * CAM / dot(rl, uW));
  if (x.z < 0.) {
    vec2 v = difuso(vec2(dot(x, uU), dot(x, uV)));
    c = mix(c, mix(alta, naranja(), v.x), v.y * mix(.26, .62, v.x));
  }

  float ts = -dot(n, uW) / dot(l, uW);
  if (ts > 0.) {
    vec3 y = n + l * ts;
    float d = (length(y) - 1.72) / .22;
    c *= 1. - exp(-d * d) * mix(.13, .22, uN);
  }

  vec3 hf = uFoco.xyz - n;
  c += naranja() * uFoco.w * (.50 * max(0., dot(normalize(hf), m)) + .10) / (1. + dot(hf, hf) * 3.2);

  vec3 r = reflect(rd, m);
  c += pow(max(0., dot(r, l)), 5.) * mix(.07, .09, uN);
  vec3 a = normalize(vec3(-.46, .66, .60)), u = normalize(cross(vec3(0, 1, 0), a)), w = cross(a, u);
  vec3 rn = reflect(rd, n);
  vec2 k = vec2(dot(rn, u), dot(rn, w)) / max(.001, dot(rn, a));
  c += smoothstep(.80, .10, abs(k.x + k.y * .25)) * smoothstep(.50, .06, abs(k.y)) * step(0., dot(rn, a)) * mix(.075, .07, uN);

  float filo = pow(1. - cosi, 2.6);
  vec3 frio = mix(vec3(1., .97, .95), vec3(.46, .56, .95), uN);
  vec3 calido = mix(vec3(1., .80, .66), vec3(1., .46, .26), uN);
  c += filo * mix(calido, frio, smoothstep(-.6, .6, n.y - n.x * .8)) * mix(.30, .60, uN);
  c += (azar(floor(f)) - .5) * mix(.030, .038, uN);
  return c;
}

void main() {
  vec2 f = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  vec2 k = abs(f - uCard.xy - uCard.zw * .5) - uCard.zw * .5 + uCorner;
  float dc = length(max(k, 0.)) + min(max(k.x, k.y), 0.) - uCorner;
  float carta = (1. - smoothstep(-.7, .7, dc)) * uVer;
  vec2 p = (f - uC) / uR * vec2(1, -1);
  float px = 1.1 / uR;
  vec3 ro = vec3(0, 0, CAM);
  vec3 rd = normalize(vec3(p, -CAM));
  vec4 col = vec4(cielo((f - uCard.xy) / uCard.zw, 1.), 1.) * carta;

  float t = -dot(ro, uW) / dot(rd, uW);
  vec4 an = anillo(ro, rd, px);
  vec3 blanco = mix(vec3(1.), vec3(.80, .86, 1.), uN);
  float dentro = aro(ro, rd, 1.30, .008);
  float orbita = aro(ro, rd, 2.36, .005);
  float cerca2 = length(p);
  float resplandor = exp(-max(0., cerca2 - 1.) * 2.6) * mix(.20, .26, uN);
  an = sobre(an, vec4(blanco, dentro * mix(.78, .5, uN)));
  an = sobre(an, vec4(blanco, orbita * mix(.42, .30, uN)));

  float b = dot(ro, rd);
  float cerca = length(ro - rd * b);
  float disco = 1. - smoothstep(1. - px, 1. + px, cerca);
  bool delante = t < -b;

  col.rgb = mix(col.rgb, mix(vec3(1., .80, .68), vec3(1., .44, .26), uN) * col.a, resplandor * (1. - disco));
  if (!delante) col = vec4(an.rgb * an.a, an.a) + col * (1. - an.a);

  for (int j = 0; j < 3; j++) {
    vec4 z = uLuna[j];
    if (z.w > 0.) continue;
    vec2 e = (f - z.xy) / z.z;
    float m = 1. - smoothstep(1. - 1.2 / z.z, 1. + 1.2 / z.z, length(e));
    col = mix(col, vec4(mix(vec3(1., .86, .76), vec3(.70, .62, .98), float(j) * .5) * (.72 + .42 * dot(vec3(e.x, -e.y, sqrt(max(0., 1. - dot(e, e)))), luz())), 1.), m);
  }

  if (disco > 0.) {
    vec3 n = normalize(ro + rd * (-b - sqrt(max(0., 1. - cerca * cerca))));
    col = mix(col, vec4(planeta(rd, n, p, f), 1.), disco);
  }

  if (delante) {
    float sombra = an.a * disco;
    col.rgb *= 1. - sombra * .10;
    col = vec4(an.rgb * an.a, an.a) + col * (1. - an.a);
  }

  for (int j = 0; j < 3; j++) {
    vec4 z = uLuna[j];
    if (z.w <= 0.) continue;
    vec2 e = (f - z.xy) / z.z;
    float m = 1. - smoothstep(1. - 1.2 / z.z, 1. + 1.2 / z.z, length(e));
    col = mix(col, vec4(mix(vec3(1., .86, .76), vec3(.70, .62, .98), float(j) * .5) * (.72 + .42 * dot(vec3(e.x, -e.y, sqrt(max(0., 1. - dot(e, e)))), luz())), 1.), m);
  }

  col.rgb += (azar(f + fract(uT)) - .5) / 255. * col.a;
  o = clamp(col, 0., 1.);
}
