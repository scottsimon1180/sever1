/* The Calculator's arithmetic: the keys in, the display out. No DOM, so it
 * runs under Node as well (tests/calculator-engine.mjs).
 *
 * The binary says what it keeps -- a stack of CalcStackItems, each a number,
 * an operator and a precedence; the display value and whether the user typed
 * it; a memory value -- and this keeps the same. So × and ÷ bind tighter
 * than + and −: 2 + 3 × 4 = 14, and pressing + after it shows the 14 while
 * pressing × after 2 + 3 shows the 3 still waiting.
 *
 * A number is typed as text, so "0.10" and "-0" look as they were typed, and
 * becomes a number when an operator takes it. The arithmetic is JavaScript's
 * doubles, where the device's was NSDecimalNumber; every result is rounded to
 * 15 significant digits, which puts back what binary fractions lose
 * (0.1 + 0.2 is 0.3) long before the display's 9 digits could show it.
 */

/* Portrait's _maxDigitsForCurrentOrientation: a typed number stops taking
   digits at 9. The display shows results to 9 significant digits too. */
export const MAX_DIGITS = 9;

const PRECEDENCE = { add: 1, subtract: 1, multiply: 2, divide: 2 };

const tidy = (x) => (x === 0 ? 0 : Number(x.toPrecision(15)));

function apply(a, op, b) {
  switch (op) {
    case 'add': return tidy(a + b);
    case 'subtract': return tidy(a - b);
    case 'multiply': return tidy(a * b);
    case 'divide': return b === 0 ? NaN : tidy(a / b);
    default: return b;
  }
}

const digitCount = (text) => text.replace(/[^0-9]/g, '').length;

export class Calculator {
  constructor() {
    this.memory = 0;
    this.allClear();
  }

  /* Everything but memory, which only mc clears. */
  allClear() {
    this.entry = null;      // the number being typed, as text; null if none
    this.value = 0;         // what the display shows when nothing is typed
    this.stack = [];        // [{ value, op }], waiting for their right sides
    this.awaiting = false;  // an operator was just pressed: its ring is up
    this.last = null;       // { op, operand }: what another = repeats
    this.error = false;
  }

  /* The number on the display. */
  get display() {
    return this.entry === null ? this.value : Number(this.entry);
  }

  /* The clear key reads C while there is a typed number to clear, else AC. */
  get clearLabel() {
    return this.entry !== null && !this.error ? 'C' : 'AC';
  }

  /* The operator whose ring is showing, if any: the one waiting for the
     number the next digit starts. */
  get ringedOperator() {
    return this.awaiting && this.stack.length ? this.stack[this.stack.length - 1].op : null;
  }

  get hasMemory() {
    return this.memory !== 0;
  }

  press(key) {
    if (/^[0-9]$/.test(key)) this.digit(key);
    else if (key === 'decimal') this.decimal();
    else if (key in PRECEDENCE) this.operator(key);
    else if (key === 'equals') this.equals();
    else if (key === 'negate') this.negate();
    else if (key === 'clear') this.clear();
    else if (key === 'allclear') this.allClear();
    else if (key === 'mc') this.memory = 0;
    else if (key === 'mplus') this.addToMemory(1);
    else if (key === 'mminus') this.addToMemory(-1);
    else if (key === 'mr') this.recall(this.memory);
  }

  /* A typed number starts over after an Error, as though AC had gone first. */
  startEntry(text) {
    if (this.error) this.allClear();
    this.entry = text;
    this.awaiting = false;
  }

  digit(d) {
    if (this.entry === null || this.error) {
      this.startEntry(d);
      return;
    }
    if (digitCount(this.entry) >= MAX_DIGITS) return;
    if (this.entry === '0') this.entry = d;
    else if (this.entry === '-0') this.entry = `-${d}`;
    else this.entry += d;
  }

  decimal() {
    if (this.entry === null || this.error) {
      this.startEntry('0.');
      return;
    }
    if (this.entry.includes('.') || digitCount(this.entry) >= MAX_DIGITS) return;
    this.entry += '.';
  }

  /* Takes the typed number, if there is one, as a value. */
  commit() {
    if (this.entry !== null) {
      this.value = tidy(Number(this.entry));
      this.entry = null;
    }
    return this.value;
  }

  fail() {
    this.error = true;
    this.entry = null;
    this.value = NaN;
    this.stack = [];
    this.awaiting = false;
    this.last = null;
  }

  operator(op) {
    if (this.error) return;
    /* A second operator in a row changes its mind: the ring moves. The
       number the first was holding is taken back and gathered as the new
       one gathers: 2 − 3 × and then − is (2 − 3) −, and the display reads
       -1. Only renamed, the 3 would wait there and 2 − 3 − 4 come out as
       2 − (3 − 4). */
    let x = this.awaiting && this.stack.length ? this.stack.pop().value : this.commit();
    while (this.stack.length && PRECEDENCE[this.stack[this.stack.length - 1].op] >= PRECEDENCE[op]) {
      const item = this.stack.pop();
      x = apply(item.value, item.op, x);
    }
    if (!Number.isFinite(x)) {
      this.fail();
      return;
    }
    this.value = x;
    this.stack.push({ value: x, op });
    this.awaiting = true;
  }

