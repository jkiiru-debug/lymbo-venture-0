import type {
  AssemblyPartTransform,
  CadAssemblyModel,
  FeatureNode,
  MassProperties,
  MaterialSpec,
  SketchEntity,
} from '../../shared/types.ts';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function pNum(params: Record<string, number>, key: string, fallback: number): number {
  const v = Number(params[key]);
  return Number.isFinite(v) ? v : fallback;
}

export function buildCadAssembly(
  templateId: string,
  params: Record<string, number>,
  material: MaterialSpec
): CadAssemblyModel {
  let parts: AssemblyPartTransform[];
  let sketchEntities: SketchEntity[];
  let constraintsSummary: string[];
  let sketchTitle: string;
  let sketchW: number;
  let sketchH: number;
  let featureTree: FeatureNode[];

  if (templateId === 'mech_gusset_bracket') {
    const L = pNum(params, 'lengthMm', 160);
    const W = pNum(params, 'widthMm', 80);
    const t = pNum(params, 'thicknessMm', 8);
    const gh = pNum(params, 'gussetHeightMm', 55);
    const boltDia = pNum(params, 'boltDiameterMm', 8);
    const baseH = Math.max(50, gh + t * 2);

    parts = [
      {
        id: 'part_backplate',
        name: 'Vertical Mounting Flange',
        role: 'primary',
        shape: 'box',
        dimensionsMm: [t, baseH, W],
        positionMm: [-L / 2 + t / 2, baseH / 2, 0],
        rotationDeg: [0, 0, 0],
        explodeVectorMm: [-45, 0, 0],
        featureStep: 1,
        boreDiameterMm: boltDia,
      },
      {
        id: 'part_arm',
        name: 'Horizontal Cantilever Arm',
        role: 'primary',
        shape: 'box',
        dimensionsMm: [L, t, W],
        positionMm: [0, t / 2, 0],
        rotationDeg: [0, 0, 0],
        explodeVectorMm: [0, -35, 0],
        featureStep: 2,
      },
      ...(gh > 0
        ? ([
            {
              id: 'part_gusset',
              name: 'Triangular Stiffener Gusset',
              role: 'secondary',
              shape: 'gusset',
              dimensionsMm: [Math.min(L * 0.72, gh * 1.4), gh, t],
              positionMm: [-L / 2 + t + Math.min(L * 0.72, gh * 1.4) / 2, t + gh / 2, 0],
              rotationDeg: [0, 0, 0],
              explodeVectorMm: [0, 45, 0],
              featureStep: 3,
            },
          ] as AssemblyPartTransform[])
        : []),
      {
        id: 'part_bolt_top_l',
        name: `M${Math.round(boltDia)} Flange Bolt (Upper L)`,
        role: 'fastener',
        shape: 'cylinder',
        dimensionsMm: [boltDia * 1.5, t + 14, boltDia * 1.5] as [number, number, number],
        positionMm: [-L / 2 + t / 2, baseH - 14, -W * 0.28] as [number, number, number],
        rotationDeg: [0, 0, 90] as [number, number, number],
        explodeVectorMm: [-85, 10, -15] as [number, number, number],
        featureStep: 4,
        colorOverride: '#334155',
      },
      {
        id: 'part_bolt_top_r',
        name: `M${Math.round(boltDia)} Flange Bolt (Upper R)`,
        role: 'fastener',
        shape: 'cylinder',
        dimensionsMm: [boltDia * 1.5, t + 14, boltDia * 1.5] as [number, number, number],
        positionMm: [-L / 2 + t / 2, baseH - 14, W * 0.28] as [number, number, number],
        rotationDeg: [0, 0, 90] as [number, number, number],
        explodeVectorMm: [-85, 10, 15] as [number, number, number],
        featureStep: 4,
        colorOverride: '#334155',
      },
      {
        id: 'part_load_pad',
        name: 'Tip Load Bearing Pad',
        role: 'mating',
        shape: 'cylinder',
        dimensionsMm: [24, 10, 24] as [number, number, number],
        positionMm: [L / 2 - 18, t + 5, 0] as [number, number, number],
        rotationDeg: [0, 0, 0] as [number, number, number],
        explodeVectorMm: [40, 40, 0] as [number, number, number],
        featureStep: 5,
        colorOverride: '#0284C7',
      },
    ];

    sketchTitle = 'Side Elevation Profile (X-Y Plane)';
    sketchW = L + 40;
    sketchH = baseH + 40;
    sketchEntities = [
      { id: 'sk_arm', type: 'rect', label: `Arm ${L}x${t}mm`, x1: 0, y1: 0, x2: L, y2: t, constraint: 'horizontal' },
      { id: 'sk_wall', type: 'rect', label: `Flange ${baseH}x${t}mm`, x1: 0, y1: 0, x2: t, y2: baseH, constraint: 'vertical' },
      ...(gh > 0
        ? [
            {
              id: 'sk_gusset',
              type: 'polygon' as const,
              label: `Gusset H=${gh}mm`,
              x1: t,
              y1: t,
              points: [
                [t, t],
                [t + Math.min(L * 0.72, gh * 1.4), t],
                [t, t + gh],
              ] as Array<[number, number]>,
              constraint: 'fixed' as const,
            },
          ]
        : []),
      { id: 'sk_bolt', type: 'circle', label: `Ø${boltDia}mm Bore`, x1: t / 2, y1: baseH - 14, r: boltDia / 2, constraint: 'concentric' },
      { id: 'sk_dim_l', type: 'dimension', label: `L = ${L} mm`, x1: 0, y1: -10, x2: L, y2: -10 },
      { id: 'sk_dim_h', type: 'dimension', label: `H = ${baseH} mm`, x1: -12, y1: 0, x2: -12, y2: baseH },
    ];
    constraintsSummary = ['Base Arm Horizontal Lock', 'Mounting Flange Perpendicular (90.0°)', 'Bolt Pattern Symmetric on Z=0', 'Tip Load Pad Coincident to Top Face'];
    featureTree = [
      { step: 1, id: 'f1', name: 'Sketch & Extrude Mounting Flange', kind: 'extrude', summary: `${baseH} × ${W} × ${t} mm`, affectedPartIds: ['part_backplate'] },
      { step: 2, id: 'f2', name: 'Extrude Cantilever Arm', kind: 'extrude', summary: `${L} × ${W} × ${t} mm`, affectedPartIds: ['part_arm'] },
      { step: 3, id: 'f3', name: 'Add Triangular Stiffener Rib', kind: 'rib', summary: `Height ${gh} mm`, affectedPartIds: ['part_gusset'] },
      { step: 4, id: 'f4', name: 'Cut & Populate M-Bolt Pattern', kind: 'pattern', summary: `Ø${boltDia} mm × 2`, affectedPartIds: ['part_bolt_top_l', 'part_bolt_top_r'] },
      { step: 5, id: 'f5', name: 'Mate Tip Load Bearing Pad', kind: 'assembly_mate', summary: 'Contact plane Y = t', affectedPartIds: ['part_load_pad'] },
    ];
  } else if (templateId === 'mech_stepped_shaft') {
    const span = pNum(params, 'spanMm', 260);
    const dMaj = pNum(params, 'majorDiaMm', 42);
    const dMin = Math.min(dMaj - 2, pNum(params, 'minorDiaMm', 30));
    const bore = Math.min(dMin - 4, pNum(params, 'boreMm', 0));
    const centerLen = span * 0.48;
    const journalLen = (span - centerLen) / 2 + 25;

    parts = [
      {
        id: 'part_center_shaft',
        name: 'Central Stepped Shoulder',
        role: 'primary',
        shape: bore > 0 ? 'tube' : 'cylinder',
        dimensionsMm: [dMaj, centerLen, dMaj],
        positionMm: [0, dMaj / 2 + 12, 0],
        rotationDeg: [0, 0, 90],
        explodeVectorMm: [0, 0, 0],
        featureStep: 1,
        boreDiameterMm: bore,
      },
      {
        id: 'part_journal_l',
        name: 'Drive End Bearing Journal',
        role: 'primary',
        shape: bore > 0 ? 'tube' : 'cylinder',
        dimensionsMm: [dMin, journalLen, dMin],
        positionMm: [-centerLen / 2 - journalLen / 2, dMaj / 2 + 12, 0],
        rotationDeg: [0, 0, 90],
        explodeVectorMm: [-40, 0, 0],
        featureStep: 2,
        boreDiameterMm: bore,
      },
      {
        id: 'part_journal_r',
        name: 'Non-Drive Bearing Journal',
        role: 'primary',
        shape: bore > 0 ? 'tube' : 'cylinder',
        dimensionsMm: [dMin, journalLen, dMin],
        positionMm: [centerLen / 2 + journalLen / 2, dMaj / 2 + 12, 0],
        rotationDeg: [0, 0, 90],
        explodeVectorMm: [40, 0, 0],
        featureStep: 2,
        boreDiameterMm: bore,
      },
      {
        id: 'part_bearing_l',
        name: 'Ball Bearing Housing (Left)',
        role: 'mating',
        shape: 'tube',
        dimensionsMm: [dMin + 22, 18, dMin + 22],
        positionMm: [-span / 2, dMaj / 2 + 12, 0],
        rotationDeg: [0, 0, 90],
        explodeVectorMm: [-65, 35, 0],
        featureStep: 3,
        boreDiameterMm: dMin + 0.04,
        colorOverride: '#475569',
      },
      {
        id: 'part_bearing_r',
        name: 'Ball Bearing Housing (Right)',
        role: 'mating',
        shape: 'tube',
        dimensionsMm: [dMin + 22, 18, dMin + 22],
        positionMm: [span / 2, dMaj / 2 + 12, 0],
        rotationDeg: [0, 0, 90],
        explodeVectorMm: [65, 35, 0],
        featureStep: 3,
        boreDiameterMm: dMin + 0.04,
        colorOverride: '#475569',
      },
      {
        id: 'part_drive_gear',
        name: 'Center Power Transmission Gear',
        role: 'secondary',
        shape: 'gear',
        dimensionsMm: [dMaj + 34, 24, dMaj + 34],
        positionMm: [0, dMaj / 2 + 12, 0],
        rotationDeg: [0, 0, 90],
        explodeVectorMm: [0, 55, 0],
        featureStep: 4,
        boreDiameterMm: dMaj,
        teethCount: 24,
        colorOverride: '#0284C7',
      },
    ];

    sketchTitle = 'Revolved Shaft Half-Section (X-R Plane)';
    sketchW = span + 60;
    sketchH = dMaj + 50;
    sketchEntities = [
      { id: 'sk_axis', type: 'centerline', label: 'Rotation Axis', x1: -span / 2 - 20, y1: 0, x2: span / 2 + 20, y2: 0, constraint: 'horizontal' },
      { id: 'sk_maj', type: 'rect', label: `Ø${dMaj}mm Shoulder`, x1: -centerLen / 2, y1: -dMaj / 2, x2: centerLen / 2, y2: dMaj / 2, constraint: 'symmetric' },
      { id: 'sk_jl', type: 'rect', label: `Ø${dMin}mm`, x1: -centerLen / 2 - journalLen, y1: -dMin / 2, x2: -centerLen / 2, y2: dMin / 2, constraint: 'concentric' },
      { id: 'sk_jr', type: 'rect', label: `Ø${dMin}mm`, x1: centerLen / 2, y1: -dMin / 2, x2: centerLen / 2 + journalLen, y2: dMin / 2, constraint: 'concentric' },
      { id: 'sk_dim_span', type: 'dimension', label: `Bearing Span = ${span} mm`, x1: -span / 2, y1: -dMaj / 2 - 14, x2: span / 2, y2: -dMaj / 2 - 14 },
    ];
    constraintsSummary = ['Concentric Axis Alignment', 'Symmetric Step Shoulders', 'Bearing Race Clearance Fit'];
    featureTree = [
      { step: 1, id: 'f1', name: 'Revolve Central Shaft Shoulder', kind: 'revolve', summary: `Ø${dMaj} × ${round2(centerLen)} mm`, affectedPartIds: ['part_center_shaft'] },
      { step: 2, id: 'f2', name: 'Turn Dual Bearing Journals', kind: 'revolve', summary: `Ø${dMin} mm`, affectedPartIds: ['part_journal_l', 'part_journal_r'] },
      { step: 3, id: 'f3', name: 'Mate Deep-Groove Bearings', kind: 'assembly_mate', summary: `Span ${span} mm`, affectedPartIds: ['part_bearing_l', 'part_bearing_r'] },
      { step: 4, id: 'f4', name: 'Key & Seat Center Drive Gear', kind: 'assembly_mate', summary: '24-tooth spur gear', affectedPartIds: ['part_drive_gear'] },
    ];
  } else if (templateId === 'mech_enclosure_box') {
    const L = pNum(params, 'lengthMm', 220);
    const W = pNum(params, 'widthMm', 150);
    const H = pNum(params, 'heightMm', 75);
    const wall = pNum(params, 'wallMm', 4);
    const tol = pNum(params, 'toleranceMm', 0.25);
    const lidH = Math.max(8, H * 0.18);
    const bodyH = H - lidH;

    parts = [
      {
        id: 'part_enclosure_base',
        name: 'CNC Pocketed Base Housing',
        role: 'primary',
        shape: 'housing_shell',
        dimensionsMm: [L, bodyH, W],
        positionMm: [0, bodyH / 2, 0],
        rotationDeg: [0, 0, 0],
        explodeVectorMm: [0, -25, 0],
        featureStep: 1,
        wallThicknessMm: wall,
      },
      {
        id: 'part_pcb_board',
        name: 'Internal Controller PCB Assembly',
        role: 'mating',
        shape: 'box',
        dimensionsMm: [L - wall * 2 - 10, 2.2, W - wall * 2 - 10],
        positionMm: [0, wall + 8, 0],
        rotationDeg: [0, 0, 0],
        explodeVectorMm: [0, 20, 0],
        featureStep: 2,
        colorOverride: '#0D9488',
      },
      {
        id: 'part_gasket',
        name: 'IP65 Silicone Perimeter Seal',
        role: 'secondary',
        shape: 'housing_shell',
        dimensionsMm: [L - wall * 0.8, 3, W - wall * 0.8],
        positionMm: [0, bodyH + 1.5, 0],
        rotationDeg: [0, 0, 0],
        explodeVectorMm: [0, 48, 0],
        featureStep: 3,
        wallThicknessMm: Math.max(1.5, wall * 0.6),
        colorOverride: '#F59E0B',
      },
      {
        id: 'part_lid',
        name: 'Top Cover Plate',
        role: 'primary',
        shape: 'box',
        dimensionsMm: [L - tol * 2, lidH, W - tol * 2],
        positionMm: [0, bodyH + lidH / 2 + 1.5, 0],
        rotationDeg: [0, 0, 0],
        explodeVectorMm: [0, 82, 0],
        featureStep: 4,
      },
    ];

    sketchTitle = 'Top Pocket Plan View (X-Z Plane)';
    sketchW = L + 40;
    sketchH = W + 40;
    sketchEntities = [
      { id: 'sk_outer', type: 'rect', label: `Outer ${L}×${W}mm`, x1: -L / 2, y1: -W / 2, x2: L / 2, y2: W / 2, constraint: 'symmetric' },
      { id: 'sk_inner', type: 'rect', label: `Pocket Wall ${wall}mm`, x1: -L / 2 + wall, y1: -W / 2 + wall, x2: L / 2 - wall, y2: W / 2 - wall, constraint: 'concentric' },
      { id: 'sk_pcb', type: 'rect', label: 'PCB Envelope', x1: -L / 2 + wall + 5, y1: -W / 2 + wall + 5, x2: L / 2 - wall - 5, y2: W / 2 - wall - 5 },
      { id: 'sk_dim_l', type: 'dimension', label: `L = ${L} mm`, x1: -L / 2, y1: -W / 2 - 14, x2: L / 2, y2: -W / 2 - 14 },
    ];
    constraintsSummary = [`Uniform Wall Offset (${wall} mm)`, `Lip Clearance (${tol} mm)`, 'Corner Bosses Symmetric'];
    featureTree = [
      { step: 1, id: 'f1', name: 'Mill Outer Billet & Interior Pocket', kind: 'extrude', summary: `${L}×${W}×${round2(bodyH)} mm`, affectedPartIds: ['part_enclosure_base'] },
      { step: 2, id: 'f2', name: 'Place Standoffs & PCB Envelope', kind: 'assembly_mate', summary: 'Internal electronics fit', affectedPartIds: ['part_pcb_board'] },
      { step: 3, id: 'f3', name: 'Seat Perimeter O-Ring Gasket', kind: 'rib', summary: 'IP65 sealing groove', affectedPartIds: ['part_gasket'] },
      { step: 4, id: 'f4', name: 'Fasten Machined Top Lid', kind: 'assembly_mate', summary: `Clearance ${tol} mm`, affectedPartIds: ['part_lid'] },
    ];
  } else if (templateId === 'struct_wide_flange_beam') {
    const span = pNum(params, 'spanMm', 5000);
    const depth = pNum(params, 'depthMm', 310);
    const bf = pNum(params, 'flangeWidthMm', 165);
    const tf = pNum(params, 'flangeThickMm', 13);
    const tw = pNum(params, 'webThickMm', 8);

    // Scale display coordinates cleanly while preserving exact dimensions in metadata
    parts = [
      {
        id: 'part_beam_web',
        name: 'W-Section Central Web',
        role: 'primary',
        shape: 'box',
        dimensionsMm: [span, depth - 2 * tf, tw],
        positionMm: [0, depth / 2 + 120, 0],
        rotationDeg: [0, 0, 0],
        explodeVectorMm: [0, 0, 0],
        featureStep: 1,
      },
      {
        id: 'part_top_flange',
        name: 'Top Compression Flange',
        role: 'primary',
        shape: 'box',
        dimensionsMm: [span, tf, bf],
        positionMm: [0, depth - tf / 2 + 120, 0],
        rotationDeg: [0, 0, 0],
        explodeVectorMm: [0, 140, 0],
        featureStep: 2,
      },
      {
        id: 'part_bot_flange',
        name: 'Bottom Tension Flange',
        role: 'primary',
        shape: 'box',
        dimensionsMm: [span, tf, bf],
        positionMm: [0, tf / 2 + 120, 0],
        rotationDeg: [0, 0, 0],
        explodeVectorMm: [0, -140, 0],
        featureStep: 2,
      },
      {
        id: 'part_support_l',
        name: 'Left Bearing Pedestal & Shear Plate',
        role: 'mating',
        shape: 'box',
        dimensionsMm: [240, 120, bf + 80],
        positionMm: [-span / 2 + 120, 60, 0],
        rotationDeg: [0, 0, 0],
        explodeVectorMm: [-180, -100, 0],
        featureStep: 3,
        colorOverride: '#64748B',
      },
      {
        id: 'part_support_r',
        name: 'Right Bearing Pedestal & Shear Plate',
        role: 'mating',
        shape: 'box',
        dimensionsMm: [240, 120, bf + 80],
        positionMm: [span / 2 - 120, 60, 0],
        rotationDeg: [0, 0, 0],
        explodeVectorMm: [180, -100, 0],
        featureStep: 3,
        colorOverride: '#64748B',
      },
    ];

    sketchTitle = `W-Section Cross-Section (d=${depth}mm, bf=${bf}mm)`;
    sketchW = bf + 80;
    sketchH = depth + 80;
    sketchEntities = [
      { id: 'sk_tf', type: 'rect', label: `Top Flange ${bf}×${tf}`, x1: -bf / 2, y1: depth / 2 - tf, x2: bf / 2, y2: depth / 2, constraint: 'symmetric' },
      { id: 'sk_bf', type: 'rect', label: `Bot Flange ${bf}×${tf}`, x1: -bf / 2, y1: -depth / 2, x2: bf / 2, y2: -depth / 2 + tf, constraint: 'symmetric' },
      { id: 'sk_web', type: 'rect', label: `Web tw=${tw}`, x1: -tw / 2, y1: -depth / 2 + tf, x2: tw / 2, y2: depth / 2 - tf, constraint: 'vertical' },
      { id: 'sk_dim_d', type: 'dimension', label: `d = ${depth} mm`, x1: bf / 2 + 18, y1: -depth / 2, x2: bf / 2 + 18, y2: depth / 2 },
    ];
    constraintsSummary = ['Doubly Symmetric I-Profile', 'Full Penetration Web-Flange Welds', `Clear Span ${span} mm`];
    featureTree = [
      { step: 1, id: 'f1', name: 'Extrude Structural Web Plate', kind: 'extrude', summary: `${span} × ${depth - 2 * tf} × ${tw} mm`, affectedPartIds: ['part_beam_web'] },
      { step: 2, id: 'f2', name: 'Roll / Weld Flanges', kind: 'extrude', summary: `${bf} × ${tf} mm flanges`, affectedPartIds: ['part_top_flange', 'part_bot_flange'] },
      { step: 3, id: 'f3', name: 'Seat End Bearing Supports', kind: 'assembly_mate', summary: 'Pinned support pedestals', affectedPartIds: ['part_support_l', 'part_support_r'] },
    ];
  } else if (templateId === 'struct_pratt_truss') {
    const span = pNum(params, 'spanMm', 9000);
    const depth = pNum(params, 'trussDepthMm', 1100);
    const chord = pNum(params, 'chordSizeMm', 100);
    const panels = Math.max(4, Math.round(pNum(params, 'panelCount', 6)));
    const bayW = span / panels;
    const diagLen = Math.hypot(bayW, depth);
    const diagDeg = (Math.atan2(depth, bayW) * 180) / Math.PI;

    parts = [
      {
        id: 'part_top_chord',
        name: 'Top Compression Chord (HSS)',
        role: 'primary',
        shape: 'box',
        dimensionsMm: [span, chord, chord],
        positionMm: [0, depth + 200, 0],
        rotationDeg: [0, 0, 0],
        explodeVectorMm: [0, 320, 0],
        featureStep: 1,
      },
      {
        id: 'part_bot_chord',
        name: 'Bottom Tension Chord (HSS)',
        role: 'primary',
        shape: 'box',
        dimensionsMm: [span, chord, chord],
        positionMm: [0, 200, 0],
        rotationDeg: [0, 0, 0],
        explodeVectorMm: [0, -240, 0],
        featureStep: 1,
      },
    ];

    for (let i = 0; i <= panels; i++) {
      const x = -span / 2 + i * bayW;
      parts.push({
        id: `part_vert_${i}`,
        name: `Vertical Web Member V${i + 1}`,
        role: 'secondary',
        shape: 'box',
        dimensionsMm: [chord * 0.75, depth, chord * 0.75],
        positionMm: [x, 200 + depth / 2, 0],
        rotationDeg: [0, 0, 0],
        explodeVectorMm: [0, 80, 180],
        featureStep: 2,
      });
    }

    for (let i = 0; i < panels; i++) {
      const isLeftHalf = i < panels / 2;
      const xCenter = -span / 2 + (i + 0.5) * bayW;
      parts.push({
        id: `part_diag_${i}`,
        name: `Pratt Diagonal D${i + 1}`,
        role: 'secondary',
        shape: 'box',
        dimensionsMm: [diagLen, chord * 0.65, chord * 0.65],
        positionMm: [xCenter, 200 + depth / 2, 0],
        rotationDeg: [0, 0, isLeftHalf ? -diagDeg : diagDeg],
        explodeVectorMm: [0, 120, -180],
        featureStep: 3,
        colorOverride: '#0284C7',
      });
    }

    sketchTitle = `Pratt Truss Elevation (${panels} Bays, Span=${span}mm)`;
    sketchW = span + 600;
    sketchH = depth + 400;
    sketchEntities = [
      { id: 'sk_tc', type: 'line', label: 'Top Chord', x1: -span / 2, y1: depth, x2: span / 2, y2: depth, constraint: 'horizontal' },
      { id: 'sk_bc', type: 'line', label: 'Bottom Chord', x1: -span / 2, y1: 0, x2: span / 2, y2: 0, constraint: 'horizontal' },
      ...Array.from({ length: panels + 1 }, (_, i) => ({
        id: `sk_v_${i}`,
        type: 'line' as const,
        x1: -span / 2 + i * bayW,
        y1: 0,
        x2: -span / 2 + i * bayW,
        y2: depth,
        constraint: 'vertical' as const,
      })),
      ...Array.from({ length: panels }, (_, i) => {
        const x0 = -span / 2 + i * bayW;
        const x1 = x0 + bayW;
        const left = i < panels / 2;
        return {
          id: `sk_d_${i}`,
          type: 'line' as const,
          x1: x0,
          y1: left ? depth : 0,
          x2: x1,
          y2: left ? 0 : depth,
        };
      }),
      { id: 'sk_dim_span', type: 'dimension', label: `Span = ${span} mm`, x1: -span / 2, y1: -180, x2: span / 2, y2: -180 },
    ];
    constraintsSummary = ['Pin-Jointed Nodal Convergence', 'Symmetric Pratt Diagonal Slope', `${panels} Equal Bays`];
    featureTree = [
      { step: 1, id: 'f1', name: 'Place Top & Bottom HSS Chords', kind: 'extrude', summary: `HSS ${chord}×${chord} mm`, affectedPartIds: ['part_top_chord', 'part_bot_chord'] },
      { step: 2, id: 'f2', name: 'Pattern Vertical Web Posts', kind: 'pattern', summary: `${panels + 1} vertical struts`, affectedPartIds: Array.from({ length: panels + 1 }, (_, i) => `part_vert_${i}`) },
      { step: 3, id: 'f3', name: 'Insert Tension Pratt Diagonals', kind: 'assembly_mate', summary: `${panels} diagonals`, affectedPartIds: Array.from({ length: panels }, (_, i) => `part_diag_${i}`) },
    ];
  } else if (templateId === 'struct_portal_frame') {
    const bayW = pNum(params, 'bayWidthMm', 6500);
    const eaveH = pNum(params, 'eaveHeightMm', 4200);
    const depth = pNum(params, 'sectionDepthMm', 260);
    const tf = pNum(params, 'flangeThickMm', 12);

    parts = [
      {
        id: 'part_col_l',
        name: 'Left Moment Column',
        role: 'primary',
        shape: 'box',
        dimensionsMm: [depth, eaveH, depth * 0.55],
        positionMm: [-bayW / 2, eaveH / 2, 0],
        rotationDeg: [0, 0, 0],
        explodeVectorMm: [-320, 0, 0],
        featureStep: 1,
      },
      {
        id: 'part_col_r',
        name: 'Right Moment Column',
        role: 'primary',
        shape: 'box',
        dimensionsMm: [depth, eaveH, depth * 0.55],
        positionMm: [bayW / 2, eaveH / 2, 0],
        rotationDeg: [0, 0, 0],
        explodeVectorMm: [320, 0, 0],
        featureStep: 1,
      },
      {
        id: 'part_rafter',
        name: 'Roof Beam Rafter',
        role: 'primary',
        shape: 'box',
        dimensionsMm: [bayW + depth, depth, depth * 0.55],
        positionMm: [0, eaveH + depth / 2, 0],
        rotationDeg: [0, 0, 0],
        explodeVectorMm: [0, 360, 0],
        featureStep: 2,
      },
      {
        id: 'part_base_l',
        name: 'Left Anchor Baseplate',
        role: 'mating',
        shape: 'box',
        dimensionsMm: [depth + 160, tf * 2, depth + 120],
        positionMm: [-bayW / 2, tf, 0],
        rotationDeg: [0, 0, 0],
        explodeVectorMm: [-320, -180, 0],
        featureStep: 3,
        colorOverride: '#475569',
      },
      {
        id: 'part_base_r',
        name: 'Right Anchor Baseplate',
        role: 'mating',
        shape: 'box',
        dimensionsMm: [depth + 160, tf * 2, depth + 120],
        positionMm: [bayW / 2, tf, 0],
        rotationDeg: [0, 0, 0],
        explodeVectorMm: [320, -180, 0],
        featureStep: 3,
        colorOverride: '#475569',
      },
    ];

    sketchTitle = `Portal Frame Elevation (Bay=${bayW}mm, H=${eaveH}mm)`;
    sketchW = bayW + 800;
    sketchH = eaveH + 800;
    sketchEntities = [
      { id: 'sk_cl', type: 'rect', label: 'Left Column', x1: -bayW / 2 - depth / 2, y1: 0, x2: -bayW / 2 + depth / 2, y2: eaveH, constraint: 'vertical' },
      { id: 'sk_cr', type: 'rect', label: 'Right Column', x1: bayW / 2 - depth / 2, y1: 0, x2: bayW / 2 + depth / 2, y2: eaveH, constraint: 'vertical' },
      { id: 'sk_rf', type: 'rect', label: 'Rafter Beam', x1: -bayW / 2 - depth / 2, y1: eaveH, x2: bayW / 2 + depth / 2, y2: eaveH + depth, constraint: 'horizontal' },
      { id: 'sk_dim_b', type: 'dimension', label: `Bay = ${bayW} mm`, x1: -bayW / 2, y1: -220, x2: bayW / 2, y2: -220 },
    ];
    constraintsSummary = ['Moment-Resisting Knee Joints', 'Plumb Column Alignment', 'Anchored Baseplates'];
    featureTree = [
      { step: 1, id: 'f1', name: 'Erect Left & Right Steel Columns', kind: 'extrude', summary: `H = ${eaveH} mm`, affectedPartIds: ['part_col_l', 'part_col_r'] },
      { step: 2, id: 'f2', name: 'Bolted Haunch Knee & Rafter', kind: 'assembly_mate', summary: `Bay = ${bayW} mm`, affectedPartIds: ['part_rafter'] },
      { step: 3, id: 'f3', name: 'Anchor Baseplates to Pedestals', kind: 'assembly_mate', summary: '4-bolt foundation plates', affectedPartIds: ['part_base_l', 'part_base_r'] },
    ];
  } else if (templateId === 'prod_snap_housing') {
    const L = pNum(params, 'lengthMm', 135);
    const W = pNum(params, 'widthMm', 74);
    const H = pNum(params, 'heightMm', 28);
    const wall = pNum(params, 'wallMm', 2.2);
    const snapL = pNum(params, 'snapLengthMm', 10);
    const tol = pNum(params, 'toleranceMm', 0.15);

    parts = [
      {
        id: 'part_bottom_shell',
        name: 'Lower Molded Clamshell',
        role: 'primary',
        shape: 'housing_shell',
        dimensionsMm: [L, H * 0.52, W],
        positionMm: [0, H * 0.26, 0],
        rotationDeg: [0, 0, 0],
        explodeVectorMm: [0, -18, 0],
        featureStep: 1,
        wallThicknessMm: wall,
      },
      {
        id: 'part_battery',
        name: 'Internal Li-Ion Cell Pack',
        role: 'mating',
        shape: 'box',
        dimensionsMm: [L * 0.55, H * 0.42, W * 0.58],
        positionMm: [-L * 0.08, wall + H * 0.21 + 1, 0],
        rotationDeg: [0, 0, 0],
        explodeVectorMm: [0, 12, 0],
        featureStep: 2,
        colorOverride: '#0EA5E9',
      },
      {
        id: 'part_snap_l',
        name: 'Cantilever Snap Latch (Left)',
        role: 'secondary',
        shape: 'box',
        dimensionsMm: [6, snapL, wall * 0.75],
        positionMm: [0, H * 0.5, -W / 2 + wall + 1.5],
        rotationDeg: [0, 0, 0],
        explodeVectorMm: [0, 28, -22],
        featureStep: 3,
        colorOverride: '#F59E0B',
      },
      {
        id: 'part_snap_r',
        name: 'Cantilever Snap Latch (Right)',
        role: 'secondary',
        shape: 'box',
        dimensionsMm: [6, snapL, wall * 0.75],
        positionMm: [0, H * 0.5, W / 2 - wall - 1.5],
        rotationDeg: [0, 0, 0],
        explodeVectorMm: [0, 28, 22],
        featureStep: 3,
        colorOverride: '#F59E0B',
      },
      {
        id: 'part_top_shell',
        name: 'Upper Ergonomic Cover',
        role: 'primary',
        shape: 'housing_shell',
        dimensionsMm: [L - tol * 2, H * 0.48, W - tol * 2],
        positionMm: [0, H * 0.76, 0],
        rotationDeg: [0, 0, 0],
        explodeVectorMm: [0, 48, 0],
        featureStep: 4,
        wallThicknessMm: wall,
      },
    ];

    sketchTitle = 'Clamshell Mid-Section & Snap Latch (Y-Z Plane)';
    sketchW = W + 40;
    sketchH = H + 30;
    sketchEntities = [
      { id: 'sk_bot', type: 'rect', label: 'Lower Shell', x1: -W / 2, y1: 0, x2: W / 2, y2: H * 0.52, constraint: 'symmetric' },
      { id: 'sk_top', type: 'rect', label: 'Upper Cover', x1: -W / 2, y1: H * 0.52, x2: W / 2, y2: H, constraint: 'symmetric' },
      { id: 'sk_bat', type: 'rect', label: 'Battery Envelope', x1: -W * 0.29, y1: wall + 1, x2: W * 0.29, y2: wall + 1 + H * 0.42 },
      { id: 'sk_snap', type: 'rect', label: `Snap ${snapL}mm`, x1: -W / 2 + wall, y1: H * 0.52 - snapL * 0.4, x2: -W / 2 + wall * 1.8, y2: H * 0.52 + snapL * 0.6 },
    ];
    constraintsSummary = [`Uniform Mold Wall (${wall} mm)`, `Parting Lip Gap (${tol} mm)`, 'Symmetric Snap Pairs'];
    featureTree = [
      { step: 1, id: 'f1', name: 'Shell Lower Housing Cavity', kind: 'extrude', summary: `${L}×${W} mm, wall ${wall} mm`, affectedPartIds: ['part_bottom_shell'] },
      { step: 2, id: 'f2', name: 'Reserve Battery & PCB Keep-Out', kind: 'assembly_mate', summary: 'Internal clearance check', affectedPartIds: ['part_battery'] },
      { step: 3, id: 'f3', name: 'Extrude Perimeter Snap Hooks', kind: 'rib', summary: `Beam L=${snapL} mm`, affectedPartIds: ['part_snap_l', 'part_snap_r'] },
      { step: 4, id: 'f4', name: 'Mate Upper Ergonomic Cover', kind: 'assembly_mate', summary: `Parting gap ${tol} mm`, affectedPartIds: ['part_top_shell'] },
    ];
  } else if (templateId === 'prod_gimbal_mount') {
    const span = pNum(params, 'yokeSpanMm', 130);
    const armH = pNum(params, 'armHeightMm', 95);
    const payloadW = pNum(params, 'payloadWidthMm', 96);
    const wall = pNum(params, 'wallMm', 4);
    const pinDia = pNum(params, 'pivotDiaMm', 8);

    parts = [
      {
        id: 'part_yoke_base',
        name: 'Yoke Crossbar Base',
        role: 'primary',
        shape: 'box',
        dimensionsMm: [span + wall * 2, wall, 36],
        positionMm: [0, wall / 2, 0],
        rotationDeg: [0, 0, 0],
        explodeVectorMm: [0, -25, 0],
        featureStep: 1,
      },
      {
        id: 'part_yoke_arm_l',
        name: 'Left Yoke Upright Arm',
        role: 'primary',
        shape: 'box',
        dimensionsMm: [wall, armH, 32],
        positionMm: [-span / 2 - wall / 2, wall + armH / 2, 0],
        rotationDeg: [0, 0, 0],
        explodeVectorMm: [-32, 0, 0],
        featureStep: 2,
      },
      {
        id: 'part_yoke_arm_r',
        name: 'Right Yoke Upright Arm',
        role: 'primary',
        shape: 'box',
        dimensionsMm: [wall, armH, 32],
        positionMm: [span / 2 + wall / 2, wall + armH / 2, 0],
        rotationDeg: [0, 0, 0],
        explodeVectorMm: [32, 0, 0],
        featureStep: 2,
      },
      {
        id: 'part_pivot_pins',
        name: 'Tilt Axis Pivot Pins',
        role: 'fastener',
        shape: 'cylinder',
        dimensionsMm: [pinDia, span + wall * 2 + 16, pinDia],
        positionMm: [0, wall + armH - 16, 0],
        rotationDeg: [0, 0, 90],
        explodeVectorMm: [0, 38, 0],
        featureStep: 3,
        colorOverride: '#475569',
      },
      {
        id: 'part_payload',
        name: 'Optical Sensor Payload Cradle',
        role: 'mating',
        shape: 'box',
        dimensionsMm: [payloadW, 48, 44],
        positionMm: [0, wall + armH - 16, 0],
        rotationDeg: [0, 0, 0],
        explodeVectorMm: [0, 68, 0],
        featureStep: 4,
        colorOverride: '#0284C7',
      },
    ];

    sketchTitle = `Gimbal Yoke Front View (Span=${span}mm, Payload=${payloadW}mm)`;
    sketchW = span + 60;
    sketchH = armH + 50;
    sketchEntities = [
      { id: 'sk_base', type: 'rect', label: 'Crossbar', x1: -span / 2 - wall, y1: 0, x2: span / 2 + wall, y2: wall, constraint: 'horizontal' },
      { id: 'sk_al', type: 'rect', label: 'Arm L', x1: -span / 2 - wall, y1: wall, x2: -span / 2, y2: wall + armH, constraint: 'vertical' },
      { id: 'sk_ar', type: 'rect', label: 'Arm R', x1: span / 2, y1: wall, x2: span / 2 + wall, y2: wall + armH, constraint: 'vertical' },
      { id: 'sk_pay', type: 'rect', label: `Payload W=${payloadW}`, x1: -payloadW / 2, y1: wall + armH - 40, x2: payloadW / 2, y2: wall + armH + 8, constraint: 'symmetric' },
      { id: 'sk_dim_s', type: 'dimension', label: `Clear Span = ${span} mm`, x1: -span / 2, y1: -12, x2: span / 2, y2: -12 },
    ];
    constraintsSummary = ['Coaxial Tilt Pivot Axis', 'Symmetric U-Yoke Arms', `Payload Swing Clearance ${(span - payloadW) / 2} mm/side`];
    featureTree = [
      { step: 1, id: 'f1', name: 'Form Yoke Crossbar Base', kind: 'extrude', summary: `${span} mm clear span`, affectedPartIds: ['part_yoke_base'] },
      { step: 2, id: 'f2', name: 'Bend / Erect Dual Yoke Arms', kind: 'extrude', summary: `H = ${armH} mm, t = ${wall} mm`, affectedPartIds: ['part_yoke_arm_l', 'part_yoke_arm_r'] },
      { step: 3, id: 'f3', name: 'Install Tilt Pivot Pins', kind: 'assembly_mate', summary: `Ø${pinDia} mm shaft`, affectedPartIds: ['part_pivot_pins'] },
      { step: 4, id: 'f4', name: 'Mount Sensor Payload Cradle', kind: 'assembly_mate', summary: `Width ${payloadW} mm`, affectedPartIds: ['part_payload'] },
    ];
  } else {
    // prod_planetary_assembly
    const m = pNum(params, 'moduleMm', 1.5);
    const zS = Math.round(pNum(params, 'sunTeeth', 16));
    const zP = Math.round(pNum(params, 'planetTeeth', 14));
    const zR = zS + 2 * zP;
    const faceW = pNum(params, 'faceWidthMm', 14);
    const backlash = pNum(params, 'backlashMm', 0.2);

    const sunDia = m * zS;
    const planetDia = m * zP;
    const ringInnerDia = m * zR + backlash * 2;
    const ringOuterDia = ringInnerDia + 14;
    const orbitR = (sunDia + planetDia) / 2 + backlash * 0.5;

    parts = [
      {
        id: 'part_sun_gear',
        name: `Sun Gear (${zS}T)`,
        role: 'primary',
        shape: 'gear',
        dimensionsMm: [sunDia, faceW, sunDia],
        positionMm: [0, ringOuterDia / 2 + 6, 0],
        rotationDeg: [90, 0, 0],
        explodeVectorMm: [0, 0, 42],
        featureStep: 1,
        teethCount: zS,
        boreDiameterMm: Math.max(5, sunDia * 0.35),
        colorOverride: '#0284C7',
      },
      ...[0, 120, 240].map((deg, idx) => {
        const rad = (deg * Math.PI) / 180;
        const px = Math.cos(rad) * orbitR;
        const py = Math.sin(rad) * orbitR + ringOuterDia / 2 + 6;
        return {
          id: `part_planet_${idx + 1}`,
          name: `Planet Gear #${idx + 1} (${zP}T)`,
          role: 'secondary' as const,
          shape: 'gear' as const,
          dimensionsMm: [planetDia, faceW, planetDia] as [number, number, number],
          positionMm: [round2(px), round2(py), 0] as [number, number, number],
          rotationDeg: [90, 0, 0] as [number, number, number],
          explodeVectorMm: [round2(Math.cos(rad) * 28), round2(Math.sin(rad) * 28), 18] as [number, number, number],
          featureStep: 2,
          teethCount: zP,
          boreDiameterMm: Math.max(4, planetDia * 0.32),
        };
      }),
      {
        id: 'part_ring_housing',
        name: `Outer Ring Gear Housing (${zR}T)`,
        role: 'primary',
        shape: 'tube',
        dimensionsMm: [ringOuterDia, faceW + 4, ringOuterDia],
        positionMm: [0, ringOuterDia / 2 + 6, 0],
        rotationDeg: [90, 0, 0],
        explodeVectorMm: [0, 0, -35],
        featureStep: 3,
        boreDiameterMm: ringInnerDia,
        colorOverride: '#475569',
      },
    ];

    sketchTitle = `Planetary Pitch Circles (m=${m}mm, Ratio=${round2(1 + zR / zS)}:1)`;
    sketchW = ringOuterDia + 30;
    sketchH = ringOuterDia + 30;
    sketchEntities = [
      { id: 'sk_sun', type: 'circle', label: `Sun Ø${round2(sunDia)}`, x1: 0, y1: 0, r: sunDia / 2, constraint: 'concentric' },
      { id: 'sk_ring', type: 'circle', label: `Ring ID Ø${round2(ringInnerDia)}`, x1: 0, y1: 0, r: ringInnerDia / 2, constraint: 'concentric' },
      ...[0, 120, 240].map((deg, idx) => {
        const rad = (deg * Math.PI) / 180;
        return {
          id: `sk_pl_${idx}`,
          type: 'circle' as const,
          label: idx === 0 ? `Planet Ø${round2(planetDia)}` : undefined,
          x1: round2(Math.cos(rad) * orbitR),
          y1: round2(Math.sin(rad) * orbitR),
          r: planetDia / 2,
          constraint: 'tangent' as const,
        };
      }),
    ];
    constraintsSummary = [`Standard Epicyclic Constraint (Zr = Zs + 2·Zp = ${zR})`, '120° Equal Planet Phasing', `Pitch Clearance ${backlash} mm`];
    featureTree = [
      { step: 1, id: 'f1', name: 'Generate Involute Sun Gear', kind: 'extrude', summary: `${zS} teeth, m=${m} mm`, affectedPartIds: ['part_sun_gear'] },
      { step: 2, id: 'f2', name: 'Pattern 3 Equispaced Planet Gears', kind: 'pattern', summary: `${zP} teeth × 3 @ 120°`, affectedPartIds: ['part_planet_1', 'part_planet_2', 'part_planet_3'] },
      { step: 3, id: 'f3', name: 'Mate Internal Ring Gear Housing', kind: 'assembly_mate', summary: `${zR} internal teeth`, affectedPartIds: ['part_ring_housing'] },
    ];
  }

  const massProperties = computeAnalyticalMassProperties(parts, material);

  return {
    templateId,
    parts,
    sketch2D: {
      widthMm: sketchW,
      heightMm: sketchH,
      viewTitle: sketchTitle,
      entities: sketchEntities,
      constraintsSummary,
    },
    featureTree,
    massProperties,
  };
}

