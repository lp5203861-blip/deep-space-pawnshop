/**
 * Interactive Three.js 3D Counter Inspection Workbench — Full 10-Model Sculta Edition
 * Features:
 *  - All 10 watertight Sculta .glb props parsed in-memory via GLTFLoader.parse() (zero HTTP 403/CORS)
 *  - 360° OrbitControls rotation & zoom + calibrated brass pedestal + X-Ray wireframe
 *  - Clickable 3D Micro-Inspection Flaw Hotspots (THREE.Raycaster):
 *    Rotate the 3D prop to spot subtle glowing damage/counterfeit/contraband beacons right on the mesh,
 *    click directly on the 3D beacon to expose the flaw and slash the seller's price!
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { EMBEDDED_GLB_BASE64 } from './modelsBundle.mjs';

export const SCULTA_SHOWCASE_MODELS = [
  { id: 'energy_cell', label: '能量电池', url: './models/energy_cell.glb', tag: '114KB' },
  { id: 'water_purifier', label: '净水器', url: './models/water_purifier.glb', tag: '185KB' },
  { id: 'smuggler_bay', label: '走私暗格', url: './models/smuggler_bay.glb', tag: '125KB' },
  { id: 'immunivax', label: '免疫针剂', url: './models/immunivax.glb', tag: '84KB' },
  { id: 'station_water', label: '净水瓶', url: './models/station_water.glb', tag: '48KB' },
  { id: 'decker_smg', label: '德克冲锋枪', url: './models/decker_smg.glb', tag: '67KB' },
  { id: 'supply_crate', label: '加密补给箱', url: './models/supply_crate.glb', tag: '71KB' },
  { id: 'chem_flask', label: '化学反应台', url: './models/chem_flask.glb', tag: '51KB' },
  { id: 'rat_cage', label: '赛博鼠笼', url: './models/rat_cage.glb', tag: '71KB' },
  { id: 'dna_splicer', label: '基因改造仪', url: './models/dna_splicer.glb', tag: '96KB' },
];

export function resolveModelForItem(item) {
  if (!item) return SCULTA_SHOWCASE_MODELS[0];
  if (item.model3d) {
    const exact = SCULTA_SHOWCASE_MODELS.find(m => m.id === item.model3d);
    if (exact) return exact;
  }
  if (item.isWater || item.sprite === 'water' || item.sprite === 'soda') return SCULTA_SHOWCASE_MODELS.find(m => m.id === 'station_water');
  if (item.isWeapon || item.sprite === 'gun') return SCULTA_SHOWCASE_MODELS.find(m => m.id === 'decker_smg');
  if (item.isCrate || item.sprite === 'crate') return SCULTA_SHOWCASE_MODELS.find(m => m.id === 'supply_crate');
  if (item.isChem) return SCULTA_SHOWCASE_MODELS.find(m => m.id === 'chem_flask');
  if (item.sprite === 'rat') return SCULTA_SHOWCASE_MODELS.find(m => m.id === 'rat_cage');
  if (item.isBio) return SCULTA_SHOWCASE_MODELS.find(m => m.id === 'dna_splicer');
  if (item.sprite === 'syringe' || item.category === 'medical') return SCULTA_SHOWCASE_MODELS.find(m => m.id === 'immunivax');
  if (item.isContraband) return SCULTA_SHOWCASE_MODELS.find(m => m.id === 'smuggler_bay');
  return SCULTA_SHOWCASE_MODELS[0];
}

const gltfCache = new Map();
const loader = new GLTFLoader();

function base64ToArrayBuffer(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

function loadGlbCached(modelId, fallbackUrl) {
  const key = modelId || fallbackUrl;
  if (gltfCache.has(key)) return gltfCache.get(key).then(scene => scene.clone(true));
  const promise = new Promise((resolve, reject) => {
    const b64 = EMBEDDED_GLB_BASE64[modelId];
    if (b64) {
      loader.parse(base64ToArrayBuffer(b64), '', (gltf) => resolve(gltf.scene), (err) => reject(err));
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
    this.hotspotsGroup = null;
    this.hotspotMeshes = [];
    this.onHotspotClick = null;
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    this.pointerDownPos = null;
    this.currentModelUrl = null;
    this.currentItemMeta = null;
    this.autoRotate = true;
    this.wireframe = false;
    this.scanPulse = 0;
    this.scanColor = 0x38b29a;
    this.laserPlane = null;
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

    this.scene.add(new THREE.HemisphereLight(0xf2e6d0, 0x26221d, 0.95));

    const keyLight = new THREE.DirectionalLight(0xffd796, 1.85);
    keyLight.position.set(3.2, 4.5, 3.0);
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x45ccb3, 1.1);
    rimLight.position.set(-3.5, 2.2, -2.8);
    this.scene.add(rimLight);

    const underFill = new THREE.PointLight(0xe8a838, 0.55, 8);
    underFill.position.set(0, 0.35, 2.2);
    this.scene.add(underFill);

    this.inspectSpot = new THREE.SpotLight(0xfff1cc, 0.0, 10, Math.PI / 5, 0.45);
    this.inspectSpot.position.set(0.6, 3.2, 1.8);
    this.scene.add(this.inspectSpot);

    // Calibrated gunmetal & brass inspection pedestal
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

    this.modelRoot = new THREE.Group();
    this.scene.add(this.modelRoot);

    this.hotspotsGroup = new THREE.Group();
    this.scene.add(this.hotspotsGroup);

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
  }

  setHotspotHandler(fn) {
    this.onHotspotClick = fn;
  }

  _bindPointerEvents(dom) {
    dom.addEventListener('pointerdown', (e) => {
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
    });

    dom.addEventListener('pointermove', (e) => {
      if (this.hotspotMeshes.length === 0) return;
      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObjects(this.hotspotMeshes, false);
      dom.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
    });

    dom.addEventListener('pointerup', (e) => {
      if (!this.pointerDownPos || this.hotspotMeshes.length === 0) return;
      const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      this.pointerDownPos = null;
      if (dist > 6) return; // Was an orbit drag, not a click!

      const rect = dom.getBoundingClientRect();
      this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.pointer, this.camera);
      const hits = this.raycaster.intersectObjects(this.hotspotMeshes, false);
      if (hits.length > 0 && this.onHotspotClick) {
        const hitData = hits[0].object.userData;
        this.onHotspotClick(hitData.toolId, hitData.label);
      }
    });
  }

  mount(containerEl) {
    if (!containerEl) return;
    this.container = containerEl;

    if (!this.renderer) {
      try {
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

        this.controls.addEventListener('start', () => {
          if (this.autoRotate) {
            this.autoRotate = false;
            this.controls.autoRotate = false;
          }
        });

        this._bindPointerEvents(this.renderer.domElement);
      } catch (err) {
        console.warn('[3D Workbench] WebGL unavailable:', err);
        containerEl.innerHTML = '<div style="display:flex;height:100%;align-items:center;justify-content:center;color:#9d9382;font-size:12px;font-family:monospace;">WebGL 3D 视口在当前预览环境受限（2D 像素柜台与核心玩法仍可完整运行）</div>';
        return;
      }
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
    const h = Math.max(185, Math.floor(rect.height));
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
    if (this.laserPlane) this.laserPlane.material.color.setHex(this.scanColor);
    this._rebuildHotspots();
    this._applyDiagnosticMaterials();
  }

  _rebuildHotspots() {
    while (this.hotspotsGroup.children.length > 0) {
      this.hotspotsGroup.remove(this.hotspotsGroup.children[0]);
    }
    this.hotspotMeshes = [];

    const item = this.currentItemMeta;
    if (!item) return;

    const specs = [];
    if (item.isDamaged) {
      specs.push({ toolId: 'magnifier', label: '封条破损点', pos: [0.44, 0.66, 0.28], color: item.inspected?.magnifier ? 0xff5a36 : 0xe8a838, revealed: Boolean(item.inspected?.magnifier) });
    }
    if (item.isFake) {
      specs.push({ toolId: 'serial', label: '伪造序列号刻印', pos: [-0.42, 0.54, -0.34], color: item.inspected?.serial ? 0xff2a20 : 0xf0c24b, revealed: Boolean(item.inspected?.serial) });
    }
    if (item.isContraband || (item.isStolen && item.heat > 0)) {
      specs.push({ toolId: 'contraband', label: item.isContraband ? '违禁品标记' : '赃物热源点', pos: [0.05, 0.88, -0.38], color: 0xff382e, revealed: Boolean(item.inspected?.contraband) });
    }

    for (const s of specs) {
      const beacon = new THREE.Mesh(
        new THREE.OctahedronGeometry(s.revealed ? 0.11 : 0.085, 0),
        new THREE.MeshBasicMaterial({ color: s.color, transparent: true, opacity: s.revealed ? 0.95 : 0.72 })
      );
      beacon.position.set(s.pos[0], s.pos[1], s.pos[2]);
      beacon.userData = { toolId: s.toolId, label: s.label, revealed: s.revealed };
      this.hotspotsGroup.add(beacon);
      this.hotspotMeshes.push(beacon);

      const halo = new THREE.Mesh(
        new THREE.TorusGeometry(0.15, 0.012, 8, 24),
        new THREE.MeshBasicMaterial({ color: s.color, transparent: true, opacity: 0.65 })
      );
      halo.position.copy(beacon.position);
      halo.userData = { isHalo: true };
      this.hotspotsGroup.add(halo);
    }
  }

  getActiveHotspotHint() {
    const item = this.currentItemMeta;
    if (!item) return null;
    const unfound = [];
    if (item.isDamaged && !item.inspected?.magnifier) unfound.push('破损裂纹');
    if (item.isFake && !item.inspected?.serial) unfound.push('伪造码');
    if ((item.isContraband || (item.isStolen && item.heat > 0)) && !item.inspected?.contraband) unfound.push('热源标记');
    return unfound.length > 0 ? `🎯 旋转3D模型寻找并点击表面破绽点 (${unfound.length})` : null;
  }

  async setModel(modelDefOrUrl, itemMeta = null) {
    const modelId = typeof modelDefOrUrl === 'object' ? modelDefOrUrl?.id : null;
    const url = typeof modelDefOrUrl === 'object' ? modelDefOrUrl?.url : modelDefOrUrl;
    const cacheKey = modelId || url;
    this.currentItemMeta = itemMeta;
    this._rebuildHotspots();

    if (this.currentModelUrl === cacheKey && this.modelRoot.children.length > 0) {
      this._applyDiagnosticMaterials();
      return;
    }
    this.currentModelUrl = cacheKey;
    const token = ++this.loadToken;

    try {
      const meshGroup = await loadGlbCached(modelId, url);
      if (token !== this.loadToken || this.disposed) return;

      while (this.modelRoot.children.length > 0) {
        this.modelRoot.remove(this.modelRoot.children[0]);
      }

      const box = new THREE.Box3().setFromObject(meshGroup);
      const size = new THREE.Vector3();
      box.getSize(size);

      const maxDim = Math.max(size.x, size.y, size.z, 0.001);
      meshGroup.scale.setScalar(1.28 / maxDim);

      const scaledBox = new THREE.Box3().setFromObject(meshGroup);
      const scaledCenter = new THREE.Vector3();
      scaledBox.getCenter(scaledCenter);
      meshGroup.position.x -= scaledCenter.x;
      meshGroup.position.z -= scaledCenter.z;
      meshGroup.position.y -= scaledBox.min.y;

      meshGroup.traverse((child) => {
        if (child.isMesh && child.material) {
          child.material = child.material.clone();
          child.userData.origEmissive = child.material.emissive ? child.material.emissive.clone() : new THREE.Color(0x000000);
          child.userData.origEmissiveIntensity = child.material.emissiveIntensity ?? 1.0;
        }
      });

      this.modelRoot.add(meshGroup);

      const finalBox = new THREE.Box3().setFromObject(this.modelRoot);
      const finalCenter = new THREE.Vector3();
      finalBox.getCenter(finalCenter);
      if (this.controls) {
        this.controls.target.set(0, Math.max(0.35, finalCenter.y), 0);
        this.controls.update();
      }
      this._applyDiagnosticMaterials();
    } catch (err) {
      console.warn('[3D Workbench] Failed to load GLB:', cacheKey, err);
    }
  }

  _applyDiagnosticMaterials() {
    const item = this.currentItemMeta;
    const inspected = item?.inspected || {};
    const showFake = Boolean(inspected.serial && item?.isFake);
    const showHeat = Boolean(inspected.contraband && (item?.isContraband || item?.heat > 0));

    if (this.inspectSpot) {
      this.inspectSpot.intensity = inspected.magnifier ? 2.6 : 0.0;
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

    if (this.controls) this.controls.update();

    if (this.laserPlane && this.scanPulse > 0) {
      this.scanPulse = Math.max(0, this.scanPulse - dt * 0.85);
      const progress = 1.0 - this.scanPulse;
      this.laserPlane.position.y = 0.04 + Math.sin(progress * Math.PI) * 1.18;
      this.laserPlane.material.opacity = Math.sin(progress * Math.PI) * 0.62;
    } else if (this.laserPlane) {
      this.laserPlane.material.opacity = 0;
    }

    for (const child of this.hotspotsGroup.children) {
      if (child.userData.isHalo) {
        child.lookAt(this.camera.position);
        const s = 1.0 + Math.sin(t * 6.0) * 0.16;
        child.scale.setScalar(s);
      } else {
        child.rotation.y = t * 2.4;
        child.rotation.x = t * 1.3;
      }
    }

    if (this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera);
    }
  }
}
