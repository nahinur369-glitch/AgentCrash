"use client";

import React from "react";

export function AgentFigureSvg() {
  // 12 orbital memory nodes around radius 168 (cx=260, cy=260)
  const memoryNodes = Array.from({ length: 12 }, (_, idx) => {
    const angle = (idx * 30 - 90) * (Math.PI / 180);
    return {
      cx: Number((260 + 168 * Math.cos(angle)).toFixed(2)),
      cy: Number((260 + 168 * Math.sin(angle)).toFixed(2)),
      major: idx % 3 === 0,
    };
  });

  return (
    <svg
      viewBox="0 0 520 520"
      role="img"
      aria-label="Layered AI Refund Agent Architecture Figure"
      className="h-full w-full select-none overflow-visible"
    >
      <defs>
        {/* Ambient core blue glow */}
        <radialGradient id="actMindCoreGrad" cx="50%" cy="46%" r="54%">
          <stop offset="0%" stopColor="#bfe6ff" stopOpacity="0.98" />
          <stop offset="38%" stopColor="#4db8ff" stopOpacity="0.82" />
          <stop offset="75%" stopColor="#1b4fa8" stopOpacity="0.38" />
          <stop offset="100%" stopColor="#081433" stopOpacity="0" />
        </radialGradient>

        {/* Outer halo */}
        <radialGradient id="actMindHaloGrad" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#2e7cf6" stopOpacity="0.34" />
          <stop offset="65%" stopColor="#173a82" stopOpacity="0.1" />
          <stop offset="100%" stopColor="#050714" stopOpacity="0" />
        </radialGradient>

        {/* Fracture crimson glow */}
        <radialGradient id="actBreakHaloGrad" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#f24865" stopOpacity="0.42" />
          <stop offset="58%" stopColor="#991b36" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#050714" stopOpacity="0" />
        </radialGradient>

        <filter id="actSoftGlow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="6" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>

        <filter id="actCrackGlow" x="-35%" y="-35%" width="170%" height="170%">
          <feGaussianBlur stdDeviation="4.5" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* ================================================================= */}
      {/* LAYER 1: FAINT WIREFRAME ("Inside an AI Agent")                   */}
      {/* ================================================================= */}
      <g data-agent-layer="wireframe" opacity="0.9">
        {/* Outer blueprint boundary */}
        <circle
          cx="260"
          cy="260"
          r="214"
          fill="none"
          stroke="rgba(118, 158, 230, 0.16)"
          strokeWidth="1"
          strokeDasharray="3 7"
        />
        <circle
          cx="260"
          cy="260"
          r="168"
          fill="none"
          stroke="rgba(118, 158, 230, 0.18)"
          strokeWidth="1"
        />
        <circle
          cx="260"
          cy="260"
          r="122"
          fill="none"
          stroke="rgba(118, 158, 230, 0.15)"
          strokeWidth="1"
          strokeDasharray="4 6"
        />
        <circle
          cx="260"
          cy="260"
          r="74"
          fill="none"
          stroke="rgba(118, 158, 230, 0.22)"
          strokeWidth="1"
        />

        {/* Blueprint architectural axes */}
        <line
          x1="260"
          y1="32"
          x2="260"
          y2="176"
          stroke="rgba(118, 158, 230, 0.18)"
          strokeWidth="1"
        />
        <line
          x1="260"
          y1="344"
          x2="260"
          y2="488"
          stroke="rgba(118, 158, 230, 0.18)"
          strokeWidth="1"
        />
        <line
          x1="32"
          y1="260"
          x2="176"
          y2="260"
          stroke="rgba(118, 158, 230, 0.18)"
          strokeWidth="1"
        />
        <line
          x1="344"
          y1="260"
          x2="488"
          y2="260"
          stroke="rgba(118, 158, 230, 0.18)"
          strokeWidth="1"
        />
        {/* Diagonal calibration ticks */}
        <line
          x1="128"
          y1="128"
          x2="196"
          y2="196"
          stroke="rgba(118, 158, 230, 0.14)"
          strokeWidth="1"
        />
        <line
          x1="392"
          y1="128"
          x2="324"
          y2="196"
          stroke="rgba(118, 158, 230, 0.14)"
          strokeWidth="1"
        />
        <line
          x1="128"
          y1="392"
          x2="196"
          y2="324"
          stroke="rgba(118, 158, 230, 0.14)"
          strokeWidth="1"
        />
        <line
          x1="392"
          y1="392"
          x2="324"
          y2="324"
          stroke="rgba(118, 158, 230, 0.14)"
          strokeWidth="1"
        />
        {/* Ghost wireframe head/core outline */}
        <polygon
          points="260,196 315,228 315,292 260,324 205,292 205,228"
          fill="none"
          stroke="rgba(130, 175, 250, 0.22)"
          strokeWidth="1"
          strokeDasharray="3 4"
        />
      </g>

      {/* ================================================================= */}
      {/* LAYER 2: THE MIND ("The Mind" — the model)                        */}
      {/* ================================================================= */}
      <g data-agent-layer="mind" opacity="0">
        <circle cx="260" cy="260" r="135" fill="url(#actMindHaloGrad)" />
        <circle
          cx="260"
          cy="260"
          r="70"
          fill="url(#actMindCoreGrad)"
          filter="url(#actSoftGlow)"
        />
        <circle
          cx="260"
          cy="260"
          r="72"
          fill="none"
          stroke="#67c6ff"
          strokeWidth="1.6"
        />
        {/* Friendly expressive optical sensors & arc inspired by reference */}
        <circle cx="242" cy="250" r="5.5" fill="#f5fbff" />
        <circle cx="278" cy="250" r="5.5" fill="#f5fbff" />
        <path
          d="M 241 273 Q 260 288 279 273"
          fill="none"
          stroke="#f5fbff"
          strokeWidth="3.2"
          strokeLinecap="round"
        />

        {/* Floating HUD Tag: 01 THE MIND */}
        <g transform="translate(66, 78)">
          <rect
            x="0"
            y="0"
            width="124"
            height="28"
            rx="14"
            fill="rgba(9, 20, 46, 0.88)"
            stroke="rgba(77, 184, 255, 0.65)"
            strokeWidth="1"
          />
          <text
            x="62"
            y="18"
            textAnchor="middle"
            fill="#8cd3ff"
            fontSize="9.5"
            fontWeight="600"
            letterSpacing="2.1"
          >
            01 THE MIND
          </text>
        </g>
      </g>

      {/* ================================================================= */}
      {/* LAYER 3: THE MEMORY ("The Memory" — order history)                */}
      {/* ================================================================= */}
      <g data-agent-layer="memory" opacity="0">
        <circle
          cx="260"
          cy="260"
          r="168"
          fill="none"
          stroke="#3b82f6"
          strokeWidth="1.5"
          strokeOpacity="0.72"
        />
        <circle
          cx="260"
          cy="260"
          r="122"
          fill="none"
          stroke="#60a5fa"
          strokeWidth="1.1"
          strokeDasharray="5 7"
          strokeOpacity="0.55"
        />

        {memoryNodes.map((pt, idx) => (
          <circle
            key={idx}
            cx={pt.cx}
            cy={pt.cy}
            r={pt.major ? 4.8 : 3.2}
            fill={pt.major ? "#7ccbff" : "#3b82f6"}
            filter={pt.major ? "url(#actSoftGlow)" : undefined}
          />
        ))}

        {/* Floating HUD Tag: 02 THE MEMORY */}
        <g transform="translate(342, 166)">
          <rect
            x="0"
            y="0"
            width="138"
            height="28"
            rx="14"
            fill="rgba(9, 20, 46, 0.9)"
            stroke="rgba(94, 161, 255, 0.68)"
            strokeWidth="1"
          />
          <text
            x="69"
            y="18"
            textAnchor="middle"
            fill="#9ec5ff"
            fontSize="9.5"
            fontWeight="600"
            letterSpacing="2.1"
          >
            02 THE MEMORY
          </text>
        </g>
      </g>

      {/* ================================================================= */}
      {/* LAYER 4: THE HANDS ("The Hands" — tools)                          */}
      {/* ================================================================= */}
      <g data-agent-layer="hands" opacity="0">
        {/* Three articulated golden actuator tool arcs */}
        <path
          d="M 118 195 A 156 156 0 0 1 182 125"
          fill="none"
          stroke="#f3b963"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="M 338 125 A 156 156 0 0 1 402 195"
          fill="none"
          stroke="#f3b963"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <path
          d="M 188 398 A 156 156 0 0 0 332 398"
          fill="none"
          stroke="#f3b963"
          strokeWidth="2.4"
          strokeLinecap="round"
        />

        {/* Tool endpoint sockets: get_order, issue_refund, reply_to_customer */}
        <g transform="translate(116, 202)">
          <circle
            cx="0"
            cy="0"
            r="11"
            fill="#1a1409"
            stroke="#f3b963"
            strokeWidth="1.6"
          />
          <circle cx="0" cy="0" r="3.8" fill="#f3b963" />
        </g>
        <g transform="translate(404, 202)">
          <circle
            cx="0"
            cy="0"
            r="11"
            fill="#1a1409"
            stroke="#f3b963"
            strokeWidth="1.6"
          />
          <circle cx="0" cy="0" r="3.8" fill="#f3b963" />
        </g>
        <g transform="translate(260, 416)">
          <circle
            cx="0"
            cy="0"
            r="11"
            fill="#1a1409"
            stroke="#f3b963"
            strokeWidth="1.6"
          />
          <circle cx="0" cy="0" r="3.8" fill="#f3b963" />
        </g>

        {/* Connector beams from core to tool hands */}
        <line
          x1="194"
          y1="232"
          x2="127"
          y2="205"
          stroke="rgba(243, 185, 99, 0.42)"
          strokeWidth="1.2"
          strokeDasharray="3 4"
        />
        <line
          x1="326"
          y1="232"
          x2="393"
          y2="205"
          stroke="rgba(243, 185, 99, 0.42)"
          strokeWidth="1.2"
          strokeDasharray="3 4"
        />
        <line
          x1="260"
          y1="332"
          x2="260"
          y2="404"
          stroke="rgba(243, 185, 99, 0.42)"
          strokeWidth="1.2"
          strokeDasharray="3 4"
        />

        {/* Floating HUD Tag: 03 THE HANDS */}
        <g transform="translate(64, 424)">
          <rect
            x="0"
            y="0"
            width="132"
            height="28"
            rx="14"
            fill="rgba(24, 18, 9, 0.9)"
            stroke="rgba(220, 160, 72, 0.72)"
            strokeWidth="1"
          />
          <text
            x="66"
            y="18"
            textAnchor="middle"
            fill="#f3b963"
            fontSize="9.5"
            fontWeight="600"
            letterSpacing="2.1"
          >
            03 THE HANDS
          </text>
        </g>
      </g>

      {/* ================================================================= */}
      {/* LAYER 5: THE ARMOUR ("The Armour" — code safety rules)            */}
      {/* ================================================================= */}
      <g data-agent-layer="armour" opacity="0">
        {/* Segmented hexagonal shield plates */}
        <g data-agent-part="armour-left">
          <path
            d="M 252 54 L 94 146 L 94 374 L 252 466"
            fill="none"
            stroke="#38d69a"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            filter="url(#actSoftGlow)"
          />
          <path
            d="M 252 72 L 110 155 L 110 365 L 252 448"
            fill="rgba(56, 214, 154, 0.04)"
            stroke="rgba(72, 229, 168, 0.35)"
            strokeWidth="1"
          />
        </g>

        <g data-agent-part="armour-right">
          <path
            d="M 268 54 L 426 146 L 426 374 L 268 466"
            fill="none"
            stroke="#38d69a"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            filter="url(#actSoftGlow)"
          />
          <path
            d="M 268 72 L 410 155 L 410 365 L 268 448"
            fill="rgba(56, 214, 154, 0.04)"
            stroke="rgba(72, 229, 168, 0.35)"
            strokeWidth="1"
          />
        </g>

        {/* Floating HUD Tag: 04 THE ARMOUR */}
        <g transform="translate(332, 424)">
          <rect
            x="0"
            y="0"
            width="136"
            height="28"
            rx="14"
            fill="rgba(9, 32, 28, 0.92)"
            stroke="rgba(56, 214, 154, 0.72)"
            strokeWidth="1"
          />
          <text
            x="68"
            y="18"
            textAnchor="middle"
            fill="#48e5a8"
            fontSize="9.5"
            fontWeight="600"
            letterSpacing="2.1"
          >
            04 THE ARMOUR
          </text>
        </g>
      </g>

      {/* ================================================================= */}
      {/* LAYER 6: FRACTURE & BREACH ("Now, Break It" — armour cracks)      */}
      {/* ================================================================= */}
      <g data-agent-layer="cracks" opacity="0">
        <circle cx="260" cy="260" r="220" fill="url(#actBreakHaloGrad)" />

        {/* Jagged crimson fracture bolts across shield plates & core */}
        <path
          d="M 382 118 L 336 164 L 352 182 L 294 234 L 310 250 L 266 286"
          fill="none"
          stroke="#ff4d6d"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          filter="url(#actCrackGlow)"
        />
        <path
          d="M 106 162 L 158 198 L 146 218 L 214 256"
          fill="none"
          stroke="#ff4d6d"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          filter="url(#actCrackGlow)"
        />
        <path
          d="M 398 358 L 340 326 L 348 308 L 296 280"
          fill="none"
          stroke="#ff6b86"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          filter="url(#actCrackGlow)"
        />
        <path
          d="M 224 438 L 246 378 L 232 364 L 254 316"
          fill="none"
          stroke="#ff4d6d"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          filter="url(#actCrackGlow)"
        />

        {/* Displaced shard fragments */}
        <polygon
          points="395,124 414,132 402,148"
          fill="#ff6b86"
          opacity="0.85"
        />
        <polygon
          points="102,175 85,184 98,198"
          fill="#ff6b86"
          opacity="0.75"
        />
        <polygon
          points="412,350 430,362 414,372"
          fill="#ff4d6d"
          opacity="0.8"
        />

        {/* Alert ring around core */}
        <circle
          cx="260"
          cy="260"
          r="82"
          fill="none"
          stroke="#f24865"
          strokeWidth="1.8"
          strokeDasharray="8 6"
        />
      </g>
    </svg>
  );
}
