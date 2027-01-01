"use client";
import { useMemo } from "react";
import * as THREE from "three";

/** Shapes a side profile (x forward, y up) into a car panel facing -z. */
function panel(shape: THREE.Shape, width: number, bevel: number, bend: (p: THREE.Vector3) => void) {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: width - bevel * 2,
    bevelEnabled: bevel > 0,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelOffset: -bevel,
    bevelSegments: 5,
    curveSegments: 20,
  });
  geometry.translate(0, 0, -(width - bevel * 2) / 2);
  geometry.rotateY(Math.PI / 2);
  const position = geometry.getAttribute("position");
  const p = new THREE.Vector3();
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i);
    bend(p);
    position.setXYZ(i, p.x, p.y, p.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

const WHEEL_X = [1.38, -1.36];
const WHEEL_RADIUS = 0.34;

function build() {
  const body = new THREE.Shape();
  body.moveTo(-2.15, 0.3);
  for (const x of [...WHEEL_X].reverse()) {
    body.lineTo(x - 0.42, 0.24);
    body.absarc(x, 0.34, 0.42, Math.PI, 0, true);
    body.lineTo(x + 0.42, 0.24);
  }
  body.lineTo(2.1, 0.26);
  body.quadraticCurveTo(2.26, 0.36, 2.22, 0.56);
  body.quadraticCurveTo(2.14, 0.72, 1.75, 0.78);
  body.quadraticCurveTo(1.3, 0.88, 0.85, 0.93);
  body.lineTo(-1.55, 0.99);
  body.quadraticCurveTo(-2.1, 1.0, -2.2, 0.9);
  body.quadraticCurveTo(-2.28, 0.6, -2.15, 0.3);

  const glass = new THREE.Shape();
  glass.moveTo(1.05, 0.88);
  glass.bezierCurveTo(0.65, 1.14, 0.4, 1.38, 0.0, 1.43);
  glass.bezierCurveTo(-0.6, 1.49, -1.15, 1.36, -1.85, 0.94);
  glass.lineTo(1.05, 0.88);

  const roof = new THREE.Shape();
  roof.moveTo(0.2, 1.4);
  roof.bezierCurveTo(-0.1, 1.5, -0.75, 1.51, -1.1, 1.37);
  roof.bezierCurveTo(-0.7, 1.46, -0.1, 1.45, 0.2, 1.4);

  // Narrower at the nose and tail, and leaning in toward the roof.
  const bend = (p: THREE.Vector3) => {
    const end = Math.abs(p.z) / 2.25;
    p.x *= 1 - 0.16 * end ** 4;
    if (p.y > 0.7) p.x *= 1 - 0.36 * (p.y - 0.7);
  };
  const tire = new THREE.CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, 0.22, 28).rotateZ(Math.PI / 2);
  const rim = new THREE.CylinderGeometry(0.21, 0.21, 0.23, 20).rotateZ(Math.PI / 2);
  return {
    body: panel(body, 1.86, 0.09, bend),
    glass: panel(glass, 1.74, 0.05, bend),
    roof: panel(roof, 1.66, 0, bend),
    tire,
    rim,
    lamp: new THREE.CapsuleGeometry(0.035, 0.3, 4, 8).rotateZ(Math.PI / 2),
  };
}

let shared: ReturnType<typeof build> | null = null;

/** A plain sedan, pointing toward -z. Every car reuses the same geometry. */
export default function CarModel({ paint, opacity = 1 }: { paint: string; opacity?: number }) {
  const parts = useMemo(() => (shared ??= build()), []);
  const ghost = opacity < 1;
  const fade = { transparent: ghost, opacity };
  return (
    <group dispose={null}>
      <mesh geometry={parts.body}>
        <meshStandardMaterial color={paint} roughness={0.38} metalness={0.25} {...fade} />
      </mesh>
      <mesh geometry={parts.glass}>
        <meshStandardMaterial color="#0b1626" roughness={0.12} metalness={0.5} {...fade} />
      </mesh>
      <mesh geometry={parts.roof}>
        <meshStandardMaterial color={paint} roughness={0.38} metalness={0.25} side={THREE.DoubleSide} {...fade} />
      </mesh>
      {WHEEL_X.flatMap((z) =>
        [-0.8, 0.8].map((x) => (
          <group key={`${x}${z}`} position={[x, WHEEL_RADIUS, -z]}>
            <mesh geometry={parts.tire}>
              <meshStandardMaterial color="#0a0f18" roughness={0.9} {...fade} />
            </mesh>
            <mesh geometry={parts.rim}>
              <meshStandardMaterial color="#8fa3ba" roughness={0.35} metalness={0.6} {...fade} />
            </mesh>
          </group>
        )),
      )}
      {[-0.55, 0.55].map((x) => (
        <group key={x}>
          <mesh geometry={parts.lamp} position={[x, 0.66, -2.13]}>
            <meshBasicMaterial color="#f0f9ff" {...fade} />
          </mesh>
          <mesh geometry={parts.lamp} position={[x, 0.82, 2.2]}>
            <meshBasicMaterial color="#f43f5e" {...fade} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
