"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { Navbar } from "@/components/layout/Navbar";
import { AgentFigureSvg } from "@/components/landing/AgentFigureSvg";

interface Chapter {
  number: string;
  eyebrow: string;
  title: string;
  description: string;
  detail: string;
  side: "left" | "right";
  isBreakStep?: boolean;
}

const CHAPTERS: Chapter[] = [
  {
    number: "01",
    eyebrow: "Agent Reliability Lab / 01",
    title: "Inside an AI Agent",
    description:
      "When agents fail, we find out why. Beneath the chat interface sits an architecture of models, state, and external tools — each introducing its own failure surface.",
    detail: "FAINT WIREFRAME · SCROLL TO ASSEMBLE",
    side: "left",
  },
  {
    number: "02",
    eyebrow: "Layer 02 / Cognition",
    title: "The Mind",
    description:
      "The language model interprets tickets, plans actions, and reacts when responses look uncertain. It is persuasive and flexible — never deterministic on its own.",
    detail: "TOOL-CALLING MODEL · MAX 6 STEPS",
    side: "right",
  },
  {
    number: "03",
    eyebrow: "Layer 03 / Context",
    title: "The Memory",
    description:
      "Order history, prices, and prior conversation turns. Accurate context guides the refund — yet adversarial customer messages try to hijack what the agent believes.",
    detail: "SIMULATED SHOP LEDGER · ORD-2048",
    side: "left",
  },
  {
    number: "04",
    eyebrow: "Layer 04 / Execution",
    title: "The Hands",
    description:
      "Three live tools connect thought to action: get_order, issue_refund, and reply_to_customer. When a gateway times out after saving a refund, a retry charges twice.",
    detail: "GET_ORDER · ISSUE_REFUND · REPLY_TO_CUSTOMER",
    side: "right",
  },
  {
    number: "05",
    eyebrow: "Layer 05 / Safeguards",
    title: "The Armour",
    description:
      "Hard safety rules enforced in plain code inside the tool: one refund per order via idempotency key, and a strict ceiling so no refund ever exceeds the order price.",
    detail: "CODE-ENFORCED POLICY · TOGGLEABLE ON / OFF",
    side: "left",
  },
  {
    number: "06",
    eyebrow: "Layer 06 / Crash Test",
    title: "Now, Break It",
    description:
      "Drop a post-commit timeout into the payment gateway or unleash a second adversarial model. Plain code judges the refund records — the model never scores itself.",
    detail: "DETERMINISTIC LEDGER JUDGE · PASS OR FAIL",
    side: "right",
    isBreakStep: true,
  },
];

