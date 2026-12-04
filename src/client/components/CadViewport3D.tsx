import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  ChevronDown,
  ChevronUp,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Scissors,
} from 'lucide-react';
import type {
  AssemblyPartTransform,
  CadAssemblyModel,
  InterferenceReport,
  MaterialSpec,
  SimulationResult,
} from '../../shared/types.ts';
import {
  useStudioStore,
  type CameraPreset,
  type SectionAxis,
  type ViewportVisualMode,
} from '../store/studioStore.ts';
import { ProvenanceBadge } from './ProvenanceBadge.tsx';

function createGearGeometry(outerDia: number, thickness: number, teeth: number, boreDia: number): THREE.ExtrudeGeometry {
  const outerR = outerDia / 2;
  const rootR = Math.max(outerR * 0.82, outerR - outerDia * 0.08);
  const shape = new THREE.Shape();
  const stepAngle = (Math.PI * 2) / teeth;

  for (let i = 0; i < teeth; i++) {
    const a0 = i * stepAngle;
    const a1 = a0 + stepAngle * 0.2;
    const a2 = a0 + stepAngle * 0.35;
    const a3 = a0 + stepAngle * 0.65;
    const a4 = a0 + stepAngle * 0.8;

    const p0x = Math.cos(a0) * rootR;
    const p0y = Math.sin(a0) * rootR;
    if (i === 0) shape.moveTo(p0x, p0y);
    else shape.lineTo(p0x, p0y);

    shape.lineTo(Math.cos(a1) * rootR, Math.sin(a1) * rootR);
    shape.lineTo(Math.cos(a2) * outerR, Math.sin(a2) * outerR);
    shape.lineTo(Math.cos(a3) * outerR, Math.sin(a3) * outerR);
    shape.lineTo(Math.cos(a4) * rootR, Math.sin(a4) * rootR);
  }
  shape.closePath();

  if (boreDia > 0 && boreDia < rootR * 1.6) {
    const hole = new THREE.Path();
    hole.absarc(0, 0, boreDia / 2, 0, Math.PI * 2, true);
    shape.holes.push(hole);
  }

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: Math.min(0.4, thickness * 0.05),
    bevelSize: Math.min(0.3, outerR * 0.02),
    bevelSegments: 2,
  });
  geo.center();
  geo.rotateX(Math.PI / 2);
  return geo;
}

function createGussetGeometry(w: number, h: number, t: number): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, -h / 2);
  shape.lineTo(w / 2, -h / 2);
  shape.lineTo(-w / 2, h / 2);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: t,
    bevelEnabled: true,
    bevelThickness: 0.4,
    bevelSize: 0.4,
    bevelSegments: 1,
  });
  geo.center();
  return geo;
}

function createHollowTubeGeometry(outerDia: number, height: number, boreDia: number): THREE.ExtrudeGeometry {
  const rOut = outerDia / 2;
  const rIn = Math.min(rOut * 0.92, Math.max(1, boreDia / 2));
  const shape = new THREE.Shape();
  shape.absarc(0, 0, rOut, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, rIn, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: true,
    bevelThickness: Math.min(0.5, height * 0.03),
    bevelSize: Math.min(0.4, rOut * 0.02),
    bevelSegments: 2,
    curveSegments: 32,
  });
  geo.center();
  geo.rotateX(Math.PI / 2);
  return geo;
}

function createShellGeometry(w: number, h: number, d: number, wall: number): THREE.ExtrudeGeometry {
  const hw = w / 2;
  const hd = d / 2;
  const wt = Math.min(hw * 0.4, hd * 0.4, Math.max(1, wall));
  const outer = new THREE.Shape();
  outer.moveTo(-hw, -hd);
  outer.lineTo(hw, -hd);
  outer.lineTo(hw, hd);
  outer.lineTo(-hw, hd);
  outer.closePath();

  const inner = new THREE.Path();
  inner.moveTo(-hw + wt, -hd + wt);
  inner.lineTo(-hw + wt, hd - wt);
  inner.lineTo(hw - wt, hd - wt);
  inner.lineTo(hw - wt, -hd + wt);
  inner.closePath();
  outer.holes.push(inner);

  const geo = new THREE.ExtrudeGeometry(outer, {
    depth: h,
    bevelEnabled: true,
    bevelThickness: 0.35,
    bevelSize: 0.35,
    bevelSegments: 1,
  });
  geo.center();
  geo.rotateX(Math.PI / 2);
  return geo;
}

