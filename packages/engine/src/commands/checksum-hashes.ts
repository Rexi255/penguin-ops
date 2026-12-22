// The hash functions of the checksum commands in plain TypeScript: MD5 (RFC 1321), SHA-1 and the
// SHA-2 family (FIPS 180-4), and the checksums of `cksum`: the POSIX CRC, the CRC-32 of zlib and
// the 16-bit sums of BSD and System V. They work on the bytes of a text.
//
// The constants of SHA-2 are not written down but computed as the standard defines them: the
// first bits of the fractions of square and cube roots of the first primes.

/** Rotates a 32-bit word; JavaScript's bit operations work on 32 bits. */
const rotateLeft = (word: number, bits: number) => (word << bits) | (word >>> (32 - bits));

/**
 * The padded message of the MD5 and SHA functions: a bit 1, zeros, and the length in bits in the
 * last `lengthSize` bytes, so that the whole fills blocks of `blockSize` bytes.
 */
function pad(
  bytes: readonly number[],
  blockSize: number,
  lengthSize: number,
  littleEndian: boolean,
): number[] {
  const padded = [...bytes, 0x80];
  while (padded.length % blockSize !== blockSize - lengthSize) {
    padded.push(0);
  }
  const bits = BigInt(bytes.length) * 8n;
  const length = Array.from({ length: lengthSize }, (_, index) =>
    Number((bits >> BigInt(index * 8)) & 0xffn),
  );
  for (const byte of littleEndian ? length : length.reverse()) {
    padded.push(byte);
  }
  return padded;
}

function hex(value: number | bigint, digits: number): string {
  return value.toString(16).padStart(digits, "0");
}

/** The big-endian 32-bit word at `offset`. */
function wordAt(bytes: readonly number[], offset: number): number {
  return (
    ((bytes[offset] ?? 0) << 24) |
    ((bytes[offset + 1] ?? 0) << 16) |
    ((bytes[offset + 2] ?? 0) << 8) |
    (bytes[offset + 3] ?? 0)
  );
}

function reverseWord(word: number): number {
  return ((word & 0xff) << 24) | ((word & 0xff00) << 8) | ((word >>> 8) & 0xff00) | (word >>> 24);
}

const MD5_SHIFTS = [
  [7, 12, 17, 22],
  [5, 9, 14, 20],
  [4, 11, 16, 23],
  [6, 10, 15, 21],
] as const;

const MD5_SINES = Array.from({ length: 64 }, (_, index) =>
  Math.floor(Math.abs(Math.sin(index + 1)) * 2 ** 32),
);

export function md5(bytes: readonly number[]): string {
  const message = pad(bytes, 64, 8, true);
  let [a0, b0, c0, d0] = [0x67452301, 0xefcdab89 | 0, 0x98badcfe | 0, 0x10325476];
  for (let block = 0; block < message.length; block += 64) {
    let [a, b, c, d] = [a0, b0, c0, d0];
    for (let step = 0; step < 64; step++) {
      const round = (step >> 2) >> 2;
      let mixed: number;
      let word: number;
      if (round === 0) {
        mixed = (b & c) | (~b & d);
        word = step;
      } else if (round === 1) {
        mixed = (d & b) | (~d & c);
        word = (5 * step + 1) % 16;
      } else if (round === 2) {
        mixed = b ^ c ^ d;
        word = (3 * step + 5) % 16;
      } else {
        mixed = c ^ (b | ~d);
        word = (7 * step) % 16;
      }
      const input = reverseWord(wordAt(message, block + word * 4));
      const sum = (a + mixed + (MD5_SINES[step] ?? 0) + input) | 0;
      const shift = MD5_SHIFTS[round]?.[step % 4] ?? 0;
      [a, d, c, b] = [d, c, b, (b + rotateLeft(sum, shift)) | 0];
    }
    a0 = (a0 + a) | 0;
    b0 = (b0 + b) | 0;
    c0 = (c0 + c) | 0;
    d0 = (d0 + d) | 0;
  }
  return [a0, b0, c0, d0].map((word) => hex(reverseWord(word) >>> 0, 8)).join("");
}

type Sha1State = readonly [number, number, number, number, number];

