/**
 * Interactive Three.js 3D Counter Inspection Workbench for Deep Space Pawnshop.
 * Loads real Sculta-built .glb meshes (with procedural Three.js fallback),
 * supports 360° OrbitControls rotation & zoom, turntable mode, wireframe X-Ray,
 * and live tool-driven 3D diagnostic effects:
 *   - Tool 1 (Magnifier): Warm inspection spotlight + glowing crimson crack ring if damaged
 *   - Tool 2 (Serial): Animated laser sweep plane + counterfeit wireframe flash if fake
 *   - Tool 3 (Purity): Translucent teal purity highlight tint
 *   - Tool 4 (Heat/Contraband): Infrared emissive heat glow proportional to item.heat
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { EMBEDDED_GLB_BASE64 } from './modelsBundle.mjs';

export const SCULTA_SHOWCASE_MODELS = [
  { id: 'energy_cell', label: '能量电池', url: './models/energy_cell.glb', tag: '114KB GLB' },
  { id: 'water_purifier', label: '多级净水器', url: './models/water_purifier.glb', tag: '185KB GLB' },
  { id: 'smuggler_bay', label: '走私者暗格', url: './models/smuggler_bay.glb', tag: '125KB GLB' },
  { id: 'immunivax', label: '免疫疫苗针剂', url: './models/immunivax.glb', tag: '84KB GLB' },
  { id: 'station_water', label: '空间站净水瓶', url: './models/station_water.glb', tag: '48KB GLB' },
];

/**
 * Map any game item archetype to the closest Sculta GLB model.
 */
export function resolveModelForItem(item) {
  if (!item) return SCULTA_SHOWCASE_MODELS[0];
  if (item.isWater || item.sprite === 'water' || item.sprite === 'soda') {
    return SCULTA_SHOWCASE_MODELS.find(m => m.id === 'station_water');
  }
  if (item.sprite === 'syringe' || item.category === 'medical') {
    return SCULTA_SHOWCASE_MODELS.find(m => m.id === 'immunivax');
  }
  if (item.sprite === 'battery' || item.category === 'tech') {
    return SCULTA_SHOWCASE_MODELS.find(m => m.id === 'energy_cell');
  }
  if (item.isContraband || item.category === 'contraband') {
    return SCULTA_SHOWCASE_MODELS.find(m => m.id === 'smuggler_bay');
  }
  return SCULTA_SHOWCASE_MODELS.find(m => m.id === 'water_purifier');
}

const gltfCache = new Map();
const loader = new GLTFLoader();

function base64ToArrayBuffer(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes.buffer;
}

function loadGlbCached(modelId, fallbackUrl) {
  const key = modelId || fallbackUrl;
  if (gltfCache.has(key)) {
    return gltfCache.get(key).then(scene => scene.clone(true));
  }
  const promise = new Promise((resolve, reject) => {
    const b64 = EMBEDDED_GLB_BASE64[modelId];
    if (b64) {
      const buf = base64ToArrayBuffer(b64);
      loader.parse(buf, '', (gltf) => resolve(gltf.scene), (err) => reject(err));
    } else {
      loader.load(fallbackUrl, (gltf) => resolve(gltf.scene), undefined, (err) => reject(err));
    }
  });
  gltfCache.set(key, promise);
  return promise.then(scene => scene.clone(true));
}

export class Pawnshop3DWorkbench {
  constructor() {
    this.container = null;
    this.renderer = null;
    this.scene = null;
    this.camera = null;
    this.controls = null;
    this.modelRoot = null;
    this.currentModelUrl = null;
    this.currentItemMeta = null;
    this.autoRotate = true;
    this.wireframe = false;
    this.scanPulse = 0; // >0 triggers laser sweep animation
    this.scanColor = 0x38b29a;
    this.laserPlane = null;
    this.flawRing = null;
    this.inspectSpot = null;
    this.rafId = null;
    this.clock = new THREE.Clock();
    this.disposed = false;
    this.loadToken = 0;
    this._initScene();
  }

