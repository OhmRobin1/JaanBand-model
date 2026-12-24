import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import {
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  HardHat,
  Layers,
  RotateCcw,
  RotateCw,
  Shield,
  Touchpad,
  View,
  Watch,
} from 'lucide-react';
import {
  CameraPreset,
  ConditionLevel,
  FinishOption,
  KeepAliveStatus,
  MOUNT_OPTIONS,
  MountMode,
  WorkerRecord,
} from '../types/band';

interface BandViewport3DProps {
  finish: FinishOption;
  worker: WorkerRecord | null;
  mountMode: MountMode;
  onChangeMountMode: (mode: MountMode) => void;
  condition: ConditionLevel;
  keepAliveStatus: KeepAliveStatus;
  bpm: number | null;
  skinTempC: number | null;
  isConnectedStream: boolean;
  isDiagnosing: boolean;
  exploded: boolean;
  onToggleExploded: () => void;
}

const CAMERA_PRESETS: Record<
  CameraPreset,
  {
    label: string;
    sensorDevice: string;
    sensorSpec: string;
    accentClass: string;
    accentHex: string;
    pos: [number, number, number];
    target: [number, number, number];
  }
> = {
  hero: {
    label: 'Studio',
    sensorDevice: '',
    sensorSpec: '',
    accentClass: 'text-emeraldGlow',
    accentHex: '#00e599',
    pos: [0.65, 2.35, 4.45],
    target: [0, 0.14, 0],
  },
  sensor: {
    label: 'PPG Array',
    sensorDevice: 'MAX30102 Optical PPG + TMP117 Thermistor',
    sensorSpec: '530nm/940nm HR · SpO2 · RMSSD HRV · ±0.02°C Skin',
    accentClass: 'text-emeraldGlow',
    accentHex: '#00e599',
    pos: [0.55, -0.45, 2.35],
    target: [0, 0.96, 0],
  },
  breath: {
    label: 'Breath Vent',
    sensorDevice: 'Pulsed MEMS (SGP40 / BME688) + IP67 ePTFE',
    sensorSpec: '10s Wake Ethanol Screen · 0 mA Sleep During Shift',
    accentClass: 'text-sky-300',
    accentHex: '#38bdf8',
    pos: [2.35, 1.55, 1.95],
    target: [0.36, 1.05, 0],
  },
  clasp: {
    label: 'Mount Clip',
    sensorDevice: 'Optical Lead-Off + ADXL345 3-Axis IMU',
    sensorSpec: '15s Mechanical Disconnect + 6–12 Hz Tremor Sensor',
    accentClass: 'text-titaniumGold',
    accentHex: '#e3a72f',
    pos: [1.65, -1.35, 3.05],
    target: [0, -0.75, 0],
  },
  profile: {
    label: 'Profile',
    sensorDevice: 'Screenless IK07 Core + 85dB Piezo + 360° Halo',
    sensorSpec: 'No Fragile Glass · Resin Potted · 16+ hr Runtime',
    accentClass: 'text-slate-200',
    accentHex: '#e2e8f0',
    pos: [3.45, 0.85, 1.45],
    target: [0, 0.14, 0],
  },
};

function getPresetSensorInfo(preset: CameraPreset, mountMode: MountMode) {
  if (preset === 'clasp') {
    if (mountMode === 'helmet') {
      return {
        device: 'Temporal Contact Probe + ADXL345 IMU',
        spec: 'Hardhat Suspension Clip · Optical Lead-Off Failsafe',
      };
    }
    if (mountMode === 'bicep') {
      return {
        device: 'Bicep Snap Cradle + Optical Lead-Off IMU',
        spec: 'Zero Hammer Shock · High Brachial Capillary SNR',
      };
    }
    return {
      device: '₹20 Strap Latch + Optical Lead-Off + IMU',
      spec: '15s Disconnect Failsafe · 6–12 Hz Micro-Tremor Axis',
    };
  }
  const p = CAMERA_PRESETS[preset];
  return { device: p.sensorDevice, spec: p.sensorSpec };
}

function createRoundedRectShape(hw: number, hh: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-hw + r, -hh);
  s.lineTo(hw - r, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + r);
  s.lineTo(hw, hh - r);
  s.quadraticCurveTo(hw, hh, hw - r, hh);
  s.lineTo(-hw + r, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - r);
  s.lineTo(-hw, -hh + r);
  s.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  return s;
}

function createRoundedRectHole(hw: number, hh: number, r: number): THREE.Path {
  const p = new THREE.Path();
  // Clockwise inner winding for proper ExtrudeGeometry hole cutout
  p.moveTo(-hw + r, -hh);
  p.quadraticCurveTo(-hw, -hh, -hw, -hh + r);
  p.lineTo(-hw, hh - r);
  p.quadraticCurveTo(-hw, hh, -hw + r, hh);
  p.lineTo(hw - r, hh);
  p.quadraticCurveTo(hw, hh, hw, hh - r);
  p.lineTo(hw, -hh + r);
  p.quadraticCurveTo(hw, -hh, hw - r, -hh);
  p.lineTo(-hw + r, -hh);
  return p;
}

function createRoundedRingGeo(
  outerHW: number,
  outerHH: number,
  outerR: number,
  innerHW: number,
  innerHH: number,
  innerR: number,
  depth: number,
  bevelSize = 0.008,
): THREE.ExtrudeGeometry {
  const shape = createRoundedRectShape(outerHW, outerHH, outerR);
  shape.holes.push(createRoundedRectHole(innerHW, innerHH, innerR));
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: bevelSize > 0,
    bevelSegments: 3,
    steps: 1,
    bevelSize,
    bevelThickness: bevelSize,
  });
  geo.center();
  return geo;
}

function createSOSFaceTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#141a24';
    ctx.fillRect(0, 0, 512, 256);

    // Subtle tactile elastomer micro-grain & grip ribs
    for (let x = 22; x < 490; x += 14) {
      ctx.fillStyle = 'rgba(255,255,255,0.032)';
      ctx.fillRect(x, 18, 2, 220);
    }
    for (let i = 0; i < 4500; i++) {
      const a = Math.random() * 0.04;
      ctx.fillStyle = `rgba(255,255,255,${a})`;
      ctx.fillRect(Math.random() * 512, Math.random() * 256, 2, 2);
    }

    // Center shield + pulse icon
    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 10;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(156, 56);
    ctx.lineTo(208, 76);
    ctx.quadraticCurveTo(204, 152, 156, 194);
    ctx.quadraticCurveTo(108, 152, 104, 76);
    ctx.closePath();
    ctx.stroke();

    // Heartbeat EKG inside shield
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(118, 126);
    ctx.lineTo(136, 126);
    ctx.lineTo(148, 96);
    ctx.lineTo(160, 154);
    ctx.lineTo(172, 112);
    ctx.lineTo(182, 126);
    ctx.lineTo(194, 126);
    ctx.stroke();

    // Crisp laser-etched typography
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 46px "Plus Jakarta Sans", Arial, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('SOS / ACK', 232, 124);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 18px "JetBrains Mono", monospace';
    ctx.fillText('HOLD 3s EMERGENCY', 234, 158);

    ctx.fillStyle = '#f97316';
    ctx.font = 'bold 14px "JetBrains Mono", monospace';
    ctx.fillText('IP68 • NO GLASS', 234, 184);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createInternalPCBTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#064e3b';
    ctx.fillRect(0, 0, 512, 256);

    // Copper traces
    ctx.strokeStyle = '#10b981';
    ctx.lineWidth = 4;
    for (let y = 32; y < 232; y += 22) {
      ctx.beginPath();
      ctx.moveTo(24, y);
      ctx.lineTo(488, y);
      ctx.stroke();
    }
    // Gold bus border & vias
    ctx.strokeStyle = '#e3a72f';
    ctx.lineWidth = 6;
    ctx.strokeRect(12, 12, 488, 232);
    ctx.fillStyle = '#facc15';
    for (let x = 44; x < 480; x += 48) {
      ctx.beginPath();
      ctx.arc(x, 26, 5, 0, Math.PI * 2);
      ctx.arc(x, 230, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    // Silkscreen
    ctx.fillStyle = '#ecfdf5';
    ctx.font = 'bold 19px "JetBrains Mono", monospace';
    ctx.fillText('JAANCORE MK-IV • REV 3.0', 26, 206);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const _targetCamPos = new THREE.Vector3();
const _targetCtrl = new THREE.Vector3();
const _partPos = new THREE.Vector3();
const _partQuat = new THREE.Quaternion();
const _normalVec = new THREE.Vector3();
const _upVec = new THREE.Vector3();
const _sideVec = new THREE.Vector3();
const _projVec = new THREE.Vector3();

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export function BandViewport3D({
  finish,
  worker,
  mountMode,
  onChangeMountMode,
  condition,
  keepAliveStatus,
  bpm,
  skinTempC,
  isConnectedStream,
  isDiagnosing,
  exploded,
  onToggleExploded,
}: BandViewport3DProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const pinCardRef = useRef<HTMLDivElement | null>(null);
  const pinDotRef = useRef<SVGCircleElement | null>(null);
  const pinRingRef = useRef<SVGCircleElement | null>(null);
  const pinLineRef = useRef<SVGLineElement | null>(null);
  const [autoOrbit, setAutoOrbit] = useState(true);
  const [activePreset, setActivePreset] = useState<CameraPreset>('hero');
  const [hudCollapsed, setHudCollapsed] = useState(false);
  const [xRayHelmet, setXRayHelmet] = useState(true);
  const [webglError, setWebglError] = useState(false);

  const stateRef = useRef({
    finish,
    worker,
    mountMode,
    condition,
    keepAliveStatus,
    bpm,
    skinTempC,
    isConnectedStream,
    isDiagnosing,
    exploded,
    autoOrbit,
    xRayHelmet,
    presetTransitionActive: false,
    preset: 'hero' as CameraPreset,
  });

  stateRef.current.finish = finish;
  stateRef.current.worker = worker;
  stateRef.current.mountMode = mountMode;
  stateRef.current.condition = condition;
  stateRef.current.keepAliveStatus = keepAliveStatus;
  stateRef.current.bpm = bpm;
  stateRef.current.skinTempC = skinTempC;
  stateRef.current.isConnectedStream = isConnectedStream;
  stateRef.current.isDiagnosing = isDiagnosing;
  stateRef.current.exploded = exploded;
  stateRef.current.autoOrbit = autoOrbit;
  stateRef.current.xRayHelmet = xRayHelmet;

  const triggerPreset = (preset: CameraPreset) => {
    setActivePreset(preset);
    stateRef.current.preset = preset;
    stateRef.current.presetTransitionActive = true;
    setAutoOrbit(preset === 'hero');
  };

  useEffect(() => {
    stateRef.current.presetTransitionActive = true;
  }, [mountMode]);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    const width = container.clientWidth || 380;
    const height = container.clientHeight || 380;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.2;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglError(true);
    };
    const handleContextRestored = () => {
      setWebglError(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x070b0e, 0.042);

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 100);
    camera.position.set(...CAMERA_PRESETS.hero.pos);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 1.5;
    controls.maxDistance = 8.4;
    controls.target.set(...CAMERA_PRESETS.hero.target);

    controls.addEventListener('start', () => {
      stateRef.current.presetTransitionActive = false;
    });

    const pmremGenerator = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTex = pmremGenerator.fromScene(roomEnv, 0.04).texture;
    scene.environment = envTex;
    roomEnv.dispose();
    pmremGenerator.dispose();

    const hemiLight = new THREE.HemisphereLight(0xcbe7ff, 0x101820, 0.8);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff6e8, 2.3);
    keyLight.position.set(4, 5.5, 4.5);
    if (!isSoftwareGl) {
      keyLight.castShadow = true;
      keyLight.shadow.mapSize.width = 1024;
      keyLight.shadow.mapSize.height = 1024;
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 16;
      keyLight.shadow.camera.left = -2.8;
      keyLight.shadow.camera.right = 2.8;
      keyLight.shadow.camera.top = 2.8;
      keyLight.shadow.camera.bottom = -2.8;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.85);
    rimLight.position.set(-3.5, 3.5, -4.5);
    scene.add(rimLight);

    const fillEmeraldLight = new THREE.DirectionalLight(0x00e599, 1.0);
    fillEmeraldLight.position.set(-4.5, -1.2, 2.8);
    scene.add(fillEmeraldLight);

    const goldWarmLight = new THREE.PointLight(0xe3a72f, 1.1, 10);
    goldWarmLight.position.set(2.2, -2.0, 2.2);
    scene.add(goldWarmLight);

    const focusLight = new THREE.PointLight(0x00e599, 0, 4.2);
    scene.add(focusLight);

    // Dynamic Halo bounce light illuminating the bezel & straps
    const haloLight = new THREE.PointLight(0x00e599, 1.6, 3.0);
    scene.add(haloLight);

    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      const topSoftbox = new THREE.RectAreaLight(0xffffff, 2.8, 3.5, 1.4);
      topSoftbox.position.set(0, 3.4, 1.6);
      topSoftbox.lookAt(0, 0.3, 0);
      scene.add(topSoftbox);
    }

    // Track disposable resources
    const geometriesToDispose: THREE.BufferGeometry[] = [];
    const materialsToDispose: THREE.Material[] = [];
    const texturesToDispose: THREE.Texture[] = [];

    const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      geometriesToDispose.push(g);
      return g;
    };
    const trackMat = <T extends THREE.Material>(m: T): T => {
      materialsToDispose.push(m);
      return m;
    };
    const trackTex = <T extends THREE.Texture>(t: T): T => {
      texturesToDispose.push(t);
      return t;
    };

    // Grounded Contact Shadow
    const shadowCanvas = document.createElement('canvas');
    shadowCanvas.width = 256;
    shadowCanvas.height = 256;
    const sCtx = shadowCanvas.getContext('2d');
    if (sCtx) {
      const grad = sCtx.createRadialGradient(128, 128, 12, 128, 128, 124);
      grad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
      grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.25)');
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      sCtx.fillStyle = grad;
      sCtx.fillRect(0, 0, 256, 256);
    }
    const shadowTex = trackTex(new THREE.CanvasTexture(shadowCanvas));
    const contactShadow = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(4.8, 3.2)),
      trackMat(
        new THREE.MeshBasicMaterial({
          map: shadowTex,
          transparent: true,
          depthWrite: false,
          opacity: 0.65,
        }),
      ),
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = -1.72;
    scene.add(contactShadow);

    const bandGroup = new THREE.Group();
    scene.add(bandGroup);

    // Procedural micro-groove texture for rugged straps
    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = 128;
    bumpCanvas.height = 128;
    const bCtx = bumpCanvas.getContext('2d');
    if (bCtx) {
      bCtx.fillStyle = '#808080';
      bCtx.fillRect(0, 0, 128, 128);
      bCtx.fillStyle = '#9e9e9e';
      for (let i = 0; i < 128; i += 4) {
        bCtx.fillRect(0, i, 128, 1.5);
      }
    }
    const bumpTex = trackTex(new THREE.CanvasTexture(bumpCanvas));
    bumpTex.wrapS = THREE.RepeatWrapping;
    bumpTex.wrapT = THREE.RepeatWrapping;
    bumpTex.repeat.set(12, 42);

    const bandMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: finish.bandColor,
        roughness: finish.bandRoughness,
        metalness: finish.bandMetalness,
        bumpMap: bumpTex,
        bumpScale: 0.018,
      }),
    );

    const claspMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: finish.claspColor,
        roughness: finish.claspRoughness,
        metalness: finish.claspMetalness,
        anisotropy: 0.8,
        clearcoat: 0.25,
      }),
    );

    const claspRingMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x0b0e12,
        roughness: 0.3,
        metalness: 0.75,
      }),
    );

    const safetyOrangeMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf97316,
        roughness: 0.35,
        metalness: 0.35,
      }),
    );

    const steelMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xcbd5e1,
        roughness: 0.22,
        metalness: 0.94,
      }),
    );

    // =========================================================================
    // MOUNT 1: WRIST SILICONE STRAP (₹20 Replaceable Loop + Lugs + Holes + Clasp)
    // =========================================================================
    const wristMountGroup = new THREE.Group();
    bandGroup.add(wristMountGroup);

    const rx = 1.54;
    const ry = 1.12;
    class WristCurve extends THREE.Curve<THREE.Vector3> {
      getPoint(t: number, optionalTarget = new THREE.Vector3()) {
        const angle = 2 * Math.PI * t;
        return optionalTarget.set(Math.sin(angle) * rx, Math.cos(angle) * ry, 0);
      }
    }
    const wristGeo = trackGeo(new THREE.TubeGeometry(new WristCurve(), 160, 0.24, 24, true));
    const wPos = wristGeo.attributes.position;
    for (let i = 0; i < wPos.count; i++) {
      const vx = wPos.getX(i);
      const vy = wPos.getY(i);
      const theta = Math.atan2(vx / rx, vy / ry);
      const cx = Math.sin(theta) * rx;
      const cy = Math.cos(theta) * ry;
      wPos.setX(i, cx + (vx - cx) * 0.36);
      wPos.setY(i, cy + (vy - cy) * 0.36);
    }
    wristGeo.computeVertexNormals();
    const wristMesh = new THREE.Mesh(wristGeo, bandMat);
    wristMesh.castShadow = true;
    wristMesh.receiveShadow = true;
    wristMountGroup.add(wristMesh);

    // Molded quick-release lugs with steel spring pins flanking the puck
    const lugGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.14, 0.56));
    const pinGeo = trackGeo(new THREE.CylinderGeometry(0.022, 0.022, 0.6, 12));
    pinGeo.rotateX(Math.PI / 2);
    for (const side of [-1, 1]) {
      const lug = new THREE.Mesh(lugGeo, bandMat);
      lug.position.set(side * 0.54, 1.07, 0);
      lug.rotation.z = side * -0.26;
      wristMountGroup.add(lug);

      const pin = new THREE.Mesh(pinGeo, steelMat);
      pin.position.set(side * 0.6, 1.06, 0);
      wristMountGroup.add(pin);
    }

    // Molded strap adjustment / ventilation holes along lower side curve
    const holeGeo = trackGeo(new THREE.BoxGeometry(0.1, 0.05, 0.11));
    const holeMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: 0.9 }));
    for (let i = 0; i < 6; i++) {
      const ang = Math.PI * 0.62 + i * 0.14;
      const hx = Math.sin(ang) * (rx + 0.088);
      const hy = Math.cos(ang) * (ry + 0.088);
      const hole = new THREE.Mesh(holeGeo, holeMat);
      hole.position.set(hx, hy, 0);
      hole.rotation.z = Math.atan2(hy / ry, hx / rx);
      wristMountGroup.add(hole);
    }

    // Twin silicone keeper loops flanking the buckle
    const keeperGeo = trackGeo(new THREE.BoxGeometry(0.12, 0.21, 0.525));
    for (const ka of [Math.PI - 0.34, Math.PI + 0.34]) {
      const kx = Math.sin(ka) * rx;
      const ky = Math.cos(ka) * ry;
      const keeper = new THREE.Mesh(keeperGeo, bandMat);
      keeper.position.set(kx, ky, 0);
      keeper.rotation.z = Math.atan2(-kx / rx, ky / ry);
      wristMountGroup.add(keeper);
    }

    // Anodized Industrial Clasp Assembly
    const claspGroup = new THREE.Group();
    const claspShape = createRoundedRectShape(0.17, 0.245, 0.05);
    const claspMainGeo = trackGeo(
      new THREE.ExtrudeGeometry(claspShape, {
        depth: 0.16,
        bevelEnabled: true,
        bevelSegments: 3,
        steps: 1,
        bevelSize: 0.025,
        bevelThickness: 0.025,
      }),
    );
    claspMainGeo.center();
    claspMainGeo.rotateX(-Math.PI / 2);
    const claspMain = new THREE.Mesh(claspMainGeo, claspMat);
    claspMain.castShadow = true;
    claspGroup.add(claspMain);

    const claspTrimGeo = trackGeo(new THREE.BoxGeometry(0.022, 0.215, 0.515));
    const claspTrimL = new THREE.Mesh(claspTrimGeo, claspRingMat);
    claspTrimL.position.x = -0.145;
    claspGroup.add(claspTrimL);

    const claspTrimR = claspTrimL.clone();
    claspTrimR.position.x = 0.145;
    claspGroup.add(claspTrimR);

    // Subtle safety-orange clasp accent latch bar
    const latchBar = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.06, 0.04, 0.34)),
      safetyOrangeMat,
    );
    latchBar.position.set(0, -0.11, 0);
    claspGroup.add(latchBar);

    claspGroup.position.set(0, -1.12, 0);
    wristMountGroup.add(claspGroup);

    // =========================================================================
    // MOUNT 2: UPPER BICEP ARMBAND (Breathable Cuff + Reflective Stripes + Cradle)
    // =========================================================================
    const bicepMountGroup = new THREE.Group();
    bandGroup.add(bicepMountGroup);

    const brx = 1.92;
    const bry = 1.32;
    class BicepCurve extends THREE.Curve<THREE.Vector3> {
      getPoint(t: number, optionalTarget = new THREE.Vector3()) {
        const angle = 2 * Math.PI * t;
        return optionalTarget.set(Math.sin(angle) * brx, Math.cos(angle) * bry, 0);
      }
    }
    const bicepGeo = trackGeo(new THREE.TubeGeometry(new BicepCurve(), 160, 0.34, 24, true));
    const bPos = bicepGeo.attributes.position;
    for (let i = 0; i < bPos.count; i++) {
      const vx = bPos.getX(i);
      const vy = bPos.getY(i);
      const theta = Math.atan2(vx / brx, vy / bry);
      const cx = Math.sin(theta) * brx;
      const cy = Math.cos(theta) * bry;
      bPos.setX(i, cx + (vx - cx) * 0.28);
      bPos.setY(i, cy + (vy - cy) * 0.28);
    }
    bicepGeo.computeVertexNormals();

    const bicepBandMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.72,
        metalness: 0.08,
        bumpMap: bumpTex,
        bumpScale: 0.028,
      }),
    );
    const bicepMesh = new THREE.Mesh(bicepGeo, bicepBandMat);
    bicepMesh.castShadow = true;
    bicepMesh.receiveShadow = true;
    bicepMountGroup.add(bicepMesh);

    // Twin high-vis reflective safety-orange piping strips along cuff edges
    const stripeGeo = trackGeo(new THREE.TubeGeometry(new BicepCurve(), 120, 0.024, 8, true));
    const sPos = stripeGeo.attributes.position;
    for (let i = 0; i < sPos.count; i++) {
      const vx = sPos.getX(i);
      const vy = sPos.getY(i);
      const theta = Math.atan2(vx / brx, vy / bry);
      const cx = Math.sin(theta) * (brx + 0.098);
      const cy = Math.cos(theta) * (bry + 0.098);
      sPos.setX(i, cx + (vx - Math.sin(theta) * brx) * 0.4);
      sPos.setY(i, cy + (vy - Math.cos(theta) * bry) * 0.4);
    }
    stripeGeo.computeVertexNormals();
    const refStripeMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xf97316,
        emissive: 0x7c2d12,
        emissiveIntensity: 0.35,
        roughness: 0.3,
        metalness: 0.25,
      }),
    );
    for (const sz of [-0.28, 0.28]) {
      const st = new THREE.Mesh(stripeGeo, refStripeMat);
      st.position.z = sz;
      bicepMountGroup.add(st);
    }

    const bicepBuckleGeo = trackGeo(new THREE.BoxGeometry(0.18, 0.18, 0.72));
    const bicepBuckleL = new THREE.Mesh(bicepBuckleGeo, claspMat);
    bicepBuckleL.position.set(-1.32, 0.94, 0);
    bicepBuckleL.rotation.z = 0.62;
    bicepMountGroup.add(bicepBuckleL);

    const bicepBuckleR = bicepBuckleL.clone();
    bicepBuckleR.position.set(1.32, 0.94, 0);
    bicepBuckleR.rotation.z = -0.62;
    bicepMountGroup.add(bicepBuckleR);

    // Quick-release snap cradle + 4 orange corner clips holding the puck
    const cradleMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        roughness: 0.32,
        metalness: 0.65,
      }),
    );
    const bicepCradleGeo = trackGeo(new THREE.BoxGeometry(1.02, 0.085, 0.62));
    const bicepCradle = new THREE.Mesh(bicepCradleGeo, cradleMat);
    bicepCradle.position.set(0, 1.32, 0);
    bicepMountGroup.add(bicepCradle);

    const cornerClipGeo = trackGeo(new THREE.BoxGeometry(0.14, 0.12, 0.08));
    for (const cx of [-0.42, 0.42]) {
      for (const cz of [-0.26, 0.26]) {
        const clip = new THREE.Mesh(cornerClipGeo, safetyOrangeMat);
        clip.position.set(cx, 1.38, cz);
        bicepMountGroup.add(clip);
      }
    }

    // =========================================================================
    // MOUNT 3: HARDHAT / HELMET LINER CLIP (X-Ray Toggle + Forehead Sweatband)
    // =========================================================================
    const helmetMountGroup = new THREE.Group();
    bandGroup.add(helmetMountGroup);

    const helmetShellMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xeab308,
        roughness: 0.22,
        metalness: 0.06,
        clearcoat: 0.85,
        clearcoatRoughness: 0.12,
        transparent: true,
        opacity: 0.44,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const helmetRimMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xeab308,
        roughness: 0.26,
        metalness: 0.06,
        clearcoat: 0.72,
      }),
    );

    const helmetDomeGeo = trackGeo(
      new THREE.SphereGeometry(1.78, 44, 24, 0, Math.PI * 2, 0, Math.PI * 0.42),
    );
    const helmetDome = new THREE.Mesh(helmetDomeGeo, helmetShellMat);
    helmetDome.position.set(0, -0.05, 0);
    helmetDome.scale.set(0.94, 0.88, 1.12);
    helmetDome.castShadow = true;
    helmetMountGroup.add(helmetDome);

    // Center & side reinforcing safety crest ridges
    const crestGeo = trackGeo(new THREE.BoxGeometry(0.16, 0.22, 2.25));
    const crestMesh = new THREE.Mesh(crestGeo, helmetShellMat);
    crestMesh.position.set(0, 1.45, -0.05);
    helmetMountGroup.add(crestMesh);

    const sideRibGeo = trackGeo(new THREE.BoxGeometry(0.09, 0.12, 1.9));
    for (const rxOff of [-0.46, 0.46]) {
      const sRib = new THREE.Mesh(sideRibGeo, helmetShellMat);
      sRib.position.set(rxOff, 1.38, -0.08);
      sRib.rotation.z = rxOff > 0 ? -0.25 : 0.25;
      helmetMountGroup.add(sRib);
    }

    // Perimeter rain gutter lip + front visor brim
    const gutterGeo = trackGeo(new THREE.TorusGeometry(1.66, 0.065, 14, 60));
    gutterGeo.scale(0.99, 1.18, 0.72);
    const gutterMesh = new THREE.Mesh(gutterGeo, helmetRimMat);
    gutterMesh.rotation.x = Math.PI / 2;
    gutterMesh.position.set(0, 0.37, 0.0);
    helmetMountGroup.add(gutterMesh);

    const brimGeo = trackGeo(
      new THREE.CylinderGeometry(
        1.75,
        1.86,
        0.06,
        36,
        1,
        true,
        -Math.PI * 0.34,
        Math.PI * 0.68,
      ),
    );
    const brimMesh = new THREE.Mesh(brimGeo, helmetRimMat);
    brimMesh.position.set(0, 0.38, 0.14);
    helmetMountGroup.add(brimMesh);

    // Inner suspension headband + rear ratchet adjustment knob + forehead sweatband
    const linerMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.68,
        metalness: 0.2,
      }),
    );
    const linerGeo = trackGeo(new THREE.TorusGeometry(1.48, 0.075, 16, 48, Math.PI * 1.45));
    const linerMesh = new THREE.Mesh(linerGeo, linerMat);
    linerMesh.rotation.x = Math.PI / 2;
    linerMesh.rotation.z = -Math.PI * 0.225;
    linerMesh.position.set(0, 0.42, 0);
    helmetMountGroup.add(linerMesh);

    // Forehead foam sweatband cushion
    const sweatband = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(1.12, 0.26, 0.12)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x0a0f18, roughness: 0.96 })),
    );
    sweatband.position.set(0, 0.44, 1.48);
    helmetMountGroup.add(sweatband);

    // Rear orange ratchet sizing knob
    const knobGeo = trackGeo(new THREE.CylinderGeometry(0.18, 0.18, 0.14, 18));
    knobGeo.rotateX(Math.PI / 2);
    const ratchetKnob = new THREE.Mesh(knobGeo, safetyOrangeMat);
    ratchetKnob.position.set(0, 0.42, -1.62);
    helmetMountGroup.add(ratchetKnob);

    // Spring-clip receiver bracket gripping puck at forehead suspension
    const clipBracketGeo = trackGeo(new THREE.BoxGeometry(0.98, 0.32, 0.14));
    const clipBracket = new THREE.Mesh(clipBracketGeo, claspMat);
    clipBracket.position.set(0, 0.44, 1.56);
    helmetMountGroup.add(clipBracket);

    // =========================================================================
    // SHARED SCREENLESS CORE PUCK (IK07 Potted Shell + 360° Halo + SOS Button)
    // =========================================================================
    const coreGroup = new THREE.Group();
    bandGroup.add(coreGroup);

    const chassisShape = createRoundedRectShape(0.46, 0.25, 0.095);
    const coreCaseGeo = trackGeo(
      new THREE.ExtrudeGeometry(chassisShape, {
        depth: 0.14,
        bevelEnabled: true,
        bevelSegments: 4,
        steps: 1,
        bevelSize: 0.028,
        bevelThickness: 0.028,
      }),
    );
    coreCaseGeo.center();

    const chassisMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: finish.chassisColor,
        roughness: finish.chassisRoughness,
        metalness: finish.chassisMetalness,
        anisotropy: 0.8,
        clearcoat: 0.35,
        clearcoatRoughness: 0.15,
      }),
    );
    const coreCase = new THREE.Mesh(coreCaseGeo, chassisMat);
    coreCase.castShadow = true;
    coreCase.receiveShadow = true;
    coreGroup.add(coreCase);

    // Safety-orange recessed perimeter grip stripe around side of puck
    const sideAccentGeo = trackGeo(
      createRoundedRingGeo(0.486, 0.276, 0.105, 0.464, 0.254, 0.092, 0.018, 0.004),
    );
    const sideAccent = new THREE.Mesh(sideAccentGeo, safetyOrangeMat);
    sideAccent.position.z = 0.0;
    coreGroup.add(sideAccent);

    // Conformal polyurethane IP68 potting seal gasket (rounded-rect matching contour!)
    const pottingRingGeo = trackGeo(
      createRoundedRingGeo(0.455, 0.245, 0.09, 0.39, 0.185, 0.065, 0.028, 0.005),
    );
    const pottingRingMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x00e599,
        roughness: 0.38,
        metalness: 0.18,
        emissive: 0x003322,
        emissiveIntensity: 0.5,
      }),
    );
    const pottingRing = new THREE.Mesh(pottingRingGeo, pottingRingMat);
    pottingRing.position.z = -0.055;
    coreGroup.add(pottingRing);

    // ---- Internal Electronics Stack (Revealed cleanly on Exploded View) ----
    const internalGroup = new THREE.Group();
    coreGroup.add(internalGroup);

    const pcbTex = trackTex(createInternalPCBTexture());
    const pcbMat = trackMat(
      new THREE.MeshStandardMaterial({
        map: pcbTex,
        roughness: 0.42,
        metalness: 0.32,
      }),
    );
    const mainPcbGeo = trackGeo(new THREE.BoxGeometry(0.76, 0.36, 0.026));
    const mainPcb = new THREE.Mesh(mainPcbGeo, pcbMat);
    internalGroup.add(mainPcb);

    // RF Shield Can (nRF52840 / ESP32-C3)
    const rfCan = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.26, 0.21, 0.048)),
      steelMat,
    );
    rfCan.position.set(-0.18, 0.01, 0.036);
    internalGroup.add(rfCan);

    // 1027 Coin Vibration Motor
    const vibMotorGeo = trackGeo(new THREE.CylinderGeometry(0.088, 0.088, 0.038, 28));
    vibMotorGeo.rotateX(Math.PI / 2);
    const vibMotor = new THREE.Mesh(vibMotorGeo, steelMat);
    vibMotor.position.set(0.18, 0.075, 0.034);
    internalGroup.add(vibMotor);

    // Micro 85dB Piezo Acoustic Buzzer Disc
    const piezoGeo = trackGeo(new THREE.CylinderGeometry(0.076, 0.076, 0.046, 24));
    piezoGeo.rotateX(Math.PI / 2);
    const piezoDisc = new THREE.Mesh(
      piezoGeo,
      trackMat(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.4, metalness: 0.3 })),
    );
    piezoDisc.position.set(0.19, -0.085, 0.036);
    internalGroup.add(piezoDisc);

    // 600 mAh Foil Li-Po Pouch Battery (under PCB)
    const batteryLayer = new THREE.Group();
    const lipoPouch = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.62, 0.32, 0.068)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xcbd5e1, metalness: 0.85, roughness: 0.26 })),
    );
    batteryLayer.add(lipoPouch);
    const kaptonTab = new THREE.Mesh(
      trackGeo(new THREE.BoxGeometry(0.09, 0.325, 0.072)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.3, transparent: true, opacity: 0.9 })),
    );
    kaptonTab.position.set(-0.27, 0, 0);
    batteryLayer.add(kaptonTab);
    coreGroup.add(batteryLayer);

    // ---- Hollow Titanium Bezel Ring (matching puck contour) ----
    const bezelGeo = trackGeo(
      createRoundedRingGeo(0.452, 0.242, 0.088, 0.402, 0.192, 0.066, 0.034, 0.008),
    );
    const bezelMesh = new THREE.Mesh(bezelGeo, claspMat);
    bezelMesh.position.z = 0.095;
    bezelMesh.castShadow = true;
    coreGroup.add(bezelMesh);

    // ---- SCREENLESS TOP FACE ASSEMBLY (Resin Cap + 360° Halo + SOS Button + Buzzer Grille) ----
    const topCapGroup = new THREE.Group();
    topCapGroup.position.z = 0.105;
    coreGroup.add(topCapGroup);

    // Sealed matte resin inner deck (no glass!)
    const topDeckShape = createRoundedRectShape(0.408, 0.198, 0.068);
    const topDeckGeo = trackGeo(
      new THREE.ExtrudeGeometry(topDeckShape, {
        depth: 0.022,
        bevelEnabled: true,
        bevelSegments: 2,
        steps: 1,
        bevelSize: 0.006,
        bevelThickness: 0.006,
      }),
    );
    topDeckGeo.center();
    const topDeckMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x0b1017,
        roughness: 0.55,
        metalness: 0.15,
        clearcoat: 0.16,
        clearcoatRoughness: 0.45,
      }),
    );
    const topDeck = new THREE.Mesh(topDeckGeo, topDeckMat);
    topDeck.castShadow = true;
    topCapGroup.add(topDeck);

    // 360° Rounded-Rectangle Frosted LED Halo Diffuser Ring
    const haloGeo = trackGeo(
      createRoundedRingGeo(0.398, 0.19, 0.064, 0.362, 0.155, 0.048, 0.018, 0.005),
    );
    const haloMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x00e599,
        emissive: 0x00e599,
        emissiveIntensity: 1.85,
        roughness: 0.2,
        metalness: 0.05,
        clearcoat: 0.85,
      }),
    );
    const haloMesh = new THREE.Mesh(haloGeo, haloMat);
    haloMesh.position.z = 0.015;
    topCapGroup.add(haloMesh);

    // Soft additive bloom sheath over halo ring
    const haloBloomGeo = trackGeo(
      createRoundedRingGeo(0.418, 0.21, 0.072, 0.342, 0.136, 0.04, 0.004, 0),
    );
    const haloBloomMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x00e599,
        transparent: true,
        opacity: 0.24,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const haloBloom = new THREE.Mesh(haloBloomGeo, haloBloomMat);
    haloBloom.position.z = 0.032;
    topCapGroup.add(haloBloom);

    // Expanding acoustic buzzer shockwave ring (shown during Critical / Disconnect)
    const buzzerWaveGeo = trackGeo(
      createRoundedRingGeo(0.445, 0.238, 0.088, 0.425, 0.218, 0.078, 0.003, 0),
    );
    const buzzerWaveMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xf97316,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const buzzerWaveMesh = new THREE.Mesh(buzzerWaveGeo, buzzerWaveMat);
    buzzerWaveMesh.position.z = 0.032;
    topCapGroup.add(buzzerWaveMesh);

    // Recessed Tactile Silicone Center SOS / ACK Button
    const sosTex = trackTex(createSOSFaceTexture());
    const sosBodyGeo = trackGeo(
      new THREE.ExtrudeGeometry(createRoundedRectShape(0.248, 0.118, 0.052), {
        depth: 0.022,
        bevelEnabled: true,
        bevelSegments: 3,
        steps: 1,
        bevelSize: 0.008,
        bevelThickness: 0.008,
      }),
    );
    sosBodyGeo.center();
    const sosSideMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x151c27,
        roughness: 0.65,
        metalness: 0.12,
      }),
    );
    const sosBody = new THREE.Mesh(sosBodyGeo, sosSideMat);
    sosBody.position.z = 0.022;
    sosBody.castShadow = true;
    topCapGroup.add(sosBody);

    // SOS Textured Cap Graphic Plane
    const sosGraphic = new THREE.Mesh(
      trackGeo(new THREE.PlaneGeometry(0.46, 0.21)),
      trackMat(
        new THREE.MeshStandardMaterial({
          map: sosTex,
          roughness: 0.58,
          metalness: 0.08,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        }),
      ),
    );
    sosGraphic.position.z = 0.045;

    // Safety-orange recessed perimeter collar around SOS button
    const sosCollarGeo = trackGeo(
      createRoundedRingGeo(0.264, 0.132, 0.058, 0.252, 0.12, 0.052, 0.01, 0.003),
    );
    const sosCollar = new THREE.Mesh(sosCollarGeo, safetyOrangeMat);
    sosCollar.position.z = 0.02;
    topCapGroup.add(sosCollar);

    // Acoustic 85dB Piezo Buzzer Grille Slots (right shoulder of sealed face)
    const grilleSlotGeo = trackGeo(new THREE.BoxGeometry(0.011, 0.088, 0.012));
    const grilleMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x030508, roughness: 0.95 }));
    for (let i = 0; i < 3; i++) {
      const slot = new THREE.Mesh(grilleSlotGeo, grilleMat);
      slot.position.set(0.292 + i * 0.022, 0, 0.018);
      topCapGroup.add(slot);
    }

    // 3 Flush Fiber-Optic Micro Status Pips (left shoulder: BLE, PPG, ALC)
    const pipGeo = trackGeo(new THREE.CircleGeometry(0.014, 16));
    const pipBleMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
    const pipPpgMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x00e599 }));
    const pipAlcMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x64748b }));

    const pipBle = new THREE.Mesh(pipGeo, pipBleMat);
    pipBle.position.set(-0.308, 0.052, 0.022);
    topCapGroup.add(pipBle);

    const pipPpg = new THREE.Mesh(pipGeo, pipPpgMat);
    pipPpg.position.set(-0.308, 0.0, 0.022);
    topCapGroup.add(pipPpg);

    const pipAlc = new THREE.Mesh(pipGeo, pipAlcMat);
    pipAlc.position.set(-0.308, -0.052, 0.022);
    topCapGroup.add(pipAlc);

    // =========================================================================
    // SIDE IP67 ePTFE BREATH-ALCOHOL VENT + PULSED MEMS DIE (+X FLANK)
    // =========================================================================
    const breathAssembly = new THREE.Group();
    breathAssembly.position.set(0.47, 0.01, 0.01);
    coreGroup.add(breathAssembly);

    const ventCollarGeo = trackGeo(new THREE.CylinderGeometry(0.088, 0.096, 0.04, 24));
    const ventCollarMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x334155,
        roughness: 0.25,
        metalness: 0.88,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0,
      }),
    );
    const ventCollar = new THREE.Mesh(ventCollarGeo, ventCollarMat);
    ventCollar.rotation.z = Math.PI / 2;
    breathAssembly.add(ventCollar);

    const eptfeMembraneGeo = trackGeo(new THREE.CylinderGeometry(0.064, 0.064, 0.044, 24));
    const eptfeMembraneMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        roughness: 0.88,
        metalness: 0.05,
        emissive: 0x0284c7,
        emissiveIntensity: 0,
      }),
    );
    const eptfeMembrane = new THREE.Mesh(eptfeMembraneGeo, eptfeMembraneMat);
    eptfeMembrane.rotation.z = Math.PI / 2;
    breathAssembly.add(eptfeMembrane);

    const ventRingGeo = trackGeo(new THREE.RingGeometry(0.068, 0.084, 24));
    const ventRingMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        side: THREE.DoubleSide,
      }),
    );
    const ventRing = new THREE.Mesh(ventRingGeo, ventRingMat);
    ventRing.rotation.y = Math.PI / 2;
    ventRing.position.x = 0.023;
    breathAssembly.add(ventRing);

    const memsPcbGeo = trackGeo(new THREE.BoxGeometry(0.015, 0.125, 0.125));
    const memsPcbMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x064e3b,
        roughness: 0.35,
        metalness: 0.45,
        emissive: 0x059669,
        emissiveIntensity: 0.1,
      }),
    );
    const memsPcb = new THREE.Mesh(memsPcbGeo, memsPcbMat);
    memsPcb.position.x = -0.056;
    breathAssembly.add(memsPcb);

    const memsDieGeo = trackGeo(new THREE.BoxGeometry(0.025, 0.085, 0.085));
    const memsDieMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe3a72f,
        roughness: 0.28,
        metalness: 0.85,
        emissive: 0xe3a72f,
        emissiveIntensity: 0.15,
      }),
    );
    const memsDie = new THREE.Mesh(memsDieGeo, memsDieMat);
    memsDie.position.x = -0.036;
    breathAssembly.add(memsDie);

    const memsWindowGeo = trackGeo(new THREE.BoxGeometry(0.01, 0.045, 0.045));
    const memsWindowMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x7dd3fc }));
    const memsWindow = new THREE.Mesh(memsWindowGeo, memsWindowMat);
    memsWindow.position.x = -0.02;
    breathAssembly.add(memsWindow);

    const breathHaloGroup = new THREE.Group();
    breathHaloGroup.position.x = 0.032;
    breathHaloGroup.rotation.y = Math.PI / 2;
    breathHaloGroup.visible = false;
    breathAssembly.add(breathHaloGroup);

    const breathHaloInnerMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    breathHaloGroup.add(new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.105, 0.128, 32)), breathHaloInnerMat));

    const breathHaloWaveMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.7,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    const breathHaloWave = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.145, 0.168, 32)), breathHaloWaveMat);
    breathHaloGroup.add(breathHaloWave);

    // Opposite (-X) Tactile 10s Breath-Wake Button + nRF52 / ADXL345 Silicon Accent
    const wakeBtn = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.04, 0.16, 0.065)), claspMat);
    wakeBtn.position.set(-0.48, 0.0, 0.01);
    coreGroup.add(wakeBtn);

    const imuChipMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        roughness: 0.25,
        metalness: 0.85,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.15,
      }),
    );
    const imuChip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.018, 0.09, 0.09)), imuChipMat);
    imuChip.position.set(-0.43, 0.0, 0.01);
    coreGroup.add(imuChip);

    // =========================================================================
    // UNDERSIDE OPTICAL PPG + TMP117 THERMISTOR + MAGNETIC POGO CHARGING PINS
    // =========================================================================
    const sensorGroup = new THREE.Group();
    sensorGroup.position.z = -0.1;
    coreGroup.add(sensorGroup);

    const sensorRing = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(0.185, 0.205, 0.045, 32)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.25, metalness: 0.85 })),
    );
    sensorRing.rotation.x = Math.PI / 2;
    sensorGroup.add(sensorRing);

    const ppgPcbMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x064e3b,
        roughness: 0.35,
        metalness: 0.45,
        emissive: 0x059669,
        emissiveIntensity: 0.15,
      }),
    );
    const ppgPcbMesh = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.122, 32)), ppgPcbMat);
    ppgPcbMesh.rotation.y = Math.PI;
    ppgPcbMesh.position.z = -0.0235;
    sensorGroup.add(ppgPcbMesh);

    const thermistorMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe3a72f,
        roughness: 0.22,
        metalness: 0.92,
        emissive: 0xe3a72f,
        emissiveIntensity: 0.1,
      }),
    );
    const thermistorRing = new THREE.Mesh(
      trackGeo(new THREE.RingGeometry(0.125, 0.16, 32)),
      thermistorMat,
    );
    thermistorRing.rotation.y = Math.PI;
    thermistorRing.position.z = -0.025;
    sensorGroup.add(thermistorRing);

    const sensorGlowMat = trackMat(new THREE.MeshBasicMaterial({ color: 0x00e599 }));
    const sensorLedCenter = new THREE.Mesh(
      trackGeo(new THREE.CircleGeometry(0.055, 24)),
      sensorGlowMat,
    );
    sensorLedCenter.rotation.y = Math.PI;
    sensorLedCenter.position.z = -0.026;
    sensorGroup.add(sensorLedCenter);

    const flankMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xe3a72f }));
    const flankGeo = trackGeo(new THREE.CircleGeometry(0.028, 16));
    const flankL = new THREE.Mesh(flankGeo, flankMat);
    flankL.rotation.y = Math.PI;
    flankL.position.set(-0.092, 0, -0.026);
    sensorGroup.add(flankL);

    const flankR = flankL.clone();
    flankR.position.set(0.092, 0, -0.026);
    sensorGroup.add(flankR);

    // Gold-plated magnetic pogo charging contacts flanking PPG array
    const pogoGoldMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xf59e0b, metalness: 0.96, roughness: 0.16 }),
    );
    const pogoPinGeo = trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.022, 16));
    pogoPinGeo.rotateX(Math.PI / 2);
    for (const py of [-0.06, 0.06]) {
      const pin = new THREE.Mesh(pogoPinGeo, pogoGoldMat);
      pin.position.set(-0.3, py, -0.012);
      sensorGroup.add(pin);
    }

    // Highlight Halo Rings for PPG Array focus
    const ppgHaloGroup = new THREE.Group();
    ppgHaloGroup.position.z = -0.032;
    ppgHaloGroup.rotation.y = Math.PI;
    ppgHaloGroup.visible = false;
    sensorGroup.add(ppgHaloGroup);

    const ppgHaloInnerMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x00e599,
        transparent: true,
        opacity: 0.95,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    ppgHaloGroup.add(new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.205, 0.232, 36)), ppgHaloInnerMat));

    const ppgHaloOuterMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0x34d399,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    const ppgHaloOuter = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.258, 0.282, 36)), ppgHaloOuterMat);
    ppgHaloGroup.add(ppgHaloOuter);

    // Mount Hardware Focus Halo
    const mountHaloMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xe3a72f,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
      }),
    );
    const mountHaloMesh = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.36, 0.018, 12, 36)),
      mountHaloMat,
    );
    mountHaloMesh.visible = false;
    bandGroup.add(mountHaloMesh);

    bandGroup.rotation.set(0.16, -0.42, 0.06);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    const handleResize = () => {
      if (!container) return;
      const w = container.clientWidth || 380;
      const h = container.clientHeight || 380;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', handleResize);

    let frameId = 0;
    let isDisposed = false;
    let explodeFactor = 0;
    const clock = new THREE.Clock();

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      const poll = () => {
        if (isDisposed) return;
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (sync && state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (isDisposed) return;
      const delta = Math.min(clock.getDelta(), 0.05);
      const elapsed = clock.getElapsedTime();
      const cur = stateRef.current;

      // Visibility per Mount Mode
      wristMountGroup.visible = cur.mountMode === 'wrist';
      bicepMountGroup.visible = cur.mountMode === 'bicep';
      helmetMountGroup.visible = cur.mountMode === 'helmet';

      // X-Ray Helmet Shell toggle
      helmetShellMat.transparent = cur.xRayHelmet;
      helmetShellMat.opacity = cur.xRayHelmet ? 0.44 : 1.0;
      helmetShellMat.depthWrite = !cur.xRayHelmet;

      bandMat.color.setHex(cur.finish.bandColor);
      bandMat.roughness = cur.finish.bandRoughness;
      bandMat.metalness = cur.finish.bandMetalness;

      chassisMat.color.setHex(cur.finish.chassisColor);
      chassisMat.roughness = cur.finish.chassisRoughness;
      chassisMat.metalness = cur.finish.chassisMetalness;

      claspMat.color.setHex(cur.finish.claspColor);
      claspMat.roughness = cur.finish.claspRoughness;
      claspMat.metalness = cur.finish.claspMetalness;

      const isDisc = cur.keepAliveStatus.state === 'disconnected';
      const isCritical = isDisc || cur.condition === 'critical';
      const isCaution = !isCritical && cur.condition === 'caution';
      const isFlaggedAlc = cur.worker?.mq3Status === 'flagged';
      const hasReport = cur.bpm !== null && cur.bpm > 0 && !isDisc;

      pottingRingMat.color.setHex(isDisc ? 0xf97316 : 0x00e599);

      // Exploded separation + automatic slight lift when inspecting PPG or Breath Vent
      const targetExplode = cur.exploded
        ? 1
        : cur.preset === 'sensor'
          ? 0.62
          : cur.preset === 'breath'
            ? 0.38
            : 0;
      explodeFactor = THREE.MathUtils.damp(explodeFactor, targetExplode, 7, delta);

      // Subtle high-frequency haptic buzz vibration when Critical / Disconnect alert fires
      if (cur.mountMode === 'helmet') {
        coreGroup.position.set(0, 0.44, 1.66 + explodeFactor * 0.56);
        coreGroup.rotation.set(0, 0, 0);
      } else if (cur.mountMode === 'bicep') {
        coreGroup.position.set(0, 1.36 + explodeFactor * 0.52, 0);
        coreGroup.rotation.set(-Math.PI / 2, 0, 0);
      } else {
        coreGroup.position.set(0, 1.13 + explodeFactor * 0.48, 0);
        coreGroup.rotation.set(-Math.PI / 2, 0, 0);
      }

      // Layered screenless exploded stack
      topCapGroup.position.z = 0.105 + explodeFactor * 0.48;
      bezelMesh.position.z = 0.095 + explodeFactor * 0.3;
      internalGroup.position.z = 0.0 + explodeFactor * 0.14;
      internalGroup.visible = explodeFactor > 0.04;
      batteryLayer.position.z = -0.02 - explodeFactor * 0.08;
      batteryLayer.visible = explodeFactor > 0.04;
      pottingRing.position.z = -0.055 - explodeFactor * 0.19;
      sensorGroup.position.z = -0.1 - explodeFactor * 0.36;

      breathAssembly.position.x = 0.47 + explodeFactor * 0.28;
      const isBreathFocus = cur.preset === 'breath';
      const capOpen = isBreathFocus ? 0.09 : explodeFactor * 0.08;
      ventCollar.position.x = capOpen;
      eptfeMembrane.position.x = capOpen;
      ventRing.position.x = 0.023 + capOpen;
      memsDie.position.x = -0.036 - explodeFactor * 0.06;
      memsPcb.position.x = -0.056 - explodeFactor * 0.08;
      memsWindow.position.x = -0.02 - explodeFactor * 0.06;
      wakeBtn.position.x = -0.48 - explodeFactor * 0.14;
      imuChip.position.x = -0.43 - explodeFactor * 0.04;
      claspGroup.position.y = -1.12 - explodeFactor * 0.26;

      // Dynamic 360° Halo LED Lighting Patterns (Replaces Digital Screen Alerts!)
      let haloColorHex = 0x00e599;
      let haloIntensity = 1.6;
      let bloomOpacity = 0.22;
      let lightIntensity = 1.3;

      if (cur.isDiagnosing) {
        haloColorHex = 0x38bdf8;
        const scan = 0.5 + 0.5 * Math.sin(elapsed * 8.5);
        haloIntensity = 0.8 + scan * 2.2;
        bloomOpacity = 0.15 + scan * 0.3;
        lightIntensity = 1.0 + scan * 1.4;
        buzzerWaveMat.opacity = 0;
      } else if (isDisc) {
        haloColorHex = 0xf97316;
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * 2.8);
        haloIntensity = 0.7 + pulse * 1.1;
        bloomOpacity = 0.08 + pulse * 0.16;
        lightIntensity = 0.55 + pulse * 0.75;
        buzzerWaveMat.opacity = 0;
      } else if (cur.condition === 'critical') {
        haloColorHex = 0xef4444;
        const pulse = 0.5 + 0.5 * Math.sin(elapsed * 5.0);
        haloIntensity = 1.0 + pulse * 2.0;
        bloomOpacity = 0.12 + pulse * 0.28;
        lightIntensity = 0.9 + pulse * 1.4;

        // Smooth expanding buzzer ring
        const wave = (elapsed * 1.0) % 1;
        const ws = 1 + wave * 0.48;
        buzzerWaveMesh.scale.set(ws, ws, 1);
        buzzerWaveMat.color.setHex(haloColorHex);
        buzzerWaveMat.opacity = (1 - wave) * 0.4;
      } else if (isCaution) {
        haloColorHex = 0xe3a72f;
        const triplePulse = Math.pow(Math.max(0, Math.sin(elapsed * 6.5)), 2);
        haloIntensity = 0.55 + triplePulse * 2.3;
        bloomOpacity = 0.1 + triplePulse * 0.32;
        lightIntensity = 0.65 + triplePulse * 1.6;
        buzzerWaveMat.opacity = 0;
      } else if (hasReport) {
        haloColorHex = 0x00e599;
        const breath = 0.5 + 0.5 * Math.sin(elapsed * 2.4);
        haloIntensity = 1.15 + breath * 1.1;
        bloomOpacity = 0.14 + breath * 0.18;
        lightIntensity = 0.9 + breath * 0.8;
        buzzerWaveMat.opacity = 0;
      } else {
        haloColorHex = 0x64748b;
        const idle = 0.5 + 0.5 * Math.sin(elapsed * 1.4);
        haloIntensity = 0.4 + idle * 0.45;
        bloomOpacity = 0.06 + idle * 0.06;
        lightIntensity = 0.35 + idle * 0.25;
        buzzerWaveMat.opacity = 0;
      }

      haloMat.color.setHex(haloColorHex);
      haloMat.emissive.setHex(haloColorHex);
      haloMat.emissiveIntensity = haloIntensity;
      haloBloomMat.color.setHex(haloColorHex);
      haloBloomMat.opacity = bloomOpacity;

      // Micro Fiber-Optic Shoulder Status Pips
      pipBleMat.color.setHex(cur.isConnectedStream && !isDisc ? 0x38bdf8 : 0x334155);
      pipPpgMat.color.setHex(hasReport ? 0x00e599 : isCritical ? 0xef4444 : 0x334155);
      pipAlcMat.color.setHex(
        isFlaggedAlc ? 0xf97316 : cur.worker?.mq3Status === 'clear' ? 0x00e599 : 0x475569,
      );

      ventRingMat.color.setHex(
        isFlaggedAlc ? 0xf97316 : cur.worker?.mq3Status === 'clear' ? 0x00e599 : 0x38bdf8,
      );

      // Part Highlighting & Animated Focus Halos
      const isSensorFocus = cur.preset === 'sensor';
      const isClaspFocus = cur.preset === 'clasp';
      const isProfileFocus = cur.preset === 'profile';
      const haloWave = (Math.sin(elapsed * 4.2) + 1) * 0.5;

      ppgHaloGroup.visible = isSensorFocus;
      if (isSensorFocus) {
        const s = 1 + haloWave * 0.14;
        ppgHaloOuter.scale.set(s, s, 1);
        ppgHaloOuterMat.opacity = 0.85 - haloWave * 0.55;
        ppgHaloInnerMat.opacity = 0.72 + haloWave * 0.28;
      }
      thermistorMat.emissiveIntensity = isSensorFocus ? 0.55 + haloWave * 0.45 : 0.08;
      ppgPcbMat.emissiveIntensity = isSensorFocus ? 0.42 + haloWave * 0.3 : 0.12;

      breathHaloGroup.visible = isBreathFocus;
      breathHaloGroup.position.x = 0.032 + capOpen;
      if (isBreathFocus) {
        const breathCycle = (elapsed * 1.15) % 1;
        const ws = 1 + breathCycle * 0.48;
        breathHaloWave.scale.set(ws, ws, 1);
        breathHaloWaveMat.opacity = (1 - breathCycle) * 0.88;
        breathHaloInnerMat.opacity = 0.78 + haloWave * 0.22;
      }
      ventCollarMat.emissiveIntensity = isBreathFocus ? 0.45 + haloWave * 0.35 : 0;
      eptfeMembraneMat.emissiveIntensity = isBreathFocus ? 0.65 + haloWave * 0.4 : 0;
      memsDieMat.emissiveIntensity = isBreathFocus ? 0.85 + haloWave * 0.45 : 0.12;
      memsPcbMat.emissiveIntensity = isBreathFocus ? 0.5 + haloWave * 0.35 : 0.1;
      imuChipMat.emissiveIntensity = isProfileFocus ? 0.75 + haloWave * 0.45 : 0.12;

      mountHaloMesh.visible = isClaspFocus;
      if (isClaspFocus) {
        if (cur.mountMode === 'helmet') {
          mountHaloMesh.position.set(0, 0.44, 1.56);
          mountHaloMesh.rotation.set(0, 0, 0);
        } else if (cur.mountMode === 'bicep') {
          mountHaloMesh.position.set(0, 1.32, 0);
          mountHaloMesh.rotation.set(Math.PI / 2, 0, 0);
        } else {
          mountHaloMesh.position.copy(claspGroup.position);
          mountHaloMesh.rotation.set(Math.PI / 2, 0, 0);
        }
        const ms = 1 + haloWave * 0.08;
        mountHaloMesh.scale.set(ms, ms, 1);
        mountHaloMat.opacity = 0.6 + haloWave * 0.38;
      }

      bandGroup.updateMatrixWorld(true);

      // Keep dynamic halo bounce light positioned right over the top face
      topCapGroup.getWorldPosition(_partPos);
      topCapGroup.getWorldQuaternion(_partQuat);
      _normalVec.set(0, 0, 1).applyQuaternion(_partQuat).normalize();
      haloLight.color.setHex(haloColorHex);
      haloLight.intensity = lightIntensity;
      haloLight.position.copy(_partPos).addScaledVector(_normalVec, 0.45);

      // Focus PointLight
      if (isSensorFocus) {
        sensorGroup.getWorldPosition(_partPos);
        sensorGroup.getWorldQuaternion(_partQuat);
        _normalVec.set(0, 0, -1).applyQuaternion(_partQuat).normalize();
        focusLight.color.setHex(0x00e599);
        focusLight.intensity = 3.4;
        focusLight.position.copy(_partPos).addScaledVector(_normalVec, 0.85);
      } else if (isBreathFocus) {
        breathAssembly.getWorldPosition(_partPos);
        breathAssembly.getWorldQuaternion(_partQuat);
        _normalVec.set(1, 0, 0).applyQuaternion(_partQuat).normalize();
        focusLight.color.setHex(0x38bdf8);
        focusLight.intensity = 3.6;
        focusLight.position.copy(_partPos).addScaledVector(_normalVec, 0.85);
      } else if (isClaspFocus) {
        mountHaloMesh.getWorldPosition(_partPos);
        focusLight.color.setHex(0xe3a72f);
        focusLight.intensity = 3.0;
        focusLight.position.copy(_partPos).add(new THREE.Vector3(0.4, -0.4, 1.0));
      } else {
        focusLight.intensity = 0;
      }

      if (cur.presetTransitionActive) {
        if (cur.preset === 'sensor') {
          sensorGroup.getWorldPosition(_targetCtrl);
          sensorGroup.getWorldQuaternion(_partQuat);
          _normalVec.set(0, 0, -1).applyQuaternion(_partQuat).normalize();
          _sideVec.set(1, 0, 0).applyQuaternion(_partQuat).normalize();
          _upVec.set(0, 1, 0).applyQuaternion(_partQuat).normalize();
          _targetCamPos
            .copy(_targetCtrl)
            .addScaledVector(_normalVec, 1.95)
            .addScaledVector(_sideVec, 0.52)
            .addScaledVector(_upVec, -0.32);
        } else if (cur.preset === 'breath') {
          breathAssembly.getWorldPosition(_targetCtrl);
          breathAssembly.getWorldQuaternion(_partQuat);
          _normalVec.set(1, 0, 0).applyQuaternion(_partQuat).normalize();
          _upVec.set(0, 0, 1).applyQuaternion(_partQuat).normalize();
          _sideVec.set(0, 1, 0).applyQuaternion(_partQuat).normalize();
          _targetCamPos
            .copy(_targetCtrl)
            .addScaledVector(_normalVec, 1.78)
            .addScaledVector(_upVec, 0.62)
            .addScaledVector(_sideVec, 0.25);
        } else if (cur.preset === 'clasp') {
          if (cur.mountMode === 'helmet') {
            clipBracket.getWorldPosition(_targetCtrl);
            clipBracket.getWorldQuaternion(_partQuat);
            _normalVec.set(0, 0, 1).applyQuaternion(_partQuat).normalize();
            _sideVec.set(1, 0, 0).applyQuaternion(_partQuat).normalize();
            _upVec.set(0, 1, 0).applyQuaternion(_partQuat).normalize();
            _targetCamPos
              .copy(_targetCtrl)
              .addScaledVector(_normalVec, 2.2)
              .addScaledVector(_sideVec, 0.75)
              .addScaledVector(_upVec, 0.45);
          } else if (cur.mountMode === 'bicep') {
            bicepCradle.getWorldPosition(_targetCtrl);
            bicepCradle.getWorldQuaternion(_partQuat);
            _normalVec.set(0, 0, 1).applyQuaternion(_partQuat).normalize();
            _sideVec.set(1, 0, 0).applyQuaternion(_partQuat).normalize();
            _upVec.set(0, 1, 0).applyQuaternion(_partQuat).normalize();
            _targetCamPos
              .copy(_targetCtrl)
              .addScaledVector(_normalVec, 1.95)
              .addScaledVector(_sideVec, 1.15)
              .addScaledVector(_upVec, 0.75);
          } else {
            claspGroup.getWorldPosition(_targetCtrl);
            claspGroup.getWorldQuaternion(_partQuat);
            _normalVec.set(0, 0, 1).applyQuaternion(_partQuat).normalize();
            _sideVec.set(1, 0, 0).applyQuaternion(_partQuat).normalize();
            _upVec.set(0, 1, 0).applyQuaternion(_partQuat).normalize();
            _targetCamPos
              .copy(_targetCtrl)
              .addScaledVector(_normalVec, 2.1)
              .addScaledVector(_sideVec, 1.1)
              .addScaledVector(_upVec, -0.75);
          }
        } else if (cur.preset === 'profile') {
          coreGroup.getWorldPosition(_targetCtrl);
          coreGroup.getWorldQuaternion(_partQuat);
          _normalVec.set(1, 0, 0).applyQuaternion(_partQuat).normalize();
          _upVec.set(0, 0, 1).applyQuaternion(_partQuat).normalize();
          _targetCamPos
            .copy(_targetCtrl)
            .addScaledVector(_normalVec, 2.8)
            .addScaledVector(_upVec, 1.25);
        } else {
          const targetPreset = CAMERA_PRESETS[cur.preset];
          _targetCamPos.set(...targetPreset.pos);
          _targetCtrl.set(...targetPreset.target);
        }

        const lerpAlpha = 1 - Math.exp(-6.0 * delta);
        camera.position.lerp(_targetCamPos, lerpAlpha);
        controls.target.lerp(_targetCtrl, lerpAlpha);
        if (camera.position.distanceTo(_targetCamPos) < 0.025) {
          cur.presetTransitionActive = false;
        }
      }

      if (cur.autoOrbit && !cur.presetTransitionActive) {
        bandGroup.rotation.y += delta * 0.24;
      }
      bandGroup.position.y = Math.sin(elapsed * 1.4) * 0.04;

      const pulseSpeed = cur.isDiagnosing
        ? 8.5
        : isDisc
          ? 6.0
          : hasReport
            ? ((cur.bpm as number) / 60) * Math.PI * 2
            : 0;
      const pulse =
        cur.isDiagnosing || hasReport || isDisc || isSensorFocus
          ? (Math.sin(elapsed * (pulseSpeed || 5.5)) + 1) * 0.5
          : 0.08;
      const hue = cur.isDiagnosing
        ? 0.54
        : isCritical
          ? 0.05
          : isCaution
            ? 0.11
            : 0.43;
      sensorGlowMat.color.setHSL(
        hue,
        hasReport || cur.isDiagnosing || isDisc || isSensorFocus ? 1.0 : 0.25,
        (isSensorFocus ? 0.36 : 0.22) + pulse * 0.36,
      );

      controls.update();
      renderer.render(scene, camera);

      // Project highlighted 3D sensor anchor onto 2D DOM leader pin
      if (
        cur.preset !== 'hero' &&
        pinCardRef.current &&
        pinDotRef.current &&
        pinRingRef.current &&
        pinLineRef.current
      ) {
        const vw = container.clientWidth || 380;
        const vh = container.clientHeight || 380;
        if (cur.preset === 'sensor') {
          sensorGroup.getWorldPosition(_projVec);
        } else if (cur.preset === 'breath') {
          memsDie.getWorldPosition(_projVec);
        } else if (cur.preset === 'clasp') {
          mountHaloMesh.getWorldPosition(_projVec);
        } else {
          wakeBtn.getWorldPosition(_projVec);
        }
        _projVec.project(camera);
        const dotX = Math.max(24, Math.min(vw - 24, (_projVec.x * 0.5 + 0.5) * vw));
        const dotY = Math.max(54, Math.min(vh - 132, (-_projVec.y * 0.5 + 0.5) * vh));

        const cardW = pinCardRef.current.offsetWidth || 240;
        const cardH = pinCardRef.current.offsetHeight || 52;
        const placeLeft = dotX > vw * 0.52;
        const cardX = Math.max(
          14,
          Math.min(vw - cardW - 14, placeLeft ? 14 : vw - cardW - 14),
        );
        const cardY = 52;
        const lineEndX = placeLeft ? cardX + cardW : cardX;
        const lineEndY = cardY + cardH * 0.5;

        pinCardRef.current.style.transform = `translate3d(${cardX}px, ${cardY}px, 0)`;
        pinDotRef.current.setAttribute('cx', dotX.toFixed(1));
        pinDotRef.current.setAttribute('cy', dotY.toFixed(1));
        pinRingRef.current.setAttribute('cx', dotX.toFixed(1));
        pinRingRef.current.setAttribute('cy', dotY.toFixed(1));
        pinLineRef.current.setAttribute('x1', lineEndX.toFixed(1));
        pinLineRef.current.setAttribute('y1', lineEndY.toFixed(1));
        pinLineRef.current.setAttribute('x2', dotX.toFixed(1));
        pinLineRef.current.setAttribute('y2', dotY.toFixed(1));
      }

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    };

    if (isSoftwareGl) {
      renderer.render(scene, camera);
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }

    return () => {
      isDisposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

      controls.dispose();
      geometriesToDispose.forEach((g) => g.dispose());
      materialsToDispose.forEach((m) => m.dispose());
      texturesToDispose.forEach((t) => t.dispose());
      envTex.dispose();
      renderer.dispose();

      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const currentMountSpec =
    MOUNT_OPTIONS.find((m) => m.id === mountMode) ?? MOUNT_OPTIONS[0];
  const activeSensorInfo = getPresetSensorInfo(activePreset, mountMode);
  const activePresetMeta = CAMERA_PRESETS[activePreset];

  return (
    <div className="relative w-full h-[400px] sm:h-[440px] lg:h-[470px] bg-gradient-to-b from-obsidian-900 via-obsidian-850 to-obsidian-950 overflow-hidden select-none">
      {/* Ambient Radial Accents */}
      <div className="pointer-events-none absolute -top-14 -left-14 w-48 h-48 rounded-full bg-emeraldGlow/10 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-12 -right-12 w-52 h-52 rounded-full bg-titaniumGold/10 blur-3xl" />

      {/* Top Stage Indicators */}
      <div className="absolute top-3.5 left-3.5 right-3.5 z-20 flex items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono font-medium text-slate-200 bg-[#070b0e]/90 border border-white/10">
          <View className="w-3.5 h-3.5 text-titaniumGold" aria-hidden="true" />
          <span>Screenless IK07 Puck · {currentMountSpec.shortLabel}</span>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
          {mountMode === 'helmet' && (
            <button
              type="button"
              onClick={() => setXRayHelmet((prev) => !prev)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-mono uppercase tracking-wide text-slate-200 bg-[#070b0e]/90 border border-white/10 hover:border-titaniumGold/40 transition-colors cursor-pointer"
            >
              {xRayHelmet ? (
                <Eye className="w-3 h-3 text-titaniumGold" aria-hidden="true" />
              ) : (
                <EyeOff className="w-3 h-3 text-slate-400" aria-hidden="true" />
              )}
              <span>{xRayHelmet ? 'X-Ray On' : 'Solid Shell'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setAutoOrbit((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-mono uppercase tracking-wide text-slate-200 bg-[#070b0e]/90 border border-white/10 hover:border-emeraldGlow/40 transition-colors cursor-pointer"
          >
            {autoOrbit ? (
              <RotateCw className="w-3 h-3 text-emeraldGlow" aria-hidden="true" />
            ) : (
              <RotateCcw className="w-3 h-3 text-slate-400" aria-hidden="true" />
            )}
            <span>{autoOrbit ? 'Kinetic Orbit On' : 'Manual Orbit'}</span>
          </button>
        </div>
      </div>

      {/* Live 3D-Projected Hardware / Sensor Callout Leader Pin */}
      {!webglError && activePreset !== 'hero' && (
        <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
          <svg className="w-full h-full" aria-hidden="true">
            <line
              ref={pinLineRef}
              x1="0"
              y1="0"
              x2="0"
              y2="0"
              stroke={activePresetMeta.accentHex}
              strokeWidth="1.5"
              strokeDasharray="4 3"
              strokeOpacity="0.85"
            />
            <circle
              ref={pinRingRef}
              cx="0"
              cy="0"
              r="9"
              fill="none"
              stroke={activePresetMeta.accentHex}
              strokeWidth="1.5"
              strokeOpacity="0.55"
            />
            <circle
              ref={pinDotRef}
              cx="0"
              cy="0"
              r="4"
              fill={activePresetMeta.accentHex}
            />
          </svg>

          <div
            ref={pinCardRef}
            className="absolute top-0 left-0 max-w-[260px] px-3 py-2 rounded-xl bg-[#070b0e]/92 backdrop-blur-sm border border-white/15 shadow-xl"
            style={{ transform: 'translate3d(14px, 52px, 0)' }}
          >
            <p className="text-[9px] font-mono tracking-wider text-slate-400 uppercase">
              Active Sensor · {activePresetMeta.label}
            </p>
            <p className={`text-[11px] font-mono font-semibold leading-tight mt-0.5 ${activePresetMeta.accentClass}`}>
              {activeSensorInfo.device}
            </p>
            <p className="text-[10px] text-slate-300 leading-snug mt-0.5">
              {activeSensorInfo.spec}
            </p>
          </div>
        </div>
      )}

      {/* Isolated WebGL Canvas Mount */}
      {!webglError ? (
        <div
          ref={mountRef}
          className="w-full h-full cursor-grab active:cursor-grabbing"
          aria-label="Interactive 3D JaanBand Core MK-IV screenless modular puck"
        />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center px-6 text-center">
          <div className="w-24 h-24 rounded-full border-4 border-emeraldGlow/40 bg-obsidian-800 flex items-center justify-center mb-3">
            <View className="w-9 h-9 text-emeraldGlow" />
          </div>
          <p className="text-sm font-semibold text-white">JaanBand Core MK-IV (Screenless)</p>
          <p className="text-xs text-slate-400 mt-1 max-w-xs">
            {currentMountSpec.label} — {currentMountSpec.spec}
          </p>
        </div>
      )}

      {/* Collapsible Bottom Control Dock (Mount Switcher + Camera + Explode) */}
      <div className="absolute bottom-3 left-3 right-3 z-20 flex flex-col items-center gap-1.5 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-1 rounded-full bg-[#070b0e]/92 border border-white/10 p-1 shadow-lg">
          {MOUNT_OPTIONS.map((opt) => {
            const active = mountMode === opt.id;
            const Icon =
              opt.id === 'helmet'
                ? HardHat
                : opt.id === 'bicep'
                  ? Shield
                  : Watch;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeMountMode(opt.id)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono transition-colors cursor-pointer ${
                  active
                    ? 'bg-titaniumGold/20 text-titaniumGold border border-titaniumGold/40'
                    : 'text-slate-300 hover:text-white border border-transparent'
                }`}
                title={opt.spec}
              >
                <Icon className="w-3 h-3" aria-hidden="true" />
                <span>{opt.shortLabel}</span>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setHudCollapsed((c) => !c)}
          className="pointer-events-auto inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#070b0e]/90 border border-white/10 text-[10px] font-mono text-slate-300 hover:text-white transition-colors cursor-pointer"
          aria-expanded={!hudCollapsed}
        >
          {hudCollapsed ? (
            <>
              <ChevronUp className="w-3 h-3" aria-hidden="true" />
              <span>Studio Controls</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3 h-3" aria-hidden="true" />
              <span>Hide Controls</span>
            </>
          )}
        </button>

        {!hudCollapsed && (
          <div className="pointer-events-auto w-full max-w-[468px] rounded-2xl bg-[#070b0e]/92 border border-white/10 p-1.5 flex items-center justify-between gap-1.5 shadow-xl">
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
              {(Object.keys(CAMERA_PRESETS) as CameraPreset[]).map((presetKey) => {
                const isActive = activePreset === presetKey;
                return (
                  <button
                    key={presetKey}
                    type="button"
                    onClick={() => triggerPreset(presetKey)}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-mono whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-emeraldGlow/15 text-emeraldGlow border border-emeraldGlow/35'
                        : 'text-slate-300 hover:text-white hover:bg-white/5 border border-transparent'
                    }`}
                  >
                    {CAMERA_PRESETS[presetKey].label}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onToggleExploded}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-mono whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                exploded
                  ? 'bg-titaniumGold/20 text-titaniumGold border border-titaniumGold/40'
                  : 'bg-obsidian-800 text-slate-200 border border-white/10 hover:border-white/20'
              }`}
              title="Pop out core puck & inspect internal PCB, Li-Po & IP68 gasket"
            >
              <Layers className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{exploded ? 'Seat Puck' : 'Pop Puck'}</span>
            </button>
          </div>
        )}

        {hudCollapsed && (
          <div className="pointer-events-none px-3 py-1 rounded-full bg-[#070b0e]/85 border border-white/10 flex items-center gap-1.5">
            <Touchpad className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            <span className="text-[10px] font-mono tracking-wider text-slate-300 uppercase">
              Drag to Orbit &amp; Inspect
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