export function sha1(bytes: readonly number[]): string {
  const message = pad(bytes, 64, 8, false);
  let state: Sha1State = [0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476, 0xc3d2e1f0];
  for (let block = 0; block < message.length; block += 64) {
    const words = Array.from({ length: 16 }, (_, index) => wordAt(message, block + index * 4));
    const word = (index: number) => words[index] ?? 0;
    for (let index = 16; index < 80; index++) {
      words.push(
        rotateLeft(word(index - 3) ^ word(index - 8) ^ word(index - 14) ^ word(index - 16), 1),
      );
    }
    let [a, b, c, d, e] = state;
    for (let index = 0; index < 80; index++) {
      let mixed: number;
      if (index < 20) {
        mixed = ((b & c) | (~b & d)) + 0x5a827999;
      } else if (index < 40) {
        mixed = (b ^ c ^ d) + 0x6ed9eba1;
      } else if (index < 60) {
        mixed = ((b & c) | (b & d) | (c & d)) + 0x8f1bbcdc;
      } else {
        mixed = (b ^ c ^ d) + 0xca62c1d6;
      }
      const next = (rotateLeft(a, 5) + mixed + e + word(index)) | 0;
      [a, b, c, d, e] = [next, a, rotateLeft(b, 30), c, d];
    }
    state = [
      (state[0] + a) | 0,
      (state[1] + b) | 0,
      (state[2] + c) | 0,
      (state[3] + d) | 0,
      (state[4] + e) | 0,
    ];
  }
  return state.map((word) => hex(word >>> 0, 8)).join("");
}

const MASK_64 = 2n ** 64n - 1n;
const MASK_32 = 2n ** 32n - 1n;

function firstPrimes(count: number): readonly bigint[] {
  const primes: bigint[] = [];
  for (let candidate = 2n; primes.length < count; candidate++) {
    if (primes.every((prime) => candidate % prime !== 0n)) {
      primes.push(candidate);
    }
  }
  return primes;
}

/** The first 64 bits of the fraction of the `degree`-th root of `value`. */
function rootFraction(value: bigint, degree: bigint): bigint {
  const target = value << (64n * degree);
  // The roots are below 2^5, so the scaled ones are below 2^69.
  let root = 0n;
  for (let bit = 2n ** 69n; bit > 0n; bit >>= 1n) {
    if ((root + bit) ** degree <= target) {
      root += bit;
    }
  }
  return root & MASK_64;
}

const PRIMES = firstPrimes(80);
const SHA512_CONSTANTS = PRIMES.map((prime) => rootFraction(prime, 3n));
const SHA512_START = PRIMES.slice(0, 8).map((prime) => rootFraction(prime, 2n));
const SHA384_START = PRIMES.slice(8, 16).map((prime) => rootFraction(prime, 2n));

/** What differs between the SHA-2 functions with words of 32 and of 64 bits. */
interface Sha2Variant {
  readonly wordBits: 32 | 64;
  readonly constants: readonly bigint[];
  /** The two rotations and the shift of the functions σ0 and σ1. */
  readonly schedule: readonly [readonly bigint[], readonly bigint[]];
  /** The three rotations of the functions Σ0 and Σ1. */
  readonly rounds: readonly [readonly bigint[], readonly bigint[]];
}

const WORDS_32: Sha2Variant = {
  wordBits: 32,
  constants: SHA512_CONSTANTS.slice(0, 64).map((constant) => constant >> 32n),
  schedule: [
    [7n, 18n, 3n],
    [17n, 19n, 10n],
  ],
  rounds: [
    [2n, 13n, 22n],
    [6n, 11n, 25n],
  ],
};

const WORDS_64: Sha2Variant = {
  wordBits: 64,
  constants: SHA512_CONSTANTS,
  schedule: [
    [1n, 8n, 7n],
    [19n, 61n, 6n],
  ],
  rounds: [
    [28n, 34n, 39n],
    [14n, 18n, 41n],
  ],
};

