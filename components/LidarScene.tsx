"use client";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { LidarSim } from "@/lib/lidarSim";
import CarModel from "./CarModel";

const BACKGROUND = "#020617";
const CAMERA: Record<"desktop" | "phone", [number, number, number]> = { desktop: [6, 7, 15], phone: [3.5, 11, 20] };
const TARGET: [number, number, number] = [0, 2, -9];

const pointVertex = /* glsl */ `
  attribute vec4 point;
  attribute float measuredAt;
  uniform float uTime;
  uniform float uScale;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float cls = point.w;
    float age = uTime - measuredAt;
    // Moving things keep only the latest sweep, otherwise they smear.
    float life = cls > 3.5 ? 0.15 : 0.85;
    vec3 color = vec3(0.10, 0.22, 0.38);
    float size = 0.055;
    if (cls > 4.5) { color = vec3(1.0, 0.72, 0.18); size = 0.11; }
    else if (cls > 3.5) { color = vec3(0.55, 0.90, 1.0); size = 0.065; }
    else if (cls > 2.5) { color = vec3(0.10, 0.62, 0.58); }
    else if (cls > 1.5) { color = mix(vec3(0.08, 0.30, 0.62), vec3(0.30, 0.75, 1.0), clamp(point.y / 9.0, 0.0, 1.0)); }
    else if (cls > 0.5) { color = vec3(0.62, 0.78, 0.92); }

    vec4 view = modelViewMatrix * vec4(point.xyz, 1.0);
    float sweep = cls > 3.5 ? 0.0 : smoothstep(0.05, 0.0, age) * 0.5;
    vColor = color + sweep * vec3(0.3, 0.6, 0.8);
    vAlpha = age < 0.0 || age > life ? 0.0 : 1.0 - smoothstep(life * 0.55, life, age);
    vAlpha *= 1.0 - smoothstep(45.0, 95.0, -view.z);
    // Let the viewer see past trees and walls right next to the camera.
    vAlpha *= mix(0.12, 1.0, smoothstep(5.0, 13.0, -view.z));
    gl_Position = vAlpha > 0.0 ? projectionMatrix * view : vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = clamp(size * uScale / -view.z, 1.4, 9.0);
  }
`;

const pointFragment = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    gl_FragColor = vec4(vColor, vAlpha * 0.9);
  }