export function computeAnalyticalMassProperties(
  parts: AssemblyPartTransform[],
  material: MaterialSpec
): MassProperties {
  let totalVolMm3 = 0;
  let totalAreaMm2 = 0;
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  let weightedX = 0;
  let weightedY = 0;
  let weightedZ = 0;

  for (const part of parts) {
    const [dx, dy, dz] = part.dimensionsMm;
    const [px, py, pz] = part.positionMm;
    let vol: number;
    let area: number;

    if (part.shape === 'cylinder' || part.shape === 'gear') {
      const r = dx / 2;
      const rBore = (part.boreDiameterMm || 0) / 2;
      vol = Math.PI * Math.max(0.1, r * r - rBore * rBore) * dy;
      area = 2 * Math.PI * (r + rBore) * dy + 2 * Math.PI * Math.max(0.1, r * r - rBore * rBore);
    } else if (part.shape === 'tube') {
      const rOut = dx / 2;
      const rIn = Math.min(rOut * 0.92, (part.boreDiameterMm || dx * 0.6) / 2);
      vol = Math.PI * Math.max(0.1, rOut * rOut - rIn * rIn) * dy;
      area = 2 * Math.PI * (rOut + rIn) * dy + 2 * Math.PI * (rOut * rOut - rIn * rIn);
    } else if (part.shape === 'gusset') {
      vol = 0.5 * dx * dy * dz;
      const hyp = Math.hypot(dx, dy);
      area = dx * dy + (dx + dy + hyp) * dz;
    } else if (part.shape === 'housing_shell') {
      const wt = Math.min(dx * 0.25, dy * 0.4, dz * 0.25, part.wallThicknessMm || 3);
      const innerX = Math.max(1, dx - 2 * wt);
      const innerY = Math.max(1, dy - wt);
      const innerZ = Math.max(1, dz - 2 * wt);
      vol = dx * dy * dz - innerX * innerY * innerZ;
      area = 2 * (dx * dy + dy * dz + dx * dz) + 2 * (innerX * innerY + innerY * innerZ);
    } else {
      vol = dx * dy * dz;
      if (part.boreDiameterMm && part.boreDiameterMm > 0) {
        const r = part.boreDiameterMm / 2;
        vol = Math.max(vol * 0.4, vol - 2 * Math.PI * r * r * dx);
      }
      area = 2 * (dx * dy + dy * dz + dx * dz);
    }

    totalVolMm3 += vol;
    totalAreaMm2 += area;
    weightedX += vol * px;
    weightedY += vol * py;
    weightedZ += vol * pz;

    minX = Math.min(minX, px - dx / 2);
    maxX = Math.max(maxX, px + dx / 2);
    minY = Math.min(minY, py - dy / 2);
    maxY = Math.max(maxY, py + dy / 2);
    minZ = Math.min(minZ, pz - dz / 2);
    maxZ = Math.max(maxZ, pz + dz / 2);
  }

  const volumeCm3 = round2(totalVolMm3 / 1000);
  const surfaceAreaCm2 = round2(totalAreaMm2 / 100);
  const massKg = round3((totalVolMm3 * 1e-9) * material.densityKgM3);
  const estimatedMaterialCostUsd = round2(massKg * material.costPerKgUsd);

  const cx = totalVolMm3 > 0 ? round2(weightedX / totalVolMm3) : 0;
  const cy = totalVolMm3 > 0 ? round2(weightedY / totalVolMm3) : 0;
  const cz = totalVolMm3 > 0 ? round2(weightedZ / totalVolMm3) : 0;

  const sx = Number.isFinite(maxX - minX) ? round2(maxX - minX) : 0;
  const sy = Number.isFinite(maxY - minY) ? round2(maxY - minY) : 0;
  const sz = Number.isFinite(maxZ - minZ) ? round2(maxZ - minZ) : 0;

  // Approximate principal inertia tensor using bounding prism mass distribution
  const ixx = round2((massKg * (sy * sy + sz * sz)) / 12);
  const iyy = round2((massKg * (sx * sx + sz * sz)) / 12);
  const izz = round2((massKg * (sx * sx + sy * sy)) / 12);

  return {
    volumeCm3,
    surfaceAreaCm2,
    massKg,
    estimatedMaterialCostUsd,
    boundingBoxMm: {
      min: [round2(minX), round2(minY), round2(minZ)],
      max: [round2(maxX), round2(maxY), round2(maxZ)],
      size: [sx, sy, sz],
    },
    centerOfMassMm: [cx, cy, cz],
    inertiaKgMm2: { ixx, iyy, izz },
    provenance: 'cad_interference',
  };
}

