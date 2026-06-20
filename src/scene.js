import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import {
  buildCubeMesh, buildSphereMesh,
  buildGhostCube, buildHighlight,
  disposeMesh,
} from './cell.js';

const DEG = Math.PI / 180;
const ANIM_MS = 400;

function easeInOut(t) {
  return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t;
}

export class IsoScene {
  constructor(container, grid) {
    this.container = container;
    this.grid = grid;
    this.viewMode = 'iso';
    this.fillMode = false;
    this.bgOpacity = 0.20;
    this.bgColor = '#F2EDE4';

    this._selectedKeys = new Set();
    this._cellMeshMap = new Map(); // "col,row" → Mesh
    this._highlightGroup = new THREE.Group();
    this._cellGroup     = new THREE.Group();
    this._ghostGroup    = new THREE.Group();
    this._hoverLiftGroup = new THREE.Group();
    this._clickLiftGroup = new THREE.Group();

    this._camAnim = null;
    this._clock = new THREE.Clock();

    this._hoverMesh = null;
    this._painting  = false;
    this._paintAction = null;

    // Hover/click lift state (set by app when in scroll tab)
    this._hoverLiftKey = null;           // "col,row" currently lift-previewed
    this._clickedKeys  = new Set();      // keys toggled by click lift
    this.hoverLiftConfig = null;         // { lift, cells } | null
    this.clickLiftConfig = null;         // { lift, cells } | null

    // Middle-mouse orbit
    this._orbitDrag = null;              // { x, y } while dragging

    // Mini viewports
    this._miniR    = null;               // [WebGLRenderer, WebGLRenderer]
    this._miniCams = null;               // { '2d', 'iso', '3d' }

    this.onCellInteract  = null; // (col, row, action, isShift, fromMesh) => void
    this.onHover         = null; // ({col,row}|null) => void
    this.onMiniViewClick = null; // (mode) => void

    this._init();
  }

  _init() {
    this._setupRenderer();
    this._setupScene();
    this._setupCameras();
    this._setupMiniViews();
    this._setupControls();
    this._bindEvents();
    this._rebuild();
    this._animate();
  }

