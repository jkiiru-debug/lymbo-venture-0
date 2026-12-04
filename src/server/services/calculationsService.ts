import type {
  CalculationResult,
  CheckStatus,
  MaterialSpec,
  ProjectSpecs,
} from '../../shared/types.ts';

function r2(n: number): number {
  return Math.round(n * 100) / 100;
}

function r3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function p(params: Record<string, number>, key: string, fallback: number): number {
  const val = Number(params[key]);
  return Number.isFinite(val) ? val : fallback;
}

function statusFromSf(sf: number, targetSf: number): CheckStatus {
  if (sf < 1.0 || sf < targetSf * 0.85) return 'fail';
  if (sf < targetSf) return 'warn';
  return 'pass';
}

function statusFromLimit(val: number, limit: number): CheckStatus {
  if (val > limit * 1.1) return 'fail';
  if (val > limit) return 'warn';
  return 'pass';
}

export function runDeterministicCalculations(
  templateId: string,
  params: Record<string, number>,
  material: MaterialSpec,
  specs: ProjectSpecs
): { calculations: CalculationResult[]; overallStatus: CheckStatus } {
  const E_MPa = material.youngsModulusGPa * 1000;
  const G_MPa = material.shearModulusGPa * 1000;
  const sigmaY = material.yieldStrengthMPa;
  const tauAllow = sigmaY * 0.577; // Tresca/Von Mises shear limit
  const targetSf = specs.targetSafetyFactor;
  const maxDeflTarget = specs.maxDeflectionMm;
  const deltaT = Math.abs(specs.operatingTempC - 20);
  const results: CalculationResult[] = [];

  if (templateId === 'mech_gusset_bracket') {
    const L = p(params, 'lengthMm', 160);
    const W = p(params, 'widthMm', 80);
    const t = p(params, 'thicknessMm', 8);
    const gh = p(params, 'gussetHeightMm', 55);
    const boltDia = p(params, 'boltDiameterMm', 8);
    const F = p(params, 'loadN', 1800);
    const fillet = p(params, 'filletRadiusMm', 6);
    const tol = p(params, 'toleranceMm', 0.1);

    // Effective section modulus boosted by gusset stiffener factor
    const I_arm = (W * Math.pow(t, 3)) / 12;
    const gussetBoost = gh > 0 ? 1 + (gh / t) * 0.38 : 1;
    const I_eff = I_arm * gussetBoost;
    const c = t / 2;
    const M_Nmm = F * Math.max(20, L - 18);
    // Stress concentration Kt at inner fillet
    const kt = Math.max(1.1, 1.85 - 0.12 * Math.min(fillet, 6));
    const sigmaBend = ((M_Nmm * c) / Math.max(1, I_arm)) * (gh > 0 ? 1 / (1 + (gh / t) * 0.28) : 1) * kt;
    const sfBend = sigmaY / Math.max(0.1, sigmaBend);

    results.push({
      id: 'calc_bending_stress',
      name: 'Cantilever Root Bending Stress',
      category: 'Strength',
      value: r2(sigmaBend),
      unit: 'MPa',
      limitValue: r2(sigmaY),
      limitUnit: 'MPa',
      safetyFactor: r2(sfBend),
      targetSafetyFactor: targetSf,
      marginPct: r2(((sfBend - targetSf) / targetSf) * 100),
      status: statusFromSf(sfBend, targetSf),
      formula: 'σ = Kt · (F · L_eff · c) / I_eff',
      inputsSummary: `F=${F} N, L=${L} mm, t=${t} mm, gusset=${gh} mm, Kt=${r2(kt)}`,
      assumptions: ['Euler-Bernoulli beam bending', 'Linear-elastic isotropic material', 'Rigid wall clamp at mounting flange'],
      takeaway:
        sfBend >= targetSf
          ? `Pass — bending stress (${r2(sigmaBend)} MPa) gives SF ${r2(sfBend)} vs target ${targetSf}.`
          : `Action needed — bending stress (${r2(sigmaBend)} MPa) lowers SF to ${r2(sfBend)} below target ${targetSf}.`,
      whatThisMeans:
        'When load pushes down on the bracket tip, the metal near the bend wants to stretch on top and compress underneath. Increasing plate thickness or adding a taller gusset rib dramatically lowers this stress.',
      provenance: 'deterministic_calc',
    });

    const defl = (F * Math.pow(Math.max(20, L - 18), 3)) / (3 * E_MPa * Math.max(1, I_eff));
    results.push({
      id: 'calc_tip_deflection',
      name: 'Cantilever Tip Deflection',
      category: 'Stiffness',
      value: r3(defl),
      unit: 'mm',
      limitValue: maxDeflTarget,
      limitUnit: 'mm',
      safetyFactor: r2(maxDeflTarget / Math.max(0.001, defl)),
      targetSafetyFactor: 1.0,
      marginPct: r2(((maxDeflTarget - defl) / maxDeflTarget) * 100),
      status: statusFromLimit(defl, maxDeflTarget),
      formula: 'δ = (F · L_eff³) / (3 · E · I_eff)',
      inputsSummary: `E=${material.youngsModulusGPa} GPa, I_eff=${r2(I_eff)} mm⁴`,
      assumptions: ['Small deflection theory (δ << L)', 'Zero support flange rotation'],
      takeaway:
        defl <= maxDeflTarget
          ? `Stiff enough — tip sags ${r3(defl)} mm (limit ${maxDeflTarget} mm).`
          : `Too flexible — tip sags ${r3(defl)} mm, exceeding ${maxDeflTarget} mm limit.`,
      whatThisMeans:
        'Deflection measures how far the tip bends down under load. Even if the bracket does not break, excessive sag can misalign sensors or mating parts.',
      provenance: 'deterministic_calc',
    });

    // Bolt shear + tearout
    const boltArea = (Math.PI * boltDia * boltDia) / 4;
    const shearPerBolt = F / 2;
    const boltTau = shearPerBolt / Math.max(1, boltArea);
    const boltAllowShear = 340; // Class 8.8 steel fastener shear
    const sfBolt = boltAllowShear / Math.max(0.1, boltTau);
    results.push({
      id: 'calc_bolt_shear',
      name: 'Mounting Fastener Shear (2× Bolts)',
      category: 'Fasteners',
      value: r2(boltTau),
      unit: 'MPa',
      limitValue: boltAllowShear,
      limitUnit: 'MPa',
      safetyFactor: r2(sfBolt),
      targetSafetyFactor: targetSf,
      marginPct: r2(((sfBolt - targetSf) / targetSf) * 100),
      status: statusFromSf(sfBolt, targetSf),
      formula: 'τ_bolt = (F / n_bolts) / (π · d² / 4)',
      inputsSummary: `n=2 Class 8.8 bolts, Ø${boltDia} mm, F=${F} N`,
      assumptions: ['Uniform load sharing across 2 upper flange bolts', 'Single shear plane'],
      takeaway: `Fastener shear is ${r2(boltTau)} MPa (SF ${r2(sfBolt)}).`,
      whatThisMeans:
        'The mounting bolts carry the vertical load by resisting slicing forces at the wall interface. Larger bolts or more fasteners increase this margin.',
      provenance: 'deterministic_calc',
    });

    const rssStack = Math.sqrt(2 * tol * tol);
    results.push({
      id: 'calc_tol_stack',
      name: 'Bolt Pattern RSS Tolerance Stackup',
      category: 'Tolerances',
      value: r3(rssStack),
      unit: 'mm',
      limitValue: r3(tol * 2),
      limitUnit: 'mm',
      safetyFactor: null,
      targetSafetyFactor: null,
      marginPct: r2(((tol * 2 - rssStack) / Math.max(0.01, tol * 2)) * 100),
      status: rssStack <= 0.35 ? 'pass' : 'warn',
      formula: 'T_rss = √(tol_1² + tol_2²)',
      inputsSummary: `Bilateral position tolerance ±${tol} mm`,
      assumptions: ['Normal manufacturing distribution (3σ)', 'Independent bore machining'],
      takeaway: `Expected assembly hole shift is ±${r3(rssStack)} mm (RSS).`,
      whatThisMeans:
        'Root-Sum-Square (RSS) estimates realistic positional variation when two machined features mate together.',
      provenance: 'deterministic_calc',
    });
  } else if (templateId === 'mech_stepped_shaft') {
    const span = p(params, 'spanMm', 260);
    const dMaj = p(params, 'majorDiaMm', 42);
    const dMin = Math.min(dMaj - 2, p(params, 'minorDiaMm', 30));
    const bore = Math.min(dMin - 4, p(params, 'boreMm', 0));
    const T_Nm = p(params, 'torqueNm', 220);
    const F_N = p(params, 'radialLoadN', 2400);
    const fillet = p(params, 'filletRadiusMm', 2.5);

    const J_min = (Math.PI * (Math.pow(dMin, 4) - Math.pow(bore, 4))) / 32;
    const I_min = J_min / 2;
    const tauTorsion = (T_Nm * 1000 * (dMin / 2)) / Math.max(1, J_min);
    const M_Nmm = (F_N * span) / 4;
    const kt = Math.max(1.15, 2.1 - 0.18 * Math.min(fillet, 4));
    const sigmaBend = ((M_Nmm * (dMin / 2)) / Math.max(1, I_min)) * kt;
    const sigmaVm = Math.sqrt(sigmaBend * sigmaBend + 3 * tauTorsion * tauTorsion);
    const sfVm = sigmaY / Math.max(0.1, sigmaVm);

    results.push({
      id: 'calc_shaft_von_mises',
      name: 'Combined Bending + Torsion Von Mises Stress',
      category: 'Strength',
      value: r2(sigmaVm),
      unit: 'MPa',
      limitValue: sigmaY,
      limitUnit: 'MPa',
      safetyFactor: r2(sfVm),
      targetSafetyFactor: targetSf,
      marginPct: r2(((sfVm - targetSf) / targetSf) * 100),
      status: statusFromSf(sfVm, targetSf),
      formula: 'σ_vm = √(σ_b² + 3·τ_t²)',
      inputsSummary: `T=${T_Nm} N·m, F_rad=${F_N} N, d_journal=${dMin} mm, Kt=${r2(kt)}`,
      assumptions: ['Simply supported bearings at span ends', 'Steady continuous torque & radial gear load'],
      takeaway:
        sfVm >= targetSf
          ? `Pass — combined Von Mises stress is ${r2(sigmaVm)} MPa (SF ${r2(sfVm)}).`
          : `High shaft stress — ${r2(sigmaVm)} MPa gives SF ${r2(sfVm)} below target ${targetSf}.`,
      whatThisMeans:
        'A rotating drive shaft twists from torque and bends from belt/gear pull at the same time. Von Mises combines both effects into one equivalent stress compared against material yield.',
      provenance: 'deterministic_calc',
    });

    const twistRad = (T_Nm * 1000 * span) / (G_MPa * Math.max(1, J_min));
    const twistDeg = (twistRad * 180) / Math.PI;
    const twistLimit = 1.0;
    results.push({
      id: 'calc_shaft_twist',
      name: 'Torsional Wind-Up Angle',
      category: 'Stiffness',
      value: r3(twistDeg),
      unit: 'deg',
      limitValue: twistLimit,
      limitUnit: 'deg',
      safetyFactor: r2(twistLimit / Math.max(0.001, twistDeg)),
      targetSafetyFactor: 1.0,
      marginPct: r2(((twistLimit - twistDeg) / twistLimit) * 100),
      status: statusFromLimit(twistDeg, twistLimit),
      formula: 'θ = (T · L) / (G · J)',
      inputsSummary: `G=${material.shearModulusGPa} GPa, Span=${span} mm`,
      assumptions: ['Uniform torsional stiffness approximated at journal diameter'],
      takeaway: `Shaft twists ${r3(twistDeg)}° across the ${span} mm span (target ≤ 1.0°).`,
      whatThisMeans:
        'Excessive torsional wind-up causes timing backlash and gear chatter in precision drivetrains.',
      provenance: 'deterministic_calc',
    });

    const defl = (F_N * Math.pow(span, 3)) / (48 * E_MPa * Math.max(1, I_min));
    results.push({
      id: 'calc_shaft_deflection',
      name: 'Mid-Span Radial Deflection',
      category: 'Stiffness',
      value: r3(defl),
      unit: 'mm',
      limitValue: maxDeflTarget,
      limitUnit: 'mm',
      safetyFactor: r2(maxDeflTarget / Math.max(0.001, defl)),
      targetSafetyFactor: 1.0,
      marginPct: r2(((maxDeflTarget - defl) / maxDeflTarget) * 100),
      status: statusFromLimit(defl, maxDeflTarget),
      formula: 'δ_max = (F · L³) / (48 · E · I)',
      inputsSummary: `F=${F_N} N, Span=${span} mm`,
      assumptions: ['Simply supported bearings', 'Conservative journal inertia I_min'],
      takeaway: `Radial shaft deflection is ${r3(defl)} mm (limit ${maxDeflTarget} mm).`,
      whatThisMeans:
        'Keeps gear teeth properly meshed and prevents premature edge-loading inside ball bearings.',
      provenance: 'deterministic_calc',
    });
  } else if (templateId === 'mech_enclosure_box') {
    const L = p(params, 'lengthMm', 220);
    const W = p(params, 'widthMm', 150);
    const wall = p(params, 'wallMm', 4);
    const pressKPa = p(params, 'pressureKPa', 45);
    const pMPa = pressKPa * 0.001;
    // Roark rectangular plate clamped edges approx: σ_max = β * p * (b/t)^2
    const b = Math.min(L, W);
    const a = Math.max(L, W);
    const ratio = a / b;
    const beta = ratio >= 2 ? 0.5 : 0.308 + 0.12 * (ratio - 1);
    const sigmaPlate = beta * pMPa * Math.pow(b / Math.max(0.5, wall), 2);
    const sfPlate = sigmaY / Math.max(0.1, sigmaPlate);
    const alpha = ratio >= 2 ? 0.0284 : 0.0138 + 0.011 * (ratio - 1);
    const deflPlate = (alpha * pMPa * Math.pow(b, 4)) / (E_MPa * Math.pow(Math.max(0.5, wall), 3));
    const thermalDelta = material.thermalExpansion1e6K * 1e-6 * L * deltaT;

    results.push({
      id: 'calc_lid_bending',
      name: 'Top Cover Plate Bending Stress',
      category: 'Strength',
      value: r2(sigmaPlate),
      unit: 'MPa',
      limitValue: sigmaY,
      limitUnit: 'MPa',
      safetyFactor: r2(sfPlate),
      targetSafetyFactor: targetSf,
      marginPct: r2(((sfPlate - targetSf) / targetSf) * 100),
      status: statusFromSf(sfPlate, targetSf),
      formula: 'σ_max = β · p · (b / t)² (Roark Rectangular Plate)',
      inputsSummary: `p=${pressKPa} kPa, b=${b} mm, t=${wall} mm`,
      assumptions: ['Uniform external pressure', 'Clamped perimeter boundary on enclosure lip'],
      takeaway: `Cover bending stress is ${r2(sigmaPlate)} MPa (SF ${r2(sfPlate)}).`,
      whatThisMeans:
        'Shows how well the lid resists external crush or vacuum pressure without yielding.',
      provenance: 'deterministic_calc',
    });

    results.push({
      id: 'calc_lid_deflection',
      name: 'Cover Center Deflection',
      category: 'Stiffness',
      value: r3(deflPlate),
      unit: 'mm',
      limitValue: maxDeflTarget,
      limitUnit: 'mm',
      safetyFactor: r2(maxDeflTarget / Math.max(0.001, deflPlate)),
      targetSafetyFactor: 1.0,
      marginPct: r2(((maxDeflTarget - deflPlate) / maxDeflTarget) * 100),
      status: statusFromLimit(deflPlate, maxDeflTarget),
      formula: 'δ_max = α · p · b⁴ / (E · t³)',
      inputsSummary: `b=${b} mm, t=${wall} mm, E=${material.youngsModulusGPa} GPa`,
      assumptions: ['Isotropic flat cover plate'],
      takeaway: `Center cover deflection is ${r3(deflPlate)} mm (limit ${maxDeflTarget} mm).`,
      whatThisMeans:
        'Ensures the lid does not bow inward and touch tall internal PCB components.',
      provenance: 'deterministic_calc',
    });

    results.push({
      id: 'calc_thermal_exp',
      name: 'Linear Thermal Expansion ΔL',
      category: 'Thermal',
      value: r3(thermalDelta),
      unit: 'mm',
      limitValue: 0.5,
      limitUnit: 'mm',
      safetyFactor: null,
      targetSafetyFactor: null,
      marginPct: r2(((0.5 - thermalDelta) / 0.5) * 100),
      status: thermalDelta <= 0.5 ? 'pass' : 'warn',
      formula: 'ΔL = α · L · ΔT',
      inputsSummary: `α=${material.thermalExpansion1e6K}×10⁻⁶/K, ΔT=${r2(deltaT)} °C`,
      assumptions: ['Reference ambient temperature 20 °C'],
      takeaway: `Enclosure expands ${r3(thermalDelta)} mm at ${specs.operatingTempC} °C.`,
      whatThisMeans:
        'Metal expands when heated. Gasket grooves and mounting slots should accommodate this dimensional shift.',
      provenance: 'deterministic_calc',
    });
  } else if (templateId === 'struct_wide_flange_beam') {
    const L_mm = p(params, 'spanMm', 5000);
    const L_m = L_mm / 1000;
    const d = p(params, 'depthMm', 310);
    const bf = p(params, 'flangeWidthMm', 165);
    const tf = p(params, 'flangeThickMm', 13);
    const tw = p(params, 'webThickMm', 8);
    const w_knm = p(params, 'distLoadKnM', 18); // N/mm == kN/m
    const P_kn = p(params, 'pointLoadKn', 22);

    const hw = Math.max(20, d - 2 * tf);
    const I_xx = (bf * Math.pow(d, 3) - (bf - tw) * Math.pow(hw, 3)) / 12;
    const S_xx = I_xx / (d / 2);
    const M_max_Nmm = (w_knm * Math.pow(L_mm, 2)) / 8 + (P_kn * 1000 * L_mm) / 4;
    const sigmaBend = M_max_Nmm / Math.max(1, S_xx);
    const sfBend = sigmaY / Math.max(0.1, sigmaBend);

    const V_max_N = (w_knm * L_mm) / 2 + (P_kn * 1000) / 2;
    const tauWeb = V_max_N / Math.max(1, d * tw);
    const sfShear = tauAllow / Math.max(0.1, tauWeb);

    const defl =
      (5 * w_knm * Math.pow(L_mm, 4)) / (384 * E_MPa * Math.max(1, I_xx)) +
      (P_kn * 1000 * Math.pow(L_mm, 3)) / (48 * E_MPa * Math.max(1, I_xx));
    const l360 = L_mm / 360;

    results.push({
      id: 'calc_beam_bending',
      name: 'W-Section Extreme Fiber Bending Stress',
      category: 'Flexure',
      value: r2(sigmaBend),
      unit: 'MPa',
      limitValue: sigmaY,
      limitUnit: 'MPa',
      safetyFactor: r2(sfBend),
      targetSafetyFactor: targetSf,
      marginPct: r2(((sfBend - targetSf) / targetSf) * 100),
      status: statusFromSf(sfBend, targetSf),
      formula: 'σ_b = (w·L²/8 + P·L/4) / S_x',
      inputsSummary: `Span=${r2(L_m)} m, w=${w_knm} kN/m, P=${P_kn} kN, S_x=${Math.round(S_xx / 1000)} cm³`,
      assumptions: ['Simply supported ends', 'Adequate lateral-torsional bracing along compression flange'],
      takeaway:
        sfBend >= targetSf
          ? `Pass — peak flange bending stress is ${r2(sigmaBend)} MPa (SF ${r2(sfBend)}).`
          : `Overstressed — bending stress ${r2(sigmaBend)} MPa yields SF ${r2(sfBend)} < ${targetSf}.`,
      whatThisMeans:
        'The top flange compresses and the bottom flange stretches most at mid-span. A deeper beam (larger d) raises S_x dramatically and cuts stress.',
      provenance: 'deterministic_calc',
    });

    results.push({
      id: 'calc_beam_shear',
      name: 'Support Web Shear Stress',
      category: 'Shear',
      value: r2(tauWeb),
      unit: 'MPa',
      limitValue: r2(tauAllow),
      limitUnit: 'MPa',
      safetyFactor: r2(sfShear),
      targetSafetyFactor: targetSf,
      marginPct: r2(((sfShear - targetSf) / targetSf) * 100),
      status: statusFromSf(sfShear, targetSf),
      formula: 'τ_web = V_max / (d · t_w)',
      inputsSummary: `V_max=${r2(V_max_N / 1000)} kN, A_web=${r2(d * tw)} mm²`,
      assumptions: ['Uniform web shear distribution across total depth d'],
      takeaway: `Web shear at supports is ${r2(tauWeb)} MPa (SF ${r2(sfShear)}).`,
      whatThisMeans:
        'Near the column supports, vertical shear force tries to slice through the thin central web.',
      provenance: 'deterministic_calc',
    });

    results.push({
      id: 'calc_beam_l360',
      name: 'Serviceability Deflection (L/360)',
      category: 'Serviceability',
      value: r2(defl),
      unit: 'mm',
      limitValue: r2(l360),
      limitUnit: 'mm',
      safetyFactor: r2(l360 / Math.max(0.01, defl)),
      targetSafetyFactor: 1.0,
      marginPct: r2(((l360 - defl) / l360) * 100),
      status: statusFromLimit(defl, l360),
      formula: 'δ = 5wL⁴/(384EI) + PL³/(48EI) ≤ L/360',
      inputsSummary: `L/360 limit = ${r2(l360)} mm, I_x=${Math.round(I_xx / 1e4)} cm⁴`,
      assumptions: ['Uncambered beam', 'Service load combination'],
      takeaway: `Mid-span deflection is ${r2(defl)} mm vs L/360 code limit of ${r2(l360)} mm.`,
      whatThisMeans:
        'Building codes cap floor sag at L/360 so ceilings do not crack and floors feel solid underfoot.',
      provenance: 'deterministic_calc',
    });
  } else if (templateId === 'struct_pratt_truss') {
    const span = p(params, 'spanMm', 9000);
    const depth = p(params, 'trussDepthMm', 1100);
    const chord = p(params, 'chordSizeMm', 100);
    const wall = p(params, 'wallMm', 6);
    const panels = Math.max(4, Math.round(p(params, 'panelCount', 6)));
    const W_kN = p(params, 'roofLoadKn', 120);

    const bayW = span / panels;
    const innerC = Math.max(10, chord - 2 * wall);
    const A_chord = chord * chord - innerC * innerC;
    const I_chord = (Math.pow(chord, 4) - Math.pow(innerC, 4)) / 12;

    // Max mid-span bending moment M = W * L / 8 -> Chord force = M / depth
    const M_Nmm = (W_kN * 1000 * span) / 8;
    const F_chord_N = M_Nmm / Math.max(100, depth);
    const sigmaChord = F_chord_N / Math.max(1, A_chord);
    const sfYield = sigmaY / Math.max(0.1, sigmaChord);

    // Euler buckling of top chord segment of length bayW (K=1.0)
    const P_cr_N = (Math.PI * Math.PI * E_MPa * I_chord) / Math.pow(bayW, 2);
    const sfBuckling = P_cr_N / Math.max(1, F_chord_N);

    // Truss equivalent inertia I_truss ~ 2 * A_chord * (depth/2)^2
    const I_truss = 2 * A_chord * Math.pow(depth / 2, 2);
    const defl = (5 * W_kN * 1000 * Math.pow(span, 3)) / (384 * E_MPa * Math.max(1, I_truss)) * 1.18; // 1.18 shear deformation factor
    const limitDefl = span / 300;

    results.push({
      id: 'calc_truss_chord_axial',
      name: 'Peak Chord Axial Stress',
      category: 'Strength',
      value: r2(sigmaChord),
      unit: 'MPa',
      limitValue: sigmaY,
      limitUnit: 'MPa',
      safetyFactor: r2(sfYield),
      targetSafetyFactor: targetSf,
      marginPct: r2(((sfYield - targetSf) / targetSf) * 100),
      status: statusFromSf(sfYield, targetSf),
      formula: 'σ_chord = (W · L / 8d) / A_HSS',
      inputsSummary: `W=${W_kN} kN, F_chord=${r2(F_chord_N / 1000)} kN, A=${r2(A_chord)} mm²`,
      assumptions: ['Pin-jointed truss nodes', 'Uniform roof load across top chord panel points'],
      takeaway: `Top/bottom chord axial stress is ${r2(sigmaChord)} MPa (SF ${r2(sfYield)}).`,
      whatThisMeans:
        'A deeper truss spreads the chords further apart, cutting internal compression and tension forces proportionally.',
      provenance: 'deterministic_calc',
    });

    results.push({
      id: 'calc_truss_buckling',
      name: 'Top Chord Euler Buckling Check',
      category: 'Stability',
      value: r2(F_chord_N / 1000),
      unit: 'kN',
      limitValue: r2(P_cr_N / 1000),
      limitUnit: 'kN',
      safetyFactor: r2(sfBuckling),
      targetSafetyFactor: targetSf,
      marginPct: r2(((sfBuckling - targetSf) / targetSf) * 100),
      status: statusFromSf(sfBuckling, targetSf),
      formula: 'P_cr = π² · E · I_HSS / L_bay²',
      inputsSummary: `Unbraced bay L=${r2(bayW)} mm, P_cr=${r2(P_cr_N / 1000)} kN`,
      assumptions: ['Pinned panel-node lateral restraint (K=1.0)', 'Out-of-plane purlin bracing present'],
      takeaway:
        sfBuckling >= targetSf
          ? `Buckling safe — top chord compression (${r2(F_chord_N / 1000)} kN) has SF ${r2(sfBuckling)}.`
          : `Buckling risk — compression ${r2(F_chord_N / 1000)} kN vs critical ${r2(P_cr_N / 1000)} kN (SF ${r2(sfBuckling)}).`,
      whatThisMeans:
        'Slender compressed top chords can bow sideways before reaching steel yield strength. Adding more bays shortens each unbraced segment.',
      provenance: 'deterministic_calc',
    });

    results.push({
      id: 'calc_truss_defl',
      name: 'Mid-Span Truss Deflection (L/300)',
      category: 'Serviceability',
      value: r2(defl),
      unit: 'mm',
      limitValue: r2(limitDefl),
      limitUnit: 'mm',
      safetyFactor: r2(limitDefl / Math.max(0.01, defl)),
      targetSafetyFactor: 1.0,
      marginPct: r2(((limitDefl - defl) / limitDefl) * 100),
      status: statusFromLimit(defl, limitDefl),
      formula: 'δ_truss = 1.18 · 5WL³ / (384 · E · I_truss)',
      inputsSummary: `L=${span} mm, limit L/300=${r2(limitDefl)} mm`,
      assumptions: ['Includes 18% web diagonal shear flexibility'],
      takeaway: `Truss deflects ${r2(defl)} mm under ${W_kN} kN roof load.`,
      whatThisMeans:
        'Ensures roof drainage slope is preserved and prevents ponding water on flat roofs.',
      provenance: 'deterministic_calc',
    });
  } else if (templateId === 'struct_portal_frame') {
    const bayW = p(params, 'bayWidthMm', 6500);
    const eaveH = p(params, 'eaveHeightMm', 4200);
    const d = p(params, 'sectionDepthMm', 260);
    const tf = p(params, 'flangeThickMm', 12);
    const G_kN = p(params, 'gravityLoadKn', 75);
    const W_kN = p(params, 'windLoadKn', 26);

    const bf = d * 0.55;
    const tw = Math.max(6, tf * 0.6);
    const hw = Math.max(20, d - 2 * tf);
    const A = 2 * bf * tf + hw * tw;
    const I_xx = (bf * Math.pow(d, 3) - (bf - tw) * Math.pow(hw, 3)) / 12;
    const S_xx = I_xx / (d / 2);

    // Portal frame approximate knee moment from wind + gravity
    const M_wind_Nmm = (W_kN * 1000 * eaveH) / 2;
    const M_grav_Nmm = (G_kN * 1000 * bayW) / 12;
    const M_total_Nmm = M_wind_Nmm + M_grav_Nmm;
    const axial_N = (G_kN * 1000) / 2 + (W_kN * 1000 * eaveH) / bayW;
    const sigmaCombined = axial_N / Math.max(1, A) + M_total_Nmm / Math.max(1, S_xx);
    const sfFrame = sigmaY / Math.max(0.1, sigmaCombined);

    const driftMm = (W_kN * 1000 * Math.pow(eaveH, 3)) / (24 * E_MPa * Math.max(1, I_xx)) * 2.1;
    const driftLimit = eaveH / 150;

    results.push({
      id: 'calc_portal_interaction',
      name: 'Column Knee Axial + Bending Stress',
      category: 'Combined Strength',
      value: r2(sigmaCombined),
      unit: 'MPa',
      limitValue: sigmaY,
      limitUnit: 'MPa',
      safetyFactor: r2(sfFrame),
      targetSafetyFactor: targetSf,
      marginPct: r2(((sfFrame - targetSf) / targetSf) * 100),
      status: statusFromSf(sfFrame, targetSf),
      formula: 'σ_comb = P/A + (M_wind + M_grav)/S_x',
      inputsSummary: `Gravity=${G_kN} kN, Wind=${W_kN} kN, Section d=${d} mm`,
      assumptions: ['Pinned column bases', 'Rigid moment-resisting knee haunches'],
      takeaway: `Column combined stress is ${r2(sigmaCombined)} MPa (SF ${r2(sfFrame)}).`,
      whatThisMeans:
        'At the frame knees, columns carry vertical roof weight while resisting horizontal wind bending.',
      provenance: 'deterministic_calc',
    });

    results.push({
      id: 'calc_portal_drift',
      name: 'Lateral Eave Drift (H/150)',
      category: 'Drift',
      value: r2(driftMm),
      unit: 'mm',
      limitValue: r2(driftLimit),
      limitUnit: 'mm',
      safetyFactor: r2(driftLimit / Math.max(0.01, driftMm)),
      targetSafetyFactor: 1.0,
      marginPct: r2(((driftLimit - driftMm) / driftLimit) * 100),
      status: statusFromLimit(driftMm, driftLimit),
      formula: 'Δ_eave = 2.1 · (V_wind · H³) / (24 · E · I)',
      inputsSummary: `H=${eaveH} mm, limit H/150=${r2(driftLimit)} mm`,
      assumptions: ['Includes rafter flexibility factor 2.1'],
      takeaway: `Wind sway at eave is ${r2(driftMm)} mm vs ${r2(driftLimit)} mm code limit.`,
      whatThisMeans:
        'Controls horizontal sway under wind gusts so cladding panels and overhead doors do not bind.',
      provenance: 'deterministic_calc',
    });
  } else if (templateId === 'prod_snap_housing') {
    const L = p(params, 'lengthMm', 135);
    const W = p(params, 'widthMm', 74);
    const wall = p(params, 'wallMm', 2.2);
    const snapL = p(params, 'snapLengthMm', 10);
    const undercut = p(params, 'undercutMm', 0.8);
    const crushN = p(params, 'squeezeForceN', 140);

    // Snap-fit cantilever strain: eps = 1.5 * h * y / L^2
    const hSnap = wall * 0.75;
    const strain = (1.5 * hSnap * undercut) / Math.pow(Math.max(2, snapL), 2);
    const allowableStrain = (sigmaY / E_MPa) * 0.85; // 85% of yield strain for repeated snaps
    const sfSnap = allowableStrain / Math.max(0.0001, strain);

    const sigmaCrush = (crushN * W * 0.25) / ((L * 0.4 * wall * wall) / 6);
    const sfCrush = sigmaY / Math.max(0.1, sigmaCrush);
    const deflCrush = (crushN * Math.pow(W, 3)) / (48 * E_MPa * ((L * 0.4 * Math.pow(wall, 3)) / 12));

    results.push({
      id: 'calc_snap_strain',
      name: 'Cantilever Snap-Fit Assembly Strain',
      category: 'Polymer Mechanics',
      value: r2(strain * 100),
      unit: '%',
      limitValue: r2(allowableStrain * 100),
      limitUnit: '%',
      safetyFactor: r2(sfSnap),
      targetSafetyFactor: targetSf,
      marginPct: r2(((sfSnap - targetSf) / targetSf) * 100),
      status: statusFromSf(sfSnap, targetSf),
      formula: 'ε = 1.5 · t_snap · y / L_snap²',
      inputsSummary: `L_snap=${snapL} mm, undercut y=${undercut} mm, t=${r2(hSnap)} mm`,
      assumptions: ['Uniform rectangular snap arm', '85% yield strain limit for snap cycling'],
      takeaway:
        sfSnap >= targetSf
          ? `Snap latches flex safely (${r2(strain * 100)}% strain vs ${r2(allowableStrain * 100)}% limit).`
          : `Snap hook will craze/yield (${r2(strain * 100)}% strain) — lengthen snap arm or reduce undercut.`,
      whatThisMeans:
        'Plastic snap hooks bend every time the housing closes. If strain exceeds the polymer elastic limit, the latch turns white (stress crazing) or snaps off.',
      provenance: 'deterministic_calc',
    });

    results.push({
      id: 'calc_shell_crush',
      name: 'Top Shell Palm Crush Stiffness',
      category: 'Strength & Feel',
      value: r2(sigmaCrush),
      unit: 'MPa',
      limitValue: sigmaY,
      limitUnit: 'MPa',
      safetyFactor: r2(sfCrush),
      targetSafetyFactor: targetSf,
      marginPct: r2(((sfCrush - targetSf) / targetSf) * 100),
      status: statusFromSf(sfCrush, targetSf),
      formula: 'σ_shell = (P · W / 4) / (b_eff · t² / 6)',
      inputsSummary: `F=${crushN} N, Wall=${wall} mm, Deflection=${r2(deflCrush)} mm`,
      assumptions: ['Span across housing width W'],
      takeaway: `Palm grip load yields ${r2(sigmaCrush)} MPa shell stress and ${r2(deflCrush)} mm flex.`,
      whatThisMeans:
        'Determines whether the handheld enclosure feels solid in hand without creaking or flexing into the battery.',
      provenance: 'deterministic_calc',
    });
  } else if (templateId === 'prod_gimbal_mount') {
    const span = p(params, 'yokeSpanMm', 130);
    const armH = p(params, 'armHeightMm', 95);
    const wall = p(params, 'wallMm', 4);
    const pinDia = p(params, 'pivotDiaMm', 8);
    const payloadKg = p(params, 'payloadMassKg', 2.4);

    // 3G shock load
    const F_shock = payloadKg * 9.81 * 3.0;
    const F_arm = F_shock / 2;
    const armWidth = 32;
    const I_arm = (armWidth * Math.pow(wall, 3)) / 12;
    const M_arm = F_arm * armH;
    const sigmaArm = (M_arm * (wall / 2)) / Math.max(1, I_arm);
    const sfArm = sigmaY / Math.max(0.1, sigmaArm);
    const deflArm = (F_arm * Math.pow(armH, 3)) / (3 * E_MPa * Math.max(1, I_arm));

    const pinArea = (Math.PI * pinDia * pinDia) / 4;
    const tauPin = F_arm / Math.max(1, pinArea);
    const sfPin = 240 / Math.max(0.1, tauPin);

    results.push({
      id: 'calc_yoke_arm_stress',
      name: 'Yoke Arm 3G Shock Bending Stress',
      category: 'Strength',
      value: r2(sigmaArm),
      unit: 'MPa',
      limitValue: sigmaY,
      limitUnit: 'MPa',
      safetyFactor: r2(sfArm),
      targetSafetyFactor: targetSf,
      marginPct: r2(((sfArm - targetSf) / targetSf) * 100),
      status: statusFromSf(sfArm, targetSf),
      formula: 'σ_arm = (F_3G/2 · H) · (t/2) / I_arm',
      inputsSummary: `Payload=${payloadKg} kg (3G=${r2(F_shock)} N), arm t=${wall} mm`,
      assumptions: ['3G dynamic shock factor', 'Equal load sharing between left and right yoke arms'],
      takeaway: `Yoke arm bending stress under 3G shock is ${r2(sigmaArm)} MPa (SF ${r2(sfArm)}).`,
      whatThisMeans:
        'A 3G shock load simulates hard landings or rapid gimbal slews so the optical payload never permanently bends the yoke.',
      provenance: 'deterministic_calc',
    });

    results.push({
      id: 'calc_yoke_defl',
      name: 'Lateral Arm Deflection (3G)',
      category: 'Stiffness',
      value: r3(deflArm),
      unit: 'mm',
      limitValue: maxDeflTarget,
      limitUnit: 'mm',
      safetyFactor: r2(maxDeflTarget / Math.max(0.001, deflArm)),
      targetSafetyFactor: 1.0,
      marginPct: r2(((maxDeflTarget - deflArm) / maxDeflTarget) * 100),
      status: statusFromLimit(deflArm, maxDeflTarget),
      formula: 'δ = (F_arm · H³) / (3 · E · I_arm)',
      inputsSummary: `Span=${span} mm, H=${armH} mm, E=${material.youngsModulusGPa} GPa`,
      assumptions: ['Cantilever arm from crossbar base'],
      takeaway: `Arm tip deflects ${r3(deflArm)} mm (limit ${maxDeflTarget} mm).`,
      whatThisMeans:
        'Optical stabilizers require stiff arms to avoid low-frequency jitter in camera footage.',
      provenance: 'deterministic_calc',
    });

    results.push({
      id: 'calc_pivot_pin_shear',
      name: 'Tilt Pivot Pin Shear Stress',
      category: 'Fasteners',
      value: r2(tauPin),
      unit: 'MPa',
      limitValue: 240,
      limitUnit: 'MPa',
      safetyFactor: r2(sfPin),
      targetSafetyFactor: targetSf,
      marginPct: r2(((sfPin - targetSf) / targetSf) * 100),
      status: statusFromSf(sfPin, targetSf),
      formula: 'τ_pin = F_arm / (π · d_pin² / 4)',
      inputsSummary: `Stainless steel pin Ø${pinDia} mm`,
      assumptions: ['Single shear plane per side'],
      takeaway: `Pivot pin shear is ${r2(tauPin)} MPa (SF ${r2(sfPin)}).`,
      whatThisMeans:
        'Verifies the tilt axle pins can support the payload weight without shearing.',
      provenance: 'deterministic_calc',
    });
  } else {
    // prod_planetary_assembly (Lewis gear tooth bending + ratio)
    const m = p(params, 'moduleMm', 1.5);
    const zS = Math.round(p(params, 'sunTeeth', 16));
    const zP = Math.round(p(params, 'planetTeeth', 14));
    const zR = zS + 2 * zP;
    const b = p(params, 'faceWidthMm', 14);
    const T_Nm = p(params, 'inputTorqueNm', 6.5);

    const sunPitchRadiusMm = (m * zS) / 2;
    const tangentialLoadTotalN = (T_Nm * 1000) / Math.max(1, sunPitchRadiusMm);
    // 3 planets share torque (with 1.15 mesh sharing factor)
    const Wt_N = (tangentialLoadTotalN / 3) * 1.15;
    // Lewis form factor Y ~ 0.30 for 16-20 teeth
    const Y_lewis = 0.296;
    const sigmaTooth = Wt_N / (b * m * Y_lewis);
    const sfTooth = sigmaY / Math.max(0.1, sigmaTooth);
    const gearRatio = 1 + zR / zS;

    results.push({
      id: 'calc_gear_lewis',
      name: 'Sun/Planet Tooth Bending Stress (Lewis)',
      category: 'Gear Strength',
      value: r2(sigmaTooth),
      unit: 'MPa',
      limitValue: sigmaY,
      limitUnit: 'MPa',
      safetyFactor: r2(sfTooth),
      targetSafetyFactor: targetSf,
      marginPct: r2(((sfTooth - targetSf) / targetSf) * 100),
      status: statusFromSf(sfTooth, targetSf),
      formula: 'σ_tooth = W_t / (b · m · Y_lewis)',
      inputsSummary: `T=${T_Nm} N·m, 3 planets (1.15 load share), m=${m} mm, b=${b} mm, Ratio=${r2(gearRatio)}:1`,
      assumptions: ['20° full-depth involute tooth profile', 'Load sharing factor 1.15 across 3 planets'],
      takeaway:
        sfTooth >= targetSf
          ? `Teeth survive torque — ${r2(sigmaTooth)} MPa tooth stress (SF ${r2(sfTooth)}, ${r2(gearRatio)}:1 ratio).`
          : `Tooth overload — ${r2(sigmaTooth)} MPa gives SF ${r2(sfTooth)} < ${targetSf}. Increase module or face width.`,
      whatThisMeans:
        'Each gear tooth acts like a tiny cantilever beam. Increasing the tooth module (m) or face width (b) strengthens the gearset.',
      provenance: 'deterministic_calc',
    });

    const outTorqueNm = T_Nm * gearRatio * 0.94;
    results.push({
      id: 'calc_gear_ratio',
      name: 'Stage Reduction & Output Torque',
      category: 'Kinematics',
      value: r2(outTorqueNm),
      unit: 'N·m',
      limitValue: r2(T_Nm * gearRatio),
      limitUnit: 'N·m',
      safetyFactor: null,
      targetSafetyFactor: null,
      marginPct: 94,
      status: 'pass',
      formula: 'T_out = T_in · (1 + Z_ring / Z_sun) · η',
      inputsSummary: `Z_sun=${zS}, Z_planet=${zP}, Z_ring=${zR}, η=94%`,
      assumptions: ['Fixed ring gear, sun input, carrier output'],
      takeaway: `Delivers ${r2(gearRatio)}:1 reduction and ${r2(outTorqueNm)} N·m output torque.`,
      whatThisMeans:
        'A fixed-ring planetary stage multiplies motor torque cleanly along a coaxial shaft.',
      provenance: 'deterministic_calc',
    });
  }

  let overallStatus: CheckStatus = 'pass';
  if (results.some((r) => r.status === 'fail')) overallStatus = 'fail';
  else if (results.some((r) => r.status === 'warn')) overallStatus = 'warn';

  return { calculations: results, overallStatus };
}