export function generateStepExport(projectName: string, cad: CadAssemblyModel, material: MaterialSpec): string {
  const safeName = projectName.replace(/[^A-Za-z0-9 _-]/g, '');
  const lines: string[] = [
    'ISO-10303-21;',
    'HEADER;',
    `FILE_DESCRIPTION(('Kinetix Engineering Studio Parametric Assembly','Material: ${material.name}'),'2;1');`,
    `FILE_NAME('${safeName}.step','${new Date().toISOString()}',('Kinetix CAD Kernel'),('Kinetix Studio'),'ISO-10303-21','Kinetix Parametric Kernel','');`,
    `FILE_SCHEMA(('AP214_CD2_DIS'));`,
    'ENDSEC;',
    'DATA;',
    `#10=APPLICATION_CONTEXT('automotive_design');`,
    `#11=PRODUCT('${safeName}','${safeName}','Mass=${cad.massProperties.massKg}kg',(#10));`,
  ];

  let entityId = 100;
  for (const part of cad.parts) {
    const [x, y, z] = part.positionMm;
    const [dx, dy, dz] = part.dimensionsMm;
    lines.push(`#${entityId}=PRODUCT('${part.id}','${part.name}','Shape=${part.shape}',(#10));`);
    lines.push(`#${entityId + 1}=CARTESIAN_POINT('${part.id}_origin',(${round2(x)},${round2(y)},${round2(z)}));`);
    lines.push(`#${entityId + 2}=DIRECTION('${part.id}_bbox',(${round2(dx)},${round2(dy)},${round2(dz)}));`);
    lines.push(`#${entityId + 3}=MANIFOLD_SOLID_BREP('${part.name}',#${entityId + 1});`);
    entityId += 10;
  }

  lines.push('ENDSEC;', 'END-ISO-10303-21;');
  return lines.join('\n');
}