/** SHA-2 with the start values `start`; the result has the first `length` hexadecimal digits. */
function sha2(
  bytes: readonly number[],
  variant: Sha2Variant,
  start: readonly bigint[],
  length: number,
): string {
  const size = BigInt(variant.wordBits);
  const mask = variant.wordBits === 32 ? MASK_32 : MASK_64;
  const wordBytes = variant.wordBits / 8;
  const rotate = (word: bigint, bits = 0n) => ((word >> bits) | (word << (size - bits))) & mask;
  const mix = (word: bigint, [first, second, third]: readonly bigint[]) =>
    rotate(word, first) ^ rotate(word, second) ^ rotate(word, third);
  const spread = (word: bigint, [first, second, shift = 0n]: readonly bigint[]) =>
    rotate(word, first) ^ rotate(word, second) ^ (word >> shift);
  const message = pad(bytes, wordBytes * 16, wordBytes * 2, false);
  let state = start;
  for (let block = 0; block < message.length; block += wordBytes * 16) {
    const words = Array.from({ length: 16 }, (_, index) => {
      const offset = block + index * wordBytes;
      return message
        .slice(offset, offset + wordBytes)
        .reduce((word, byte) => (word << 8n) | BigInt(byte), 0n);
    });
    const word = (index: number) => words[index] ?? 0n;
    for (let index = 16; index < variant.constants.length; index++) {
      const sum =
        word(index - 16) +
        spread(word(index - 15), variant.schedule[0]) +
        word(index - 7) +
        spread(word(index - 2), variant.schedule[1]);
      words.push(sum & mask);
    }
    let [a = 0n, b = 0n, c = 0n, d = 0n, e = 0n, f = 0n, g = 0n, h = 0n] = state;
    for (const [index, constant] of variant.constants.entries()) {
      const choice = (e & f) ^ (~e & mask & g);
      const first = h + mix(e, variant.rounds[1]) + choice + constant + word(index);
      const majority = (a & b) ^ (a & c) ^ (b & c);
      const second = mix(a, variant.rounds[0]) + majority;
      [a, b, c, d, e, f, g, h] = [(first + second) & mask, a, b, c, (d + first) & mask, e, f, g];
    }
    const added = [a, b, c, d, e, f, g, h];
    state = state.map((value, index) => (value + (added[index] ?? 0n)) & mask);
  }
  return state
    .map((value) => hex(value, wordBytes * 2))
    .join("")
    .slice(0, length);
}

export function sha256(bytes: readonly number[]): string {
  const start = SHA512_START.map((value) => value >> 32n);
  return sha2(bytes, WORDS_32, start, 64);
}

export function sha224(bytes: readonly number[]): string {
  const start = SHA384_START.map((value) => value & MASK_32);
  return sha2(bytes, WORDS_32, start, 56);
}

export function sha512(bytes: readonly number[]): string {
  return sha2(bytes, WORDS_64, SHA512_START, 128);
}

export function sha384(bytes: readonly number[]): string {
  return sha2(bytes, WORDS_64, SHA384_START, 96);
}

/** One step of the POSIX CRC, highest bit first. */
function crcStep(crc: number, byte: number): number {
  let value = crc ^ (byte << 24);
  for (let bit = 0; bit < 8; bit++) {
    value = value < 0 ? (value << 1) ^ 0x04c11db7 : value << 1;
  }
  return value;
}

/** The CRC of POSIX `cksum`: over the bytes and then over their number, lowest byte first. */
export function posixCrc(bytes: readonly number[]): number {
  let crc = bytes.reduce(crcStep, 0);
  for (let length = bytes.length; length > 0; length = Math.floor(length / 256)) {
    crc = crcStep(crc, length % 256);
  }
  return ~crc >>> 0;
}

/** The CRC-32 of zlib and Ethernet, `cksum -a crc32b`. */
export function crc32b(bytes: readonly number[]): number {
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc & 1) === 0 ? crc >>> 1 : (crc >>> 1) ^ 0xedb88320;
    }
  }
  return ~crc >>> 0;
}

/** The checksum of BSD's `sum`: 16 bits, rotated right before each byte is added. */
export function bsdSum(bytes: readonly number[]): number {
  return bytes.reduce((sum, byte) => (((sum >> 1) | ((sum & 1) << 15)) + byte) & 0xffff, 0);
}

/** The checksum of System V's `sum`: the sum of all bytes folded to 16 bits. */
export function sysvSum(bytes: readonly number[]): number {
  const sum = bytes.reduce((total, byte) => (total + byte) % 2 ** 32, 0);
  const folded = (sum % 0x10000) + Math.floor(sum / 0x10000);
  return (folded % 0x10000) + Math.floor(folded / 0x10000);
}
