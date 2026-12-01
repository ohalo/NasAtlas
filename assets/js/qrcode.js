/* =========================================================
   Minimal QR Code encoder (byte mode, versions 1-10)
   Exposes: window.QRCode.encode(text, level) -> boolean[][]
   No dependencies, runs entirely in the browser.
   ========================================================= */

(function (global) {
  'use strict';

  var EXP = new Uint8Array(512);
  var LOG = new Uint8Array(256);
  var i, j;

  for (i = 0; i < 8; i++) EXP[i] = 1 << i;
  for (i = 8; i < 512; i++) EXP[i] = EXP[i - 4] ^ EXP[i - 5] ^ EXP[i - 6] ^ EXP[i - 8];
  for (i = 0; i < 255; i++) LOG[EXP[i]] = i;

  function gfMul(x, y) {
    return x === 0 || y === 0 ? 0 : EXP[LOG[x] + LOG[y]];
  }

  var ECC_PER_BLOCK = {
    L: [-1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18],
    M: [-1, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26],
    Q: [-1, 13, 22, 18, 26, 18, 24, 18, 22, 20, 24],
    H: [-1, 17, 28, 22, 16, 22, 28, 26, 26, 24, 28]
  };
  var NUM_BLOCKS = {
    L: [-1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4],
    M: [-1, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5],
    Q: [-1, 1, 1, 2, 2, 4, 4, 6, 6, 8, 8],
    H: [-1, 1, 1, 2, 4, 4, 4, 5, 6, 8, 8]
  };
  var ECC_BITS = { L: 1, M: 0, Q: 3, H: 2 };

  function rawDataModules(ver) {
    var result = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
      var numAlign = Math.floor(ver / 7) + 2;
      result -= (25 * numAlign - 10) * numAlign - 55;
      if (ver >= 7) result -= 36;
    }
    return result;
  }

  function dataCodewords(ver, level) {
    return Math.floor(rawDataModules(ver) / 8)
      - ECC_PER_BLOCK[level][ver] * NUM_BLOCKS[level][ver];
  }

  function rsDivisor(degree) {
    var result = new Uint8Array(degree);
    result[degree - 1] = 1;
    var root = 1;
    for (var k = 0; k < degree; k++) {
      for (var m = 0; m < degree; m++) {
        result[m] = gfMul(result[m], root);
        if (m + 1 < degree) result[m] ^= result[m + 1];
      }
      root = gfMul(root, 0x02);
    }
    return result;
  }

  function rsRemainder(data, divisor) {
    var result = new Uint8Array(divisor.length);
    for (var k = 0; k < data.length; k++) {
      var factor = data[k] ^ result[0];
      result.copyWithin(0, 1);
      result[result.length - 1] = 0;
      for (var m = 0; m < divisor.length; m++) result[m] ^= gfMul(divisor[m], factor);
    }
    return result;
  }

  function BitBuffer() { this.bits = []; }
  BitBuffer.prototype.append = function (value, length) {
    for (var k = 0; k < length; k++) this.bits.push(((value >>> (length - 1 - k)) & 1) !== 0);
  };

  function encodeBytes(text, level) {
    var bytes = new TextEncoder().encode(text);
    var version = 0;
    for (var ver = 1; ver <= 10; ver++) {
      var capacity = dataCodewords(ver, level) * 8;
      var countBits = ver <= 9 ? 8 : 16;
      if (4 + countBits + bytes.length * 8 <= capacity) { version = ver; break; }
    }
    if (!version) throw new Error('内容过长，请缩短文本（支持最多约 270 字节）');

    var bits = new BitBuffer();
    var capacityBits = dataCodewords(version, level) * 8;
    bits.append(0b0100, 4);
    bits.append(bytes.length, version <= 9 ? 8 : 16);
    for (var k = 0; k < bytes.length; k++) bits.append(bytes[k], 8);
    bits.append(0, Math.min(4, capacityBits - bits.bits.length));
    while (bits.bits.length % 8 !== 0) bits.append(0, 1);
    var pad = [0xEC, 0x11];
    while (bits.bits.length < capacityBits) bits.append(pad[(bits.bits.length / 8) % 2], 8);

    var data = [];
    for (k = 0; k < bits.bits.length; k += 8) {
      var byte = 0;
      for (j = 0; j < 8; j++) if (bits.bits[k + j]) byte |= 1 << (7 - j);
      data.push(byte);
    }

    var eccLen = ECC_PER_BLOCK[level][version];
    var numBlocks = NUM_BLOCKS[level][version];
    var raw = Math.floor(rawDataModules(version) / 8);
    var numShort = numBlocks - raw % numBlocks;
    var shortLen = Math.floor(raw / numBlocks);
    var divisor = rsDivisor(eccLen);
    var blocks = [];
    var offset = 0;
    for (var b = 0; b < numBlocks; b++) {
      var len = shortLen - eccLen + (b < numShort ? 0 : 1);
      var chunk = data.slice(offset, offset + len);
      offset += len;
      var ecc = rsRemainder(chunk, divisor);
      if (b < numShort) chunk.push(0);
      blocks.push(chunk.concat(Array.from(ecc)));
    }

    var codewords = [];
    for (var col = 0; col < blocks[0].length; col++) {
      for (b = 0; b < numBlocks; b++) {
        if (col !== shortLen - eccLen || b >= numShort) codewords.push(blocks[b][col]);
      }
    }
    return { version: version, codewords: codewords };
  }

  function getBit(value, index) { return ((value >>> index) & 1) !== 0; }

  function alignmentPositions(ver) {
    if (ver === 1) return [];
    var size = ver * 4 + 17;
    var numAlign = Math.floor(ver / 7) + 2;
    var step = Math.ceil((size - 13) / (numAlign - 1) / 2) * 2;
    var result = [6];
    for (var idx = 1; idx < numAlign - 1; idx++) result.push(size - 7 - (numAlign - 1 - idx) * step);
    result.push(size - 7);
    return result;
  }

  function Matrix(version) {
    this.size = version * 4 + 17;
    this.modules = Array.from({ length: this.size }, function () { return new Array(this.size).fill(false); }, this);
    this.functions = Array.from({ length: this.size }, function () { return new Array(this.size).fill(false); }, this);
  }
  Matrix.prototype.setFunction = function (x, y, dark) {
    if (x < 0 || x >= this.size || y < 0 || y >= this.size) return;
    this.modules[y][x] = dark;
    this.functions[y][x] = true;
  };
  Matrix.prototype.drawFinder = function (cx, cy) {
    for (var dy = -4; dy <= 4; dy++) {
      for (var dx = -4; dx <= 4; dx++) {
        var dist = Math.max(Math.abs(dx), Math.abs(dy));
        this.setFunction(cx + dx, cy + dy, dist !== 2 && dist !== 4);
      }
    }
  };

  function drawFormatBits(matrix, level, mask) {
    var data = ECC_BITS[level] << 3 | mask;
    var rem = data;
    for (var k = 0; k < 10; k++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    var bits = ((data << 10) | rem) ^ 0x5412;
    var size = matrix.size;
    for (k = 0; k <= 5; k++) matrix.setFunction(8, k, getBit(bits, k));
    matrix.setFunction(8, 7, getBit(bits, 6));
    matrix.setFunction(8, 8, getBit(bits, 7));
    matrix.setFunction(7, 8, getBit(bits, 8));
    for (k = 9; k < 15; k++) matrix.setFunction(14 - k, 8, getBit(bits, k));
    for (k = 0; k < 8; k++) matrix.setFunction(size - 1 - k, 8, getBit(bits, k));
    for (k = 8; k < 15; k++) matrix.setFunction(8, size - 15 + k, getBit(bits, k));
    matrix.setFunction(8, size - 8, true);
  }

  function drawVersionBits(matrix, version) {
    if (version < 7) return;
    var rem = version;
    for (var k = 0; k < 12; k++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
    var bits = version << 12 | rem;
    var size = matrix.size;
    for (var idx = 0; idx < 18; idx++) {
      var bit = getBit(bits, idx);
      var a = size - 11 + idx % 3;
      var b = Math.floor(idx / 3);
      matrix.setFunction(a, b, bit);
      matrix.setFunction(b, a, bit);
    }
  }

  function drawFunctionPatterns(matrix, version, level) {
    var size = matrix.size;
    for (var idx = 0; idx < size; idx++) {
      matrix.setFunction(6, idx, idx % 2 === 0);
      matrix.setFunction(idx, 6, idx % 2 === 0);
    }
    matrix.drawFinder(3, 3);
    matrix.drawFinder(size - 4, 3);
    matrix.drawFinder(3, size - 4);

    var positions = alignmentPositions(version);
    for (var p = 0; p < positions.length; p++) {
      for (var q = 0; q < positions.length; q++) {
        if ((p === 0 && q === 0) || (p === 0 && q === positions.length - 1) ||
            (p === positions.length - 1 && q === 0)) continue;
        var cx = positions[p], cy = positions[q];
        for (var dy = -2; dy <= 2; dy++) {
          for (var dx = -2; dx <= 2; dx++) {
            matrix.setFunction(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
          }
        }
      }
    }
    drawFormatBits(matrix, level, 0);
    drawVersionBits(matrix, version);
  }

  function drawCodewords(matrix, codewords) {
    var size = matrix.size;
    var bitIndex = 0;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) {
        for (var j = 0; j < 2; j++) {
          var x = right - j;
          var upward = ((right + 1) & 2) === 0;
          var y = upward ? size - 1 - vert : vert;
          if (!matrix.functions[y][x] && bitIndex < codewords.length * 8) {
            matrix.modules[y][x] = getBit(codewords[bitIndex >>> 3], 7 - (bitIndex & 7));
            bitIndex++;
          }
        }
      }
    }
  }

  function applyMask(matrix, mask) {
    var size = matrix.size;
    for (var y = 0; y < size; y++) {
      for (var x = 0; x < size; x++) {
        if (matrix.functions[y][x]) continue;
        var invert = false;
        switch (mask) {
          case 0: invert = (x + y) % 2 === 0; break;
          case 1: invert = y % 2 === 0; break;
          case 2: invert = x % 3 === 0; break;
          case 3: invert = (x + y) % 3 === 0; break;
          case 4: invert = (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0; break;
          case 5: invert = x * y % 2 + x * y % 3 === 0; break;
          case 6: invert = (x * y % 2 + x * y % 3) % 2 === 0; break;
          case 7: invert = ((x + y) % 2 + x * y % 3) % 2 === 0; break;
        }
        if (invert) matrix.modules[y][x] = !matrix.modules[y][x];
      }
    }
  }

  function penalty(matrix) {
    var size = matrix.size;
    var modules = matrix.modules;
    var result = 0;

    for (var y = 0; y < size; y++) {
      var runColor = false, runLength = 0;
      for (var x = 0; x < size; x++) {
        if (modules[y][x] === runColor) {
          runLength++;
          if (runLength === 5) result += 3;
          else if (runLength > 5) result++;
        } else {
          runColor = modules[y][x];
          runLength = 1;
        }
      }
    }
    for (x = 0; x < size; x++) {
      runColor = false; runLength = 0;
      for (y = 0; y < size; y++) {
        if (modules[y][x] === runColor) {
          runLength++;
          if (runLength === 5) result += 3;
          else if (runLength > 5) result++;
        } else {
          runColor = modules[y][x];
          runLength = 1;
        }
      }
    }
    for (y = 0; y < size - 1; y++) {
      for (x = 0; x < size - 1; x++) {
        var c = modules[y][x];
        if (c === modules[y][x + 1] && c === modules[y + 1][x] && c === modules[y + 1][x + 1]) result += 3;
      }
    }
    var pattern1 = [true, false, true, true, true, false, true];
    var pattern2 = [false, true, true, true, false, true, true];
    for (y = 0; y < size; y++) {
      for (x = 0; x < size - 10; x++) {
        var match1 = true, match2 = true;
        for (var k = 0; k < 7; k++) {
          if (modules[y][x + k] !== pattern1[k]) match1 = false;
          if (modules[y][x + k] !== pattern2[k]) match2 = false;
        }
        if (match1) result += 40;
        if (match2) result += 40;
      }
    }
    var dark = 0;
    for (y = 0; y < size; y++) for (x = 0; x < size; x++) if (modules[y][x]) dark++;
    var total = size * size;
    var percent = dark * 100 / total;
    result += Math.floor(Math.abs(percent - 50) / 5) * 10;
    return result;
  }

  function encode(text, level) {
    level = String(level || 'M').toUpperCase();
    if (!ECC_BITS.hasOwnProperty(level)) throw new Error('未知纠错级别：' + level);

    var encoded = encodeBytes(text, level);
    var bestMatrix = null;
    var bestScore = Infinity;

    for (var mask = 0; mask < 8; mask++) {
      var matrix = new Matrix(encoded.version);
      drawFunctionPatterns(matrix, encoded.version, level);
      drawCodewords(matrix, encoded.codewords);
      applyMask(matrix, mask);
      drawFormatBits(matrix, level, mask);
      var score = penalty(matrix);
      if (score < bestScore) {
        bestScore = score;
        bestMatrix = matrix;
      }
    }
    return bestMatrix.modules;
  }

  global.QRCode = { encode: encode };
})(window);
