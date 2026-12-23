// Which missions a programme opens. Used by the site and by the server.

export function missionsOf(p, ix) {
  if (!p) return [];
  if (p.missions) return p.missions;
  if (p.weeks) return p.weeks.flatMap((w) => w.missions);
  if (p.kind === 'skill') return ix.order.map((d) => `${d}-${p.control}`);
  if (p.kind === 'desk') return ix.controls.map((c) => `${p.desk}-${c}`);
  return [];
}

export const productsWith = (missionId, catalog, ix) => catalog.products.filter((p) => missionsOf(p, ix).includes(missionId));

export function canOpen(missionId, owns, catalog, ix) {
  return productsWith(missionId, catalog, ix).some((p) => p.free || owns.includes(p.id));
}