`;

function markRange(attribute: THREE.BufferAttribute, start: number, count: number) {
  attribute.addUpdateRange(start * attribute.itemSize, count * attribute.itemSize);
  attribute.needsUpdate = true;
}

/** Everything here is in world coordinates, and the parent keeps the car at the origin. */
function PointCloud({ sim }: { sim: LidarSim }) {
  const { geometry, material } = useMemo(() => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("point", new THREE.BufferAttribute(sim.points, 4).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("measuredAt", new THREE.BufferAttribute(sim.times, 1).setUsage(THREE.DynamicDrawUsage));
    geometry.setDrawRange(0, sim.capacity);
    const material = new THREE.ShaderMaterial({
      vertexShader: pointVertex,
      fragmentShader: pointFragment,
      uniforms: { uTime: { value: 0 }, uScale: { value: 1 } },
      transparent: true,
      depthWrite: false,
    });
    return { geometry, material };
  }, [sim]);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  const lastHead = useRef(sim.head);
  useFrame(({ gl, camera }) => {
    material.uniforms.uTime.value = sim.time;
    material.uniforms.uScale.value = gl.domElement.height * 0.5 * (camera as THREE.PerspectiveCamera).projectionMatrix.elements[5];
    const from = lastHead.current;
    if (from === sim.head) return;
    lastHead.current = sim.head;
    for (const name of ["point", "measuredAt"]) {
      const attribute = geometry.getAttribute(name) as THREE.BufferAttribute;
      if (sim.head > from) markRange(attribute, from, sim.head - from);
      else {
        markRange(attribute, from, sim.capacity - from);
        if (sim.head > 0) markRange(attribute, 0, sim.head);
      }
    }
  });

  return <points geometry={geometry} material={material} frustumCulled={false} />;
}

/** Other cars only appear while the lidar is tracking them. */
function Traffic({ sim }: { sim: LidarSim }) {
  const group = useRef<THREE.Group>(null);
  useFrame(() => {
    sim.cars.forEach((car, i) => {
      const model = group.current?.children[i];
      if (!model) return;
      model.visible = sim.isTracked(car);
      model.position.set(car.x, 0, car.z);
      model.rotation.y = car.dir === -1 ? 0 : Math.PI;
    });
  });
  return (
    <group ref={group}>
      {sim.cars.map((_, i) => (
        <group key={i} visible={false}>
          <CarModel paint="#3b6ea5" />
        </group>
      ))}
    </group>
  );
}

function EgoCar({ sim }: { sim: LidarSim }) {
  return (
    <group position={[sim.ego.x, 0, 0]}>
      <CarModel paint="#e6edf5" />
      {/* Roof lidar */}
      <mesh position={[0, 1.55, 0.4]}>
        <cylinderGeometry args={[0.24, 0.3, 0.1, 28]} />
        <meshStandardMaterial color="#1e293b" roughness={0.5} />
      </mesh>
      <mesh position={[0, 1.7, 0.4]}>
        <cylinderGeometry args={[0.16, 0.16, 0.2, 28]} />
        <meshBasicMaterial color="#38bdf8" />
      </mesh>
    </group>
  );
}

function CameraRig({ orbit }: { orbit: boolean }) {
  const camera = useThree((s) => s.camera);
  const phone = useThree((s) => s.size.width < 640);
  useEffect(() => {
    camera.position.set(...CAMERA[phone ? "phone" : "desktop"]);
    camera.lookAt(...TARGET);
  }, [camera, phone]);
  // Touch drags must scroll the page, so orbiting is for mouse users only.
  return orbit ? <OrbitControls target={TARGET} enablePan={false} enableZoom={false} maxPolarAngle={1.45} /> : null;
}

function World({ sim, paused, orbit }: { sim: LidarSim; paused: boolean; orbit: boolean }) {
  const world = useRef<THREE.Group>(null);
  useFrame((_, delta) => {
    if (!paused) sim.step(Math.min(delta, 0.05));
    if (world.current) world.current.position.z = -sim.ego.z;
  }, -1);

  const onStreetClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6) return;
    sim.addHuman(e.point.x, sim.ego.z + e.point.z);
  };

  return (
    <>
      <CameraRig orbit={orbit} />
      <group ref={world}>
        <PointCloud sim={sim} />
        <Traffic sim={sim} />
      </group>
      <EgoCar sim={sim} />
      <mesh position={[0, 0, -20]} rotation={[-Math.PI / 2, 0, 0]} onClick={onStreetClick}>
        <planeGeometry args={[24, 110]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </>
  );
}

export default function LidarScene({ paused, visible }: { paused: boolean; visible: boolean }) {
  const touch = useMemo(() => window.matchMedia("(pointer: coarse)").matches, []);
  const sim = useMemo(() => {
    const next = touch ? new LidarSim({ columns: 480, beams: 36, capacity: 120_000 }) : new LidarSim();
    // Start with a full scan instead of an empty street.
    for (let i = 0; i < 60; i++) next.step(1 / 60);
    return next;
  }, [touch]);

  return (
    <Canvas
      camera={{ position: CAMERA.desktop, fov: 50, near: 0.5, far: 200 }}
      dpr={[1, 1.75]}
      frameloop={visible ? "always" : "never"}
      style={{ touchAction: "pan-y" }}
      aria-hidden
    >
      <color attach="background" args={[BACKGROUND]} />
      <hemisphereLight args={["#dbeafe", "#0f2038", 1.6]} />
      <directionalLight position={[6, 12, 8]} intensity={2.2} />
      <World sim={sim} paused={paused} orbit={!touch} />
    </Canvas>
  );
}
