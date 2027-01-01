"use client";
import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { visited } from "@/lib/places";
import { useInView } from "@/lib/useInView";
import SceneBoundary from "./SceneBoundary";

const GlobeScene = dynamic(() => import("./GlobeScene"), { ssr: false });

export default function GlobeSection({ id = "places" }: { id?: string }) {
  const frame = useRef<HTMLDivElement>(null);
  const near = useInView(frame, "600px");
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (near) setLoaded(true);
  }, [near]);
  return (
    <section id={id} className="relative mx-auto max-w-6xl px-6 py-20">
      <h2 className="text-2xl md:text-3xl font-semibold mb-6 text-white tracking-tight">Places I&#39;ve Been</h2>
      <div ref={frame} className="relative h-[60vh] w-full rounded-2xl border border-slate-800/70 bg-slate-900/40 overflow-hidden">
        <SceneBoundary fallback={<p className="p-6 text-slate-300">{visited.map((v) => v.name).join(" · ")}</p>}>
        {loaded && <GlobeScene active={near} />}
        </SceneBoundary>
        {/* Bottom gradient */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-b from-transparent to-[#020617]" />
      </div>
    </section>
  );
}
