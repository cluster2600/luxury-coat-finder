export const inseams = {
  '33': '33 in stated · 83.82 cm',
  shorter: 'Shorter than 33 in',
  longer: 'Longer than 33 in',
  estimate: 'Approximate or range',
  conflict: 'Conflicting figures',
  unknown: 'No measurement',
};

// Only the middle field of flat waist / inside leg / outseam is comparable.
// A nominal W × L, a spare hem or a rounded number cannot establish 33 inches.
export function inseamGroup(trousers: string | null): keyof typeof inseams {
  const fields = trousers?.split(' / ');
  if (fields?.length !== 3) return 'unknown';
  const leg = fields[1];
  if (leg.includes(' vs ')) return 'conflict';
  if (leg.startsWith('~') || leg.includes('–')) return 'estimate';
  if (!/^\d+(?:\.\d+)?$/.test(leg)) return 'unknown';
  const cm = Number(leg);
  if (cm === 83.82) return '33';
  return cm < 83.82 ? 'shorter' : 'longer';
}
