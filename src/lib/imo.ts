/** Numéro OMI : 7 chiffres, clé de contrôle valide. */
export function isValidImo(n: number): boolean {
  const s = String(n);
  if (!/^\d{7}$/.test(s)) return false;
  let sum = 0;
  for (let i = 0; i < 6; i++) sum += Number(s[i]) * (7 - i);
  return sum % 10 === Number(s[6]);
}
