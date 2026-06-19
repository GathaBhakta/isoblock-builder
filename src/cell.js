import * as THREE from 'three';
import { HEIGHT_FACTORS, adjustLightness } from './utils.js';

export function cubeHeightPx(level, cellSize) {
  if (level === 0) return cellSize * 0.1;
  return HEIGHT_FACTORS[level] * cellSize;
}

export function sphereRiseY(level, cellSize) {
  // sphere center Y: radius + level-based lift
  return cellSize / 2 + level * (cellSize * 0.25);
}

export function makeCubeMaterials(color) {
  // BoxGeometry face order: +x, -x, +y, -y, +z, -z
  // Camera in ISO/3D mode looks from +X+Z corner.
  // Visible faces: +x (right from viewer), +y (top), +z (left from viewer)
  // Spec: top = base, left = -20%, right = -35%
  const top   = new THREE.Color(color);
  const left  = new THREE.Color(adjustLightness(color, -0.20)); // +z face, appears left
  const right = new THREE.Color(adjustLightness(color, -0.35)); // +x face, appears right

  return [
    new THREE.MeshBasicMaterial({ color: right }), // +x
    new THREE.MeshBasicMaterial({ color: left }),  // -x
    new THREE.MeshBasicMaterial({ color: top }),   // +y top
    new THREE.MeshBasicMaterial({ color: left }),  // -y bottom
    new THREE.MeshBasicMaterial({ color: left }),  // +z
    new THREE.MeshBasicMaterial({ color: right }), // -z
  ];
}

export function buildCubeMesh(col, row, data, cellSize) {
  const { h = 0, color = '#9A8AB0' } = data;
  const s = cellSize;
  const height = cubeHeightPx(h, s);

  const geo = new THREE.BoxGeometry(s, height, s);
  const mesh = new THREE.Mesh(geo, makeCubeMaterials(color));
  mesh.position.set(col * s + s / 2, height / 2, row * s + s / 2);
  mesh.userData = { col, row, isCellMesh: true };
  return mesh;
}

export function buildSphereMesh(col, row, data, cellSize) {
  const { h = 0, color = '#9A8AB0' } = data;
  const s = cellSize;
  const r = s / 2;
  const cy = sphereRiseY(h, s);

  const geo = new THREE.SphereGeometry(r, 16, 12);
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color) });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(col * s + s / 2, cy, row * s + s / 2);
  mesh.userData = { col, row, isCellMesh: true };
  return mesh;
}

export function buildGhostCube(col, row, cellSize, opacity) {
  const s = cellSize;
  const h = HEIGHT_FACTORS[5] * s; // max height ghost
  const geo = new THREE.BoxGeometry(s * 0.96, h, s * 0.96);
  const mat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0x8888aa),
    transparent: true,
    opacity,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(col * s + s / 2, h / 2, row * s + s / 2);
  return mesh;
}

export function buildHighlight(col, row, data, cellSize) {
  const { h = 0, shape = 'cube' } = data;
  const s = cellSize;
  let geo;
  if (shape === 'sphere') {
    geo = new THREE.SphereGeometry(s / 2 * 1.08, 16, 12);
  } else {
    const ht = cubeHeightPx(h, s);
    geo = new THREE.BoxGeometry(s + 2, ht + 2, s + 2);
  }
  const edges = new THREE.EdgesGeometry(geo);
  const mat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 });
  const line = new THREE.LineSegments(edges, mat);

  if (shape === 'sphere') {
    const cy = sphereRiseY(h, s);
    line.position.set(col * s + s / 2, cy, row * s + s / 2);
  } else {
    const ht = cubeHeightPx(h, s);
    line.position.set(col * s + s / 2, ht / 2, row * s + s / 2);
  }
  geo.dispose(); // EdgesGeometry made a copy
  return line;
}

export function disposeMesh(mesh) {
  if (!mesh) return;
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  mats.forEach(m => m?.dispose());
  mesh.geometry?.dispose();
}