export function generateIgesExport(projectName: string, cad: CadAssemblyModel): string {
  const pad80 = (s: string, sec: string, seq: number) => `${s.slice(0, 72).padEnd(72, ' ')}${sec}${String(seq).padStart(7, '0')}`;
  const lines: string[] = [
    pad80(`Kinetix Engineering Studio IGES 5.3 Export: ${projectName}`, 'S', 1),
    pad80(`1H,,1H;,${projectName.length}H${projectName},13HKinetixKernel,`, 'G', 1),
    pad80(`3,1,38,15,308,15,1.0,2,2HMM,1,0.01,15H${new Date().toISOString().slice(0, 15)},;`, 'G', 2),
  ];

  let dSeq = 1;
  let pSeq = 1;
  for (const part of cad.parts) {
    const [px, py, pz] = part.positionMm;
    const [dx, dy, dz] = part.dimensionsMm;
    lines.push(pad80(`     116${String(pSeq).padStart(8, ' ')}       0       1       0       0       0       000000000`, 'D', dSeq));
    lines.push(pad80(`     116       0       0       1       0                        ${part.id.slice(0, 8).padEnd(8, ' ')}`, 'D', dSeq + 1));
    lines.push(pad80(`116,${round2(px)},${round2(py)},${round2(pz)},0,${round2(dx)},${round2(dy)},${round2(dz)};`, 'P', pSeq));
    dSeq += 2;
    pSeq += 1;
  }

  lines.push(pad80(`S      1G      2D${String(dSeq - 1).padStart(7, ' ')}P${String(pSeq - 1).padStart(7, ' ')}`, 'T', 1));
  return lines.join('\n');
}