  _setupRenderer() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(window.devicePixelRatio);
    this.renderer.setClearColor(new THREE.Color(this.bgColor));
    this.container.appendChild(this.renderer.domElement);
    this._resize();
  }

  _setupScene() {
    this.scene = new THREE.Scene();
    this.scene.add(this._cellGroup);
    this.scene.add(this._ghostGroup);
    this.scene.add(this._hoverLiftGroup);
    this.scene.add(this._clickLiftGroup);
    this.scene.add(this._highlightGroup);

    // Ground plane (invisible, for raycasting)
    const groundGeo = new THREE.PlaneGeometry(100000, 100000);
    const groundMat = new THREE.MeshBasicMaterial({ visible: false, side: THREE.DoubleSide });
    this._ground = new THREE.Mesh(groundGeo, groundMat);
    this._ground.rotation.x = -Math.PI / 2;
    this._ground.position.y = -0.01;
    this.scene.add(this._ground);

    // Hover indicator (unit box, scaled per use)
    const hvGeo = new THREE.BoxGeometry(1, 1, 1);
    const hvMat = new THREE.MeshBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0.12, depthWrite: false,
    });
    this._hoverMesh = new THREE.Mesh(hvGeo, hvMat);
    this._hoverMesh.visible = false;
    this.scene.add(this._hoverMesh);

    this._buildGridLines();
  }

  _buildGridLines() {
    if (this._gridLines) {
      this.scene.remove(this._gridLines);
      this._gridLines.geometry.dispose();
      this._gridLines.material.dispose();
    }
    const { cols, rows, cellSize } = this.grid;
    const s = cellSize;
    const w = cols * s, d = rows * s;
    const pts = [];
    for (let c = 0; c <= cols; c++) {
      pts.push(new THREE.Vector3(c * s, 0, 0), new THREE.Vector3(c * s, 0, d));
    }
    for (let r = 0; r <= rows; r++) {
      pts.push(new THREE.Vector3(0, 0, r * s), new THREE.Vector3(w, 0, r * s));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color: 0x888888, transparent: true, opacity: 0.20 });
    this._gridLines = new THREE.LineSegments(geo, mat);
    this.scene.add(this._gridLines);

    // Ground quad (flat fill under grid)
    if (this._groundQuad) {
      this.scene.remove(this._groundQuad);
      this._groundQuad.geometry.dispose();
    }
    const bgHex = parseInt(this.bgColor.replace('#', ''), 16);
    const qGeo = new THREE.PlaneGeometry(w, d);
    const qMat = new THREE.MeshBasicMaterial({ color: bgHex });
    this._groundQuad = new THREE.Mesh(qGeo, qMat);
    this._groundQuad.rotation.x = -Math.PI / 2;
    this._groundQuad.position.set(w / 2, -0.02, d / 2);
    this.scene.add(this._groundQuad);
  }

  _setupCameras() {
    const aspect = this._aspect();
    const frust = this._frustum();

    this.orthoCamera = new THREE.OrthographicCamera(
      -frust * aspect / 2, frust * aspect / 2,
      frust / 2, -frust / 2,
      0.1, 50000
    );

    this.perspCamera = new THREE.PerspectiveCamera(45, aspect, 0.1, 50000);

    this._applyCameraForMode(this.viewMode, true);
  }

  _setupControls() {
    this.controls = new OrbitControls(this.perspCamera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.minPolarAngle = 5 * DEG;
    this.controls.maxPolarAngle = 85 * DEG;
    this.controls.enabled = false;
    this._syncControlsTarget();
  }

  _syncControlsTarget() {
    const { x, z } = this.grid.center;
    this.controls.target.set(x, 0, z);
  }

  _bindEvents() {
    this._resizeFn = () => this._resize();
    window.addEventListener('resize', this._resizeFn);

    const el = this.renderer.domElement;

    el.addEventListener('pointerdown', e => {
      if (e.button === 1) {
        e.preventDefault();
        this._orbitDrag = { x: e.clientX, y: e.clientY };
        el.setPointerCapture(e.pointerId);
        // Suspend OrbitControls in 3D mode so they don't fight
        if (this.viewMode === '3d') this.controls.enabled = false;
        return;
      }
      this._onPointerDown(e);
    });

    el.addEventListener('pointermove', e => {
      if (this._orbitDrag) { this._doOrbit(e); return; }
      this._onPointerMove(e);
    });

    el.addEventListener('pointerup', e => {
      if (e.button === 1) {
        this._orbitDrag = null;
        if (this.viewMode === '3d') this.controls.enabled = true;
        return;
      }
      this._painting = false;
    });

    el.addEventListener('contextmenu', e => this._onContextMenu(e));
  }

  _doOrbit(e) {
    const dx = e.clientX - this._orbitDrag.x;
    const dy = e.clientY - this._orbitDrag.y;
    this._orbitDrag = { x: e.clientX, y: e.clientY };

    const cam    = this._activeCamera;
    const { x: cx, z: cz } = this.grid.center;
    const target = this._currentLookAt?.clone() ?? new THREE.Vector3(cx, 0, cz);

    const offset   = cam.position.clone().sub(target);
    const spherical = new THREE.Spherical().setFromVector3(offset);
    spherical.theta -= dx * 0.007;
    spherical.phi   = Math.max(0.05, Math.min(Math.PI * 0.48, spherical.phi + dy * 0.007));

    offset.setFromSpherical(spherical);
    cam.position.copy(target).add(offset);
    cam.lookAt(target);
    cam.updateProjectionMatrix();
    this._currentLookAt = target.clone();
  }

  // ─── CAMERA ─────────────────────────────────────────────────────────────────

  _aspect() {
    return (this.container.clientWidth || 1) / (this.container.clientHeight || 1);
  }

  _frustum() {
    const { cols, rows, cellSize } = this.grid;
    const s = cellSize;
    if (this.viewMode === '2d') return Math.max(cols * s, rows * s) * 1.3;
    // ISO: diamond projection is wider than the grid's bounding box
    return (cols + rows) * s * 0.85;
  }

  _camTargetForMode(mode) {
    const { x, z } = this.grid.center;
    const { cols, rows, cellSize } = this.grid;
    const s = cellSize;
    const D = Math.max(cols, rows) * s;

    if (mode === '2d') {
      return {
        position: new THREE.Vector3(x, D * 3, z),
        lookAt: new THREE.Vector3(x, 0, z),
        up: new THREE.Vector3(0, 0, -1),
      };
    }
    if (mode === 'iso') {
      // True isometric: camera along (1,1,1) direction from target
      // elevation ≈ 35.26°, azimuth = 45°
      const dist = D * 1.5;
      return {
        // Y = dist gives true isometric elevation (arctan(1/√2) ≈ 35.26°)
      position: new THREE.Vector3(x + dist, dist, z + dist),
        lookAt: new THREE.Vector3(x, 0, z),
        up: new THREE.Vector3(0, 1, 0),
      };
    }
    // 3d / orbit
    return {
      position: new THREE.Vector3(x + D * 1.2, D * 0.9, z + D * 1.2),
      lookAt: new THREE.Vector3(x, 0, z),
      up: new THREE.Vector3(0, 1, 0),
    };
  }

  _applyCameraForMode(mode, instant = false, fromPos = null, fromLookAt = null) {
    const target = this._camTargetForMode(mode);
    const cam = mode === '3d' ? this.perspCamera : this.orthoCamera;

    if (instant) {
      cam.position.copy(target.position);
      cam.up.copy(target.up);
      cam.lookAt(target.lookAt);
      cam.updateProjectionMatrix();
      this._currentLookAt = target.lookAt.clone();
      return;
    }

    const from = {
      position: fromPos ?? cam.position.clone(),
      lookAt: fromLookAt ?? (this._currentLookAt?.clone() ?? target.lookAt.clone()),
    };

    this._camAnim = {
      from,
      to: { position: target.position, lookAt: target.lookAt, up: target.up },
      elapsed: 0,
      mode,
    };

    // Snap the incoming camera to current position so no jump on type switch
    cam.position.copy(from.position);
    cam.up.copy(target.up);
    cam.lookAt(from.lookAt);
    cam.updateProjectionMatrix();
  }

  _tickCamAnim(delta) {
    if (!this._camAnim) return;
    const anim = this._camAnim;
    anim.elapsed += delta * 1000;
    const t = easeInOut(Math.min(1, anim.elapsed / ANIM_MS));

    const cam = anim.mode === '3d' ? this.perspCamera : this.orthoCamera;
    cam.position.lerpVectors(anim.from.position, anim.to.position, t);

    const lookAt = new THREE.Vector3().lerpVectors(anim.from.lookAt, anim.to.lookAt, t);
    this._currentLookAt = lookAt.clone();
    cam.up.copy(anim.to.up);
    cam.lookAt(lookAt);
    cam.updateProjectionMatrix();

    if (t >= 1) this._camAnim = null;
  }

  get _activeCamera() {
    return this.viewMode === '3d' ? this.perspCamera : this.orthoCamera;
  }

  // ─── RESIZE ─────────────────────────────────────────────────────────────────

  _resize() {
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h);
    if (!this.orthoCamera) return; // cameras not yet initialized
    const aspect = w / h;
    const frust = this._frustum();
    this.orthoCamera.left = -frust * aspect / 2;
    this.orthoCamera.right = frust * aspect / 2;
    this.orthoCamera.top = frust / 2;
    this.orthoCamera.bottom = -frust / 2;
    this.orthoCamera.updateProjectionMatrix();
    this.perspCamera.aspect = aspect;
    this.perspCamera.updateProjectionMatrix();
  }

  // ─── GRID REBUILD ────────────────────────────────────────────────────────────

  // cellsMap: optional Map<"col,row", cellData>; defaults to this.grid.cells
  _rebuild(cellsMap = null) {
    this._clearGroup(this._cellGroup);
    this._clearGroup(this._ghostGroup);
    this._clearGroup(this._hoverLiftGroup);
    this._clearGroup(this._clickLiftGroup);
    this._cellMeshMap.clear();
    this._hoverLiftKey = null;

    const source = cellsMap ?? this.grid.cells;
    this._lastSource = source;
    const s = this.grid.cellSize;
    const { cols, rows } = this.grid;

    // Ghost fill for empty cells
    if (this.fillMode) {
      for (let c = 0; c < cols; c++) {
        for (let r = 0; r < rows; r++) {
          if (!source.has(`${c},${r}`)) {
            this._ghostGroup.add(buildGhostCube(c, r, s, this.bgOpacity));
          }
        }
      }
    }

    // Cell meshes
    for (const [k, data] of source) {
      const [col, row] = k.split(',').map(Number);
      if (col >= cols || row >= rows) continue;
      const mesh = (data.shape === 'sphere')
        ? buildSphereMesh(col, row, data, s)
        : buildCubeMesh(col, row, data, s);
      this._cellGroup.add(mesh);
      this._cellMeshMap.set(k, mesh);
    }

    this._rebuildHighlights();
  }

  _rebuildHighlights() {
    this._clearGroup(this._highlightGroup);
    for (const key of this._selectedKeys) {
      const [col, row] = key.split(',').map(Number);
      // Look up data from whatever was last rendered
      const mesh = this._cellMeshMap.get(key);
      if (mesh) {
        // Rebuild highlight based on cell mesh's current position/userData
        const data = this._lastSource?.get(key) ?? this.grid.get(col, row);
        if (data) this._highlightGroup.add(buildHighlight(col, row, data, this.grid.cellSize));
      }
    }
  }

  _clearGroup(group) {
    while (group.children.length) {
      const m = group.children[0];
      disposeMesh(m);
      group.remove(m);
    }
  }

  // ─── INTERACTION ────────────────────────────────────────────────────────────

  _raycastCell(event) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const nx = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(nx, ny), this._activeCamera);

    // Hit existing cell meshes first
    const meshHits = raycaster.intersectObjects(this._cellGroup.children, false);
    if (meshHits.length > 0) {
      const { col, row } = meshHits[0].object.userData;
      if (col !== undefined) return { col, row, fromMesh: true };
    }

    // Fall back to ground plane
    const groundHits = raycaster.intersectObject(this._ground);
    if (groundHits.length > 0) {
      const pt = groundHits[0].point;
      const s = this.grid.cellSize;
      const col = Math.floor(pt.x / s);
      const row = Math.floor(pt.z / s);
      if (this.grid.inBounds(col, row)) return { col, row };
    }

    return null;
  }

  _onPointerDown(e) {
    if (this.viewMode === '3d') return;
    if (e.button !== 0) return;
    const hit = this._raycastCell(e);
    if (hit) {
      this._painting = true;
      this._paintAction = 'set';
      if (this.onCellInteract) this.onCellInteract(hit.col, hit.row, 'click', e.shiftKey, hit.fromMesh);
    } else {
      // Click on empty area → deselect
      if (!e.shiftKey) this.clearSelection();
    }
  }

  _onPointerMove(e) {
    const hit = this._raycastCell(e);

    // Update hover overlay (always)
    if (hit && this.viewMode !== '3d') {
      const s = this.grid.cellSize;
      const cellData = this._lastSource?.get(`${hit.col},${hit.row}`);
      const ht = cellData ? (cellData.h > 0 ? cellData.h * s * 0.5 : s * 0.1) : s * 0.1;
      this._hoverMesh.scale.set(s, ht + 2, s);
      this._hoverMesh.position.set(hit.col * s + s / 2, ht / 2, hit.row * s + s / 2);
      this._hoverMesh.visible = true;
      this.renderer.domElement.style.cursor = 'crosshair';
    } else {
      this._hoverMesh.visible = false;
      this.renderer.domElement.style.cursor = this.viewMode === '3d' ? 'grab' : 'default';
    }

    // Hover lift effect (scroll tab only, display-only)
    if (hit && this.hoverLiftConfig?.lift > 0) {
      this._applyHoverLift(hit.col, hit.row);
    } else if (this._hoverLiftKey) {
      this._clearHoverLift();
    }

    if (this.onHover) this.onHover(hit);

    // Paint drag
    if (this._painting && this.viewMode !== '3d' && hit) {
      if (this.onCellInteract) this.onCellInteract(hit.col, hit.row, 'click', false, hit.fromMesh);
    }
  }

  _onContextMenu(e) {
    e.preventDefault();
    if (this.viewMode === '3d') return;
    const hit = this._raycastCell(e);
    if (hit && this.onCellInteract) this.onCellInteract(hit.col, hit.row, 'delete', false);
  }

  // ─── SELECTION ───────────────────────────────────────────────────────────────

  selectCell(col, row, additive = false) {
    if (!additive) this._selectedKeys.clear();
    const key = `${col},${row}`;
    if (additive && this._selectedKeys.has(key)) {
      this._selectedKeys.delete(key);
    } else {
      this._selectedKeys.add(key);
    }
    this._rebuildHighlights();
    return [...this._selectedKeys];
  }

  clearSelection() {
    this._selectedKeys.clear();
    this._rebuildHighlights();
  }

  get selectedKeys() { return [...this._selectedKeys]; }

  // ─── PUBLIC API ──────────────────────────────────────────────────────────────

  setViewMode(mode) {
    // Capture current camera state BEFORE updating viewMode
    const activeCam  = this.viewMode === '3d' ? this.perspCamera : this.orthoCamera;
    const fromPos    = activeCam.position.clone();
    const fromLookAt = this._currentLookAt?.clone() ?? this._camTargetForMode(mode).lookAt.clone();

    this.viewMode = mode;
    this.controls.enabled = (mode === '3d');
    if (mode === '3d') {
      this._syncControlsTarget();
      this.controls.update();
    }
    this._hoverMesh.visible = false;
    this._applyCameraForMode(mode, false, fromPos, fromLookAt);
    this._resize();

    // Update which modes the mini views display
    const others = ['2d', 'iso', '3d'].filter(m => m !== mode);
    others.forEach((m, i) => {
      const el = document.getElementById(`mini-label-${i}`);
      if (el) el.textContent = m.toUpperCase();
    });
  }

  setBackground(hex) {
    this.bgColor = hex;
    this.renderer.setClearColor(new THREE.Color(hex));
    if (this._groundQuad) this._groundQuad.material.color.set(hex);
    this._miniR?.forEach(r => r.setClearColor(new THREE.Color(hex)));
  }

  setFillMode(on, opacityPercent) {
    this.fillMode = on;
    if (opacityPercent !== undefined) this.bgOpacity = opacityPercent / 100;
    this._rebuild();
  }

  rebuildForGridChange() {
    this._clearGroup(this._cellGroup);
    this._clearGroup(this._ghostGroup);
    this._cellMeshMap.clear();
    this._buildGridLines();
    this._resize();
    this._applyCameraForMode(this.viewMode, true);
    this._syncControlsTarget();
    this._updateMiniCameras();
    this._rebuild();
  }

  rebuildCells() {
    this._rebuild();
  }

  // ─── PHASE 2: RENDER FROM MAP ────────────────────────────────────────────────

  renderFromMap(cellsMap) {
    this._rebuild(cellsMap);
  }

  // ─── PHASE 2: HOVER LIFT ─────────────────────────────────────────────────────

  _applyHoverLift(col, row) {
    const key = `${col},${row}`;
    if (this._hoverLiftKey === key) return; // already applied
    this._clearHoverLift();

    const { cells, lift } = this.hoverLiftConfig;
    const data = cells?.get(key);
    if (!data) return;

    const orig = this._cellMeshMap.get(key);
    if (orig) orig.visible = false;

    const liftedData = { ...data, h: Math.min(5, data.h + lift) };
    const s = this.grid.cellSize;
    const mesh = liftedData.shape === 'sphere'
      ? buildSphereMesh(col, row, liftedData, s)
      : buildCubeMesh(col, row, liftedData, s);
    this._hoverLiftGroup.add(mesh);
    this._hoverLiftKey = key;
  }

  _clearHoverLift() {
    if (!this._hoverLiftKey) return;
    const orig = this._cellMeshMap.get(this._hoverLiftKey);
    if (orig) orig.visible = true;
    this._clearGroup(this._hoverLiftGroup);
    this._hoverLiftKey = null;
  }

  // ─── PHASE 2: CLICK LIFT ─────────────────────────────────────────────────────

  toggleClickLift(col, row) {
    const key = `${col},${row}`;
    if (this._clickedKeys.has(key)) {
      this._clickedKeys.delete(key);
    } else {
      this._clickedKeys.add(key);
    }
    this._rebuildClickLifts();
  }

  clearClickLifts() {
    this._clickedKeys.clear();
    this._clearGroup(this._clickLiftGroup);
    for (const [, mesh] of this._cellMeshMap) mesh.visible = true;
  }

  _rebuildClickLifts() {
    this._clearGroup(this._clickLiftGroup);
    if (!this.clickLiftConfig) return;
    const { cells, lift } = this.clickLiftConfig;
    const s = this.grid.cellSize;

    for (const key of this._clickedKeys) {
      const [col, row] = key.split(',').map(Number);
      const data = cells?.get(key);
      if (!data || lift <= 0) continue;

      const orig = this._cellMeshMap.get(key);
      if (orig) orig.visible = false;

      const liftedData = { ...data, h: Math.min(5, data.h + lift) };
      const mesh = liftedData.shape === 'sphere'
        ? buildSphereMesh(col, row, liftedData, s)
        : buildCubeMesh(col, row, liftedData, s);
      this._clickLiftGroup.add(mesh);
    }
  }

  // ─── MINI VIEWPORTS ──────────────────────────────────────────────────────────

  _setupMiniViews() {
    const divs = [document.getElementById('mini-0'), document.getElementById('mini-1')];
    if (!divs[0]) return;

    const W = 160, H = 100, aspect = W / H;
    const f = this._frustum();

    this._miniCams = {
      '2d':  (() => {
        const c = new THREE.OrthographicCamera(-f*aspect/2, f*aspect/2, f/2, -f/2, 0.1, 50000);
        return c;
      })(),
      'iso': (() => {
        const c = new THREE.OrthographicCamera(-f*aspect/2, f*aspect/2, f/2, -f/2, 0.1, 50000);
        return c;
      })(),
      '3d':  new THREE.PerspectiveCamera(45, aspect, 0.1, 50000),
    };

    // Position all three mini cameras
    ['2d', 'iso', '3d'].forEach(m => {
      const t   = this._camTargetForMode(m);
      const cam = this._miniCams[m];
      cam.position.copy(t.position);
      cam.up.copy(t.up);
      cam.lookAt(t.lookAt);
      cam.updateProjectionMatrix();
    });

    // Create renderers and insert into DOM before the label span
    this._miniR = divs.map((div, i) => {
      const r = new THREE.WebGLRenderer({ antialias: false });
      r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      r.setSize(W, H);
      r.setClearColor(new THREE.Color(this.bgColor));
      div.insertBefore(r.domElement, div.firstChild);
      return r;
    });

    // Click to switch main view
    divs.forEach((div, i) => {
      div.addEventListener('click', () => {
        const modes = ['2d', 'iso', '3d'].filter(m => m !== this.viewMode);
        if (this.onMiniViewClick) this.onMiniViewClick(modes[i]);
      });
    });
  }

  _renderMiniViews() {
    if (!this._miniR) return;
    const modes = ['2d', 'iso', '3d'].filter(m => m !== this.viewMode);
    modes.forEach((mode, i) => {
      this._miniR[i].setClearColor(new THREE.Color(this.bgColor));
      this._miniR[i].render(this.scene, this._miniCams[mode]);
    });
  }

  _updateMiniCameras() {
    if (!this._miniCams) return;
    const aspect = 160 / 100;
    const f = this._frustum();
    ['2d', 'iso'].forEach(m => {
      const cam = this._miniCams[m];
      cam.left   = -f * aspect / 2;
      cam.right  =  f * aspect / 2;
      cam.top    =  f / 2;
      cam.bottom = -f / 2;
      const t = this._camTargetForMode(m);
      cam.position.copy(t.position);
      cam.up.copy(t.up);
      cam.lookAt(t.lookAt);
      cam.updateProjectionMatrix();
    });
    const t3 = this._camTargetForMode('3d');
    this._miniCams['3d'].position.copy(t3.position);
    this._miniCams['3d'].up.copy(t3.up);
    this._miniCams['3d'].lookAt(t3.lookAt);
    this._miniCams['3d'].updateProjectionMatrix();

    // Update label text to reflect current viewMode
    const others = ['2d', 'iso', '3d'].filter(m => m !== this.viewMode);
    others.forEach((m, i) => {
      const el = document.getElementById(`mini-label-${i}`);
      if (el) el.textContent = m.toUpperCase();
    });
  }

  // ─── RENDER LOOP ─────────────────────────────────────────────────────────────

  _animate() {
    this._rafId = requestAnimationFrame(() => this._animate());
    const delta = this._clock.getDelta();
    this._tickCamAnim(delta);
    if (this.viewMode === '3d') this.controls.update();
    this.renderer.render(this.scene, this._activeCamera);
    this._renderMiniViews();
  }

  dispose() {
    cancelAnimationFrame(this._rafId);
    window.removeEventListener('resize', this._resizeFn);
    this.controls.dispose();
    this.renderer.dispose();
  }
}
