/**
 * Warhammer 40,000 — Offline Zero-Dependency ISO/IEC 18004 QR Code Generator (v5.9.18)
 * Pure JavaScript Byte-Mode QR Encoder (Versions 1–25, Error Correction Level L, up to ~1,270 bytes).
 * Generates razor-sharp inline SVG QR codes for tabletop across-the-table phone scanning — 100% offline!
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.W40K_QR = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ISO/IEC 18004 Table 9 — Error Correction Level L (Versions 1..25): [dataCodewords, ecPerBlock, numBlocks]
  const EC_L_SPEC = [
    null,
    [19, 7, 1],
    [34, 10, 1],
    [55, 15, 1],
    [80, 20, 1],
    [108, 26, 1],
    [136, 18, 2],
    [156, 20, 2],
    [194, 24, 2],
    [232, 30, 2],
    [274, 18, 4],
    [324, 20, 4],
    [370, 24, 4],
    [428, 26, 4],
    [461, 30, 4],
    [523, 22, 6],
    [589, 24, 6],
    [647, 28, 6],
    [721, 30, 6],
    [795, 28, 7],
    [861, 28, 8],
    [932, 28, 8],
    [1006, 28, 9],
    [1094, 30, 9],
    [1174, 30, 10],
    [1276, 26, 12]
  ];

  // ISO/IEC 18004 Annex E — Alignment Pattern Center Coordinates (Versions 1..25)
  const ALIGN_POS = [
    null,
    [],
    [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
    [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50], [6, 30, 54], [6, 32, 58], [6, 34, 62],
    [6, 26, 46, 66], [6, 26, 48, 70], [6, 26, 50, 74], [6, 30, 54, 78], [6, 30, 56, 82], [6, 30, 58, 86], [6, 34, 62, 90],
    [6, 28, 50, 72, 94], [6, 26, 50, 74, 98], [6, 30, 54, 78, 102], [6, 28, 54, 80, 106], [6, 32, 58, 84, 110]
  ];

  // GF(256) multiplication with primitive polynomial 0x11D
  function gfMul(x, y) {
    let z = 0;
    for (let i = 7; i >= 0; i--) {
      z = (z << 1) ^ ((z >>> 7) * 0x11D);
      z ^= ((y >>> i) & 1) * x;
    }
    return z;
  }

  function rsGeneratorPoly(degree) {
    const res = new Uint8Array(degree);
    res[degree - 1] = 1;
    let rootVal = 1;
    for (let i = 0; i < degree; i++) {
      for (let j = 0; j < degree; j++) {
        res[j] = gfMul(res[j], rootVal);
        if (j + 1 < degree) res[j] ^= res[j + 1];
      }
      rootVal = gfMul(rootVal, 0x02);
    }
    return res;
  }

  function rsComputeRemainder(data, divisor) {
    const rem = new Uint8Array(divisor.length);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ rem[0];
      rem.copyWithin(0, 1);
      rem[rem.length - 1] = 0;
      for (let j = 0; j < divisor.length; j++) {
        rem[j] ^= gfMul(divisor[j], factor);
      }
    }
    return rem;
  }

  function toUtf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') {
      return Array.from(new TextEncoder().encode(String(str || '')));
    }
    const enc = unescape(encodeURIComponent(String(str || '')));
    const out = [];
    for (let i = 0; i < enc.length; i++) out.push(enc.charCodeAt(i) & 0xFF);
    return out;
  }

  function pickVersionForBytes(byteLen) {
    for (let v = 1; v < EC_L_SPEC.length; v++) {
      const dataCapBits = EC_L_SPEC[v][0] * 8;
      const countBits = v <= 9 ? 8 : 16;
      const neededBits = 4 + countBits + byteLen * 8;
      if (neededBits <= dataCapBits) return v;
    }
    return -1;
  }

  function encodeDataAndEc(bytes, version) {
    const [dataCodewords, ecLen, numBlocks] = EC_L_SPEC[version];
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    };

    // Byte mode indicator (0100) + character count
    pushBits(0b0100, 4);
    pushBits(bytes.length, version <= 9 ? 8 : 16);
    for (const b of bytes) pushBits(b, 8);

    // Terminator (up to 4 zero bits) + byte alignment
    const capBits = dataCodewords * 8;
    const termLen = Math.min(4, capBits - bits.length);
    pushBits(0, termLen);
    while (bits.length % 8 !== 0) bits.push(0);

    // Pad codewords 0xEC, 0x11 alternating
    const data = [];
    for (let i = 0; i < bits.length; i += 8) {
      let byte = 0;
      for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
      data.push(byte);
    }
    let padToggle = 0;
    while (data.length < dataCodewords) {
      data.push(padToggle === 0 ? 0xEC : 0x11);
      padToggle ^= 1;
    }

    // Split into Reed-Solomon blocks (ISO Table 9 exact short/long block split)
    const shortBlockLen = Math.floor(dataCodewords / numBlocks);
    const numLongBlocks = dataCodewords % numBlocks;
    const numShortBlocks = numBlocks - numLongBlocks;
    const divisor = rsGeneratorPoly(ecLen);

    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (let b = 0; b < numBlocks; b++) {
      const len = shortBlockLen + (b >= numShortBlocks ? 1 : 0);
      const blk = data.slice(offset, offset + len);
      offset += len;
      dataBlocks.push(blk);
      ecBlocks.push(Array.from(rsComputeRemainder(blk, divisor)));
    }

    // Interleave data codewords, then EC codewords
    const finalBytes = [];
    const maxDataLen = shortBlockLen + (numLongBlocks > 0 ? 1 : 0);
    for (let i = 0; i < maxDataLen; i++) {
      for (let b = 0; b < numBlocks; b++) {
        if (i < dataBlocks[b].length) finalBytes.push(dataBlocks[b][i]);
      }
    }
    for (let i = 0; i < ecLen; i++) {
      for (let b = 0; b < numBlocks; b++) {
        finalBytes.push(ecBlocks[b][i]);
      }
    }
    return finalBytes;
  }

  function makeMatrix(size) {
    return Array.from({ length: size }, () => new Uint8Array(size));
  }

  function buildBaseFunctionMatrix(version) {
    const size = 17 + 4 * version;
    const modules = makeMatrix(size);
    const isFunc = makeMatrix(size);

    const setFunc = (x, y, dark) => {
      if (x < 0 || y < 0 || x >= size || y >= size) return;
      modules[y][x] = dark ? 1 : 0;
      isFunc[y][x] = 1;
    };

    // Timing patterns
    for (let i = 0; i < size; i++) {
      setFunc(6, i, i % 2 === 0);
      setFunc(i, 6, i % 2 === 0);
    }

    // Finder patterns (3 corners + 1-module white separator)
    const drawFinder = (cx, cy) => {
      for (let dy = -4; dy <= 4; dy++) {
        for (let dx = -4; dx <= 4; dx++) {
          const dist = Math.max(Math.abs(dx), Math.abs(dy));
          setFunc(cx + dx, cy + dy, dist !== 2 && dist !== 4);
        }
      }
    };
    drawFinder(3, 3);
    drawFinder(size - 4, 3);
    drawFinder(3, size - 4);

    // Alignment patterns
    const pos = ALIGN_POS[version] || [];
    for (let i = 0; i < pos.length; i++) {
      for (let j = 0; j < pos.length; j++) {
        if ((i === 0 && j === 0) || (i === 0 && j === pos.length - 1) || (i === pos.length - 1 && j === 0)) continue;
        const cx = pos[i], cy = pos[j];
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            setFunc(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
          }
        }
      }
    }

    // Reserve format info strips (filled properly per mask later)
    for (let i = 0; i <= 8; i++) {
      setFunc(8, i, false);
      setFunc(i, 8, false);
    }
    for (let i = size - 8; i < size; i++) {
      setFunc(8, i, false);
      setFunc(i, 8, false);
    }
    setFunc(8, size - 8, true); // Dark module

    // Version info blocks for Version >= 7 (18-bit BCH(18,6))
    if (version >= 7) {
      let rem = version;
      for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
      const vBits = (version << 12) | rem;
      for (let i = 0; i < 18; i++) {
        const bit = ((vBits >>> i) & 1) === 1;
        const a = size - 11 + (i % 3);
        const b = Math.floor(i / 3);
        setFunc(a, b, bit);
        setFunc(b, a, bit);
      }
    }

    return { size, modules, isFunc };
  }

  function writeFormatBits(modules, size, mask) {
    // Error correction Level L format indicator = 01 (binary)
    const data = (0b01 << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = ((data << 10) | rem) ^ 0x5412;

    // Copy 1 (around top-left finder)
    for (let i = 0; i <= 5; i++) modules[i][8] = (bits >>> i) & 1;
    modules[7][8] = (bits >>> 6) & 1;
    modules[8][8] = (bits >>> 7) & 1;
    modules[8][7] = (bits >>> 8) & 1;
    for (let i = 9; i < 15; i++) modules[8][14 - i] = (bits >>> i) & 1;

    // Copy 2 (top-right + bottom-left)
    for (let i = 0; i < 8; i++) modules[8][size - 1 - i] = (bits >>> i) & 1;
    for (let i = 8; i < 15; i++) modules[size - 15 + i][8] = (bits >>> i) & 1;
    modules[size - 8][8] = 1; // Always dark module
  }

  function placeCodewords(modules, isFunc, size, codewords) {
    let bitIdx = 0;
    const totalBits = codewords.length * 8;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) {
        const y = ((right + 1) & 2) === 0 ? (size - 1 - vert) : vert;
        for (let j = 0; j < 2; j++) {
          const x = right - j;
          if (isFunc[y][x]) continue;
          let dark = 0;
          if (bitIdx < totalBits) {
            dark = (codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
            bitIdx++;
          }
          modules[y][x] = dark;
        }
      }
    }
  }

  function applyMask(srcModules, isFunc, size, mask) {
    const out = srcModules.map((row) => new Uint8Array(row));
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (isFunc[y][x]) continue;
        let inv = false;
        switch (mask) {
          case 0: inv = (x + y) % 2 === 0; break;
          case 1: inv = y % 2 === 0; break;
          case 2: inv = x % 3 === 0; break;
          case 3: inv = (x + y) % 3 === 0; break;
          case 4: inv = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; break;
          case 5: inv = ((x * y) % 2 + (x * y) % 3) === 0; break;
          case 6: inv = (((x * y) % 2 + (x * y) % 3) % 2) === 0; break;
          case 7: inv = (((x + y) % 2 + (x * y) % 3) % 2) === 0; break;
        }
        if (inv) out[y][x] ^= 1;
      }
    }
    writeFormatBits(out, size, mask);
    return out;
  }

  function computePenalty(modules, size) {
    let penalty = 0;
    // Rule 1: Runs of 5+ same-color modules in rows & cols
    for (let y = 0; y < size; y++) {
      let runCol = modules[y][0], runLen = 1;
      for (let x = 1; x < size; x++) {
        if (modules[y][x] === runCol) {
          runLen++;
          if (runLen === 5) penalty += 3;
          else if (runLen > 5) penalty += 1;
        } else { runCol = modules[y][x]; runLen = 1; }
      }
    }
    for (let x = 0; x < size; x++) {
      let runCol = modules[0][x], runLen = 1;
      for (let y = 1; y < size; y++) {
        if (modules[y][x] === runCol) {
          runLen++;
          if (runLen === 5) penalty += 3;
          else if (runLen > 5) penalty += 1;
        } else { runCol = modules[y][x]; runLen = 1; }
      }
    }
    // Rule 2: 2x2 blocks of same color
    for (let y = 0; y < size - 1; y++) {
      for (let x = 0; x < size - 1; x++) {
        const c = modules[y][x];
        if (c === modules[y][x + 1] && c === modules[y + 1][x] && c === modules[y + 1][x + 1]) penalty += 3;
      }
    }
    // Rule 4: Dark balance near 50%
    let dark = 0;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) dark += modules[y][x];
    const total = size * size;
    const k = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
    penalty += Math.max(0, k) * 10;
    return penalty;
  }

  function encodeQR(text) {
    const bytes = toUtf8Bytes(text);
    const version = pickVersionForBytes(bytes.length);
    if (version < 0) return null;
    const codewords = encodeDataAndEc(bytes, version);
    const { size, modules, isFunc } = buildBaseFunctionMatrix(version);
    placeCodewords(modules, isFunc, size, codewords);

    let bestMask = 0;
    let bestModules = null;
    let bestPenalty = Infinity;
    for (let m = 0; m < 8; m++) {
      const cand = applyMask(modules, isFunc, size, m);
      const pen = computePenalty(cand, size);
      if (pen < bestPenalty) {
        bestPenalty = pen;
        bestMask = m;
        bestModules = cand;
      }
    }
    return { version, size, mask: bestMask, modules: bestModules, byteLength: bytes.length };
  }

  function renderQRSvg(text, opts) {
    const qr = encodeQR(text);
    if (!qr) return null;
    const o = opts || {};
    const quiet = o.quiet !== undefined ? o.quiet : 4;
    const pxSize = o.size || 240;
    const fg = o.fg || '#0b101d';
    const bg = o.bg || '#ffffff';
    const dim = qr.size + quiet * 2;
    const paths = [];
    for (let y = 0; y < qr.size; y++) {
      for (let x = 0; x < qr.size; x++) {
        if (qr.modules[y][x]) {
          paths.push(`M${x + quiet},${y + quiet}h1v1h-1z`);
        }
      }
    }
    return {
      ...qr,
      svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${dim} ${dim}" width="${pxSize}" height="${pxSize}" shape-rendering="crispEdges" role="img" aria-label="Scannable QR Code"><rect width="${dim}" height="${dim}" fill="${bg}"/><path d="${paths.join('')}" fill="${fg}"/></svg>`
    };
  }

  return {
    EC_L_SPEC,
    ALIGN_POS,
    encodeQR,
    renderQRSvg,
    _buildBaseFunctionMatrix: buildBaseFunctionMatrix
  };
}));