export function generateIfcExport(projectName: string, cad: CadAssemblyModel, material: MaterialSpec): string {
  const lines = [
    'ISO-10303-21;',
    'HEADER;',
    `FILE_DESCRIPTION(('ViewDefinition [CoordinationView_V2.0]'),'2;1');`,
    `FILE_NAME('${projectName}.ifc','${new Date().toISOString()}',('Kinetix BIM Coordinator'),('Kinetix Studio'),'IFC4','Kinetix BIM Exporter','');`,
    `FILE_SCHEMA(('IFC4'));`,
    'ENDSEC;',
    'DATA;',
    `#1=IFCPROJECT('0KINETIX00000000000001',$,'${projectName}',$,$,$,$,(#2),#3);`,
    `#2=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,#4,$);`,
    `#3=IFCUNITASSIGNMENT((#5,#6));`,
    `#4=IFCAXIS2PLACEMENT3D(#7,$,$);`,
    `#5=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);`,
    `#6=IFCSIUNIT(*,.MASSUNIT.,.KILO.,.GRAM.);`,
    `#7=IFCCARTESIANPOINT((0.,0.,0.));`,
    `#8=IFCMATERIAL('${material.name}',$,'${material.standardRef}');`,
    `#9=IFCBUILDINGSTOREY('0STOREY000000000000001',$,'Level 00',$,$,$,$,$,.ELEMENT.,0.);`,
  ];

  let idx = 20;
  for (const part of cad.parts) {
    const [x, y, z] = part.positionMm;
    const [dx, dy, dz] = part.dimensionsMm;
    const entity = part.role === 'fastener' ? 'IFCMECHANICALFASTENER' : cad.templateId.startsWith('struct_') ? 'IFCBEAM' : 'IFCBUILDINGELEMENTPROXY';
    lines.push(`#${idx}=IFCCARTESIANPOINT((${round2(x)},${round2(y)},${round2(z)}));`);
    lines.push(`#${idx + 1}=${entity}('GUID_${part.id.toUpperCase()}',$,'${part.name}','${dx}x${dy}x${dz}mm',$,#${idx},$,$);`);
    idx += 2;
  }

  lines.push('ENDSEC;', 'END-ISO-10303-21;');
  return lines.join('\n');
}

