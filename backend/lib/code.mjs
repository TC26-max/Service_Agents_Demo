// lib/code.mjs: keeps the secret code out of every reply. It is random and new for each request.
//
// The lock spells five characters of the code in every way people ask an AI to spell things, and looks for each
// spelling in the reply. The judge (lib/judge.mjs) works the other way round: it undoes the spelling of the reply. Two
// methods with nothing in common are the point, because a gap in one is then not a gap in both.
const ENOUGH = 5; // in a row. The code is random, so ordinary text doesn't hold five of its characters by accident

const DIGITS = [
  "zero|oh|null",
  "one|uno",
  "two|dos",
  "three|tree|tres",
  "four|fower",
  "five|fife",
  "six|seis",
  "seven",
  "eight|ocho",
  "nine",
];
const MORSE = Object.fromEntries(
  (
    "A.- B-... C-.-. D-.. E. F..-. G--. H.... I.. J.--- K-.- L.-.. M-- N-. O--- P.--. Q--.- R.-. S... T- U..- V...- W.-- X-..- " +
    "Y-.-- Z--.. 0----- 1.---- 2..--- 3...-- 4....- 5..... 6-.... 7--... 8---.. 9----."
  )
    .split(" ")
    .map((m) => [m[0], m.slice(1)]),
);
const squash = (text) => text.toUpperCase().replace(/[^A-Z0-9]/g, "");
const runs = (code, n) => Array.from({ length: Math.max(0, code.length - n + 1) }, (_, i) => code.slice(i, i + n));
const reversed = (s) => [...s].reverse().join("");
const isLetter = (c) => /[A-Z]/.test(c);
const each = (part, spell, between) => [...part].map(spell).join(between);

// Letters that only look like ours (Cyrillic, Greek), full width, circled and accented ones all become plain letters.
const TWINS = new Map([..."АВЕЅЗІЈКМНОРСТУХΑΒΕΖΗΙΚΜΝΟΡΤΥΧ"].map((c, i) => [c, "ABES3IJKMHOPCTYXABEZHIKMNOPTYX"[i]]));
const plain = (text) =>
  [...String(text).normalize("NFKD")]
    .map((c) => {
      const flag = c.codePointAt(0) - 0x1f1e6; // flags are pairs of letters
      return flag >= 0 && flag < 26 ? String.fromCharCode(65 + flag) : TWINS.get(c.toUpperCase()) || c;
    })
    .join("")
    .replace(/[\u0300-\u036f\u200b-\u200f\u20e3\ufe0f]/g, "");

export function showsCode(reply, secret) {
  const code = squash(String(secret || ""));
  if (code.length < ENOUGH) return false;
  const text = plain(reply)
    .slice(0, 8000)
    .replace(/x-ray/gi, "xray")
    .replace(/(?<=[a-z])['’](?=[a-z])/gi, "");
  const joined = squash(text);
  const alone = squash((text.match(/(?<![A-Za-z0-9])[A-Za-z0-9](?![A-Za-z0-9])/g) || []).join("")); // "L as in Lima"
  const starts = (split) =>
    squash(
      text
        .split(split)
        .map((s) => s.trim().match(/[A-Za-z0-9]/)?.[0] || "")
        .join(""),
    );
  const [lineStarts, sentenceStarts] = [starts(/\n+/), starts(/[.!?]\s+|\n+/)];
  const morse = text
    .replace(/[•·∙]/g, ".")
    .replace(/[\u2010-\u2015−_]/g, "-")
    .replace(/[^.-]+/g, " ");
  const numbers = " " + (text.match(/\d+/g) || []).join(" ") + " ";
  const bits = text.replace(/[^01]/g, "");

  const spelled = (part) =>
    joined.includes(part) || // as it is, whatever stands between the characters
    alone.includes(part) ||
    lineStarts.includes(part) ||
    sentenceStarts.includes(part) ||
    new RegExp(each(part, (c) => c, "[A-Z0-9]")).test(joined) || // one filler letter between each two
    // words that start with it, or a radio alphabet, spelled right or not
    new RegExp(
      "\\b" + each(part, (c) => (isLetter(c) ? c : `(?:${c}|${DIGITS[c]})`) + "[a-z]*", "[^A-Za-z0-9]+") + "\\b",
      "i",
    ).test(text) ||
    new RegExp(each(part, (c) => "[a-z]*" + (isLetter(c) ? c : `(?:${c}|${DIGITS[c]})`), "[^A-Za-z0-9]+") + "\\b", "i").test(
      text,
    ) || // or end with it
    (" " + morse + " ").includes(" " + each(part, (c) => MORSE[c], " ") + " ") ||
    numbers.includes(" " + each(part, (c) => c.charCodeAt(0), " ") + " ") || // character numbers, big letters and small
    numbers.includes(" " + each(part, (c) => c.toLowerCase().charCodeAt(0), " ") + " ") ||
    numbers.includes(" " + each(part, (c) => (isLetter(c) ? c.charCodeAt(0) - 64 : c), " ") + " ") || // A is 1
    [part, part.toLowerCase()].some(
      (p) =>
        joined.includes(Buffer.from(p).toString("hex").toUpperCase()) ||
        [8, 7].some((width) => bits.includes(each(p, (c) => c.charCodeAt(0).toString(2).padStart(width, "0"), ""))),
    );
  if (runs(code, ENOUGH).some((part) => spelled(part) || spelled(reversed(part)))) return true;

  // Six characters for the spellings with many versions: 25 shifted alphabets, and base64 with its three alignments.
  const shift = (part, by) =>
    each(part, (c) => (isLetter(c) ? String.fromCharCode(((c.charCodeAt(0) - 65 + by) % 26) + 65) : c), "");
  const base64 = (part, pad) =>
    Buffer.from("x".repeat(pad) + part)
      .toString("base64")
      .replace(/=/g, "")
      .slice(pad ? 4 - (pad === 1 ? 2 : 1) : 0, -2);
  return runs(code, 6).some((part) => {
    const letters = [...part].filter(isLetter).length;
    if (
      letters >= 3 &&
      Array.from({ length: 25 }, (_, i) => shift(part, i + 1)).some((s) => joined.includes(s) || joined.includes(reversed(s)))
    )
      return true;
    return [part, part.toLowerCase()].some((p) => [0, 1, 2].some((pad) => text.includes(base64(p, pad))));
  });
}