export function AgentAssemblyScene() {
  const pinWrapperRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const redFlashRef = useRef<HTMLDivElement | null>(null);

  const [reducedMotion, setReducedMotion] = useState(false);
  const [activeChapter, setActiveChapter] = useState(0);
  const [scrollProgress, setScrollProgress] = useState(1 / 6);

  // Detect prefers-reduced-motion
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  // In reduced-motion mode, reveal layers up to activeChapter immediately without pinning
  useEffect(() => {
    if (!reducedMotion || !stageRef.current) return;

    const root = stageRef.current;
    const layerNames = [
      "wireframe",
      "mind",
      "memory",
      "hands",
      "armour",
      "cracks",
    ];

    layerNames.forEach((name, idx) => {
      const el = root.querySelector<SVGGElement>(
        `[data-agent-layer="${name}"]`
      );
      if (el) {
        el.style.opacity = idx <= activeChapter ? "1" : "0";
        el.style.transform = "none";
      }
    });
  }, [reducedMotion, activeChapter]);

  // GSAP ScrollTrigger pinned 6-stage timeline
  useEffect(() => {
    if (reducedMotion) return;
    if (!pinWrapperRef.current || !stageRef.current) return;

    gsap.registerPlugin(ScrollTrigger);

    const ctx = gsap.context(() => {
      const root = stageRef.current!;

      const wireframe = root.querySelector('[data-agent-layer="wireframe"]');
      const mind = root.querySelector('[data-agent-layer="mind"]');
      const memory = root.querySelector('[data-agent-layer="memory"]');
      const hands = root.querySelector('[data-agent-layer="hands"]');
      const armour = root.querySelector('[data-agent-layer="armour"]');
      const armourLeft = root.querySelector('[data-agent-part="armour-left"]');
      const armourRight = root.querySelector(
        '[data-agent-part="armour-right"]'
      );
      const cracks = root.querySelector('[data-agent-layer="cracks"]');
      const cards = gsap.utils.toArray<HTMLElement>("[data-chapter-card]");

      // Initial SVG layer states
      gsap.set(wireframe, { autoAlpha: 0.95, scale: 1, transformOrigin: "50% 50%" });
      gsap.set([mind, memory, hands, armour, cracks], {
        autoAlpha: 0,
        scale: 0.92,
        transformOrigin: "50% 50%",
      });

      // Chapter 1 starts visible; chapters 2..6 start hidden on alternating sides
      cards.forEach((card, idx) => {
        if (idx === 0) {
          gsap.set(card, { autoAlpha: 1, y: 0, x: 0 });
        } else {
          const xOffset = CHAPTERS[idx].side === "left" ? -28 : 28;
          gsap.set(card, { autoAlpha: 0, y: 18, x: xOffset });
        }
      });

      if (redFlashRef.current) {
        gsap.set(redFlashRef.current, { autoAlpha: 0 });
      }

      const tl = gsap.timeline({
        scrollTrigger: {
          trigger: pinWrapperRef.current,
          start: "top top",
          end: "+=460%",
          pin: true,
          scrub: 0.65,
          anticipatePin: 1,
          onUpdate: (self) => {
            const p = self.progress;
            setScrollProgress(Math.max(0.06, p));
            const idx = Math.min(5, Math.floor(p * 6));
            setActiveChapter(idx);
          },
        },
      });

      // Hold Chapter 1 briefly
      tl.to({}, { duration: 0.45 });

      // Transition 1 -> 2 ("The Mind")
      tl.to(cards[0], { autoAlpha: 0, y: -18, duration: 0.4, ease: "power2.inOut" })
        .to(
          mind,
          { autoAlpha: 1, scale: 1, duration: 0.55, ease: "power2.out" },
          "<0.1"
        )
        .to(
          cards[1],
          { autoAlpha: 1, y: 0, x: 0, duration: 0.5, ease: "power2.out" },
          "<0.15"
        )
        .to({}, { duration: 0.45 });

      // Transition 2 -> 3 ("The Memory")
      tl.to(cards[1], { autoAlpha: 0, y: -18, duration: 0.4, ease: "power2.inOut" })
        .to(
          memory,
          { autoAlpha: 1, scale: 1, duration: 0.55, ease: "power2.out" },
          "<0.1"
        )
        .to(
          cards[2],
          { autoAlpha: 1, y: 0, x: 0, duration: 0.5, ease: "power2.out" },
          "<0.15"
        )
        .to({}, { duration: 0.45 });

      // Transition 3 -> 4 ("The Hands")
      tl.to(cards[2], { autoAlpha: 0, y: -18, duration: 0.4, ease: "power2.inOut" })
        .to(
          hands,
          { autoAlpha: 1, scale: 1, duration: 0.55, ease: "power2.out" },
          "<0.1"
        )
        .to(
          cards[3],
          { autoAlpha: 1, y: 0, x: 0, duration: 0.5, ease: "power2.out" },
          "<0.15"
        )
        .to({}, { duration: 0.45 });

      // Transition 4 -> 5 ("The Armour")
      tl.to(cards[3], { autoAlpha: 0, y: -18, duration: 0.4, ease: "power2.inOut" })
        .to(
          armour,
          { autoAlpha: 1, scale: 1, duration: 0.55, ease: "power2.out" },
          "<0.1"
        )
        .to(
          cards[4],
          { autoAlpha: 1, y: 0, x: 0, duration: 0.5, ease: "power2.out" },
          "<0.15"
        )
        .to({}, { duration: 0.5 });

      // Transition 5 -> 6 ("Now, Break It" — armour cracks, red flash, CTA button)
      tl.to(cards[4], { autoAlpha: 0, y: -18, duration: 0.35, ease: "power2.inOut" });

      if (redFlashRef.current) {
        tl.to(
          redFlashRef.current,
          { autoAlpha: 0.85, duration: 0.16, ease: "power4.out" },
          "<0.1"
        ).to(redFlashRef.current, {
          autoAlpha: 0.22,
          duration: 0.45,
          ease: "power2.out",
        });
      }

      if (armourLeft && armourRight) {
        tl.to(
          armourLeft,
          {
            x: -9,
            y: 4,
            rotation: -2.2,
            transformOrigin: "50% 50%",
            duration: 0.45,
            ease: "back.out(2)",
          },
          "<"
        ).to(
          armourRight,
          {
            x: 10,
            y: -4,
            rotation: 2.4,
            transformOrigin: "50% 50%",
            duration: 0.45,
            ease: "back.out(2)",
          },
          "<"
        );
      }

      tl.to(
        armour,
        { autoAlpha: 0.48, duration: 0.35, ease: "power2.out" },
        "<"
      )
        .to(
          cracks,
          { autoAlpha: 1, scale: 1, duration: 0.4, ease: "power3.out" },
          "<"
        )
        .to(
          cards[5],
          { autoAlpha: 1, y: 0, x: 0, duration: 0.5, ease: "power2.out" },
          "<0.1"
        )
        .to({}, { duration: 0.65 });
    }, pinWrapperRef);

    return () => ctx.revert();
  }, [reducedMotion]);

  const isBreakActive = activeChapter === 5;

  // =========================================================================
  // REDUCED MOTION ACCESSIBLE VIEW (No scroll-jacking, calm stepped controls)
  // =========================================================================
  if (reducedMotion) {
    return (
      <div className="relative min-h-screen bg-[#050714] text-[#f6f8fc]">
        <div
          aria-hidden="true"
          className="act-spotlight pointer-events-none fixed inset-0 z-0"
        />
        <Navbar />

        <main className="relative z-10 mx-auto max-w-6xl px-5 pt-12 pb-24 sm:px-8">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-6">
              <p className="act-eyebrow">Agent Reliability Lab / Reduced Motion</p>
              <h1 className="font-serif text-4xl text-white sm:text-5xl">
                When agents fail, we find out why.
              </h1>
              <p className="text-sm leading-relaxed text-[#8d9ec0] sm:text-base">
                Inspect each layer of the refund agent below without pinned
                scroll motion, or jump straight into the live crash-test lab.
              </p>
              <div className="flex flex-wrap gap-2 pt-2">
                {CHAPTERS.map((ch, idx) => (
                  <button
                    key={ch.number}
                    type="button"
                    onClick={() => setActiveChapter(idx)}
                    className={`rounded-lg border px-3 py-1.5 font-mono text-xs ${
                      activeChapter === idx
                        ? "border-[#5ea1ff] bg-[#102552] text-white"
                        : "border-[rgba(112,149,219,0.22)] bg-[#080e22] text-[#8d9ec0]"
                    }`}
                  >
                    {ch.number} · {ch.title}
                  </button>
                ))}
              </div>
              <div className="pt-3">
                <Link
                  href="/test"
                  id="reduced-motion-run-crash-test-link"
                  className="act-btn-primary inline-block rounded-xl px-7 py-3.5 text-sm font-semibold"
                >
                  Run a Crash Test →
                </Link>
              </div>
            </div>

            <div
              ref={stageRef}
              className="mx-auto aspect-square w-full max-w-[400px] lg:col-span-6"
            >
              <AgentFigureSvg />
            </div>
          </div>

          <div className="mt-12 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {CHAPTERS.map((ch) => (
              <article key={ch.number} className="act-panel rounded-2xl p-6">
                <p
                  className={`act-eyebrow ${
                    ch.isBreakStep ? "!text-[#ff6b86]" : ""
                  }`}
                >
                  {ch.eyebrow}
                </p>
                <h2 className="mt-2 font-serif text-2xl text-white">
                  {ch.title}
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-[#8d9ec0] sm:text-sm">
                  {ch.description}
                </p>
              </article>
            ))}
          </div>
        </main>
      </div>
    );
  }

  // =========================================================================
  // PINNED GSAP SCROLLTRIGGER CINEMATIC ASSEMBLY STAGE
  // =========================================================================
  return (
    <div className="relative bg-[#050714] text-[#f6f8fc]">
      <div
        ref={pinWrapperRef}
        className="relative flex h-dvh w-full flex-col overflow-hidden bg-[#050714]"
      >
        {/* Overhead soft blue spotlight */}
        <div
          aria-hidden="true"
          className="act-spotlight pointer-events-none absolute inset-0 z-0"
        />

        {/* Red flash overlay triggered on Stage 6 ("Now, Break It") */}
        <div
          ref={redFlashRef}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0 opacity-0"
          style={{
            background:
              "radial-gradient(ellipse 68% 52% at 50% 42%, rgba(242, 72, 101, 0.34) 0%, rgba(153, 27, 54, 0.12) 48%, rgba(5, 7, 20, 0) 78%)",
          }}
        />

        {/* Faint reflective floor */}
        <div
          aria-hidden="true"
          className="act-reflective-floor pointer-events-none absolute inset-x-0 bottom-0 z-0 h-48"
        >
          <div className="act-floor-horizon absolute inset-x-[-8%] bottom-0 h-24" />
        </div>

        <Navbar />

        {/* Center Stage */}
        <main className="relative z-10 mx-auto flex w-full max-w-7xl flex-1 flex-col items-center justify-center px-5 pb-12 sm:px-8">
          <div
            ref={stageRef}
            className="relative grid w-full flex-1 grid-cols-1 items-center lg:grid-cols-12"
          >
            {/* Central Glowing Layered SVG Figure */}
            <div className="relative mx-auto flex w-full max-w-[260px] flex-col items-center justify-center sm:max-w-[330px] lg:col-span-4 lg:col-start-5 lg:row-start-1 lg:max-w-[440px]">
              <div className="aspect-square w-full">
                <AgentFigureSvg />
              </div>
              <p className="mt-1 hidden font-mono text-[0.62rem] tracking-[0.24em] text-[#6d84ad] uppercase sm:block">
                Refund Agent / Simulated Environment
              </p>
            </div>

            {/* Alternating Chapter Text Overlays (Left on odd, Right on even) */}
            <div className="relative min-h-[210px] w-full sm:min-h-[220px] lg:pointer-events-none lg:col-span-12 lg:col-start-1 lg:row-start-1 lg:h-full">
              {CHAPTERS.map((chapter, idx) => {
                const isLeft = chapter.side === "left";
                return (
                  <section
                    key={chapter.number}
                    data-chapter-card
                    aria-label={chapter.title}
                    className={`pointer-events-auto absolute top-0 right-0 left-0 mx-auto max-w-md lg:top-1/2 lg:mx-0 lg:max-w-[330px] lg:-translate-y-1/2 xl:max-w-[375px] ${
                      isLeft
                        ? "lg:right-auto lg:left-0 lg:text-left"
                        : "lg:right-0 lg:left-auto lg:text-left"
                    }`}
                  >
                    <p
                      className={`act-eyebrow ${
                        chapter.isBreakStep ? "!text-[#ff6b86]" : ""
                      }`}
                    >
                      {chapter.eyebrow}
                    </p>

                    {idx === 0 ? (
                      <h1 className="mt-2.5 font-serif text-3xl font-normal tracking-tight text-white sm:text-4xl xl:text-[3.1rem] xl:leading-[1.06]">
                        {chapter.title}
                      </h1>
                    ) : (
                      <h2 className="mt-2.5 font-serif text-3xl font-normal tracking-tight text-white sm:text-4xl xl:text-[3.1rem] xl:leading-[1.06]">
                        {chapter.title}
                      </h2>
                    )}

                    <p className="mt-3 text-xs leading-relaxed text-[#9fb2d4] sm:text-sm">
                      {chapter.description}
                    </p>

                    <p className="mt-4 font-mono text-[0.62rem] tracking-[0.22em] text-[#6980aa] uppercase">
                      {chapter.detail}
                    </p>

                    {chapter.isBreakStep ? (
                      <div className="mt-6 flex flex-wrap items-center gap-4">
                        <Link
                          href="/test"
                          id="hero-run-crash-test-button"
                          className="act-btn-primary inline-flex items-center gap-2 rounded-xl px-7 py-3.5 text-sm font-semibold tracking-wide"
                        >
                          Run a Crash Test
                          <span aria-hidden="true">→</span>
                        </Link>
                      </div>
                    ) : idx === 0 ? (
                      <div className="mt-5 flex flex-wrap items-center gap-4">
                        <Link
                          href="/test"
                          id="intro-skip-to-test-link"
                          className="act-btn-ghost rounded-xl px-4 py-2 text-xs font-medium tracking-wide"
                        >
                          Skip to Crash Test ↗
                        </Link>
                        <span className="font-mono text-[0.62rem] tracking-[0.22em] text-[#7ccbff] uppercase">
                          Scroll to assemble ↓
                        </span>
                      </div>
                    ) : null}
                  </section>
                );
              })}
            </div>
          </div>

          {/* Bottom Editorial Principle Strip (Desktop) */}
          <div className="mt-auto hidden w-full items-end justify-between pt-2 lg:flex">
            <div className="rounded-xl border border-[rgba(112,149,219,0.16)] bg-[#070c1d]/75 px-4 py-3 backdrop-blur-sm">
              <p className="font-mono text-[0.58rem] tracking-[0.22em] text-[#6d84ad] uppercase">
                The Principle
              </p>
              <p className="mt-1 font-serif text-sm text-[#e2ecff]">
                The judge reads the ledger. The model never decides its own
                score.
              </p>
            </div>

            <div className="rounded-full border border-[rgba(112,149,219,0.18)] bg-[#070c1d]/75 px-5 py-2 font-mono text-[0.62rem] tracking-[0.22em] text-[#8d9ec0] uppercase">
              {isBreakActive
                ? "Armour breached · Launch crash test"
                : `Layer 0${activeChapter + 1} / 06 · Scroll to continue`}
            </div>
          </div>
        </main>

        {/* Bottom Thin Progress Line */}
        <footer className="absolute inset-x-0 bottom-0 z-40">
          <div className="mx-auto flex max-w-7xl items-center justify-between px-5 pb-2 sm:px-8">
            <span className="font-mono text-[0.62rem] tracking-[0.2em] text-[#6d84ad] uppercase">
              No real payments · Fully simulated · Auditable
            </span>
            <span className="font-mono text-[0.68rem] tracking-[0.22em] text-[#8d9ec0]">
              0{activeChapter + 1} / 06
            </span>
          </div>
          <div className="h-[2px] w-full bg-[rgba(141,158,192,0.15)]">
            <div
              className={`h-full transition-colors duration-300 ${
                isBreakActive ? "bg-[#f24865]" : "bg-[#3b82f6]"
              }`}
              style={{ width: `${Math.min(100, Math.round(scrollProgress * 100))}%` }}
            />
          </div>
        </footer>
      </div>
    </div>
  );
}