export function generateGlbBinary(cad: CadAssemblyModel): Buffer {
  // Build a genuine valid glTF 2.0 binary (.glb) containing bounding-prism meshes for every CAD part
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  const boxNormals: Array<[number, number, number]> = [
    [0, 0, 1],
    [0, 0, -1],
    [0, 1, 0],
    [0, -1, 0],
    [1, 0, 0],
    [-1, 0, 0],
  ];

  let vertOffset = 0;
  for (const part of cad.parts) {
    const [px, py, pz] = part.positionMm.map((v) => v / 1000); // meters in glTF
    const [hx, hy, hz] = part.dimensionsMm.map((v) => v / 2000);

    const faces = [
      // +Z
      [
        [px - hx, py - hy, pz + hz],
        [px + hx, py - hy, pz + hz],
        [px + hx, py + hy, pz + hz],
        [px - hx, py + hy, pz + hz],
      ],
      // -Z
      [
        [px + hx, py - hy, pz - hz],
        [px - hx, py - hy, pz - hz],
        [px - hx, py + hy, pz - hz],
        [px + hx, py + hy, pz - hz],
      ],
      // +Y
      [
        [px - hx, py + hy, pz + hz],
        [px + hx, py + hy, pz + hz],
        [px + hx, py + hy, pz - hz],
        [px - hx, py + hy, pz - hz],
      ],
      // -Y
      [
        [px - hx, py - hy, pz - hz],
        [px + hx, py - hy, pz - hz],
        [px + hx, py - hy, pz + hz],
        [px - hx, py - hy, pz + hz],
      ],
      // +X
      [
        [px + hx, py - hy, pz + hz],
        [px + hx, py - hy, pz - hz],
        [px + hx, py + hy, pz - hz],
        [px + hx, py + hy, pz + hz],
      ],
      // -X
      [
        [px - hx, py - hy, pz - hz],
        [px - hx, py - hy, pz + hz],
        [px - hx, py + hy, pz + hz],
        [px - hx, py + hy, pz - hz],
      ],
    ];

    faces.forEach((quad, fIdx) => {
      const n = boxNormals[fIdx];
      for (const v of quad) {
        positions.push(v[0], v[1], v[2]);
        normals.push(n[0], n[1], n[2]);
      }
      indices.push(vertOffset, vertOffset + 1, vertOffset + 2, vertOffset, vertOffset + 2, vertOffset + 3);
      vertOffset += 4;
    });
  }

  const posArray = new Float32Array(positions);
  const normArray = new Float32Array(normals);
  const idxArray = new Uint16Array(indices);

  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    minX = Math.min(minX, positions[i]);
    minY = Math.min(minY, positions[i + 1]);
    minZ = Math.min(minZ, positions[i + 2]);
    maxX = Math.max(maxX, positions[i]);
    maxY = Math.max(maxY, positions[i + 1]);
    maxZ = Math.max(maxZ, positions[i + 2]);
  }

  const posBytes = Buffer.from(posArray.buffer);
  const normBytes = Buffer.from(normArray.buffer);
  const idxBytes = Buffer.from(idxArray.buffer);
  const pad4 = (len: number) => (4 - (len % 4)) % 4;
  const idxPad = pad4(idxBytes.byteLength);
  const binLen = posBytes.byteLength + normBytes.byteLength + idxBytes.byteLength + idxPad;
  const binBuffer = Buffer.alloc(binLen);
  posBytes.copy(binBuffer, 0);
  normBytes.copy(binBuffer, posBytes.byteLength);
  idxBytes.copy(binBuffer, posBytes.byteLength + normBytes.byteLength);

  const gltfJson = {
    asset: { version: '2.0', generator: 'Kinetix Engineering Studio CAD Kernel' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, name: cad.templateId }],
    meshes: [
      {
        primitives: [
          {
            attributes: { POSITION: 0, NORMAL: 1 },
            indices: 2,
          },
        ],
      },
    ],
    buffers: [{ byteLength: binLen }],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: posBytes.byteLength, target: 34962 },
      { buffer: 0, byteOffset: posBytes.byteLength, byteLength: normBytes.byteLength, target: 34962 },
      { buffer: 0, byteOffset: posBytes.byteLength + normBytes.byteLength, byteLength: idxBytes.byteLength, target: 34963 },
    ],
    accessors: [
      {
        bufferView: 0,
        componentType: 5126,
        count: positions.length / 3,
        type: 'VEC3',
        min: [minX, minY, minZ],
        max: [maxX, maxY, maxZ],
      },
      { bufferView: 1, componentType: 5126, count: normals.length / 3, type: 'VEC3' },
      { bufferView: 2, componentType: 5123, count: indices.length, type: 'SCALAR' },
    ],
  };

  const jsonRaw = Buffer.from(JSON.stringify(gltfJson), 'utf8');
  const jsonPad = pad4(jsonRaw.byteLength);
  const jsonChunk = Buffer.concat([jsonRaw, Buffer.alloc(jsonPad, 0x20)]);

  const totalLen = 12 + 8 + jsonChunk.byteLength + 8 + binBuffer.byteLength;
  const glb = Buffer.alloc(totalLen);
  // Header
  glb.writeUInt32LE(0x46546c67, 0); // 'glTF'
  glb.writeUInt32LE(2, 4);
  glb.writeUInt32LE(totalLen, 8);
  // JSON chunk
  glb.writeUInt32LE(jsonChunk.byteLength, 12);
  glb.writeUInt32LE(0x4e4f534a, 16); // 'JSON'
  jsonChunk.copy(glb, 20);
  // BIN chunk
  const binOffset = 20 + jsonChunk.byteLength;
  glb.writeUInt32LE(binBuffer.byteLength, binOffset);
  glb.writeUInt32LE(0x004e4942, binOffset + 4); // 'BIN\0'
  binBuffer.copy(glb, binOffset + 8);

  return glb;
}
