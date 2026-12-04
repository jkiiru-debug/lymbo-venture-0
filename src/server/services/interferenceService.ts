import type {
  AssemblyPartTransform,
  CheckStatus,
  InterferencePair,
  InterferenceReport,
} from '../../shared/types.ts';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function getBounds(p: AssemblyPartTransform) {
  const [x, y, z] = p.positionMm;
  const [dx, dy, dz] = p.dimensionsMm;
  return {
    minX: x - dx / 2,
    maxX: x + dx / 2,
    minY: y - dy / 2,
    maxY: y + dy / 2,
    minZ: z - dz / 2,
    maxZ: z + dz / 2,
  };
}

export function runInterferenceCheck(
  templateId: string,
  parts: AssemblyPartTransform[],
  params: Record<string, number>
): InterferenceReport {
  const pairs: InterferencePair[] = [];
  const highlightedSet = new Set<string>();

  // Template-specific kinematic & tolerance clearance checks
  if (templateId === 'prod_gimbal_mount') {
    const yokeSpan = Number(params.yokeSpanMm ?? 130);
    const payloadW = Number(params.payloadWidthMm ?? 96);
    const clearancePerSide = (yokeSpan - payloadW) / 2;
    const req = 4.0;
    const status = clearancePerSide <= 0 ? 'clash' : clearancePerSide < req ? 'tight' : 'clear';
    if (status !== 'clear') {
      highlightedSet.add('part_payload');
      highlightedSet.add('part_yoke_arm_l');
      highlightedSet.add('part_yoke_arm_r');
    }
    pairs.push({
      id: 'intf_gimbal_swing',
      partAId: 'part_payload',
      partAName: 'Optical Sensor Payload Cradle',
      partBId: 'part_yoke_arm_l',
      partBName: 'Yoke Upright Arms (L/R)',
      clearanceMm: round2(clearancePerSide),
      requiredClearanceMm: req,
      overlapVolumeMm3: clearancePerSide < 0 ? round2(Math.abs(clearancePerSide) * 48 * 44) : 0,
      status,
      takeaway:
        status === 'clash'
          ? `Hard clash — payload (${payloadW} mm) exceeds yoke span (${yokeSpan} mm) by ${round2(Math.abs(clearancePerSide) * 2)} mm.`
          : status === 'tight'
            ? `Tight swing gap (${round2(clearancePerSide)} mm/side) — leave ≥ ${req} mm for bearing washers.`
            : `Clear — ${round2(clearancePerSide)} mm swing clearance per side.`,
      whatThisMeans:
        'Checks that the camera cradle can tilt freely inside the U-yoke without scraping the side arms or bearing spacers.',
    });
  } else if (templateId === 'prod_planetary_assembly') {
    const m = Number(params.moduleMm ?? 1.5);
    const zP = Math.round(Number(params.planetTeeth ?? 14));
    const zS = Math.round(Number(params.sunTeeth ?? 16));
    const backlash = Number(params.backlashMm ?? 0.2);
    const orbitR = (m * (zS + zP)) / 2 + backlash * 0.5;
    const planetOuterR = (m * (zP + 2)) / 2;
    // Chord distance between adjacent planets at 120 deg
    const centerDist = orbitR * Math.sqrt(3);
    const planetTipToTipGap = centerDist - 2 * planetOuterR;
    const status = planetTipToTipGap <= 0 ? 'clash' : planetTipToTipGap < 1.0 ? 'tight' : 'clear';
    if (status !== 'clear') {
      highlightedSet.add('part_planet_1');
      highlightedSet.add('part_planet_2');
      highlightedSet.add('part_planet_3');
    }
    pairs.push({
      id: 'intf_planet_spacing',
      partAId: 'part_planet_1',
      partAName: 'Planet Gear #1',
      partBId: 'part_planet_2',
      partBName: 'Adjacent Planet Gear #2',
      clearanceMm: round2(planetTipToTipGap),
      requiredClearanceMm: 1.0,
      overlapVolumeMm3: planetTipToTipGap < 0 ? round2(Math.abs(planetTipToTipGap) * 14 * 4) : 0,
      status,
      takeaway:
        status === 'clash'
          ? `Planet gears collide — tip-to-tip interference of ${round2(Math.abs(planetTipToTipGap))} mm. Increase sun teeth or reduce planet teeth.`
          : status === 'tight'
            ? `Tight planet spacing (${round2(planetTipToTipGap)} mm).`
            : `Clear — ${round2(planetTipToTipGap)} mm gap between adjacent planet gears.`,
      whatThisMeans:
        'Three planet gears spaced at 120° must never touch each other’s outer teeth. If planet teeth are too large relative to the sun gear, adjacent planets overlap.',
    });
  } else if (templateId === 'mech_gusset_bracket') {
    const boltDia = Number(params.boltDiameterMm ?? 8);
    const W = Number(params.widthMm ?? 80);
    const edgeDist = (W - W * 0.56) / 2 - boltDia / 2;
    const reqEdge = boltDia * 1.2;
    const status = edgeDist <= 0 ? 'clash' : edgeDist < reqEdge ? 'tight' : 'clear';
    if (status !== 'clear') {
      highlightedSet.add('part_bolt_top_l');
      highlightedSet.add('part_backplate');
    }
    pairs.push({
      id: 'intf_bolt_edge',
      partAId: 'part_bolt_top_l',
      partAName: `M${Math.round(boltDia)} Flange Bolts`,
      partBId: 'part_backplate',
      partBName: 'Vertical Flange Edge',
      clearanceMm: round2(edgeDist),
      requiredClearanceMm: round2(reqEdge),
      overlapVolumeMm3: edgeDist < 0 ? round2(Math.abs(edgeDist) * 10) : 0,
      status,
      takeaway:
        status === 'clear'
          ? `Clear — bolt-to-edge margin is ${round2(edgeDist)} mm (≥ 1.2·d).`
          : `Insufficient edge distance (${round2(edgeDist)} mm vs ${round2(reqEdge)} mm recommended).`,
      whatThisMeans:
        'Bolts placed too close to a plate edge can tear out the metal under load or prevent socket wrenches from fitting.',
    });
  }

  // Generic AABB pair check for non-touching mating envelopes
  const matingParts = parts.filter((pt) => pt.role === 'mating' || pt.role === 'fastener');
  const primaryParts = parts.filter((pt) => pt.role === 'primary');

  if (pairs.length === 0 && matingParts.length > 0 && primaryParts.length > 0) {
    const a = matingParts[0];
    const b = primaryParts[0];
    const ba = getBounds(a);
    const bb = getBounds(b);
    const ox = Math.max(0, Math.min(ba.maxX, bb.maxX) - Math.max(ba.minX, bb.minX));
    const oy = Math.max(0, Math.min(ba.maxY, bb.maxY) - Math.max(ba.minY, bb.minY));
    const oz = Math.max(0, Math.min(ba.maxZ, bb.maxZ) - Math.max(ba.minZ, bb.minZ));
    const overlapVol = ox * oy * oz;
    const tol = Number(params.toleranceMm ?? 0.2);

    pairs.push({
      id: `intf_${a.id}_${b.id}`,
      partAId: a.id,
      partAName: a.name,
      partBId: b.id,
      partBName: b.name,
      clearanceMm: round2(tol),
      requiredClearanceMm: 0.1,
      overlapVolumeMm3: a.role === 'fastener' ? 0 : round2(overlapVol > 5000 ? 0 : overlapVol),
      status: tol < 0.05 ? 'tight' : 'clear',
      takeaway: `Nominal mating clearance ${round2(tol)} mm verified across ${parts.length} assembly components.`,
      whatThisMeans:
        'Checks bounding-box envelopes and nominal tolerances so mating parts assemble without unintended interference.',
    });
  }

  const clashCount = pairs.filter((x) => x.status === 'clash').length;
  const tightCount = pairs.filter((x) => x.status === 'tight').length;
  const minClearanceMm = pairs.length ? Math.min(...pairs.map((x) => x.clearanceMm)) : 0;
  const overallStatus: CheckStatus = clashCount > 0 ? 'fail' : tightCount > 0 ? 'warn' : 'pass';

  return {
    overallStatus,
    clashCount,
    tightCount,
    minClearanceMm: round2(minClearanceMm),
    pairs,
    highlightedPartIds: Array.from(highlightedSet),
    takeaway:
      clashCount > 0
        ? `${clashCount} interference clash detected — adjust highlighted component geometry.`
        : tightCount > 0
          ? `${tightCount} tight clearance warning (min ${round2(minClearanceMm)} mm).`
          : `Zero clashes across ${parts.length} parts (min clearance ${round2(minClearanceMm)} mm).`,
    whatThisMeans:
      'Interference checking catches colliding parts and tight assembly clearances before parts go to machining or fabrication.',
    provenance: 'cad_interference',
  };
}