function buildGeometryForPart(part: AssemblyPartTransform, scaleFactor: number): THREE.BufferGeometry {
  const [dx, dy, dz] = part.dimensionsMm.map((v) => Math.max(0.02, v * scaleFactor));
  const bore = (part.boreDiameterMm || 0) * scaleFactor;
  const wall = (part.wallThicknessMm || 3) * scaleFactor;

  if (part.shape === 'cylinder') {
    return new THREE.CylinderGeometry(dx / 2, dx / 2, dy, 32);
  }
  if (part.shape === 'tube') {
    return createHollowTubeGeometry(dx, dy, bore || dx * 0.65);
  }
  if (part.shape === 'gear') {
    return createGearGeometry(dx, dy, part.teethCount || 20, bore);
  }
  if (part.shape === 'gusset') {
    return createGussetGeometry(dx, dy, dz);
  }
  if (part.shape === 'housing_shell') {
    return createShellGeometry(dx, dy, dz, wall);
  }
  return new THREE.BoxGeometry(dx, dy, dz);
}

export function CadViewport3D({
  cad,
  material,
  interference,
  simulation,
}: {
  cad: CadAssemblyModel;
  material: MaterialSpec;
  interference: InterferenceReport;
  simulation: SimulationResult;
}) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);

  const explodeFactor = useStudioStore((s) => s.explodeFactor);
  const sectionAxis = useStudioStore((s) => s.sectionAxis);
  const sectionOffset = useStudioStore((s) => s.sectionOffset);
  const visualMode = useStudioStore((s) => s.visualMode);
  const timelineStep = useStudioStore((s) => s.timelineStep);
  const timelinePlaying = useStudioStore((s) => s.timelinePlaying);
  const cameraPreset = useStudioStore((s) => s.cameraPreset);
  const cameraTrigger = useStudioStore((s) => s.cameraTrigger);
  const selectedPartId = useStudioStore((s) => s.selectedPartId);
  const dockCollapsed = useStudioStore((s) => s.dockCollapsed);
  const darkMode = useStudioStore((s) => s.darkMode);

  const setExplodeFactor = useStudioStore((s) => s.setExplodeFactor);
  const setSectionAxis = useStudioStore((s) => s.setSectionAxis);
  const setSectionOffset = useStudioStore((s) => s.setSectionOffset);
  const setVisualMode = useStudioStore((s) => s.setVisualMode);
  const setTimelineStep = useStudioStore((s) => s.setTimelineStep);
  const setTimelinePlaying = useStudioStore((s) => s.setTimelinePlaying);
  const triggerCameraPreset = useStudioStore((s) => s.triggerCameraPreset);
  const setSelectedPartId = useStudioStore((s) => s.setSelectedPartId);
  const setDockCollapsed = useStudioStore((s) => s.setDockCollapsed);

  const maxStep = Math.max(1, cad.featureTree.length);

  // Timeline auto-playback timer
  useEffect(() => {
    if (!timelinePlaying) return;
    const id = window.setInterval(() => {
      const cur = useStudioStore.getState().timelineStep;
      const next = cur >= maxStep ? 1 : cur + 1;
      setTimelineStep(next);
    }, 1100);
    return () => window.clearInterval(id);
  }, [timelinePlaying, maxStep, setTimelineStep]);

  // Keep refs to Three.js objects so React prop updates never recreate the WebGL context
  const sceneCtxRef = useRef<{
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    renderer: THREE.WebGLRenderer;
    controls: OrbitControls;
    assemblyGroup: THREE.Group;
    clipPlane: THREE.Plane;
    gridHelper: THREE.GridHelper;
    requestRender: () => void;
    partEntries: Array<{
      part: AssemblyPartTransform;
      mesh: THREE.Mesh;
      edges: THREE.LineSegments;
      basePos: THREE.Vector3;
      explodeVec: THREE.Vector3;
    }>;
    currentExplode: number;
    targetExplode: number;
    targetCamPos: THREE.Vector3 | null;
    targetControlsCenter: THREE.Vector3 | null;
    scaleFactor: number;
    centerOffset: THREE.Vector3;
    modelRadius: number;
  } | null>(null);

  // Initialize WebGL once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError('WebGL rendering context unavailable in this browser.');
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.localClippingEnabled = true;

    const width = Math.max(300, container.clientWidth);
    const height = Math.max(260, container.clientHeight);
    renderer.setSize(width, height);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError('WebGL context lost — waiting to restore.');
    };
    const onContextRestored = () => {
      setWebglError(null);
      requestRender();
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    const bgHex = useStudioStore.getState().darkMode ? 0x0b1120 : 0xf1f5f9;
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.FogExp2(bgHex, 0.015);

    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(42, width / height, 0.05, 500);
    camera.position.set(11, 8, 12);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.minDistance = 2;
    controls.maxDistance = 80;
    controls.target.set(0, 1.5, 0);

    // 3-point warm/cool studio lighting
    const hemi = new THREE.HemisphereLight(0xdbeafe, 0x94a3b8, 0.75);
    scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xfffbeb, 1.85);
    keyLight.position.set(12, 18, 10);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    keyLight.shadow.camera.left = -12;
    keyLight.shadow.camera.right = 12;
    keyLight.shadow.camera.top = 12;
    keyLight.shadow.camera.bottom = -12;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0xbae6fd, 0.85);
    rimLight.position.set(-10, 8, -12);
    scene.add(rimLight);

    const gridHelper = new THREE.GridHelper(32, 32, 0x64748b, 0xcbd5e1);
    gridHelper.position.y = -0.01;
    scene.add(gridHelper);

    const assemblyGroup = new THREE.Group();
    scene.add(assemblyGroup);

    const clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1000);

    let frameId = 0;
    let renderBusy = false;
    let renderDirty = false;
    const clock = new THREE.Clock();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync?.(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!sync) {
        frameId = window.setTimeout(cb, 80);
        return;
      }
      gl.flush();
      const poll = () => {
        const state = gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    }

    function requestRender() {
      if (renderBusy) {
        renderDirty = true;
        return;
      }
      renderBusy = true;
      frameId = window.requestAnimationFrame(() => {
        renderDirty = false;
        const delta = Math.min(0.05, clock.getDelta());
        const ctx = sceneCtxRef.current;
        let stillAnimating = false;

        if (ctx) {
          if (Math.abs(ctx.currentExplode - ctx.targetExplode) > 0.002) {
            ctx.currentExplode = THREE.MathUtils.damp(ctx.currentExplode, ctx.targetExplode, 10, delta);
            stillAnimating = true;
            for (const entry of ctx.partEntries) {
              entry.mesh.position.copy(entry.basePos).addScaledVector(entry.explodeVec, ctx.currentExplode);
            }
          } else if (ctx.currentExplode !== ctx.targetExplode) {
            ctx.currentExplode = ctx.targetExplode;
            for (const entry of ctx.partEntries) {
              entry.mesh.position.copy(entry.basePos).addScaledVector(entry.explodeVec, ctx.currentExplode);
            }
          }

          if (ctx.targetCamPos && ctx.targetControlsCenter) {
            camera.position.lerp(ctx.targetCamPos, 1 - Math.exp(-8 * delta));
            controls.target.lerp(ctx.targetControlsCenter, 1 - Math.exp(-8 * delta));
            if (camera.position.distanceTo(ctx.targetCamPos) < 0.03) {
              camera.position.copy(ctx.targetCamPos);
              controls.target.copy(ctx.targetControlsCenter);
              ctx.targetCamPos = null;
              ctx.targetControlsCenter = null;
            } else {
              stillAnimating = true;
            }
          }
        }

        controls.update();
        renderer.render(scene, camera);

        const done = () => {
          renderBusy = false;
          if (renderDirty || stillAnimating) {
            requestRender();
          }
        };
        if (isSoftwareGl) afterDraw(done);
        else done();
      });
    }

    const onControlStart = () => {
      if (sceneCtxRef.current) {
        sceneCtxRef.current.targetCamPos = null;
        sceneCtxRef.current.targetControlsCenter = null;
      }
    };
    controls.addEventListener('start', onControlStart);
    controls.addEventListener('change', requestRender);

    // Click raycasting for part inspection
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;
    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const meshes = sceneCtxRef.current?.partEntries.map((x) => x.mesh) || [];
      const hits = raycaster.intersectObjects(meshes, false);
      if (hits.length > 0) {
        const hitPartId = String(hits[0].object.userData.partId || '');
        useStudioStore.getState().setSelectedPartId(hitPartId || null);
      } else {
        useStudioStore.getState().setSelectedPartId(null);
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    const ro = new ResizeObserver(() => {
      const w = Math.max(300, container.clientWidth);
      const h = Math.max(260, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      requestRender();
    });
    ro.observe(container);

    sceneCtxRef.current = {
      scene,
      camera,
      renderer,
      controls,
      assemblyGroup,
      clipPlane,
      gridHelper,
      requestRender,
      partEntries: [],
      currentExplode: 0,
      targetExplode: 0,
      targetCamPos: null,
      targetControlsCenter: null,
      scaleFactor: 0.05,
      centerOffset: new THREE.Vector3(),
      modelRadius: 5,
    };

    requestRender();

    return () => {
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      ro.disconnect();
      controls.removeEventListener('start', onControlStart);
      controls.removeEventListener('change', requestRender);
      controls.dispose();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
      sceneCtxRef.current = null;
    };
  }, []);

  // Sync theme background/grid colors
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;
    const bgHex = darkMode ? 0x0b1120 : 0xf1f5f9;
    ctx.scene.background = new THREE.Color(bgHex);
    ctx.scene.fog = new THREE.FogExp2(bgHex, 0.014);
    ctx.scene.remove(ctx.gridHelper);
    ctx.gridHelper.dispose();
    const newGrid = new THREE.GridHelper(
      32,
      32,
      darkMode ? 0x334155 : 0x64748b,
      darkMode ? 0x1e293b : 0xcbd5e1
    );
    newGrid.position.y = -0.01;
    ctx.scene.add(newGrid);
    ctx.gridHelper = newGrid;
    ctx.requestRender();
  }, [darkMode]);

  // Rebuild parametric geometry whenever CAD assembly, material, interference, or visual mode changes
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;

    // Dispose prior meshes
    for (const entry of ctx.partEntries) {
      entry.mesh.geometry.dispose();
      (entry.mesh.material as THREE.Material).dispose();
      entry.edges.geometry.dispose();
      (entry.edges.material as THREE.Material).dispose();
      ctx.assemblyGroup.remove(entry.mesh);
    }
    ctx.partEntries = [];

    const maxDim = Math.max(...cad.massProperties.boundingBoxMm.size, 50);
    const scaleFactor = 8.5 / maxDim; // Normalize assembly to ~8.5 scene units across
    ctx.scaleFactor = scaleFactor;

    const minMm = cad.massProperties.boundingBoxMm.min;
    const maxMm = cad.massProperties.boundingBoxMm.max;
    const cx = ((minMm[0] + maxMm[0]) / 2) * scaleFactor;
    const cy = minMm[1] * scaleFactor; // ground at Y = 0
    const cz = ((minMm[2] + maxMm[2]) / 2) * scaleFactor;
    ctx.centerOffset.set(cx, cy, cz);

    const highlightedIds = new Set(interference.highlightedPartIds);
    const stressRatio = Math.min(1, simulation.peakVonMisesMPa / Math.max(1, material.yieldStrengthMPa));

    for (const part of cad.parts) {
      const geo = buildGeometryForPart(part, scaleFactor);
      const isHighlighted = highlightedIds.has(part.id);
      const isSelected = selectedPartId === part.id;

      let baseColor = new THREE.Color(part.colorOverride || material.colorHex);
      if (visualMode === 'stress_heatmap') {
        const heat = new THREE.Color().setHSL((1 - stressRatio) * 0.62, 0.85, 0.48);
        baseColor = part.role === 'primary' ? heat : new THREE.Color(0x64748b);
      }
      if (isHighlighted) {
        baseColor = new THREE.Color(interference.clashCount > 0 ? 0xef4444 : 0xf59e0b);
      }

      const mat = new THREE.MeshPhysicalMaterial({
        color: baseColor,
        metalness: visualMode === 'stress_heatmap' ? 0.15 : part.colorOverride ? 0.45 : material.metalness,
        roughness: visualMode === 'stress_heatmap' ? 0.45 : material.roughness,
        clearcoat: material.category === 'polymer' ? 0.35 : 0.1,
        wireframe: visualMode === 'wireframe',
        transparent: visualMode === 'xray' || isHighlighted,
        opacity: visualMode === 'xray' ? 0.38 : isHighlighted ? 0.82 : 1.0,
        emissive: isSelected ? new THREE.Color(0x1d4ed8) : isHighlighted ? new THREE.Color(0x7f1d1d) : new THREE.Color(0x000000),
        emissiveIntensity: isSelected ? 0.32 : isHighlighted ? 0.25 : 0,
        clippingPlanes: sectionAxis === 'off' ? [] : [ctx.clipPlane],
        side: sectionAxis !== 'off' ? THREE.DoubleSide : THREE.FrontSide,
      });

      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.partId = part.id;

      const basePos = new THREE.Vector3(
        part.positionMm[0] * scaleFactor - cx,
        part.positionMm[1] * scaleFactor - cy,
        part.positionMm[2] * scaleFactor - cz
      );
      const explodeVec = new THREE.Vector3(
        part.explodeVectorMm[0] * scaleFactor,
        part.explodeVectorMm[1] * scaleFactor,
        part.explodeVectorMm[2] * scaleFactor
      );

      mesh.position.copy(basePos).addScaledVector(explodeVec, ctx.currentExplode);
      mesh.rotation.set(
        THREE.MathUtils.degToRad(part.rotationDeg[0]),
        THREE.MathUtils.degToRad(part.rotationDeg[1]),
        THREE.MathUtils.degToRad(part.rotationDeg[2])
      );

      const edgesGeo = new THREE.EdgesGeometry(geo, 18);
      const edgesMat = new THREE.LineBasicMaterial({
        color: isHighlighted ? 0x991b1b : isSelected ? 0x2563eb : darkMode ? 0x94a3b8 : 0x1e293b,
        transparent: true,
        opacity: visualMode === 'shaded_edges' || isHighlighted || isSelected ? 0.5 : 0.15,
        clippingPlanes: sectionAxis === 'off' ? [] : [ctx.clipPlane],
      });
      const edges = new THREE.LineSegments(edgesGeo, edgesMat);
      mesh.add(edges);

      if (timelineStep > 0 && part.featureStep > timelineStep) {
        mesh.visible = false;
      }

      ctx.assemblyGroup.add(mesh);
      ctx.partEntries.push({ part, mesh, edges, basePos, explodeVec });
    }

    const box = new THREE.Box3().setFromObject(ctx.assemblyGroup);
    const sphere = new THREE.Sphere();
    box.getBoundingSphere(sphere);
    ctx.modelRadius = Math.max(3, sphere.radius);
    ctx.requestRender();
  }, [cad, material, interference, simulation.peakVonMisesMPa, visualMode, selectedPartId, timelineStep, sectionAxis, darkMode]);

  // Sync explode target smoothly
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;
    ctx.targetExplode = explodeFactor;
    ctx.requestRender();
  }, [explodeFactor]);

  // Sync section cut plane
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx) return;
    const span = ctx.modelRadius * 1.1;
    if (sectionAxis === 'x') {
      ctx.clipPlane.set(new THREE.Vector3(-1, 0, 0), sectionOffset * span);
    } else if (sectionAxis === 'y') {
      ctx.clipPlane.set(new THREE.Vector3(0, -1, 0), (sectionOffset + 0.5) * span);
    } else if (sectionAxis === 'z') {
      ctx.clipPlane.set(new THREE.Vector3(0, 0, -1), sectionOffset * span);
    } else {
      ctx.clipPlane.set(new THREE.Vector3(0, -1, 0), 1000);
    }
    ctx.requestRender();
  }, [sectionAxis, sectionOffset]);

  // Camera presets with smooth interpolation
  useEffect(() => {
    const ctx = sceneCtxRef.current;
    if (!ctx || cameraTrigger === 0) return;
    const r = Math.max(6, ctx.modelRadius * 2.1);
    const center = new THREE.Vector3(0, ctx.modelRadius * 0.35, 0);
    ctx.targetControlsCenter = center;
    if (cameraPreset === 'iso') ctx.targetCamPos = new THREE.Vector3(r * 0.78, r * 0.58, r * 0.78);
    else if (cameraPreset === 'front') ctx.targetCamPos = new THREE.Vector3(0, r * 0.3, r * 1.15);
    else if (cameraPreset === 'top') ctx.targetCamPos = new THREE.Vector3(0.01, r * 1.25, 0.01);
    else if (cameraPreset === 'right') ctx.targetCamPos = new THREE.Vector3(r * 1.15, r * 0.3, 0);
    ctx.requestRender();
  }, [cameraPreset, cameraTrigger]);

  const selectedPart = cad.parts.find((p) => p.id === selectedPartId) || null;
  const activeFeature = timelineStep > 0 ? cad.featureTree.find((f) => f.step === timelineStep) : null;

  return (
    <div className="relative w-full h-[500px] lg:h-[560px] rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 overflow-hidden select-none">
      {/* Isolated WebGL canvas mount */}
      <div ref={mountRef} className="w-full h-full" />

      {webglError && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-100 dark:bg-slate-900 p-6 text-center z-20">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{webglError}</p>
          <p className="text-xs text-slate-500 mt-1">
            Parametric 2D Sketch and Deterministic Calculations remain fully active.
          </p>
        </div>
      )}

      {/* Minimal Top-Left Viewport Info Strip (solid surface, zero backdrop-filter) */}
      <div className="absolute top-3 left-3 z-10 flex flex-wrap items-center gap-2 pointer-events-auto">
        <div className="rounded-md border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 px-2.5 py-1.5 shadow-sm">
          <div className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200">
            <span className="font-semibold">{cad.parts.length} parts</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{cad.massProperties.massKg} kg</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {cad.massProperties.boundingBoxMm.size.join('×')} mm
            </span>
          </div>
        </div>
        <ProvenanceBadge kind="cad_interference" />
        {selectedPart && (
          <div className="rounded-md border border-blue-300 dark:border-blue-700 bg-blue-50 dark:bg-blue-950 px-2.5 py-1.5 text-xs text-blue-900 dark:text-blue-100 flex items-center gap-2">
            <span className="font-semibold">{selectedPart.name}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{selectedPart.dimensionsMm.join('×')} mm</span>
            <button
              type="button"
              onClick={() => setSelectedPartId(null)}
              className="text-blue-700 dark:text-blue-300 hover:underline ml-1"
            >
              Clear
            </button>
          </div>
        )}
      </div>

      {/* Stress heatmap legend when active */}
      {visualMode === 'stress_heatmap' && (
        <div className="absolute top-3 right-3 z-10 rounded-md border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 px-3 py-2 text-[11px] text-slate-700 dark:text-slate-200">
          <div className="font-semibold mb-1">Peak Stress Ratio</div>
          <div className="w-28 h-2 rounded bg-gradient-to-r from-blue-500 via-emerald-500 via-amber-500 to-red-600" />
          <div className="flex justify-between font-mono tabular-nums mt-1 text-[10px] text-slate-500">
            <span>0 MPa</span>
            <span>{simulation.peakVonMisesMPa} MPa</span>
          </div>
        </div>
      )}

      {/* Collapsible Bottom Control Dock (Zero Center Occlusion) */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 w-[min(920px,95%)] flex flex-col items-center pointer-events-none">
        <button
          type="button"
          onClick={() => setDockCollapsed(!dockCollapsed)}
          className="pointer-events-auto mb-1 inline-flex items-center gap-1.5 rounded-t-md border border-b-0 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          {dockCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          <span>{dockCollapsed ? 'Show CAD Controls' : 'Hide CAD Controls'}</span>
        </button>

        {!dockCollapsed && (
          <div className="pointer-events-auto w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 shadow-md space-y-2">
            {/* Row 1: Camera Presets, Visual Mode, Exploded Slider */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              {/* Camera presets */}
              <div className="flex items-center gap-1">
                {(['iso', 'front', 'top', 'right'] as CameraPreset[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => triggerCameraPreset(p)}
                    className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors whitespace-nowrap shrink-0 ${
                      cameraPreset === p
                        ? 'border-blue-600 bg-blue-50 text-blue-700 dark:border-blue-500 dark:bg-blue-950 dark:text-blue-200'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {p.toUpperCase()}
                  </button>
                ))}
              </div>

              {/* Visual modes */}
              <div className="flex items-center gap-1">
                <Layers className="w-3.5 h-3.5 text-slate-400 mr-1" />
                {(
                  [
                    ['shaded_edges', 'Shaded'],
                    ['wireframe', 'Wire'],
                    ['xray', 'X-Ray'],
                    ['stress_heatmap', 'Stress'],
                  ] as Array<[ViewportVisualMode, string]>
                ).map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setVisualMode(m)}
                    className={`px-2 py-1 text-[11px] font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                      visualMode === m
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {/* Exploded View slider */}
              <label className="flex items-center gap-2 text-[11px] font-medium text-slate-700 dark:text-slate-200">
                <span className="whitespace-nowrap">Explode</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={explodeFactor}
                  onChange={(e) => setExplodeFactor(Number(e.target.value))}
                  className="w-20 accent-blue-600"
                />
                <span className="font-mono tabular-nums w-8 text-right">{Math.round(explodeFactor * 100)}%</span>
              </label>
            </div>

            {/* Row 2: Section Cut & Design-History Timeline Playback */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1.5 border-t border-slate-100 dark:border-slate-800">
              {/* Section Plane */}
              <div className="flex items-center gap-2">
                <Scissors className="w-3.5 h-3.5 text-slate-400" />
                <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">Section</span>
                {(['off', 'x', 'y', 'z'] as SectionAxis[]).map((ax) => (
                  <button
                    key={ax}
                    type="button"
                    onClick={() => setSectionAxis(ax)}
                    className={`px-1.5 py-0.5 text-[11px] font-mono rounded border ${
                      sectionAxis === ax
                        ? 'border-blue-600 bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-200'
                        : 'border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {ax.toUpperCase()}
                  </button>
                ))}
                {sectionAxis !== 'off' && (
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.05}
                    value={sectionOffset}
                    onChange={(e) => setSectionOffset(Number(e.target.value))}
                    className="w-20 accent-blue-600"
                  />
                )}
              </div>

              {/* Design History Timeline Playback */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (timelinePlaying) {
                      setTimelinePlaying(false);
                    } else {
                      if (timelineStep === 0 || timelineStep >= maxStep) setTimelineStep(1);
                      setTimelinePlaying(true);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {timelinePlaying ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                  <span>History</span>
                </button>
                <input
                  type="range"
                  min={0}
                  max={maxStep}
                  step={1}
                  value={timelineStep}
                  onChange={(e) => {
                    setTimelinePlaying(false);
                    setTimelineStep(Number(e.target.value));
                  }}
                  className="w-24 accent-blue-600"
                />
                <span className="font-mono tabular-nums text-[11px] text-slate-600 dark:text-slate-300">
                  {timelineStep === 0 ? 'All' : `Step ${timelineStep}/${maxStep}`}
                </span>
                {timelineStep > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setTimelinePlaying(false);
                      setTimelineStep(0);
                    }}
                    title="Show all features"
                    className="text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {activeFeature && (
              <div className="text-[11px] text-blue-700 dark:text-blue-300 font-medium truncate">
                Playback Step {activeFeature.step}: {activeFeature.name} ({activeFeature.summary})
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
