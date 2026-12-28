// The flat artwork behind the figures in a hero film (director.js: `s.back`): a Layer (type.js) cut
// into triangles and drawn first of all, filling the screen whatever the camera does. The picture is
// tone mapped and graded after it is drawn (../post.js), so each colour is put through that
// backwards first and comes out as the film asked for it.

import * as THREE from 'three';

// ../post.js: aces(), as rows
const IN = [0.59719, 0.35458, 0.04823, 0.076, 0.90834, 0.01566, 0.0284, 0.13383, 0.83777];
const OUT = [1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602];
const inverse = (m) => {
  const e = new THREE.Matrix3().set(...m).invert().elements;
  return [e[0], e[3], e[6], e[1], e[4], e[7], e[2], e[5], e[8]];
};
const IN1 = inverse(IN);
const OUT1 = inverse(OUT);
const mul = (m, [x, y, z]) => [m[0] * x + m[1] * y + m[2] * z, m[3] * x + m[4] * y + m[5] * z, m[6] * x + m[7] * y + m[8] * z];

const _c = new THREE.Color();

/** The linear light that comes out of the grade `g` (director.js: s.grade) as 0xrrggbb. */
export function ungrade(hex, g) {
  _c.set(hex);
  let c = [_c.r, _c.g, _c.b];
  if (g) {
    c = c.map((v, i) => ((v / g.tint[i] - 0.5) / g.contrast + 0.5));
    const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; // saturation leaves the brightness alone
    c = c.map((v) => l + (v - l) / Math.max(0.05, g.saturation));
  }
  // the curve never quite reaches white
  c = mul(OUT1, c.map((v) => Math.min(0.972, Math.max(0, v))));
  c = c.map((y) => {
    y = Math.min(0.985, Math.max(0, y));
    const a = 1 - 0.983729 * y;
    const b = 0.0245786 - 0.432951 * y;
    return (-b + Math.sqrt(Math.max(0, b * b + 4 * a * (0.000090537 + 0.238081 * y)))) / (2 * a);
  });
  return mul(IN1, c).map((v) => Math.max(0, v * (0.6 / (g ? g.exposure : 1))));
}

const VERT = /* glsl */ `
attribute vec4 aColor;
varying vec4 vColor4;
void main() {
  vColor4 = aColor;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;
const FRAG = /* glsl */ `
varying vec4 vColor4;
void main() {
  gl_FragColor = vColor4;
}
`;

const _v2 = (p) => {
  const out = [];
  for (let i = 0; i < p.length; i += 2) out.push(new THREE.Vector2(p[i], p[i + 1]));
  return out;
};

const inside = (p, x, y) => {
  let odd = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > y !== p[j + 1] > y && x < ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) odd = !odd;
  return odd;
};

export class Backdrop {
  constructor(layer) {
    this.layer = layer;
    this.n = 0;
    this.pos = new Float32Array(3 * 6000);
    this.col = new Float32Array(4 * 6000);
    // opaque as far as the sorting goes, so that it is drawn before everything (renderOrder), but blended all the same
    const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = -1000;
    this.mesh.userData.layer = layer; // the node previews paint the layer itself (tools/lib/filmshot.mjs)
    this.bind();
  }

  bind() {
    const g = this.mesh.geometry;
    g.dispose();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4));
  }

  vert(x, y, c, a) {
    if ((this.n + 1) * 3 > this.pos.length) {
      const grow = (old) => {
        const b = new Float32Array(old.length * 2);
        b.set(old);
        return b;
      };
      this.pos = grow(this.pos);
      this.col = grow(this.col);
      this.bind();
    }
    const i = this.n++;
    this.pos[i * 3] = x / this.layer.w;
    this.pos[i * 3 + 1] = y / 50;
    this.col[i * 4] = c[0];
    this.col[i * 4 + 1] = c[1];
    this.col[i * 4 + 2] = c[2];
    this.col[i * 4 + 3] = a;
  }

  /** Cut this frame's shapes; `grade` is what they will be seen through. */
  update(grade) {
    this.n = 0;
    const seen = new Map();
    const light = (hex) => {
      if (!seen.has(hex)) seen.set(hex, ungrade(hex, grade));
      return seen.get(hex);
    };
    for (const op of this.layer.ops) {
      if (op.line !== null && op.lineW > 0) this.stroke(op, light(op.line));
      const c0 = light(op.color);
      const c1 = op.to === null ? null : light(op.to);
      let lo = 0;
      let hi = 1;
      if (c1) {
        lo = Infinity;
        hi = -Infinity;
        for (const p of op.pts) for (let i = 1; i < p.length; i += 2) (lo = Math.min(lo, p[i])), (hi = Math.max(hi, p[i]));
      }
      const at = (x, y) => {
        if (!c1) return this.vert(x, y, c0, op.alpha);
        const k = (hi - y) / Math.max(1e-6, hi - lo);
        this.vert(x, y, [c0[0] + (c1[0] - c0[0]) * k, c0[1] + (c1[1] - c0[1]) * k, c0[2] + (c1[2] - c0[2]) * k], op.alpha);
      };
      if (op.fan) {
        const p = op.pts[0];
        for (let i = 2; i + 3 < p.length; i += 2) {
          at(p[0], p[1]);
          at(p[i], p[i + 1]);
          at(p[i + 2], p[i + 3]);
        }
        continue;
      }
      // an outline that starts inside the first one is a hole in it; any other is a piece of its own (the dot of a !)
      const rings = op.pts.map(_v2);
      const holes = rings.slice(1).filter((r) => inside(op.pts[0], r[0].x, r[0].y));
      for (const piece of [[rings[0], holes], ...rings.slice(1).filter((r) => !holes.includes(r)).map((r) => [r, []])]) {
        const all = [piece[0], ...piece[1]].flat();
        for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(piece[0], piece[1])) for (const v of [all[a], all[b], all[c]]) at(v.x, v.y);
      }
    }
    const g = this.mesh.geometry;
    g.setDrawRange(0, this.n);
    g.attributes.position.needsUpdate = true;
    g.attributes.aColor.needsUpdate = true;
    this.mesh.visible = this.n > 0;
  }

  /** A line round every outline of a shape, with round corners. */
  stroke(op, c) {
    const w = op.lineW;
    for (const p of op.pts) {
      const m = p.length / 2;
      for (let i = 0; i < m; i++) {
        const x0 = p[i * 2];
        const y0 = p[i * 2 + 1];
        const j = (i + 1) % m;
        const x1 = p[j * 2];
        const y1 = p[j * 2 + 1];
        const l = Math.hypot(x1 - x0, y1 - y0) || 1;
        const nx = (-(y1 - y0) / l) * w;
        const ny = ((x1 - x0) / l) * w;
        for (const [x, y] of [[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 + nx, y0 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]]) this.vert(x, y, c, op.alpha);
        for (let k = 0; k < 8; k++) {
          this.vert(x0, y0, c, op.alpha);
          for (const a of [(k / 8) * Math.PI * 2, ((k + 1) / 8) * Math.PI * 2]) this.vert(x0 + Math.cos(a) * w, y0 + Math.sin(a) * w, c, op.alpha);
        }
      }
    }
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
