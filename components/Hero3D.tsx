"use client";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { useInView } from "@/lib/useInView";
import SceneBoundary from "./SceneBoundary";

const LidarScene = dynamic(() => import("./LidarScene"), { ssr: false });

export default function Hero3D() {
  const ref = useRef<HTMLElement>(null);
  const visible = useInView(ref);
  const [still, setStill] = useState(false);

  useEffect(() => {
    setStill(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }, []);

  return (
    <section id="hero" ref={ref} className="relative h-[92svh] min-h-[520px] w-full overflow-hidden bg-[#020617]">
      <div className="absolute inset-0 cursor-grab active:cursor-grabbing">
        <SceneBoundary>
          <LidarScene paused={still} visible={visible} />
        </SceneBoundary>
      </div>
      <div className="pointer-events-none absolute inset-x-0 top-0 h-1/4 bg-gradient-to-b from-[#020617] to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-48 bg-gradient-to-b from-transparent to-[#020617]" />
      <h1 className="hero-title pointer-events-none absolute inset-x-0 top-[22%] select-none text-center font-bold tracking-tight text-white">
        Human.
      </h1>
    </section>
  );
}
