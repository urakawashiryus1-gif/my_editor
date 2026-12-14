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

export class GIFEncoder {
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
