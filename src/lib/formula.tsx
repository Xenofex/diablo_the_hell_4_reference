/**
 * Tiny formula renderer for the class pages — no library: the expression string is parsed here and
 * emitted as native MathML (stacked fractions, proper × and − signs), which current browsers typeset themselves.
 *   "clvl * STR / 71 + clvl / 2 + 1"  ->  (clvl × STR)/71 + clvl/2 + 1
 * Anything that does not parse as a plain arithmetic expression falls back to the raw text.
 */

type Tok = { t: 'num' | 'var' | 'perk' | 'op' | 'lp' | 'rp'; v: string };

const PAT_PERK = /^Perk\([^()]+\)/;
const PAT_NUM = /^\d+(?:\.\d+)?/;
const PAT_VAR = /^[A-Za-z_][A-Za-z_0-9]*/;

function tokenize(src: string): Tok[] | null {
  const toks: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    let m: RegExpExecArray | null;
    if (c === ' ') { i++; continue; }
    if ((m = PAT_PERK.exec(src.slice(i)))) { toks.push({ t: 'perk', v: m[0] }); i += m[0].length; continue; }
    if ((m = PAT_NUM.exec(src.slice(i)))) { toks.push({ t: 'num', v: m[0] }); i += m[0].length; continue; }
    if ((m = PAT_VAR.exec(src.slice(i)))) { toks.push({ t: 'var', v: m[0] }); i += m[0].length; continue; }
    if (c === '+' || c === '-' || c === '*' || c === '/' || c === '−') { toks.push({ t: 'op', v: c === '−' ? '-' : c }); i++; continue; }
    if (c === '(') { toks.push({ t: 'lp', v: c }); i++; continue; }
    if (c === ')') { toks.push({ t: 'rp', v: c }); i++; continue; }
    return null;
  }
  return toks;
}

type Node =
  | { t: 'num'; v: string }
  | { t: 'var'; v: string }
  | { t: 'perk'; v: string }
  | { t: 'neg'; e: Node }
  | { t: 'grp'; e: Node }
  | { t: 'bin'; op: '+' | '-' | '*' | '/'; l: Node; r: Node };

function parse(src: string): Node | null {
  const toks = tokenize(src);
  if (!toks || !toks.length) return null;
  const ts: Tok[] = toks;
  let p = 0;
  const peek = () => ts[p];
  const isOp = (...ops: string[]) => !!peek() && peek().t === 'op' && ops.includes(peek().v);

  function expr(): Node | null {
    let left = term();
    if (!left) return null;
    while (isOp('+', '-')) {
      const op = ts[p++].v as '+' | '-';
      const right = term();
      if (!right) return null;
      left = { t: 'bin', op, l: left, r: right };
    }
    return left;
  }
  function term(): Node | null {
    let left = unary();
    if (!left) return null;
    while (isOp('*', '/')) {
      const op = ts[p++].v as '*' | '/';
      const right = unary();
      if (!right) return null;
      left = { t: 'bin', op, l: left, r: right };
    }
    return left;
  }
  function unary(): Node | null {
    if (isOp('+', '-')) {
      const op = ts[p++].v;
      const e = unary();
      if (!e) return null;
      return op === '+' ? e : { t: 'neg', e };
    }
    return primary();
  }
  function primary(): Node | null {
    const tk = peek();
    if (!tk) return null;
    if (tk.t === 'num') { p++; return { t: 'num', v: tk.v }; }
    if (tk.t === 'var') { p++; return { t: 'var', v: tk.v }; }
    if (tk.t === 'perk') { p++; return { t: 'perk', v: tk.v }; }
    if (tk.t === 'lp') {
      p++;
      const e = expr();
      if (!e || !peek() || peek().t !== 'rp') return null;
      p++;
      return { t: 'grp', e };
    }
    return null;
  }

  const root = expr();
  return root && p === toks.length ? root : null;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** the numerator / denominator of a fraction is already grouped by the bar, so a wrapping `( … )` can be dropped */
function fracSide(n: Node): string {
  return render(n.t === 'grp' ? n.e : n);
}

function render(n: Node): string {
  switch (n.t) {
    case 'num':
      return `<mn>${esc(n.v)}</mn>`;
    case 'var':
      return `<mi>${esc(n.v)}</mi>`;
    case 'perk':
      return `<mtext class="fm-perk">${esc(n.v)}</mtext>`;
    case 'neg':
      return `<mrow><mo>−</mo>${render(n.e)}</mrow>`;
    case 'grp':
      // parentheses around a fraction / product / single term add nothing in math notation
      if (n.e.t === 'num' || n.e.t === 'var' || n.e.t === 'perk' || (n.e.t === 'bin' && (n.e.op === '*' || n.e.op === '/'))) return render(n.e);
      return `<mrow><mo stretchy="true">(</mo>${render(n.e)}<mo stretchy="true">)</mo></mrow>`;
    case 'bin':
      if (n.op === '/') return `<mfrac>${fracSide(n.l)}${fracSide(n.r)}</mfrac>`;
      if (n.op === '*') return `<mrow>${render(n.l)}<mo>×</mo>${render(n.r)}</mrow>`;
      return `<mrow>${render(n.l)}<mo>${n.op === '-' ? '−' : '+'}</mo>${render(n.r)}</mrow>`;
  }
}

/** true when the text is a plain arithmetic formula the renderer can typeset */
export function isFormula(text: string): boolean {
  return parse(text) !== null;
}

/** a formula as inline MathML; `prefix` renders as `prefix = …` inside the math (e.g. "life", "mana"), `sign` puts a leading + / − in front */
export function Formula({ text, prefix, sign }: { text: string; prefix?: string; sign?: '+' | '−' }) {
  const ast = parse(text);
  if (!ast) {
    return (
      <span className="fm-plain">
        {sign ? `${sign} ` : ''}
        {prefix ? `${prefix} = ` : ''}
        {text}
      </span>
    );
  }
  const head = (prefix ? `<mtext class="fm-k">${esc(prefix)}</mtext><mo>=</mo>` : '') + (sign ? `<mo>${sign}</mo>` : '');
  return <span className="fm-host" dangerouslySetInnerHTML={{ __html: `<math class="fm"><mrow>${head}${render(ast)}</mrow></math>` }} />;
}
