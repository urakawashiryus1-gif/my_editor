// === 自動生成ファイル: build.mjs が js/*.js を束ねたもの。直接編集しないこと。 ===
// 元ソースは js/ 以下のモジュール。再生成: node build.mjs
(function(){
'use strict';

/* ---- js/easing.js ---- */
// easing.js — イージング関数群。t は 0..1 を受け取り 0..1 を返す。
const Easings = {
  linear: (t) => t,
  easeInQuad: (t) => t * t,
  easeOutQuad: (t) => t * (2 - t),
  easeInOutQuad: (t) => (t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t),
  easeInCubic: (t) => t * t * t,
  easeOutCubic: (t) => --t * t * t + 1,
  easeInOutCubic: (t) =>
    t < 0.5 ? 4 * t * t * t : (t - 1) * (2 * t - 2) * (2 * t - 2) + 1,
  easeOutBack: (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  easeOutElastic: (t) => {
    const c4 = (2 * Math.PI) / 3;
    if (t === 0) return 0;
    if (t === 1) return 1;
    return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
  },
  easeOutBounce: (t) => {
    const n1 = 7.5625;
    const d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
    if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
    return n1 * (t -= 2.625 / d1) * t + 0.984375;
  },
};
const EASING_NAMES = Object.keys(Easings);

// 0..1 のローカル時間に対してイージングを適用して返す
function applyEasing(name, t) {
  const fn = Easings[name] || Easings.linear;
  return fn(Math.min(1, Math.max(0, t)));
}

// a から b へ p(0..1) で線形補間
function lerp(a, b, p) {
  return a + (b - a) * p;
}


/* ---- js/gif-encoder.js ---- */
// gif-encoder.js — 依存なしの軽量アニメーションGIFエンコーダ。
// NeuQuant による色数削減 + LZW 圧縮。worker や CDN に依存しない。
// 使い方:
//   const enc = new GIFEncoder(width, height);
//   enc.setDelay(ms); enc.setRepeat(0); enc.start();
//   enc.addFrame(ctx);  // CanvasRenderingContext2D
//   const bytes = enc.finish(); // Uint8Array

// ---- NeuQuant (Anthony Dekker のアルゴリズムの移植版) ----
class NeuQuant {
  constructor(pixels, sample) {
    this.netsize = 256;
    this.prime1 = 499; this.prime2 = 491; this.prime3 = 487; this.prime4 = 503;
    this.minpicturebytes = 3 * this.prime4;
    this.maxnetpos = this.netsize - 1;
    this.netbiasshift = 4;
    this.ncycles = 100;
    this.intbiasshift = 16;
    this.intbias = 1 << this.intbiasshift;
    this.gammashift = 10;
    this.betashift = 10;
    this.beta = this.intbias >> this.betashift;
    this.betagamma = this.intbias << (this.gammashift - this.betashift);
    this.initrad = this.netsize >> 3;
    this.radiusbiasshift = 6;
    this.radiusbias = 1 << this.radiusbiasshift;
    this.initradius = this.initrad * this.radiusbias;
    this.radiusdec = 30;
    this.alphabiasshift = 10;
    this.initalpha = 1 << this.alphabiasshift;
    this.radbiasshift = 8;
    this.radbias = 1 << this.radbiasshift;
    this.alpharadbshift = this.alphabiasshift + this.radbiasshift;
    this.alpharadbias = 1 << this.alpharadbshift;

    this.pixels = pixels;
    this.samplefac = sample;
    this.network = [];
    this.netindex = new Int32Array(256);
    this.bias = new Int32Array(this.netsize);
    this.freq = new Int32Array(this.netsize);
    this.radpower = new Int32Array(this.netsize >> 3);

    for (let i = 0; i < this.netsize; i++) {
      const v = (i << (this.netbiasshift + 8)) / this.netsize;
      this.network[i] = new Float64Array([v, v, v, 0]);
      this.freq[i] = this.intbias / this.netsize;
      this.bias[i] = 0;
    }
  }

  buildColormap() { this.learn(); this.unbiasnet(); this.inxbuild(); }

  getColormap() {
    const map = [];
    const index = [];
    for (let i = 0; i < this.netsize; i++) index[this.network[i][3]] = i;
    let k = 0;
    for (let l = 0; l < this.netsize; l++) {
      const j = index[l];
      map[k++] = this.network[j][0] & 0xff;
      map[k++] = this.network[j][1] & 0xff;
      map[k++] = this.network[j][2] & 0xff;
    }
    return map;
  }

  unbiasnet() {
    for (let i = 0; i < this.netsize; i++) {
      this.network[i][0] >>= this.netbiasshift;
      this.network[i][1] >>= this.netbiasshift;
      this.network[i][2] >>= this.netbiasshift;
      this.network[i][3] = i;
    }
  }

  altersingle(alpha, i, b, g, r) {
    this.network[i][0] -= (alpha * (this.network[i][0] - b)) / this.initalpha;
    this.network[i][1] -= (alpha * (this.network[i][1] - g)) / this.initalpha;
    this.network[i][2] -= (alpha * (this.network[i][2] - r)) / this.initalpha;
  }

  alterneigh(radius, i, b, g, r) {
    const lo = Math.abs(i - radius);
    const hi = Math.min(i + radius, this.netsize);
    let j = i + 1, k = i - 1, m = 1;
    while (j < hi || k > lo) {
      const a = this.radpower[m++];
      if (j < hi) {
        const p = this.network[j++];
        p[0] -= (a * (p[0] - b)) / this.alpharadbias;
        p[1] -= (a * (p[1] - g)) / this.alpharadbias;
        p[2] -= (a * (p[2] - r)) / this.alpharadbias;
      }
      if (k > lo) {
        const p = this.network[k--];
        p[0] -= (a * (p[0] - b)) / this.alpharadbias;
        p[1] -= (a * (p[1] - g)) / this.alpharadbias;
        p[2] -= (a * (p[2] - r)) / this.alpharadbias;
      }
    }
  }

  contest(b, g, r) {
    let bestd = ~(1 << 31), bestbiasd = bestd, bestpos = -1, bestbiaspos = bestpos;
    for (let i = 0; i < this.netsize; i++) {
      const n = this.network[i];
      let dist = Math.abs(n[0] - b) + Math.abs(n[1] - g) + Math.abs(n[2] - r);
      if (dist < bestd) { bestd = dist; bestpos = i; }
      const biasdist = dist - ((this.bias[i]) >> (this.intbiasshift - this.netbiasshift));
      if (biasdist < bestbiasd) { bestbiasd = biasdist; bestbiaspos = i; }
      const betafreq = this.freq[i] >> this.betashift;
      this.freq[i] -= betafreq;
      this.bias[i] += betafreq << this.gammashift;
    }
    this.freq[bestpos] += this.beta;
    this.bias[bestpos] -= this.betagamma;
    return bestbiaspos;
  }

  inxbuild() {
    let previouscol = 0, startpos = 0;
    for (let i = 0; i < this.netsize; i++) {
      const p = this.network[i];
      let smallpos = i, smallval = p[1];
      for (let j = i + 1; j < this.netsize; j++) {
        const q = this.network[j];
        if (q[1] < smallval) { smallpos = j; smallval = q[1]; }
      }
      const q = this.network[smallpos];
      if (i !== smallpos) {
        for (let t = 0; t < 4; t++) { const tmp = q[t]; q[t] = p[t]; p[t] = tmp; }
      }
      if (smallval !== previouscol) {
        this.netindex[previouscol] = (startpos + i) >> 1;
        for (let j = previouscol + 1; j < smallval; j++) this.netindex[j] = i;
        previouscol = smallval; startpos = i;
      }
    }
    this.netindex[previouscol] = (startpos + this.maxnetpos) >> 1;
    for (let j = previouscol + 1; j < 256; j++) this.netindex[j] = this.maxnetpos;
  }

  learn() {
    const lengthcount = this.pixels.length;
    const alphadec = 30 + (this.samplefac - 1) / 3;
    const samplepixels = lengthcount / (3 * this.samplefac);
    let delta = ~~(samplepixels / this.ncycles);
    let alpha = this.initalpha;
    let radius = this.initradius;
    let rad = radius >> this.radiusbiasshift;
    if (rad <= 1) rad = 0;
    for (let i = 0; i < rad; i++)
      this.radpower[i] = alpha * (((rad * rad - i * i) * this.radbias) / (rad * rad));
    let step;
    if (lengthcount < this.minpicturebytes) { this.samplefac = 1; step = 3; }
    else if (lengthcount % this.prime1 !== 0) step = 3 * this.prime1;
    else if (lengthcount % this.prime2 !== 0) step = 3 * this.prime2;
    else if (lengthcount % this.prime3 !== 0) step = 3 * this.prime3;
    else step = 3 * this.prime4;
    let pix = 0, i = 0;
    while (i < samplepixels) {
      const b = (this.pixels[pix] & 0xff) << this.netbiasshift;
      const g = (this.pixels[pix + 1] & 0xff) << this.netbiasshift;
      const r = (this.pixels[pix + 2] & 0xff) << this.netbiasshift;
      const j = this.contest(b, g, r);
      this.altersingle(alpha, j, b, g, r);
      if (rad !== 0) this.alterneigh(rad, j, b, g, r);
      pix += step;
      if (pix >= lengthcount) pix -= lengthcount;
      i++;
      if (delta === 0) delta = 1;
      if (i % delta === 0) {
        alpha -= alpha / alphadec;
        radius -= radius / this.radiusdec;
        rad = radius >> this.radiusbiasshift;
        if (rad <= 1) rad = 0;
        for (let k = 0; k < rad; k++)
          this.radpower[k] = alpha * (((rad * rad - k * k) * this.radbias) / (rad * rad));
      }
    }
  }

  map(b, g, r) {
    let bestd = 1000, best = -1;
    let i = this.netindex[g], j = i - 1;
    while (i < this.netsize || j >= 0) {
      if (i < this.netsize) {
        const p = this.network[i];
        let dist = p[1] - g;
        if (dist >= bestd) i = this.netsize;
        else {
          i++;
          if (dist < 0) dist = -dist;
          let a = p[0] - b; if (a < 0) a = -a; dist += a;
          if (dist < bestd) {
            a = p[2] - r; if (a < 0) a = -a; dist += a;
            if (dist < bestd) { bestd = dist; best = p[3]; }
          }
        }
      }
      if (j >= 0) {
        const p = this.network[j];
        let dist = g - p[1];
        if (dist >= bestd) j = -1;
        else {
          j--;
          if (dist < 0) dist = -dist;
          let a = p[0] - b; if (a < 0) a = -a; dist += a;
          if (dist < bestd) {
            a = p[2] - r; if (a < 0) a = -a; dist += a;
            if (dist < bestd) { bestd = dist; best = p[3]; }
          }
        }
      }
    }
    return best;
  }
}

// ---- LZW エンコーダ (GIF 仕様) ----
class LZWEncoder {
  constructor(width, height, pixels, colorDepth) {
    this.EOF = -1;
    this.imgW = width; this.imgH = height; this.pixAry = pixels;
    this.initCodeSize = Math.max(2, colorDepth);
    this.accum = new Uint8Array(256);
    this.htab = new Int32Array(5003);
    this.codetab = new Int32Array(5003);
    this.cur_accum = 0; this.cur_bits = 0; this.a_count = 0;
    this.free_ent = 0; this.maxcode = 0; this.clear_flg = false;
    this.g_init_bits = 0; this.ClearCode = 0; this.EOFCode = 0;
    this.remaining = 0; this.curPixel = 0;
    this.BITS = 12; this.HSIZE = 5003;
    this.masks = [0x0000,0x0001,0x0003,0x0007,0x000F,0x001F,0x003F,0x007F,0x00FF,
      0x01FF,0x03FF,0x07FF,0x0FFF,0x1FFF,0x3FFF,0x7FFF,0xFFFF];
  }
  encode(out) {
    out.writeByte(this.initCodeSize);
    this.remaining = this.imgW * this.imgH;
    this.curPixel = 0;
    this.compress(this.initCodeSize + 1, out);
    out.writeByte(0);
  }
  compress(init_bits, out) {
    let fcode, c, i, ent, disp, hsize_reg, hshift;
    this.g_init_bits = init_bits;
    this.clear_flg = false;
    this.n_bits = this.g_init_bits;
    this.maxcode = this.MAXCODE(this.n_bits);
    this.ClearCode = 1 << (init_bits - 1);
    this.EOFCode = this.ClearCode + 1;
    this.free_ent = this.ClearCode + 2;
    this.a_count = 0;
    ent = this.nextPixel();
    hshift = 0;
    for (fcode = this.HSIZE; fcode < 65536; fcode *= 2) hshift++;
    hshift = 8 - hshift;
    hsize_reg = this.HSIZE;
    this.clHash(hsize_reg);
    this.output(this.ClearCode, out);
    outer: while ((c = this.nextPixel()) !== this.EOF) {
      fcode = (c << this.BITS) + ent;
      i = (c << hshift) ^ ent;
      if (this.htab[i] === fcode) { ent = this.codetab[i]; continue; }
      else if (this.htab[i] >= 0) {
        disp = hsize_reg - i; if (i === 0) disp = 1;
        do {
          if ((i -= disp) < 0) i += hsize_reg;
          if (this.htab[i] === fcode) { ent = this.codetab[i]; continue outer; }
        } while (this.htab[i] >= 0);
      }
      this.output(ent, out);
      ent = c;
      if (this.free_ent < 1 << this.BITS) {
        this.codetab[i] = this.free_ent++;
        this.htab[i] = fcode;
      } else this.clBlock(out);
    }
    this.output(ent, out);
    this.output(this.EOFCode, out);
  }
  MAXCODE(n) { return (1 << n) - 1; }
  nextPixel() {
    if (this.remaining === 0) return this.EOF;
    this.remaining--;
    return this.pixAry[this.curPixel++] & 0xff;
  }
  output(code, out) {
    this.cur_accum &= this.masks[this.cur_bits];
    if (this.cur_bits > 0) this.cur_accum |= code << this.cur_bits;
    else this.cur_accum = code;
    this.cur_bits += this.n_bits;
    while (this.cur_bits >= 8) {
      this.charOut(this.cur_accum & 0xff, out);
      this.cur_accum >>= 8; this.cur_bits -= 8;
    }
    if (this.free_ent > this.maxcode || this.clear_flg) {
      if (this.clear_flg) {
        this.maxcode = this.MAXCODE(this.n_bits = this.g_init_bits);
        this.clear_flg = false;
      } else {
        this.n_bits++;
        this.maxcode = this.n_bits === this.BITS ? 1 << this.BITS : this.MAXCODE(this.n_bits);
      }
    }
    if (code === this.EOFCode) {
      while (this.cur_bits > 0) {
        this.charOut(this.cur_accum & 0xff, out);
        this.cur_accum >>= 8; this.cur_bits -= 8;
      }
      this.flushChar(out);
    }
  }
  clBlock(out) { this.clHash(this.HSIZE); this.free_ent = this.ClearCode + 2; this.clear_flg = true; this.output(this.ClearCode, out); }
  clHash(hsize) { for (let i = 0; i < hsize; ++i) this.htab[i] = -1; }
  charOut(c, out) { this.accum[this.a_count++] = c; if (this.a_count >= 254) this.flushChar(out); }
  flushChar(out) { if (this.a_count > 0) { out.writeByte(this.a_count); out.writeBytes(this.accum, 0, this.a_count); this.a_count = 0; } }
}

class ByteArray {
  constructor() { this.data = []; }
  writeByte(v) { this.data.push(v & 0xff); }
  writeBytes(arr, off = 0, len = arr.length) { for (let i = 0; i < len; i++) this.data.push(arr[off + i] & 0xff); }
  writeUTF(s) { for (let i = 0; i < s.length; i++) this.data.push(s.charCodeAt(i) & 0xff); }
  getData() { return Uint8Array.from(this.data); }
}
class GIFEncoder {
  constructor(width, height) {
    this.width = width; this.height = height;
    this.delay = 100; this.repeat = 0; this.sample = 10;
    this.out = new ByteArray();
    this.started = false; this.firstFrame = true;
    this.transIndex = 0; this.dispose = -1; this.transparent = null;
  }
  setDelay(ms) { this.delay = Math.round(ms); }
  setRepeat(n) { this.repeat = n; }
  setQuality(q) { this.sample = q < 1 ? 1 : q; }
  start() { this.out.writeUTF("GIF89a"); this.started = true; }

  addFrame(ctx) {
    const image = ctx.getImageData(0, 0, this.width, this.height).data;
    const nPix = this.width * this.height;
    this.pixels = new Uint8Array(nPix * 3);
    for (let i = 0, k = 0; i < nPix; i++) {
      const j = i * 4;
      this.pixels[k++] = image[j];
      this.pixels[k++] = image[j + 1];
      this.pixels[k++] = image[j + 2];
    }
    this.analyzePixels();
    if (this.firstFrame) {
      this.writeLSD();
      this.writePalette();
      if (this.repeat >= 0) this.writeNetscapeExt();
    }
    this.writeGraphicCtrlExt();
    this.writeImageDesc();
    if (!this.firstFrame) this.writePalette();
    this.writePixels();
    this.firstFrame = false;
  }

  analyzePixels() {
    const nq = new NeuQuant(this.pixels, this.sample);
    nq.buildColormap();
    this.colorTab = nq.getColormap();
    const nPix = this.pixels.length / 3;
    this.indexedPixels = new Uint8Array(nPix);
    for (let i = 0, k = 0; i < nPix; i++) {
      this.indexedPixels[i] = nq.map(
        this.pixels[k++] & 0xff, this.pixels[k++] & 0xff, this.pixels[k++] & 0xff
      );
    }
    this.colorDepth = 8; this.palSize = 7;
  }

  writeLSD() {
    this.writeShort(this.width); this.writeShort(this.height);
    this.out.writeByte(0x80 | 0x70 | this.palSize);
    this.out.writeByte(0); this.out.writeByte(0);
  }
  writePalette() {
    this.out.writeBytes(Uint8Array.from(this.colorTab));
    const n = 3 * 256 - this.colorTab.length;
    for (let i = 0; i < n; i++) this.out.writeByte(0);
  }
  writeNetscapeExt() {
    this.out.writeByte(0x21); this.out.writeByte(0xff); this.out.writeByte(11);
    this.out.writeUTF("NETSCAPE2.0");
    this.out.writeByte(3); this.out.writeByte(1);
    this.writeShort(this.repeat); this.out.writeByte(0);
  }
  writeGraphicCtrlExt() {
    this.out.writeByte(0x21); this.out.writeByte(0xf9); this.out.writeByte(4);
    this.out.writeByte(0); // no transparency/disposal
    this.writeShort(Math.round(this.delay / 10));
    this.out.writeByte(0); this.out.writeByte(0);
  }
  writeImageDesc() {
    this.out.writeByte(0x2c);
    this.writeShort(0); this.writeShort(0);
    this.writeShort(this.width); this.writeShort(this.height);
    if (this.firstFrame) this.out.writeByte(0);
    else this.out.writeByte(0x80 | this.palSize);
  }
  writePixels() {
    const enc = new LZWEncoder(this.width, this.height, this.indexedPixels, this.colorDepth);
    enc.encode(this.out);
  }
  writeShort(v) { this.out.writeByte(v & 0xff); this.out.writeByte((v >> 8) & 0xff); }

  finish() { this.out.writeByte(0x3b); return this.out.getData(); }
}


/* ---- js/zip.js ---- */
// zip.js — 依存なしの最小ZIP(store/無圧縮)ビルダー。連番PNGのまとめ用。
// 使い方:
//   const zip = new ZipBuilder();
//   zip.addFile("frame_0001.png", uint8array);
//   const blob = zip.build(); // Blob(application/zip)

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function strBytes(s) {
  const b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xff;
  return b;
}
class ZipBuilder {
  constructor() { this.files = []; }

  addFile(name, data) {
    this.files.push({ name, data, crc: crc32(data) });
  }

  build() {
    const chunks = [];
    const central = [];
    let offset = 0;

    const now = new Date();
    const dosTime =
      (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
    const dosDate =
      ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();

    for (const f of this.files) {
      const nameBytes = strBytes(f.name);
      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      local.setUint16(4, 20, true);
      local.setUint16(6, 0, true);
      local.setUint16(8, 0, true); // store
      local.setUint16(10, dosTime, true);
      local.setUint16(12, dosDate, true);
      local.setUint32(14, f.crc, true);
      local.setUint32(18, f.data.length, true);
      local.setUint32(22, f.data.length, true);
      local.setUint16(26, nameBytes.length, true);
      local.setUint16(28, 0, true);

      chunks.push(new Uint8Array(local.buffer), nameBytes, f.data);

      const cen = new DataView(new ArrayBuffer(46));
      cen.setUint32(0, 0x02014b50, true);
      cen.setUint16(4, 20, true);
      cen.setUint16(6, 20, true);
      cen.setUint16(8, 0, true);
      cen.setUint16(10, 0, true);
      cen.setUint16(12, dosTime, true);
      cen.setUint16(14, dosDate, true);
      cen.setUint32(16, f.crc, true);
      cen.setUint32(20, f.data.length, true);
      cen.setUint32(24, f.data.length, true);
      cen.setUint16(28, nameBytes.length, true);
      cen.setUint16(30, 0, true);
      cen.setUint16(32, 0, true);
      cen.setUint16(34, 0, true);
      cen.setUint16(36, 0, true);
      cen.setUint32(38, 0, true);
      cen.setUint32(42, offset, true);
      central.push(new Uint8Array(cen.buffer), nameBytes);

      offset += 30 + nameBytes.length + f.data.length;
    }

    const centralStart = offset;
    let centralSize = 0;
    for (const c of central) centralSize += c.length;

    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(4, 0, true);
    end.setUint16(6, 0, true);
    end.setUint16(8, this.files.length, true);
    end.setUint16(10, this.files.length, true);
    end.setUint32(12, centralSize, true);
    end.setUint32(16, centralStart, true);
    end.setUint16(20, 0, true);

    return new Blob([...chunks, ...central, new Uint8Array(end.buffer)], {
      type: "application/zip",
    });
  }
}


/* ---- js/renderer.js ---- */
// renderer.js — レイヤー描画エンジン。
// データモデル:
//   project = { width, height, fps, duration(sec), bg, layers: [layer...] }
//   layer = {
//     id, name, type, start(sec), end(sec),
//     props: { ...静的プロパティ },
//     tracks: [ { prop, keys:[{t(0..1 ローカル), v, ease}] } ],  // ローカル=レイヤー内の相対時間
//   }
// 各レイヤー type に対応する描画関数を drawers に定義する。

// レイヤーの指定プロパティの、グローバル秒 time における値を求める
function evalProp(layer, prop, time) {
  const base = layer.props[prop];
  const track = (layer.tracks || []).find((t) => t.prop === prop);
  if (!track || track.keys.length === 0) return base;

  const dur = Math.max(0.0001, layer.end - layer.start);
  const local = (time - layer.start) / dur; // 0..1
  const keys = track.keys;

  if (local <= keys[0].t) return keys[0].v;
  if (local >= keys[keys.length - 1].t) return keys[keys.length - 1].v;

  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (local >= a.t && local <= b.t) {
      const span = Math.max(0.0001, b.t - a.t);
      const p = applyEasing(b.ease || "linear", (local - a.t) / span);
      if (typeof a.v === "number") return lerp(a.v, b.v, p);
      return p < 1 ? a.v : b.v;
    }
  }
  return base;
}

// レイヤーのローカル進捗(0..1)。範囲外は clamp。
function layerProgress(layer, time) {
  const dur = Math.max(0.0001, layer.end - layer.start);
  return Math.min(1, Math.max(0, (time - layer.start) / dur));
}

// 角丸矩形パス
function roundRectPath(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// 擬似乱数(シード固定) — 焦げ/炎のランダム性を再現可能にする
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- 各レイヤータイプの描画関数 ----
const drawers = {
  // 角丸矩形(枠/板)
  rect(ctx, layer, time, g) {
    const p = (k) => evalProp(layer, k, time);
    const w = p("w"), h = p("h");
    const cx = p("x"), cy = p("y");
    const rot = (p("rotation") || 0) * Math.PI / 180;
    const alpha = p("opacity");
    const radius = p("radius") || 0;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    roundRectPath(ctx, -w / 2, -h / 2, w, h, radius);
    if (p("fill")) { ctx.fillStyle = layer.props.color || "#4fd1c5"; ctx.fill(); }
    if (p("strokeWidth") > 0) {
      ctx.lineWidth = p("strokeWidth");
      ctx.strokeStyle = layer.props.strokeColor || "#ffffff";
      ctx.stroke();
    }
    ctx.restore();
  },

  // テキスト(行ごと/文字ごと出現に対応)
  text(ctx, layer, time, g) {
    const p = (k) => evalProp(layer, k, time);
    const cx = p("x"), cy = p("y");
    const alpha = p("opacity");
    const size = p("fontSize");
    const reveal = p("reveal"); // 0..1 表示割合
    const text = layer.props.text || "";
    const lines = text.split("\n");
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);
    ctx.font = `${layer.props.bold ? "bold " : ""}${size}px ${layer.props.font || "sans-serif"}`;
    ctx.fillStyle = layer.props.color || "#ffffff";
    ctx.textAlign = layer.props.align || "center";
    ctx.textBaseline = "middle";
    const lineH = size * 1.4;
    const totalChars = text.replace(/\n/g, "").length || 1;
    let shown = Math.round(totalChars * (reveal == null ? 1 : reveal));
    let count = 0;
    const startY = -((lines.length - 1) * lineH) / 2;
    for (let i = 0; i < lines.length; i++) {
      let line = lines[i];
      let out = "";
      for (const ch of line) {
        if (count < shown) { out += ch; count++; }
      }
      if (out) ctx.fillText(out, 0, startY + i * lineH);
    }
    ctx.restore();
  },

  // 画像(ユーザー読み込み/生成素材のプレースホルダ)
  image(ctx, layer, time, g) {
    const p = (k) => evalProp(layer, k, time);
    const img = g.images[layer.props.src];
    const w = p("w"), h = p("h");
    const cx = p("x"), cy = p("y");
    const rot = (p("rotation") || 0) * Math.PI / 180;
    ctx.save();
    ctx.globalAlpha = p("opacity");
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    if (img && img.complete) {
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
    } else {
      // プレースホルダ
      roundRectPath(ctx, -w / 2, -h / 2, w, h, 6);
      ctx.fillStyle = "#2b3245"; ctx.fill();
      ctx.strokeStyle = "#4a5578"; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = "#8892b0"; ctx.font = "14px sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(layer.props.label || "画像", 0, 0);
    }
    ctx.restore();
  },

  // 金属板の斜め光沢スイープ
  metalPlate(ctx, layer, time, g) {
    const p = (k) => evalProp(layer, k, time);
    const w = p("w"), h = p("h");
    const cx = p("x"), cy = p("y");
    const radius = p("radius");
    const sweep = p("sweep"); // -0.3..1.3 で左から右へ
    ctx.save();
    ctx.globalAlpha = p("opacity");
    ctx.translate(cx, cy);
    roundRectPath(ctx, -w / 2, -h / 2, w, h, radius);
    // ベースの金属グラデーション
    const base = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    base.addColorStop(0, "#9aa3b2");
    base.addColorStop(0.5, "#6b7280");
    base.addColorStop(0.5, "#5b616e");
    base.addColorStop(1, "#3c4250");
    ctx.fillStyle = base; ctx.fill();
    ctx.save();
    roundRectPath(ctx, -w / 2, -h / 2, w, h, radius);
    ctx.clip();
    // 斜めの光沢ハイライト
    const sx = -w * 0.8 + sweep * w * 1.6;
    const grad = ctx.createLinearGradient(sx - w * 0.2, -h, sx + w * 0.2, h);
    grad.addColorStop(0, "rgba(255,255,255,0)");
    grad.addColorStop(0.5, "rgba(255,255,255,0.85)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = grad;
    ctx.fillRect(-w, -h, 2 * w, 2 * h);
    ctx.restore();
    // 縁のハイライト
    roundRectPath(ctx, -w / 2, -h / 2, w, h, radius);
    ctx.lineWidth = 2; ctx.strokeStyle = "rgba(255,255,255,0.4)"; ctx.stroke();
    ctx.restore();
  },

  // 燃える紙(焦げ + 炎)。burn(0..1) で進行。
  burningPaper(ctx, layer, time, g) {
    const p = (k) => evalProp(layer, k, time);
    const w = p("w"), h = p("h");
    const cx = p("x"), cy = p("y");
    const burn = p("burn");          // 焦げ進行 0..1
    const fire = p("fire");          // 炎の強さ 0..1
    const seed = layer.props.seed || 7;
    const rnd = mulberry32(seed);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalAlpha = p("opacity");
    // 紙
    roundRectPath(ctx, -w / 2, -h / 2, w, h, 4);
    ctx.fillStyle = layer.props.color || "#f5f0e1"; ctx.fill();
    // テキスト(任意)
    if (layer.props.text) {
      ctx.fillStyle = "#333"; ctx.font = "18px serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(layer.props.text, 0, 0);
    }
    // 上部からの焦げ(ノイズ状のエッジ)
    ctx.save();
    roundRectPath(ctx, -w / 2, -h / 2, w, h, 4); ctx.clip();
    const burnH = h * burn;
    const cols = 40;
    const colW = w / cols;
    ctx.fillStyle = "#1a1410";
    for (let i = 0; i < cols; i++) {
      const jitter = (rnd() - 0.5) * 24 + Math.sin(i * 0.9 + seed) * 8;
      const colBurn = Math.max(0, burnH + jitter);
      ctx.fillRect(-w / 2 + i * colW, -h / 2, colW + 1, colBurn);
    }
    // 焦げの縁(オレンジの燃焼ライン)
    if (burn > 0.02 && burn < 0.99) {
      ctx.fillStyle = "rgba(255,120,20,0.8)";
      for (let i = 0; i < cols; i++) {
        const jitter = (rnd() - 0.5) * 24 + Math.sin(i * 0.9 + seed) * 8;
        const y = -h / 2 + Math.max(0, burnH + jitter);
        ctx.fillRect(-w / 2 + i * colW, y - 3, colW + 1, 4);
      }
    }
    ctx.restore();
    // 炎(紙の周囲)
    if (fire > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const flames = 60;
      for (let i = 0; i < flames; i++) {
        const t = i / flames;
        const edge = -w / 2 + t * w;
        const flicker = rnd();
        const fh = (20 + flicker * 40) * fire;
        const baseY = -h / 2 + h * burn;
        const grad = ctx.createLinearGradient(0, baseY, 0, baseY - fh);
        grad.addColorStop(0, "rgba(255,80,0,0.0)");
        grad.addColorStop(0.3, "rgba(255,120,0,0.6)");
        grad.addColorStop(0.7, "rgba(255,200,40,0.7)");
        grad.addColorStop(1, "rgba(255,255,180,0.0)");
        ctx.fillStyle = grad;
        const fw = 8 + flicker * 10;
        ctx.beginPath();
        ctx.moveTo(edge - fw / 2, baseY);
        ctx.quadraticCurveTo(edge, baseY - fh, edge + fw / 2, baseY);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  },

  // 回転する十字の半直線ワイプ。cross が回転し、通過領域に revealLayer を出す。
  crossWipe(ctx, layer, time, g) {
    const p = (k) => evalProp(layer, k, time);
    const cx = p("x"), cy = p("y");
    const rot = (p("rotation") || 0) * Math.PI / 180;
    const extend = p("extend"); // 線の伸び 0..1
    const W = g.width, H = g.height;
    const maxLen = Math.hypot(W, H);
    ctx.save();
    // 下地の被リビール素材(あれば)をワイプで出す
    const target = g.images[layer.props.revealSrc];
    if (target && target.complete) {
      ctx.save();
      // 回転角に沿った扇状のクリップで徐々に出現
      const reveal = Math.min(1, extend);
      ctx.translate(cx, cy);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      const start = rot - Math.PI;
      ctx.arc(0, 0, maxLen, start, start + Math.PI * 2 * reveal);
      ctx.closePath();
      ctx.clip();
      ctx.rotate(0);
      ctx.drawImage(target, -W / 2, -H / 2, W, H);
      ctx.restore();
    }
    // 十字の線
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.globalAlpha = p("opacity");
    ctx.strokeStyle = layer.props.color || "#ffffff";
    ctx.lineWidth = p("lineWidth") || 3;
    ctx.shadowColor = layer.props.color || "#ffffff";
    ctx.shadowBlur = 12;
    const len = maxLen * extend;
    for (let a = 0; a < 4; a++) {
      ctx.save();
      ctx.rotate((a * Math.PI) / 2);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(len, 0);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  },

  // ブランコ(振り子運動する吊り素材)
  swing(ctx, layer, time, g) {
    const p = (k) => evalProp(layer, k, time);
    const pivotX = p("x"), pivotY = p("y");
    const len = p("length");
    const amp = p("amplitude"); // 度
    const prog = layerProgress(layer, time);
    const decay = Math.exp(-prog * (layer.props.damping || 1.5));
    const angle = (amp * decay * Math.sin(prog * Math.PI * 2 * (layer.props.cycles || 3))) * Math.PI / 180;
    const w = p("w"), h = p("h");
    ctx.save();
    ctx.globalAlpha = p("opacity");
    ctx.translate(pivotX, pivotY);
    ctx.rotate(angle);
    // 吊りロープ
    ctx.strokeStyle = layer.props.ropeColor || "#8a7a5c";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-w / 2 + 6, 0); ctx.lineTo(-w / 2 + 6, len);
    ctx.moveTo(w / 2 - 6, 0); ctx.lineTo(w / 2 - 6, len);
    ctx.stroke();
    // 座面/板
    roundRectPath(ctx, -w / 2, len, w, h, 6);
    ctx.fillStyle = layer.props.color || "#b5651d"; ctx.fill();
    // ピボット点
    ctx.beginPath(); ctx.arc(0, 0, 4, 0, Math.PI * 2);
    ctx.fillStyle = "#555"; ctx.fill();
    ctx.restore();
  },
};

// プロジェクト全体を time(秒)でキャンバスに描画
function renderFrame(ctx, project, time, resources) {
  const g = {
    width: project.width,
    height: project.height,
    images: (resources && resources.images) || {},
  };
  // 背景
  ctx.clearRect(0, 0, project.width, project.height);
  ctx.fillStyle = project.bg || "#0d1117";
  ctx.fillRect(0, 0, project.width, project.height);

  for (const layer of project.layers) {
    if (layer.hidden) continue;
    if (time < layer.start || time > layer.end) continue;
    const fn = drawers[layer.type];
    if (fn) fn(ctx, layer, time, g);
  }
}


/* ---- js/presets.js ---- */
// presets.js — プリセット素材ライブラリ。
// 各プリセットは「複数レイヤー + キーフレーム + 編集可能パラメータ」の組。
// category でライブラリ内を分類する。
//   build(cx, cy) -> { layers:[...], params:[...] }
//   params は右パネルに出す調整可能値の定義。
//
// 分類(category)の違いを確認できるよう、異なる系統を複数収録:
//   - composed(合成/分離可能): 複数レイヤーに時間差アニメ(枠→テキスト など)
//   - effect(エフェクト系): 燃える紙など、単体素材に複合エフェクト
//   - transition(トランジション): 十字ワイプ
//   - motion(モーション): ブランコ/回転移動
//   - style(質感/スタイル): 金属板の光沢

let uid = 0;
const nid = () => `L${++uid}_${Math.random().toString(36).slice(2, 6)}`;

function layer(type, name, start, end, props, tracks = []) {
  return { id: nid(), type, name, start, end, props, tracks, hidden: false };
}
const PRESETS = [
  // 1) 合成/分離可能: 枠が回転しながら出現 → その後テキスト出現
  {
    id: "rotate-frame-text",
    name: "回転枠＋テキスト出現",
    category: "composed",
    desc: "枠が時計回りに回転しながら現れ、その後に文字が出現。枠とテキストは分離編集可能。",
    build(cx, cy) {
      const frame = layer("rect", "枠", 0, 3, {
        x: cx, y: cy, w: 420, h: 220, radius: 16,
        fill: false, strokeWidth: 4, strokeColor: "#4fd1c5",
        rotation: 0, opacity: 0,
      }, [
        { prop: "rotation", keys: [
          { t: 0, v: -90, ease: "linear" },
          { t: 0.4, v: 0, ease: "easeOutCubic" },
        ]},
        { prop: "opacity", keys: [
          { t: 0, v: 0, ease: "linear" },
          { t: 0.2, v: 1, ease: "easeOutQuad" },
        ]},
        { prop: "w", keys: [
          { t: 0, v: 40, ease: "linear" },
          { t: 0.4, v: 420, ease: "easeOutBack" },
        ]},
      ]);
      const txt = layer("text", "テキスト", 0, 3, {
        x: cx, y: cy, fontSize: 30, color: "#ffffff", align: "center",
        bold: true, text: "今回の目標\n① 構成を固める\n② 実装して公開", opacity: 1,
      }, [
        { prop: "reveal", keys: [
          { t: 0.45, v: 0, ease: "linear" },
          { t: 0.9, v: 1, ease: "linear" },
        ]},
        { prop: "opacity", keys: [
          { t: 0.44, v: 0, ease: "linear" },
          { t: 0.46, v: 1, ease: "linear" },
        ]},
      ]);
      return {
        layers: [frame, txt],
        params: [
          { layer: frame.id, prop: "strokeColor", label: "枠の色", type: "color", static: true },
          { layer: txt.id, prop: "text", label: "本文", type: "textarea", static: true },
          { layer: txt.id, prop: "fontSize", label: "文字サイズ", type: "number", min: 8, max: 120, static: true },
          { layer: txt.id, prop: "color", label: "文字色", type: "color", static: true },
        ],
      };
    },
  },

  // 2) エフェクト系: 燃える紙(焦げ+炎の時間を揃えると一緒に燃える)
  {
    id: "burning-paper",
    name: "炎上する紙",
    category: "effect",
    desc: "上部からランダムに焦げるエフェクト+周囲の炎。焦げと炎の時間を揃えて一緒に燃える。",
    build(cx, cy) {
      const paper = layer("burningPaper", "燃える紙", 0, 4, {
        x: cx, y: cy, w: 300, h: 380, color: "#f5f0e1",
        text: "", seed: 11, burn: 0, fire: 0, opacity: 1,
      }, [
        // 焦げと炎の時間を揃える(どちらも 0.1→0.95 で進行)
        { prop: "burn", keys: [
          { t: 0.1, v: 0, ease: "linear" },
          { t: 0.95, v: 1.1, ease: "easeInQuad" },
        ]},
        { prop: "fire", keys: [
          { t: 0.1, v: 0, ease: "linear" },
          { t: 0.5, v: 1, ease: "easeOutQuad" },
          { t: 0.95, v: 0.2, ease: "easeInQuad" },
        ]},
      ]);
      return {
        layers: [paper],
        params: [
          { layer: paper.id, prop: "text", label: "紙の文字", type: "text", static: true },
          { layer: paper.id, prop: "seed", label: "焦げパターン", type: "number", min: 1, max: 999, static: true },
          { layer: paper.id, prop: "color", label: "紙の色", type: "color", static: true },
          { layer: paper.id, prop: "burn", label: "焦げ(キーフレーム)", type: "track", static: false },
          { layer: paper.id, prop: "fire", label: "炎(キーフレーム)", type: "track", static: false },
        ],
      };
    },
  },

  // 3) トランジション: 回転する十字の半直線ワイプで別素材が登場
  {
    id: "cross-wipe",
    name: "十字回転ワイプ",
    category: "transition",
    desc: "画面端まで伸びる十字が回転し、通過領域から別素材(画像/動画)が登場。",
    build(cx, cy) {
      const wipe = layer("crossWipe", "十字ワイプ", 0, 2.5, {
        x: cx, y: cy, color: "#ffd166", lineWidth: 4,
        revealSrc: "", rotation: 0, extend: 0, opacity: 1,
      }, [
        { prop: "extend", keys: [
          { t: 0, v: 0, ease: "easeOutCubic" },
          { t: 0.5, v: 1, ease: "easeOutCubic" },
        ]},
        { prop: "rotation", keys: [
          { t: 0, v: 0, ease: "linear" },
          { t: 1, v: 360, ease: "easeInOutCubic" },
        ]},
      ]);
      return {
        layers: [wipe],
        params: [
          { layer: wipe.id, prop: "color", label: "線の色", type: "color", static: true },
          { layer: wipe.id, prop: "lineWidth", label: "線の太さ", type: "number", min: 1, max: 20, static: true },
          { layer: wipe.id, prop: "revealSrc", label: "登場素材", type: "image", static: true },
        ],
      };
    },
  },

  // 4) モーション: ブランコ(減衰振り子)
  {
    id: "swing",
    name: "ブランコ",
    category: "motion",
    desc: "吊り下げた素材が減衰しながら揺れる振り子運動。",
    build(cx, cy) {
      const sw = layer("swing", "ブランコ", 0, 4, {
        x: cx, y: cy - 150, length: 200, amplitude: 35,
        w: 160, h: 24, color: "#b5651d", ropeColor: "#8a7a5c",
        damping: 1.2, cycles: 4, opacity: 1,
      }, []);
      return {
        layers: [sw],
        params: [
          { layer: sw.id, prop: "amplitude", label: "振れ幅(度)", type: "number", min: 0, max: 90, static: true },
          { layer: sw.id, prop: "length", label: "ロープ長", type: "number", min: 20, max: 500, static: true },
          { layer: sw.id, prop: "damping", label: "減衰", type: "number", min: 0, max: 5, step: 0.1, static: true },
          { layer: sw.id, prop: "cycles", label: "揺れ回数", type: "number", min: 1, max: 12, static: true },
          { layer: sw.id, prop: "color", label: "座面の色", type: "color", static: true },
        ],
      };
    },
  },

  // 5) スタイル: 金属板の斜め光沢スイープ
  {
    id: "metal-sheen",
    name: "金属板の光沢",
    category: "style",
    desc: "角丸の金属板に、斜めの光沢が一瞬スイープして入る。",
    build(cx, cy) {
      const plate = layer("metalPlate", "金属板", 0, 2.5, {
        x: cx, y: cy, w: 460, h: 160, radius: 24, sweep: -0.3, opacity: 1,
      }, [
        { prop: "sweep", keys: [
          { t: 0.25, v: -0.3, ease: "linear" },
          { t: 0.55, v: 1.3, ease: "easeInOutQuad" },
        ]},
      ]);
      return {
        layers: [plate],
        params: [
          { layer: plate.id, prop: "w", label: "幅", type: "number", min: 40, max: 2000, static: true },
          { layer: plate.id, prop: "h", label: "高さ", type: "number", min: 40, max: 2000, static: true },
          { layer: plate.id, prop: "radius", label: "角丸", type: "number", min: 0, max: 200, static: true },
          { layer: plate.id, prop: "sweep", label: "光沢位置(キーフレーム)", type: "track", static: false },
        ],
      };
    },
  },

  // 6) 合成/モーション: 回転しながら左へ移動し、軌跡からテキスト出現
  {
    id: "spin-move-trail-text",
    name: "回転移動＋軌跡テキスト",
    category: "composed",
    desc: "四角形が回転しながら左へ移動し、移動後の軌跡から文字が出現。",
    build(cx, cy) {
      const box = layer("rect", "四角形", 0, 3, {
        x: cx + 250, y: cy, w: 90, h: 90, radius: 10,
        fill: true, color: "#f472b6", strokeWidth: 0, rotation: 0, opacity: 1,
      }, [
        { prop: "x", keys: [
          { t: 0, v: cx + 250, ease: "easeInOutCubic" },
          { t: 0.5, v: cx - 250, ease: "easeInOutCubic" },
        ]},
        { prop: "rotation", keys: [
          { t: 0, v: 0, ease: "linear" },
          { t: 0.5, v: 540, ease: "easeOutCubic" },
        ]},
      ]);
      const txt = layer("text", "軌跡テキスト", 0, 3, {
        x: cx, y: cy, fontSize: 48, color: "#ffffff", bold: true,
        align: "center", text: "APPEAR", opacity: 1,
      }, [
        { prop: "reveal", keys: [
          { t: 0.5, v: 0, ease: "linear" },
          { t: 0.85, v: 1, ease: "linear" },
        ]},
        { prop: "opacity", keys: [
          { t: 0.49, v: 0, ease: "linear" },
          { t: 0.51, v: 1, ease: "linear" },
        ]},
      ]);
      return {
        layers: [box, txt],
        params: [
          { layer: box.id, prop: "color", label: "四角形の色", type: "color", static: true },
          { layer: txt.id, prop: "text", label: "出現テキスト", type: "text", static: true },
          { layer: txt.id, prop: "fontSize", label: "文字サイズ", type: "number", min: 8, max: 160, static: true },
          { layer: txt.id, prop: "color", label: "文字色", type: "color", static: true },
        ],
      };
    },
  },
];
const CATEGORIES = {
  composed: "合成(分離可)",
  effect: "エフェクト",
  transition: "トランジション",
  motion: "モーション",
  style: "質感/スタイル",
};
function getPreset(id) {
  return PRESETS.find((p) => p.id === id);
}


/* ---- js/inspector.js ---- */
// inspector.js — 右側の詳細設定パネル。選択レイヤーのプロパティ編集を描画する。
function renderInspector(container, layer, ctx) {
  // ctx: { onChange(), onDelete(layerId), requestImage(cb), preset }
  container.innerHTML = "";
  if (!layer) {
    container.innerHTML = '<p class="placeholder">素材を選択すると詳細がここに表示されます。</p>';
    return;
  }

  const sec = document.createElement("div");
  sec.className = "insp-section";
  const h = document.createElement("h4");
  h.textContent = `${layer.name}（${layer.type}）`;
  sec.appendChild(h);

  // 共通: 位置/不透明度/尺
  addNumber(sec, "開始(秒)", layer, "start", { min: 0, step: 0.1, top: true }, ctx);
  addNumber(sec, "終了(秒)", layer, "end", { min: 0.1, step: 0.1, top: true }, ctx);
  if ("x" in layer.props) addNumber(sec, "X位置", layer.props, "x", { step: 1 }, ctx);
  if ("y" in layer.props) addNumber(sec, "Y位置", layer.props, "y", { step: 1 }, ctx);
  if ("opacity" in layer.props)
    addNumber(sec, "不透明度(基本値)", layer.props, "opacity", { min: 0, max: 1, step: 0.05 }, ctx);

  container.appendChild(sec);

  // プリセット定義のパラメータ(あれば優先表示)
  const params = (ctx.preset && ctx.preset.params) || [];
  const mine = params.filter((p) => p.layer === layer.id);
  if (mine.length) {
    const ps = document.createElement("div");
    ps.className = "insp-section";
    const ph = document.createElement("h4");
    ph.textContent = "プリセット調整";
    ps.appendChild(ph);
    for (const p of mine) renderParam(ps, layer, p, ctx);
    container.appendChild(ps);
  }

  // その他の静的プロパティ(色/文字など)
  const other = document.createElement("div");
  other.className = "insp-section";
  const oh = document.createElement("h4");
  oh.textContent = "プロパティ";
  other.appendChild(oh);
  const shown = new Set(["x", "y", "opacity"]);
  mine.forEach((p) => shown.add(p.prop));
  let any = false;
  for (const key of Object.keys(layer.props)) {
    if (shown.has(key)) continue;
    any = true;
    addPropAuto(other, layer, key, ctx);
  }
  if (any) container.appendChild(other);

  // 操作
  const act = document.createElement("div");
  act.className = "insp-actions";
  const del = document.createElement("button");
  del.className = "btn btn-del btn-xs";
  del.textContent = "このレイヤーを削除";
  del.onclick = () => ctx.onDelete(layer.id);
  act.appendChild(del);
  container.appendChild(act);
}

function renderParam(parent, layer, p, ctx) {
  if (p.type === "track") {
    renderTrackEditor(parent, layer, p.prop, p.label, ctx);
    return;
  }
  if (p.type === "image") {
    const row = rowWrap(parent, p.label);
    const btn = document.createElement("button");
    btn.className = "btn btn-xs";
    btn.textContent = layer.props[p.prop] ? "画像を変更" : "画像を選択";
    btn.onclick = () =>
      ctx.requestImage((key) => { layer.props[p.prop] = key; ctx.onChange(); });
    row.appendChild(btn);
    return;
  }
  const target = p.prop in layer.props ? layer.props : layer;
  if (p.type === "textarea") addTextarea(parent, p.label, target, p.prop, ctx);
  else if (p.type === "text") addText(parent, p.label, target, p.prop, ctx);
  else if (p.type === "color") addColor(parent, p.label, target, p.prop, ctx);
  else if (p.type === "number")
    addNumber(parent, p.label, target, p.prop, { min: p.min, max: p.max, step: p.step || 1 }, ctx);
}

function addPropAuto(parent, layer, key, ctx) {
  const v = layer.props[key];
  if (typeof v === "boolean") {
    const row = rowWrap(parent, key);
    const inp = document.createElement("input");
    inp.type = "checkbox"; inp.checked = v;
    inp.onchange = () => { layer.props[key] = inp.checked; ctx.onChange(); };
    row.appendChild(inp);
  } else if (typeof v === "number") {
    addNumber(parent, key, layer.props, key, { step: 1 }, ctx);
  } else if (typeof v === "string" && /^#?[0-9a-fA-F]{3,8}$/.test(v) && (key.toLowerCase().includes("color") )) {
    addColor(parent, key, layer.props, key, ctx);
  } else if (typeof v === "string") {
    if (key === "text") addTextarea(parent, key, layer.props, key, ctx);
    else addText(parent, key, layer.props, key, ctx);
  }
}

// ---- 入力ヘルパ ----
function rowWrap(parent, label) {
  const row = document.createElement("div");
  row.className = "insp-row";
  const l = document.createElement("label");
  l.textContent = label;
  row.appendChild(l);
  parent.appendChild(row);
  return row;
}
function addNumber(parent, label, obj, key, opt, ctx) {
  const row = rowWrap(parent, label);
  const inp = document.createElement("input");
  inp.type = "number";
  if (opt.min != null) inp.min = opt.min;
  if (opt.max != null) inp.max = opt.max;
  inp.step = opt.step != null ? opt.step : 1;
  inp.value = obj[key];
  inp.oninput = () => { obj[key] = parseFloat(inp.value); ctx.onChange(); };
  row.appendChild(inp);
}
function addText(parent, label, obj, key, ctx) {
  const row = rowWrap(parent, label);
  const inp = document.createElement("input");
  inp.type = "text"; inp.value = obj[key] || "";
  inp.oninput = () => { obj[key] = inp.value; ctx.onChange(); };
  row.appendChild(inp);
}
function addTextarea(parent, label, obj, key, ctx) {
  const row = rowWrap(parent, label);
  const inp = document.createElement("textarea");
  inp.value = obj[key] || "";
  inp.oninput = () => { obj[key] = inp.value; ctx.onChange(); };
  row.appendChild(inp);
}
function addColor(parent, label, obj, key, ctx) {
  const row = rowWrap(parent, label);
  const inp = document.createElement("input");
  inp.type = "color"; inp.value = normColor(obj[key]);
  inp.oninput = () => { obj[key] = inp.value; ctx.onChange(); };
  row.appendChild(inp);
}
function normColor(c) {
  if (!c) return "#ffffff";
  if (c[0] !== "#") return "#ffffff";
  if (c.length === 4) return "#" + c.slice(1).split("").map((x) => x + x).join("");
  return c.slice(0, 7);
}

// ---- キーフレームトラック編集 ----
function renderTrackEditor(parent, layer, prop, label, ctx) {
  const row = rowWrap(parent, label + "（時間t=0〜1, 値, イージング）");
  const box = document.createElement("div");
  box.className = "track-editor";
  let track = (layer.tracks || []).find((t) => t.prop === prop);
  if (!track) { track = { prop, keys: [] }; layer.tracks = layer.tracks || []; layer.tracks.push(track); }

  function redraw() {
    box.innerHTML = "";
    track.keys.forEach((k, i) => {
      const kr = document.createElement("div");
      kr.className = "track-key";
      const tIn = document.createElement("input");
      tIn.type = "number"; tIn.step = 0.05; tIn.min = 0; tIn.max = 1; tIn.value = k.t;
      tIn.title = "時間(0〜1)";
      tIn.oninput = () => { k.t = parseFloat(tIn.value); ctx.onChange(); };
      const vIn = document.createElement("input");
      vIn.type = "number"; vIn.step = 0.05; vIn.value = k.v;
      vIn.title = "値";
      vIn.oninput = () => { k.v = parseFloat(vIn.value); ctx.onChange(); };
      const eSel = document.createElement("select");
      EASING_NAMES.forEach((name) => {
        const o = document.createElement("option");
        o.value = name; o.textContent = name;
        if ((k.ease || "linear") === name) o.selected = true;
        eSel.appendChild(o);
      });
      eSel.onchange = () => { k.ease = eSel.value; ctx.onChange(); };
      const del = document.createElement("button");
      del.className = "btn btn-xs btn-del"; del.textContent = "×";
      del.onclick = () => { track.keys.splice(i, 1); redraw(); ctx.onChange(); };
      kr.append(tIn, vIn, eSel, del);
      box.appendChild(kr);
    });
    const add = document.createElement("button");
    add.className = "btn btn-xs"; add.textContent = "+ キー追加";
    add.onclick = () => {
      const last = track.keys[track.keys.length - 1];
      track.keys.push({ t: last ? Math.min(1, last.t + 0.2) : 0, v: last ? last.v : 0, ease: "linear" });
      redraw(); ctx.onChange();
    };
    box.appendChild(add);
  }
  redraw();
  row.appendChild(box);
}


/* ---- js/timeline.js ---- */
// timeline.js — タイムラインUI。レイヤーをバーで表示、選択/尺調整/移動に対応。
function renderTimeline(body, project, state, ctx) {
  // ctx: { onSelect(id), onChange(), onToggleHidden(id) }
  body.innerHTML = "";
  const dur = project.duration;

  for (const layer of project.layers) {
    const row = document.createElement("div");
    row.className = "tl-row";

    const label = document.createElement("div");
    label.className = "tl-label";
    const eye = document.createElement("span");
    eye.className = "eye";
    eye.textContent = layer.hidden ? "🙈" : "👁";
    eye.onclick = (e) => { e.stopPropagation(); ctx.onToggleHidden(layer.id); };
    const name = document.createElement("span");
    name.textContent = layer.name;
    label.append(eye, name);
    label.onclick = () => ctx.onSelect(layer.id);

    const track = document.createElement("div");
    track.className = "tl-track";

    const bar = document.createElement("div");
    bar.className = "tl-bar" + (state.selectedId === layer.id ? " selected" : "");
    const left = (layer.start / dur) * 100;
    const width = ((layer.end - layer.start) / dur) * 100;
    bar.style.left = left + "%";
    bar.style.width = width + "%";
    bar.textContent = layer.name;
    bar.onclick = () => ctx.onSelect(layer.id);

    const hL = document.createElement("div"); hL.className = "tl-handle left";
    const hR = document.createElement("div"); hR.className = "tl-handle right";
    bar.append(hL, hR);

    setupDrag(bar, hL, hR, track, layer, project, ctx);

    track.appendChild(bar);
    row.append(label, track);
    body.appendChild(row);
  }

  // プレイヘッド
  const head = document.createElement("div");
  head.className = "tl-playhead";
  head.id = "tlPlayhead";
  body.appendChild(head);
  updatePlayhead(body, project, state.time);
}
function updatePlayhead(body, project, time) {
  const head = body.querySelector("#tlPlayhead");
  if (!head) return;
  const firstTrack = body.querySelector(".tl-track");
  if (!firstTrack) return;
  const rowRect = firstTrack.getBoundingClientRect();
  const bodyRect = body.getBoundingClientRect();
  const offsetLeft = rowRect.left - bodyRect.left + body.scrollLeft;
  const px = offsetLeft + (time / project.duration) * rowRect.width;
  head.style.left = px + "px";
}

function setupDrag(bar, hL, hR, track, layer, project, ctx) {
  let mode = null, startX = 0, origStart = 0, origEnd = 0;
  const dur = project.duration;

  const down = (m) => (e) => {
    e.preventDefault(); e.stopPropagation();
    mode = m; startX = e.clientX;
    origStart = layer.start; origEnd = layer.end;
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
  };
  const move = (e) => {
    const rect = track.getBoundingClientRect();
    const deltaSec = ((e.clientX - startX) / rect.width) * dur;
    if (mode === "move") {
      const len = origEnd - origStart;
      let ns = origStart + deltaSec;
      ns = Math.max(0, Math.min(dur - len, ns));
      layer.start = ns; layer.end = ns + len;
    } else if (mode === "left") {
      layer.start = Math.max(0, Math.min(layer.end - 0.1, origStart + deltaSec));
    } else if (mode === "right") {
      layer.end = Math.min(dur, Math.max(layer.start + 0.1, origEnd + deltaSec));
    }
    ctx.onChange();
  };
  const up = () => {
    mode = null;
    document.removeEventListener("mousemove", move);
    document.removeEventListener("mouseup", up);
  };
  bar.addEventListener("mousedown", down("move"));
  hL.addEventListener("mousedown", down("left"));
  hR.addEventListener("mousedown", down("right"));
}


/* ---- js/app.js ---- */
// app.js — 状態管理・プレビュー再生・エクスポート・UI配線。






// ---- プロジェクト状態 ----
const project = {
  width: 1280, height: 720, fps: 30, duration: 4, bg: "#0d1117",
  layers: [],
};
const resources = { images: {} };    // key -> HTMLImageElement
const state = { time: 0, playing: false, selectedId: null, activePresetParams: [], filter: "all" };

const $ = (id) => document.getElementById(id);
const stage = $("stage");
const sctx = stage.getContext("2d");

// ---- 初期化 ----
function init() {
  applyStage();
  buildLibrary();
  wireTop();
  wireTransport();
  // 初期プリセットを1つ置いておく
  addPreset("rotate-frame-text");
  refresh();
  loop();
}

function applyStage() {
  project.width = clampInt($("canvasW").value, 16, 4096, 1280);
  project.height = clampInt($("canvasH").value, 16, 4096, 720);
  project.fps = clampInt($("fps").value, 1, 60, 30);
  project.duration = Math.max(0.5, parseFloat($("duration").value) || 4);
  project.bg = $("bgColor").value;
  stage.width = project.width;
  stage.height = project.height;
  fitStage();
}

function fitStage() {
  // プレビュー領域に収まるよう CSS で縮小表示(内部解像度は維持)
  const wrap = document.querySelector(".preview-wrap");
  const maxW = wrap.clientWidth - 24;
  const maxH = wrap.clientHeight - 24;
  const scale = Math.min(maxW / project.width, maxH / project.height, 1);
  stage.style.width = project.width * scale + "px";
  stage.style.height = project.height * scale + "px";
}

function clampInt(v, min, max, def) {
  let n = parseInt(v, 10);
  if (isNaN(n)) n = def;
  return Math.max(min, Math.min(max, n));
}

// ---- 左: ライブラリ ----
function buildLibrary() {
  const filter = $("libFilter");
  filter.innerHTML = "";
  const cats = ["all", ...Object.keys(CATEGORIES)];
  for (const c of cats) {
    const b = document.createElement("button");
    b.textContent = c === "all" ? "すべて" : CATEGORIES[c];
    b.className = state.filter === c ? "active" : "";
    b.onclick = () => { state.filter = c; buildLibrary(); };
    filter.appendChild(b);
  }
  const list = $("libList");
  list.innerHTML = "";
  for (const p of PRESETS) {
    if (state.filter !== "all" && p.category !== state.filter) continue;
    const card = document.createElement("div");
    card.className = "lib-card";
    card.innerHTML = `
      <span class="cat">${CATEGORIES[p.category] || p.category}</span>
      <div class="name">${p.name}</div>
      <div class="desc">${p.desc}</div>`;
    card.onclick = () => addPreset(p.id);
    list.appendChild(card);
  }
}

function addPreset(id) {
  const preset = getPreset(id);
  if (!preset) return;
  const built = preset.build(project.width / 2, project.height / 2);
  // プリセットの尺を現在のプロジェクト長に合わせて配置(先頭に積む)
  for (const l of built.layers) project.layers.push(l);
  // パラメータ定義を蓄積(複数プリセット追加に対応)
  state.activePresetParams.push(...built.params.map((p) => ({ ...p, presetId: id })));
  state.selectedId = built.layers[0].id;
  toast(`「${preset.name}」を追加しました`);
  refresh();
}

// ---- 選択レイヤー ----
function selectedLayer() {
  return project.layers.find((l) => l.id === state.selectedId) || null;
}

function presetContextFor(layer) {
  // このレイヤーに関係するパラメータ定義をまとめた擬似プリセットを返す
  const params = state.activePresetParams.filter((p) => p.layer === layer.id);
  return { params };
}

// ---- 全体リフレッシュ ----
function refresh() {
  renderTimeline($("tlBody"), project, state, {
    onSelect: (id) => { state.selectedId = id; refresh(); },
    onChange: () => drawInspectorAndStage(),
    onToggleHidden: (id) => {
      const l = project.layers.find((x) => x.id === id);
      if (l) { l.hidden = !l.hidden; refresh(); }
    },
  });
  drawInspectorAndStage();
}

function drawInspectorAndStage() {
  const layer = selectedLayer();
  renderInspector($("inspectorBody"), layer, {
    preset: layer ? presetContextFor(layer) : null,
    onChange: () => { drawStage(); updateBarsLight(); },
    onDelete: (id) => {
      project.layers = project.layers.filter((l) => l.id !== id);
      state.activePresetParams = state.activePresetParams.filter((p) => p.layer !== id);
      if (state.selectedId === id) state.selectedId = project.layers[0]?.id || null;
      refresh();
    },
    requestImage: (cb) => requestImage(cb),
  });
  drawStage();
}

// タイムラインのバー位置だけ軽く更新(尺変更時)
function updateBarsLight() {
  renderTimeline($("tlBody"), project, state, {
    onSelect: (id) => { state.selectedId = id; refresh(); },
    onChange: () => drawInspectorAndStage(),
    onToggleHidden: (id) => {
      const l = project.layers.find((x) => x.id === id);
      if (l) { l.hidden = !l.hidden; refresh(); }
    },
  });
}

// ---- 再生/一時停止アイコン ----
const ICON_PLAY = '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>';
const ICON_PAUSE = '<svg viewBox="0 0 24 24"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>';

function updatePlayButton() {
  const btn = $("btnPlay");
  if (!btn) return;
  btn.innerHTML = state.playing ? ICON_PAUSE : ICON_PLAY;
  btn.title = state.playing ? "一時停止" : "再生";
}

// ---- 描画ループ ----
function drawStage() {
  renderFrame(sctx, project, state.time, resources);
  const ratio = project.duration > 0 ? state.time / project.duration : 0;
  const scr = $("scrubber");
  scr.value = Math.round(ratio * 1000);
  scr.style.setProperty("--fill", (ratio * 100).toFixed(1) + "%");
  $("timeLabel").innerHTML =
    `${state.time.toFixed(2)}<span class="sep">/</span>${project.duration.toFixed(2)}s`;
  updatePlayhead($("tlBody"), project, state.time);
}

let lastTs = 0;
function loop(ts) {
  if (state.playing) {
    if (!lastTs) lastTs = ts;
    const dt = (ts - lastTs) / 1000;
    lastTs = ts;
    state.time += dt;
    if (state.time >= project.duration) state.time = 0;
    drawStage();
  } else {
    lastTs = 0;
  }
  requestAnimationFrame(loop);
}

// ---- トップバー配線 ----
function wireTop() {
  $("btnApplyStage").onclick = () => { applyStage(); refresh(); toast("ステージ設定を適用"); };
  $("btnExportPng").onclick = exportPngSequence;
  $("btnExportGif").onclick = exportGif;
  window.addEventListener("resize", () => { fitStage(); });

  // AI生成の差し込み口(将来対応)
  const key = $("apiKey");
  const gen = $("btnGenerate");
  key.addEventListener("input", () => { gen.disabled = key.value.trim().length < 8; });
  gen.onclick = () =>
    toast("生成APIは未接続です。キーと差し込み口のみ用意しています。");
}

// ---- 再生操作 ----
function wireTransport() {
  $("btnPlay").onclick = () => { state.playing = !state.playing; updatePlayButton(); };
  $("btnStop").onclick = () => { state.playing = false; state.time = 0; updatePlayButton(); drawStage(); };
  $("scrubber").addEventListener("input", (e) => {
    state.playing = false;
    updatePlayButton();
    state.time = (e.target.value / 1000) * project.duration;
    drawStage();
  });
  updatePlayButton();
}

// ---- 画像読み込み ----
let imageCbCounter = 0;
function requestImage(cb) {
  const input = $("imageInput");
  input.value = "";
  const handler = () => {
    const file = input.files[0];
    input.removeEventListener("change", handler);
    if (!file) return;
    const key = `img_${++imageCbCounter}`;
    const img = new Image();
    img.onload = () => { resources.images[key] = img; cb(key); toast("画像を読み込みました"); };
    img.src = URL.createObjectURL(file);
    resources.images[key] = img;
  };
  input.addEventListener("change", handler);
  input.click();
}

// ---- エクスポート: 連番PNG(ZIP) ----
async function exportPngSequence() {
  const wasPlaying = state.playing;
  state.playing = false;
  const totalFrames = Math.max(1, Math.round(project.duration * project.fps));
  const zip = new ZipBuilder();
  const pad = String(totalFrames).length;

  toast(`連番PNGを生成中… 0/${totalFrames}`);
  for (let i = 0; i < totalFrames; i++) {
    const t = (i / project.fps);
    renderFrame(sctx, project, Math.min(t, project.duration), resources);
    const blob = await new Promise((res) => stage.toBlob(res, "image/png"));
    const buf = new Uint8Array(await blob.arrayBuffer());
    const name = `frame_${String(i + 1).padStart(pad, "0")}.png`;
    zip.addFile(name, buf);
    if (i % 5 === 0) toast(`連番PNGを生成中… ${i + 1}/${totalFrames}`);
    await new Promise((r) => setTimeout(r, 0)); // UIを固めない
  }
  const out = zip.build();
  downloadBlob(out, `animation_png_${project.width}x${project.height}.zip`);
  toast(`連番PNG(${totalFrames}枚)をダウンロードしました`);
  state.time = 0; drawStage();
  state.playing = wasPlaying;
}

// ---- エクスポート: GIF ----
async function exportGif() {
  const wasPlaying = state.playing;
  state.playing = false;
  const totalFrames = Math.max(1, Math.round(project.duration * project.fps));
  const delay = 1000 / project.fps;
  const enc = new GIFEncoder(project.width, project.height);
  enc.setRepeat(0);
  enc.setDelay(delay);
  enc.setQuality(10);
  enc.start();

  toast(`GIFを生成中… 0/${totalFrames}`);
  for (let i = 0; i < totalFrames; i++) {
    const t = (i / project.fps);
    renderFrame(sctx, project, Math.min(t, project.duration), resources);
    enc.addFrame(sctx);
    if (i % 3 === 0) toast(`GIFを生成中… ${i + 1}/${totalFrames}`);
    await new Promise((r) => setTimeout(r, 0));
  }
  const bytes = enc.finish();
  const blob = new Blob([bytes], { type: "image/gif" });
  downloadBlob(blob, `animation_${project.width}x${project.height}.gif`);
  toast("GIFをダウンロードしました");
  state.time = 0; drawStage();
  state.playing = wasPlaying;
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click();
  setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url); }, 1000);
}

// ---- トースト ----
let toastTimer = null;
function toast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2200);
}

init();

})();