  _initScene() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x13110f);

    this.camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.05, 50);
    this.camera.position.set(2.35, 1.75, 2.55);

    // Industrial pawnshop desk lighting: warm tungsten key + oxidized teal rim + hemisphere fill
    const hemi = new THREE.HemisphereLight(0xf2e6d0, 0x26221d, 0.95);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xffd796, 1.85);
    keyLight.position.set(3.2, 4.5, 3.0);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x45ccb3, 1.1);
    rimLight.position.set(-3.5, 2.2, -2.8);
    this.scene.add(rimLight);

    const underFill = new THREE.PointLight(0xe8a838, 0.55, 8);
    underFill.position.set(0, 0.35, 2.2);
    this.scene.add(underFill);

    // Magnifier high-intensity desk spotlight (boosted when tool 1 active)
    this.inspectSpot = new THREE.SpotLight(0xfff1cc, 0.0, 10, Math.PI / 5, 0.45);
    this.inspectSpot.position.set(0.6, 3.2, 1.8);
    this.scene.add(this.inspectSpot);

    // Heavy gunmetal calibrated turntable pedestal
    const pedestalGroup = new THREE.Group();
    const baseDisk = new THREE.Mesh(
      new THREE.CylinderGeometry(1.18, 1.26, 0.09, 48),
      new THREE.MeshStandardMaterial({ color: 0x221f1b, metalness: 0.78, roughness: 0.46 })
    );
    baseDisk.position.y = -0.045;
    pedestalGroup.add(baseDisk);

    const brassRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.16, 0.014, 12, 64),
      new THREE.MeshStandardMaterial({ color: 0xc99136, metalness: 0.85, roughness: 0.3 })
    );
    brassRing.rotation.x = Math.PI / 2;
    brassRing.position.y = 0.002;
    pedestalGroup.add(brassRing);

    const innerRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.72, 0.006, 8, 48),
      new THREE.MeshStandardMaterial({ color: 0x38b29a, metalness: 0.4, roughness: 0.4, transparent: true, opacity: 0.45 })
    );
    innerRing.rotation.x = Math.PI / 2;
    innerRing.position.y = 0.004;
    pedestalGroup.add(innerRing);

    this.scene.add(pedestalGroup);

    // Container for normalized loaded GLB model
    this.modelRoot = new THREE.Group();
    this.scene.add(this.modelRoot);

    // Laser scanner sweep ring (visible during tool 2/3/4 scans)
    const laserGeom = new THREE.RingGeometry(0.1, 1.08, 48);
    const laserMat = new THREE.MeshBasicMaterial({
      color: 0x38b29a,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
    });
    this.laserPlane = new THREE.Mesh(laserGeom, laserMat);
    this.laserPlane.rotation.x = Math.PI / 2;
    this.laserPlane.position.y = 0.5;
    this.scene.add(this.laserPlane);

    // Flaw / anomaly indicator ring (highlights damaged seal or counterfeit alert)
    const flawGeom = new THREE.TorusGeometry(0.32, 0.018, 12, 36);
    const flawMat = new THREE.MeshBasicMaterial({
      color: 0xff3b2f,
      transparent: true,
      opacity: 0.0,
    });
    this.flawRing = new THREE.Mesh(flawGeom, flawMat);
    this.flawRing.position.set(0.28, 0.62, 0.36);
    this.scene.add(this.flawRing);
  }

  /**
   * Mount (or re-mount after DOM re-render) the persistent WebGL canvas cleanly.
   */
  mount(containerEl) {
    if (!containerEl) return;
    this.container = containerEl;

    if (!this.renderer) {
      this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'default' });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.15;
      this.renderer.domElement.className = 'workbench-3d-canvas';

      this.controls = new OrbitControls(this.camera, this.renderer.domElement);
      this.controls.enableDamping = true;
      this.controls.dampingFactor = 0.08;
      this.controls.enablePan = false;
      this.controls.minDistance = 1.25;
      this.controls.maxDistance = 5.2;
      this.controls.maxPolarAngle = Math.PI * 0.49;
      this.controls.target.set(0, 0.52, 0);
      this.controls.autoRotate = this.autoRotate;
      this.controls.autoRotateSpeed = 1.6;
      this.controls.update();

      // Pause auto-rotate automatically when user grabs the model to inspect closely
      this.controls.addEventListener('start', () => {
        if (this.autoRotate) {
          this.autoRotate = false;
          this.controls.autoRotate = false;
        }
      });
    }

    if (this.renderer.domElement.parentNode !== containerEl) {
      containerEl.innerHTML = '';
      containerEl.appendChild(this.renderer.domElement);
    }

    this.resize();
    if (!this.rafId) this._animate();
  }

  resize() {
    if (!this.container || !this.renderer || !this.camera) return;
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(260, Math.floor(rect.width));
    const h = Math.max(190, Math.floor(rect.height));
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  setAutoRotate(enabled) {
    this.autoRotate = Boolean(enabled);
    if (this.controls) this.controls.autoRotate = this.autoRotate;
  }

  setWireframe(enabled) {
    this.wireframe = Boolean(enabled);
    this._applyDiagnosticMaterials();
  }

  resetCamera() {
    if (!this.camera || !this.controls) return;
    this.camera.position.set(2.35, 1.75, 2.55);
    this.controls.target.set(0, 0.52, 0);
    this.controls.update();
  }

  triggerScan(toolId, item) {
    this.currentItemMeta = item || this.currentItemMeta;
    this.scanPulse = 1.0;
    if (toolId === 'magnifier') {
      this.scanColor = 0xe8a838;
      this.inspectSpot.intensity = 3.2;
    } else if (toolId === 'serial') {
      this.scanColor = item?.isFake ? 0xff3b2f : 0x38b29a;
    } else if (toolId === 'purity') {
      this.scanColor = 0x52e0c8;
    } else if (toolId === 'contraband') {
      this.scanColor = (item?.isContraband || item?.heat > 0) ? 0xff4433 : 0x38b29a;
    } else {
      this.scanColor = 0x38b29a;
    }
    if (this.laserPlane) {
      this.laserPlane.material.color.setHex(this.scanColor);
    }
    this._applyDiagnosticMaterials();
  }

  async setModel(modelDefOrUrl, itemMeta = null) {
    const modelId = typeof modelDefOrUrl === 'object' ? modelDefOrUrl?.id : null;
    const url = typeof modelDefOrUrl === 'object' ? modelDefOrUrl?.url : modelDefOrUrl;
    const cacheKey = modelId || url;
    this.currentItemMeta = itemMeta;
    if (this.currentModelUrl === cacheKey && this.modelRoot.children.length > 0) {
      this._applyDiagnosticMaterials();
      return;
    }
    this.currentModelUrl = cacheKey;
    const token = ++this.loadToken;

    try {
      const meshGroup = await loadGlbCached(modelId, url);
      if (token !== this.loadToken || this.disposed) return;

      // Clear previous model
      while (this.modelRoot.children.length > 0) {
        this.modelRoot.remove(this.modelRoot.children[0]);
      }

      // Normalize bounding box to fit nicely onto the 1.2m pedestal
      const box = new THREE.Box3().setFromObject(meshGroup);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);

      const maxDim = Math.max(size.x, size.y, size.z, 0.001);
      const targetSize = 1.28;
      const scale = targetSize / maxDim;
      meshGroup.scale.setScalar(scale);

      // Recompute after scaling to rest flush at y = 0 on pedestal
      const scaledBox = new THREE.Box3().setFromObject(meshGroup);
      const scaledCenter = new THREE.Vector3();
      scaledBox.getCenter(scaledCenter);
      meshGroup.position.x -= scaledCenter.x;
      meshGroup.position.z -= scaledCenter.z;
      meshGroup.position.y -= scaledBox.min.y;

      // Clone materials per instance so diagnostic tinting never mutates cached prototypes
      meshGroup.traverse((child) => {
        if (child.isMesh && child.material) {
          child.material = child.material.clone();
          child.userData.origEmissive = child.material.emissive ? child.material.emissive.clone() : new THREE.Color(0x000000);
          child.userData.origEmissiveIntensity = child.material.emissiveIntensity ?? 1.0;
        }
      });

      this.modelRoot.add(meshGroup);

      // Center orbit target on model vertical midpoint
      const finalBox = new THREE.Box3().setFromObject(this.modelRoot);
      const finalCenter = new THREE.Vector3();
      finalBox.getCenter(finalCenter);
      if (this.controls) {
        this.controls.target.set(0, Math.max(0.35, finalCenter.y), 0);
        this.controls.update();
      }
      this._applyDiagnosticMaterials();
    } catch (err) {
      console.warn('[3D Workbench] Failed to load GLB:', url, err);
    }
  }

  _applyDiagnosticMaterials() {
    const item = this.currentItemMeta;
    const inspected = item?.inspected || {};
    const showDamage = Boolean(inspected.magnifier && item?.isDamaged);
    const showFake = Boolean(inspected.serial && item?.isFake);
    const showHeat = Boolean(inspected.contraband && (item?.isContraband || item?.heat > 0));

    if (this.inspectSpot) {
      this.inspectSpot.intensity = inspected.magnifier ? 2.6 : 0.0;
    }

    if (this.flawRing) {
      this.flawRing.material.opacity = (showDamage || showFake) ? 0.92 : 0.0;
      this.flawRing.material.color.setHex(showFake ? 0xff2a20 : 0xff9d2e);
    }

    this.modelRoot.traverse((child) => {
      if (!child.isMesh || !child.material) return;
      child.material.wireframe = this.wireframe;
      if (child.material.emissive) {
        if (showHeat) {
          const heatStrength = item.isContraband ? 0.42 : Math.min(0.45, (item.heat / 100) * 0.42);
          child.material.emissive.setHex(0xd93526);
          child.material.emissiveIntensity = heatStrength;
        } else if (showFake) {
          child.material.emissive.setHex(0xaa241b);
          child.material.emissiveIntensity = 0.25;
        } else if (child.userData.origEmissive) {
          child.material.emissive.copy(child.userData.origEmissive);
          child.material.emissiveIntensity = child.userData.origEmissiveIntensity ?? 1.0;
        }
      }
    });
  }

  _animate() {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(() => this._animate());

    const dt = Math.min(0.05, this.clock.getDelta());
    const t = this.clock.elapsedTime;

    if (this.controls) {
      this.controls.update();
    }

    // Animate laser scan sweep plane
    if (this.laserPlane && this.scanPulse > 0) {
      this.scanPulse = Math.max(0, this.scanPulse - dt * 0.85);
      const progress = 1.0 - this.scanPulse;
      this.laserPlane.position.y = 0.04 + Math.sin(progress * Math.PI) * 1.18;
      this.laserPlane.material.opacity = Math.sin(progress * Math.PI) * 0.62;
    } else if (this.laserPlane) {
      this.laserPlane.material.opacity = 0;
    }

    // Subtle pulse on flaw indicator ring when damaged/fake flaw is exposed
    if (this.flawRing && this.flawRing.material.opacity > 0) {
      const s = 1.0 + Math.sin(t * 6.5) * 0.14;
      this.flawRing.scale.setScalar(s);
      this.flawRing.lookAt(this.camera.position);
    }

    if (this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera);
    }
  }
}
