/*
  Rs 480.3 million, Rs 1.2 billion, Rs 6.60 trillion: the scale the Nepali
  press writes money in. One file of its own so the homepage can use it
  without carrying the rest of lib/budget.ts, which it otherwise never needs.
*/
export function rupees(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1e12) return `Rs ${(n / 1e12).toFixed(abs >= 1e14 ? 0 : 2)} trillion`;
  if (abs >= 1e9) return `Rs ${(n / 1e9).toFixed(abs >= 1e11 ? 0 : 1)} billion`;
  if (abs >= 1e6) return `Rs ${(n / 1e6).toFixed(1)} million`;
  return `Rs ${Math.round(n).toLocaleString("en-US")}`;
}
