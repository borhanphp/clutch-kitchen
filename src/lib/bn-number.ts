// 1250.5 → "১,২৫০.৫". Maps digits itself so server and browser always render the same text.
export function bnNumber(n: number, maximumFractionDigits = 2) {
  return n.toLocaleString("en-IN", { maximumFractionDigits }).replace(/\d/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]);
}