  equals() {
    if (this.error) return;
    let x = this.commit();
    if (this.stack.length) {
      /* 2 + = takes the 2 as its own right side, as the ring invited. */
      const top = this.stack[this.stack.length - 1];
      this.last = { op: top.op, operand: x };
      while (this.stack.length) {
        const item = this.stack.pop();
        x = apply(item.value, item.op, x);
      }
    } else if (this.last) {
      /* = again repeats the last operation on the result: 2 + 3 = = is 8. */
      x = apply(x, this.last.op, this.last.operand);
    }
    this.awaiting = false;
    if (!Number.isFinite(x)) {
      this.fail();
      return;
    }
    this.value = x;
  }

  negate() {
    if (this.error) return;
    if (this.entry !== null) {
      this.entry = this.entry.startsWith('-') ? this.entry.slice(1) : `-${this.entry}`;
    } else if (this.awaiting) {
      /* The ring is up and nothing typed: ± starts the next number, "-0". */
      this.startEntry('-0');
    } else {
      this.value = this.value === 0 ? 0 : -this.value;
    }
  }

  /* C: the typed number goes and the display reads 0. What it was going to
     be added to is kept, so 2 + 5 C 3 = is 5. */
  clear() {
    if (this.error) {
      this.allClear();
      return;
    }
    this.entry = null;
    this.value = 0;
    this.awaiting = false;
  }

  addToMemory(sign) {
    if (this.error) return;
    const x = this.commit();
    this.memory = tidy(this.memory + sign * x);
  }

  /* mr, and Paste: a number arrives whole, as a result does, so the next
     digit starts a new one. */
  recall(x) {
    if (this.error) this.allClear();
    if (!Number.isFinite(x)) return;
    this.entry = null;
    this.value = x;
    this.awaiting = false;
  }

  /* A swipe across the display takes back the last character typed. */
  backspace() {
    if (this.entry === null || this.error) return false;
    let text = this.entry.slice(0, -1);
    if (text === '' || text === '-') text = '0';
    this.entry = text;
    return true;
  }
}

/* Display text ------------------------------------------------------------ */

const GROUP = ',';

/* 1234567.5 -> 1,234,567.5; the sign and any fraction are left alone. */
function group(text) {
  const match = /^(-?)(\d+)(.*)$/.exec(text);
  if (!match) return text;
  const [, sign, whole, rest] = match;
  return sign + whole.replace(/\B(?=(\d{3})+(?!\d))/g, GROUP) + rest;
}

const trimZeros = (text) => (text.includes('.') ? text.replace(/\.?0+$/, '') : text);

/* The binary's own format for an exponent is "e%+d": 1e+10, 1.5e-7. The
   mantissa gets the digits the exponent leaves of the 9. */
function scientific(x) {
  const exponent = Number(x.toExponential(MAX_DIGITS - 1).split('e')[1]);
  const room = Math.max(1, MAX_DIGITS - String(Math.abs(exponent)).length);
  const [mantissa, exp] = x.toExponential(room - 1).split('e');
  const e = Number(exp);
  return `${trimZeros(mantissa)}e${e < 0 ? '-' : '+'}${Math.abs(e)}`;
}

/* How many significant digits a number has, to 9. */
const significant = (x) => trimZeros(Math.abs(x).toPrecision(MAX_DIGITS))
  .replace(/e.*$/, '').replace('.', '').replace(/^0+/, '').length;

/* A result as the display shows it: 9 digits, the leading 0 of a fraction
   counted, grouped in threes. Scientific once the number is too big for 9
   digits, or so small that 9 would lose digits scientific would keep and
   show fewer than 4. That threshold is a judgement: the binary's
   _minimumDigitsSavedBeforeScientific holds the device's, as a number no
   string gives away. */
export function formatNumber(x) {
  if (!Number.isFinite(x)) return 'Error';
  if (x === 0) return '0';
  const rounded = Number(x.toPrecision(MAX_DIGITS));
  const exponent = Number(rounded.toExponential().split('e')[1]);
  if (exponent >= MAX_DIGITS) return scientific(x);
  if (exponent >= 0) return group(trimZeros(x.toFixed(MAX_DIGITS - 1 - exponent)));
  const shown = MAX_DIGITS + exponent;   // significant digits left after "0.000"
  if (shown < Math.min(significant(x), 4)) return scientific(x);
  const text = trimZeros(x.toFixed(MAX_DIGITS - 1));
  return text === '0' || text === '-0' ? scientific(x) : group(text);
}

/* What the display shows: the number being typed exactly as typed, or the
   last result. */
export function displayText(calc) {
  if (calc.error) return 'Error';
  return calc.entry !== null ? group(calc.entry) : formatNumber(calc.value);
}

/* What Copy puts on the pasteboard: the display without its grouping. */
export function copyText(calc) {
  return displayText(calc).split(GROUP).join('');
}

/* A pasted number, or null. Grouping commas and spaces are forgiven. */
export function parsePasted(text) {
  const clean = String(text || '').trim().replace(/[,\s]/g, '').replace(/[−–]/g, '-');
  if (!/^-?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(clean)) return null;
  const x = Number(clean);
  return Number.isFinite(x) ? x : null;
}
