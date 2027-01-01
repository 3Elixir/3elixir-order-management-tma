// Round half away from zero to 2dp. The epsilon absorbs float error on inputs like
// 1.005; plain arithmetic avoids the `n + 'e+2'` trick, which yields NaN for values
// that stringify in exponent notation (e.g. 7e-15).
export function round2(n: number): number {
  const cents = Math.round((Math.abs(n) + 1e-9) * 100);
  return cents === 0 ? 0 : (Math.sign(n) * cents) / 100;
}
