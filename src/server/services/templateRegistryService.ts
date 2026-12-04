import type { Discipline, DisciplinePluginDescriptor, TemplatePreset } from '../../shared/types.ts';

export const TEMPLATE_REGISTRY: TemplatePreset[] = [
  // MECHANICAL
  {
    id: 'mech_gusset_bracket',
    name: 'Cantilever L-Bracket with Gusset',
    discipline: 'mechanical',
    tagline: 'Load-bearing mounting bracket with stiffener rib and 4-bolt flange',
    summary:
      'Classic mechanical mounting bracket carrying an end vertical load. Adjust flange length, thickness, gusset rib height, and bolt hole sizing while checking bending stress, tear-out, and fastener clearance.',
    defaultMaterialId: 'al_6061_t6',
    defaultSpecs: {
      targetSafetyFactor: 2.0,
      maxDeflectionMm: 0.8,
      operatingTempC: 25,
      manufacturingProcess: 'cnc_milling',
      environment: 'indoor_dry',
      designNotes: 'Sensor mount bracket bolted to rigid chassis wall with M8 socket cap screws.',
    },
    applicableStandards: ['ASME Y14.5-2018', 'ISO 2768-mK', 'ISO 898-1'],
    parameters: [
      { key: 'lengthMm', label: 'Arm Length', unit: 'mm', min: 60, max: 350, step: 5, defaultValue: 160, group: 'geometry', description: 'Horizontal cantilever reach from mounting wall to load center.' },
      { key: 'widthMm', label: 'Flange Width', unit: 'mm', min: 40, max: 200, step: 5, defaultValue: 80, group: 'geometry', description: 'Bracket width across the mounting face.' },
      { key: 'thicknessMm', label: 'Plate Thickness', unit: 'mm', min: 3, max: 25, step: 0.5, defaultValue: 8, group: 'geometry', description: 'Base and arm wall thickness.' },
      { key: 'gussetHeightMm', label: 'Gusset Height', unit: 'mm', min: 0, max: 120, step: 5, defaultValue: 55, group: 'geometry', description: 'Triangular stiffener rib height (0 removes rib).' },
      { key: 'boltDiameterMm', label: 'Bolt Hole Dia', unit: 'mm', min: 4, max: 18, step: 1, defaultValue: 8, group: 'geometry', description: 'Mounting bolt clearance bore diameter.' },
      { key: 'loadN', label: 'Applied Tip Load', unit: 'N', min: 100, max: 15000, step: 50, defaultValue: 1800, group: 'loads', description: 'Vertical downward static load applied near arm tip.' },
      { key: 'filletRadiusMm', label: 'Inner Fillet Radius', unit: 'mm', min: 1, max: 20, step: 0.5, defaultValue: 6, group: 'manufacturing', description: 'Internal corner fillet radius to reduce stress concentration and fit endmills.' },
      { key: 'toleranceMm', label: 'Bore Position Tol.', unit: 'mm', min: 0.02, max: 0.5, step: 0.02, defaultValue: 0.1, group: 'tolerances', description: 'Bilateral hole-pattern tolerance for assembly alignment.' },
    ],
  },
  {
    id: 'mech_stepped_shaft',
    name: 'Stepped Drive Shaft Assembly',
    discipline: 'mechanical',
    tagline: 'Power transmission shaft with bearing journals, shoulder, and coupling',
    summary:
      'Rotating power shaft carrying combined torque and radial gear/pulley bending loads. Evaluates Von Mises combined stress, torsional twist angle, bearing clearance, and critical speed.',
    defaultMaterialId: 'steel_4140',
    defaultSpecs: {
      targetSafetyFactor: 2.2,
      maxDeflectionMm: 0.25,
      operatingTempC: 45,
      manufacturingProcess: 'cnc_milling',
      environment: 'indoor_dry',
      designNotes: 'Industrial gearbox input shaft supported by twin deep-groove ball bearings.',
    },
    applicableStandards: ['ASME B106.1M', 'ISO 286-2', 'DIN 6885'],
    parameters: [
      { key: 'spanMm', label: 'Bearing Span', unit: 'mm', min: 100, max: 600, step: 10, defaultValue: 260, group: 'geometry', description: 'Center-to-center distance between support bearings.' },
      { key: 'majorDiaMm', label: 'Center Shoulder Dia', unit: 'mm', min: 20, max: 100, step: 2, defaultValue: 42, group: 'geometry', description: 'Outer diameter of central stepped section.' },
      { key: 'minorDiaMm', label: 'Journal Dia', unit: 'mm', min: 12, max: 80, step: 2, defaultValue: 30, group: 'geometry', description: 'Bearing journal diameter at shaft ends.' },
      { key: 'boreMm', label: 'Hollow Bore Dia', unit: 'mm', min: 0, max: 40, step: 2, defaultValue: 0, group: 'geometry', description: 'Optional central hollow bore diameter (0 = solid shaft).' },
      { key: 'torqueNm', label: 'Drive Torque', unit: 'N·m', min: 10, max: 1500, step: 10, defaultValue: 220, group: 'loads', description: 'Continuous transmitted shaft torque.' },
      { key: 'radialLoadN', label: 'Radial Gear Load', unit: 'N', min: 100, max: 12000, step: 100, defaultValue: 2400, group: 'loads', description: 'Mid-span radial load from belt or gear mesh.' },
      { key: 'filletRadiusMm', label: 'Shoulder Fillet', unit: 'mm', min: 0.5, max: 8, step: 0.5, defaultValue: 2.5, group: 'manufacturing', description: 'Step transition fillet radius controlling fatigue Kt.' },
      { key: 'toleranceMm', label: 'Journal Fit Tol.', unit: 'mm', min: 0.005, max: 0.1, step: 0.005, defaultValue: 0.02, group: 'tolerances', description: 'Bearing seat radial clearance tolerance.' },
    ],
  },
  {
    id: 'mech_enclosure_box',
    name: 'Machined NEMA Equipment Enclosure',
    discipline: 'mechanical',
    tagline: 'CNC pocketed aluminum enclosure with gasketed lid and PCB standoffs',
    summary:
      'Ruggedized industrial enclosure protecting sensitive control electronics. Checks wall buckling/pressure deflection, thermal expansion clearance, fastener tear-out, and CNC pocket depth-to-tool ratio.',
    defaultMaterialId: 'al_6061_t6',
    defaultSpecs: {
      targetSafetyFactor: 1.8,
      maxDeflectionMm: 0.5,
      operatingTempC: 60,
      manufacturingProcess: 'cnc_milling',
      environment: 'outdoor_corrosive',
      designNotes: 'IP65 sealed field controller box machined from billet 6061-T6.',
    },
    applicableStandards: ['NEMA 250 / IP65', 'ASME Y14.5-2018', 'ISO 2768-mK'],
    parameters: [
      { key: 'lengthMm', label: 'Box Length', unit: 'mm', min: 100, max: 450, step: 10, defaultValue: 220, group: 'geometry', description: 'Outer enclosure length.' },
      { key: 'widthMm', label: 'Box Width', unit: 'mm', min: 80, max: 350, step: 10, defaultValue: 150, group: 'geometry', description: 'Outer enclosure width.' },
      { key: 'heightMm', label: 'Box Height', unit: 'mm', min: 35, max: 180, step: 5, defaultValue: 75, group: 'geometry', description: 'Total enclosure height including lid.' },
      { key: 'wallMm', label: 'Wall Thickness', unit: 'mm', min: 1.5, max: 12, step: 0.5, defaultValue: 4.0, group: 'geometry', description: 'Sidewall and base pocket floor thickness.' },
      { key: 'pressureKPa', label: 'Crush / Pressure Load', unit: 'kPa', min: 5, max: 250, step: 5, defaultValue: 45, group: 'loads', description: 'Distributed top-cover external pressure load.' },
      { key: 'filletRadiusMm', label: 'Internal Corner Radius', unit: 'mm', min: 1.5, max: 15, step: 0.5, defaultValue: 5.0, group: 'manufacturing', description: 'Pocket internal corner radius for CNC endmill clearance.' },
      { key: 'toleranceMm', label: 'Lid Gasket Clearance', unit: 'mm', min: 0.05, max: 1.0, step: 0.05, defaultValue: 0.25, group: 'tolerances', description: 'Lip step radial clearance between base and lid.' },
    ],
  },

  // STRUCTURAL
  {
    id: 'struct_wide_flange_beam',
    name: 'Wide-Flange Steel Floor Beam',
    discipline: 'structural',
    tagline: 'Simply-supported W-section steel beam with live & dead load checks',
    summary:
      'Structural steel girder spanning between columns. Performs deterministic Euler-Bernoulli bending, web shear, L/360 serviceability deflection, and flange local stability checks under AISC 360 / Eurocode 3.',
    defaultMaterialId: 'astm_a992',
    defaultSpecs: {
      targetSafetyFactor: 1.67,
      maxDeflectionMm: 13.9,
      operatingTempC: 20,
      manufacturingProcess: 'structural_steel',
      environment: 'indoor_dry',
      designNotes: '5.0 m primary mezzanine girder carrying office live + slab dead loads.',
    },
    applicableStandards: ['AISC 360-22', 'ASCE 7-22', 'EN 1993-1-1'],
    parameters: [
      { key: 'spanMm', label: 'Clear Span', unit: 'mm', min: 2000, max: 12000, step: 250, defaultValue: 5000, group: 'geometry', description: 'Center-to-center support span length.' },
      { key: 'depthMm', label: 'Section Depth', unit: 'mm', min: 150, max: 600, step: 10, defaultValue: 310, group: 'geometry', description: 'Overall I-beam depth (top to bottom flange).' },
      { key: 'flangeWidthMm', label: 'Flange Width', unit: 'mm', min: 80, max: 300, step: 10, defaultValue: 165, group: 'geometry', description: 'Top and bottom flange width.' },
      { key: 'flangeThickMm', label: 'Flange Thickness', unit: 'mm', min: 6, max: 32, step: 1, defaultValue: 13, group: 'geometry', description: 'Thickness of top and bottom flanges.' },
      { key: 'webThickMm', label: 'Web Thickness', unit: 'mm', min: 5, max: 20, step: 0.5, defaultValue: 8, group: 'geometry', description: 'Central vertical web thickness.' },
      { key: 'distLoadKnM', label: 'Uniform Load (UDL)', unit: 'kN/m', min: 2, max: 80, step: 1, defaultValue: 18, group: 'loads', description: 'Total service distributed load along span.' },
      { key: 'pointLoadKn', label: 'Mid-Span Point Load', unit: 'kN', min: 0, max: 120, step: 2, defaultValue: 22, group: 'loads', description: 'Concentrated equipment/column load at mid-span.' },
      { key: 'toleranceMm', label: 'Erection Plumb Tol.', unit: 'mm', min: 1, max: 15, step: 1, defaultValue: 4, group: 'tolerances', description: 'Bearing seat and bolt slot erection tolerance.' },
    ],
  },
  {
    id: 'struct_pratt_truss',
    name: 'Pratt Steel Roof Truss Span',
    discipline: 'structural',
    tagline: '6-panel pin-jointed steel roof truss with chord buckling & node checks',
    summary:
      'Long-span steel roof truss resisting roof snow and dead loads. Solves truss member axial tension/compression, Euler buckling slenderness, mid-span nodal deflection, and gusset weld sizing.',
    defaultMaterialId: 'astm_a36',
    defaultSpecs: {
      targetSafetyFactor: 1.8,
      maxDeflectionMm: 22.0,
      operatingTempC: 20,
      manufacturingProcess: 'structural_steel',
      environment: 'outdoor_corrosive',
      designNotes: 'Warehouse clear-span roof truss at 6 m bay spacing.',
    },
    applicableStandards: ['AISC 360-22', 'ASCE 7-22', 'AWS D1.1'],
    parameters: [
      { key: 'spanMm', label: 'Truss Span', unit: 'mm', min: 4000, max: 18000, step: 500, defaultValue: 9000, group: 'geometry', description: 'Total pin-to-pin clear span.' },
      { key: 'trussDepthMm', label: 'Truss Depth', unit: 'mm', min: 450, max: 2200, step: 50, defaultValue: 1100, group: 'geometry', description: 'Centerline height between bottom and top chords.' },
      { key: 'chordSizeMm', label: 'Chord Hollow Square', unit: 'mm', min: 50, max: 200, step: 5, defaultValue: 100, group: 'geometry', description: 'Outer width of square HSS chord member.' },
      { key: 'wallMm', label: 'Member Wall Thick.', unit: 'mm', min: 3, max: 14, step: 0.5, defaultValue: 6, group: 'geometry', description: 'HSS tube wall thickness.' },
      { key: 'panelCount', label: 'Bays / Panels', unit: 'bays', min: 4, max: 10, step: 2, defaultValue: 6, group: 'geometry', description: 'Number of symmetric truss panels.' },
      { key: 'roofLoadKn', label: 'Total Roof Load', unit: 'kN', min: 20, max: 400, step: 5, defaultValue: 120, group: 'loads', description: 'Total downward gravity load distributed across top chord nodes.' },
      { key: 'toleranceMm', label: 'Camber / Splice Tol.', unit: 'mm', min: 1, max: 15, step: 1, defaultValue: 5, group: 'tolerances', description: 'Fabrication pin-hole alignment tolerance.' },
    ],
  },
  {
    id: 'struct_portal_frame',
    name: 'Steel Portal Frame Bent',
    discipline: 'structural',
    tagline: 'Single-bay steel frame with lateral wind drift & baseplate reactions',
    summary:
      'Industrial single-bay moment-resisting steel frame carrying roof gravity load and lateral wind pressure. Evaluates column axial-bending interaction, lateral drift ratio (H/150), and anchor reactions.',
    defaultMaterialId: 'en_s355',
    defaultSpecs: {
      targetSafetyFactor: 1.75,
      maxDeflectionMm: 28.0,
      operatingTempC: 20,
      manufacturingProcess: 'structural_steel',
      environment: 'outdoor_corrosive',
      designNotes: 'Light industrial workshop bay frame with pinned/semi-rigid baseplates.',
    },
    applicableStandards: ['EN 1993-1-1', 'AISC 360-22', 'ASCE 7-22'],
    parameters: [
      { key: 'bayWidthMm', label: 'Frame Bay Width', unit: 'mm', min: 3500, max: 14000, step: 250, defaultValue: 6500, group: 'geometry', description: 'Column-to-column frame width.' },
      { key: 'eaveHeightMm', label: 'Eave Height', unit: 'mm', min: 2500, max: 8000, step: 250, defaultValue: 4200, group: 'geometry', description: 'Column height from baseplate to rafter knee.' },
      { key: 'sectionDepthMm', label: 'Member Depth', unit: 'mm', min: 140, max: 450, step: 10, defaultValue: 260, group: 'geometry', description: 'Column & rafter section depth.' },
      { key: 'flangeThickMm', label: 'Flange Thickness', unit: 'mm', min: 6, max: 24, step: 1, defaultValue: 12, group: 'geometry', description: 'Section flange thickness.' },
      { key: 'gravityLoadKn', label: 'Roof Gravity Load', unit: 'kN', min: 15, max: 250, step: 5, defaultValue: 75, group: 'loads', description: 'Total vertical rafter load.' },
      { key: 'windLoadKn', label: 'Lateral Wind Load', unit: 'kN', min: 5, max: 120, step: 2, defaultValue: 26, group: 'loads', description: 'Horizontal wind shear applied at eave level.' },
      { key: 'toleranceMm', label: 'Anchor Bolt Tol.', unit: 'mm', min: 2, max: 20, step: 1, defaultValue: 6, group: 'tolerances', description: 'Foundation anchor bolt template tolerance.' },
    ],
  },

  // PRODUCT DESIGN
  {
    id: 'prod_snap_housing',
    name: 'Snap-Fit Handheld Device Housing',
    discipline: 'product',
    tagline: 'Split ABS/PC enclosure with cantilever snap latches and battery cavity',
    summary:
      'Consumer hardware clamshell housing with integrated cantilever snap hooks and internal ribs. Checks snap-arm bending strain against polymer yield limits, drop-crush wall stiffness, and molding draft/wall DFM.',
    defaultMaterialId: 'abs_molded',
    defaultSpecs: {
      targetSafetyFactor: 1.5,
      maxDeflectionMm: 0.6,
      operatingTempC: 35,
      manufacturingProcess: 'injection_molding',
      environment: 'indoor_dry',
      designNotes: 'Ergonomic handheld controller enclosure with 4 perimeter snap latches.',
    },
    applicableStandards: ['ISO 20457 (Plastics)', 'UL 94 V-0', 'RoHS 3'],
    parameters: [
      { key: 'lengthMm', label: 'Housing Length', unit: 'mm', min: 70, max: 240, step: 5, defaultValue: 135, group: 'geometry', description: 'Outer ergonomic body length.' },
      { key: 'widthMm', label: 'Housing Width', unit: 'mm', min: 45, max: 150, step: 5, defaultValue: 74, group: 'geometry', description: 'Outer body width.' },
      { key: 'heightMm', label: 'Total Height', unit: 'mm', min: 16, max: 65, step: 2, defaultValue: 28, group: 'geometry', description: 'Assembled top + bottom shell height.' },
      { key: 'wallMm', label: 'Nominal Wall', unit: 'mm', min: 1.0, max: 4.5, step: 0.1, defaultValue: 2.2, group: 'geometry', description: 'Shell wall thickness.' },
      { key: 'snapLengthMm', label: 'Snap Beam Length', unit: 'mm', min: 4, max: 20, step: 0.5, defaultValue: 10, group: 'geometry', description: 'Cantilever snap hook length.' },
      { key: 'undercutMm', label: 'Snap Undercut', unit: 'mm', min: 0.3, max: 2.0, step: 0.1, defaultValue: 0.8, group: 'geometry', description: 'Latch engagement deflection during assembly.' },
      { key: 'squeezeForceN', label: 'Palm Crush Load', unit: 'N', min: 20, max: 500, step: 10, defaultValue: 140, group: 'loads', description: 'External grip/impact load on top shell.' },
      { key: 'toleranceMm', label: 'Parting Line Gap', unit: 'mm', min: 0.05, max: 0.6, step: 0.05, defaultValue: 0.15, group: 'tolerances', description: 'Shell mating lip clearance.' },
    ],
  },
  {
    id: 'prod_gimbal_mount',
    name: '2-Axis Articulated Sensor Gimbal',
    discipline: 'product',
    tagline: 'Lightweight U-yoke mount with pivot bearings and payload cradle',
    summary:
      'Precision optical/camera mount combining an anodized aluminum yoke arm, pivot shafts, and payload bracket. Verifies swing clearance (no yoke-to-payload clash), arm deflection, and pivot shear margin.',
    defaultMaterialId: 'al_5052_h32',
    defaultSpecs: {
      targetSafetyFactor: 2.0,
      maxDeflectionMm: 0.3,
      operatingTempC: 30,
      manufacturingProcess: 'sheet_metal',
      environment: 'outdoor_corrosive',
      designNotes: 'Stabilized drone/tripod optical payload yoke with M5 pivot bearings.',
    },
    applicableStandards: ['ASME Y14.5-2018', 'ISO 2768-mK', 'RoHS 3'],
    parameters: [
      { key: 'yokeSpanMm', label: 'Yoke Inner Span', unit: 'mm', min: 70, max: 260, step: 5, defaultValue: 130, group: 'geometry', description: 'Clear inner distance between yoke arms.' },
      { key: 'armHeightMm', label: 'Yoke Arm Height', unit: 'mm', min: 50, max: 200, step: 5, defaultValue: 95, group: 'geometry', description: 'Height from base pivot to tilt axis.' },
      { key: 'payloadWidthMm', label: 'Payload Width', unit: 'mm', min: 40, max: 220, step: 5, defaultValue: 96, group: 'geometry', description: 'Width of mounted camera/sensor module.' },
      { key: 'wallMm', label: 'Yoke Thickness', unit: 'mm', min: 2.0, max: 10.0, step: 0.5, defaultValue: 4.0, group: 'geometry', description: 'Sheet/plate thickness of yoke arms.' },
      { key: 'pivotDiaMm', label: 'Pivot Pin Dia', unit: 'mm', min: 4, max: 16, step: 1, defaultValue: 8, group: 'geometry', description: 'Tilt axis pin diameter.' },
      { key: 'payloadMassKg', label: 'Payload Mass', unit: 'kg', min: 0.2, max: 12, step: 0.2, defaultValue: 2.4, group: 'loads', description: 'Mass of optical payload under 3G shock factor.' },
      { key: 'toleranceMm', label: 'Bearing Shim Gap', unit: 'mm', min: 0.05, max: 1.0, step: 0.05, defaultValue: 0.2, group: 'tolerances', description: 'Axial bearing preload spacer tolerance.' },
    ],
  },
  {
    id: 'prod_planetary_assembly',
    name: 'Planetary Gearset Multi-Part Assembly',
    discipline: 'product',
    tagline: 'Sun, 3-planet carrier, and ring gear actuator drive',
    summary:
      'Compact multi-part actuator gearbox with sun gear, three equally spaced planet gears, and outer ring housing. Checks gear tooth bending (Lewis equation), center-distance meshing clearance, and housing torque margin.',
    defaultMaterialId: 'pom_delrin',
    defaultSpecs: {
      targetSafetyFactor: 1.8,
      maxDeflectionMm: 0.2,
      operatingTempC: 40,
      manufacturingProcess: 'fdm_3d_print',
      environment: 'indoor_dry',
      designNotes: 'Compact robotics joint actuator stage with 4:1 reduction ratio.',
    },
    applicableStandards: ['AGMA 2001-D04', 'ISO 1328-1', 'ISO 2768-mK'],
    parameters: [
      { key: 'moduleMm', label: 'Gear Module (m)', unit: 'mm', min: 0.8, max: 3.5, step: 0.2, defaultValue: 1.5, group: 'geometry', description: 'Metric gear tooth module size.' },
      { key: 'sunTeeth', label: 'Sun Gear Teeth', unit: 'teeth', min: 12, max: 28, step: 2, defaultValue: 16, group: 'geometry', description: 'Number of teeth on central sun gear.' },
      { key: 'planetTeeth', label: 'Planet Gear Teeth', unit: 'teeth', min: 10, max: 26, step: 2, defaultValue: 14, group: 'geometry', description: 'Number of teeth on each planet gear.' },
      { key: 'faceWidthMm', label: 'Gear Face Width', unit: 'mm', min: 6, max: 35, step: 1, defaultValue: 14, group: 'geometry', description: 'Axial thickness of gear teeth.' },
      { key: 'backlashMm', label: 'Radial Clearance', unit: 'mm', min: 0.05, max: 1.0, step: 0.05, defaultValue: 0.2, group: 'tolerances', description: 'Tooth backlash / print radial clearance.' },
      { key: 'inputTorqueNm', label: 'Input Torque', unit: 'N·m', min: 0.5, max: 45, step: 0.5, defaultValue: 6.5, group: 'loads', description: 'Continuous motor torque applied to sun gear.' },
      { key: 'toleranceMm', label: 'Carrier Pin Tol.', unit: 'mm', min: 0.02, max: 0.4, step: 0.02, defaultValue: 0.08, group: 'tolerances', description: 'Planet carrier pin radial positioning tolerance.' },
    ],
  },
];

export const DISCIPLINE_PLUGINS: DisciplinePluginDescriptor[] = [
  {
    discipline: 'mechanical',
    title: 'Mechanical Design',
    description: 'Brackets, shafts, housings, fatigue/Von Mises checks, CNC/sheet DFM, and fastener clearances.',
    calculators: ['Bending & Shear Stress', 'Shaft Torsion & Combined Von Mises', 'Fastener Bearing/Tear-Out', 'Thermal Expansion', 'Tolerance Stackup'],
    dfmProcesses: ['CNC Milling', 'Sheet Metal', 'Turning'],
    standards: ['ASME Y14.5-2018', 'ISO 2768-mK', 'ASME B106.1M', 'ISO 898-1'],
    exportFormats: ['STEP', 'IGES', 'GLB', 'JSON'],
  },
  {
    discipline: 'structural',
    title: 'Structural Engineering',
    description: 'Beams, trusses, and portal frames with AISC/Eurocode checks, buckling, drift, and BIM/IFC coordination.',
    calculators: ['Euler-Bernoulli Beam Bending', 'Truss Axial & Euler Buckling', 'Portal Frame Lateral Drift', 'Serviceability L/360', 'Baseplate Reactions'],
    dfmProcesses: ['Structural Steel Fabrication', 'Shop Welding & Bolting'],
    standards: ['AISC 360-22', 'ASCE 7-22', 'EN 1993-1-1 (Eurocode 3)', 'AWS D1.1'],
    exportFormats: ['IFC', 'STEP', 'GLB', 'JSON'],
  },
  {
    discipline: 'product',
    title: 'Product Design',
    description: 'Enclosures, snap-fits, articulated mounts, gear assemblies, polymer strain checks, and molding/3D-print DFM.',
    calculators: ['Snap-Fit Cantilever Strain', 'Lewis Gear Tooth Bending', 'Yoke Deflection & Clearance', 'Shell Crush Stiffness', 'Tolerance Stackup'],
    dfmProcesses: ['Injection Molding', 'FDM/SLA 3D Printing', 'Sheet Metal'],
    standards: ['ISO 20457 (Plastics)', 'AGMA 2001-D04', 'UL 94 V-0', 'RoHS 3'],
    exportFormats: ['GLB', 'STEP', 'IGES', 'JSON'],
  },
];

export function getTemplateById(id: string): TemplatePreset {
  return TEMPLATE_REGISTRY.find((t) => t.id === id) || TEMPLATE_REGISTRY[0];
}

export function getDefaultParamsForTemplate(template: TemplatePreset): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of template.parameters) {
    out[p.key] = p.defaultValue;
  }
  return out;
}

export function getTemplatesByDiscipline(discipline: Discipline): TemplatePreset[] {
  return TEMPLATE_REGISTRY.filter((t) => t.discipline === discipline);
}
