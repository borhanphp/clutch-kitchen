"use client";

import { useState } from "react";
import { Plus, RotateCcw } from "lucide-react";
import { bnNumber } from "@/lib/bn-number";
import s from "./landing.module.css";

const FULL_G = 10_000;
const PLATE_G = 250;
const PRICE = 220;
const LOW_G = 2_000;
const TOP = 112;
const DEPTH = 144;

const kg = (grams: number) => `${bnNumber(grams / 1000)} কেজি`;

// The product's core idea, playable: selling a plate takes its recipe out of stock.
export function HandiDemo() {
  const [sold, setSold] = useState(0);
  const left = FULL_G - sold * PLATE_G;
  const platesLeft = left / PLATE_G;
  const y = TOP + DEPTH * (1 - left / FULL_G);
  const sell = (n: number) => setSold((v) => Math.min(v + n, FULL_G / PLATE_G));

  const message =
    left === 0
      ? "হাঁড়ি খালি! বাজারে লোক পাঠান।"
      : left <= LOW_G
        ? "মাংস কমে আসছে, বাজারের লিস্টে লিখুন।"
        : sold === 0
          ? "১০ কেজি মাংস চড়ল। এবার বিক্রি করে দেখুন।"
          : "দেখলেন? হিসাবটা নিজেই মিলে গেল।";

  return (
    <div id="demo" className={s.demo}>
      <svg viewBox="0 0 320 348" className={s.handi} role="img" aria-label={`হাঁড়িতে মাংস আছে ${kg(left)}`}>
        <defs>
          <clipPath id="handi-inside">
            <path d="M58 112C34 156 44 234 118 256H202C276 234 286 156 262 112Z" />
          </clipPath>
        </defs>

        <g className={s.steam} fill="none" stroke="#fff2dc" strokeWidth="5" strokeLinecap="round">
          <path d="M112 62c-14-14 12-22-2-42" />
          <path d="M160 58c-14-16 14-26 0-48" />
          <path d="M208 62c-14-14 12-22-2-42" />
        </g>

        <g className={s.flames}>
          <path d="M92 318c-16-18 4-26 2-44 18 12 24 30 12 44Z" fill="#ff8a1f" />
          <path d="M148 322c-22-22 6-32 6-54 22 16 30 36 14 54Z" fill="#ffc233" />
          <path d="M208 318c-16-18 4-26 4-44 18 12 22 30 10 44Z" fill="#ff8a1f" />
        </g>
        <path d="M54 312H266L250 346H70Z" fill="#4a1a10" />
        <path d="M54 312H266l-4 8H58Z" fill="#6b2a1b" />

        <path d="M30 128c-26-4-30 34 2 38" fill="none" stroke="#b9b0a4" strokeWidth="11" strokeLinecap="round" />
        <path d="M290 128c26-4 30 34-2 38" fill="none" stroke="#b9b0a4" strokeWidth="11" strokeLinecap="round" />
        <path d="M40 92C8 150 18 254 110 274H210C302 254 312 150 280 92Z" fill="#d8d0c4" />
        <path d="M40 92C8 150 18 254 110 274h14C44 250 34 150 62 92Z" fill="#f3ede2" />
        <ellipse cx="160" cy="92" rx="134" ry="18" fill="#efe8dc" />
        <ellipse cx="160" cy="91" rx="116" ry="11" fill="#4a1a10" />

        <g clipPath="url(#handi-inside)">
          <rect x="30" y="104" width="260" height="160" fill="#35100a" />
          <g className={s.level} style={{ transform: `translateY(${y}px)` }}>
            <rect x="30" y="0" width="260" height="170" fill="#b24a14" />
            <path d="M30 4c22-10 42 8 66 0s44-9 66 0 44 8 66 0 42-9 62 0v10H30Z" fill="#dc7a24" />
            {[
              [84, 30, 15],
              [142, 46, 18],
              [204, 28, 16],
              [246, 54, 13],
              [104, 78, 17],
              [176, 92, 16],
              [66, 60, 10],
              [220, 88, 14],
            ].map(([cx, cy, rad]) => (
              <ellipse key={`${cx}-${cy}`} cx={cx} cy={cy} rx={rad} ry={rad * 0.7} fill="#7f2d0b" opacity="0.7" />
            ))}
          </g>
        </g>
        <path d="M58 112C34 156 44 234 118 256H202C276 234 286 156 262 112Z" fill="none" stroke="#8f877b" strokeWidth="4" />
        <text x="160" y="198" textAnchor="middle" className={s.handiNumber}>
          {bnNumber(left / 1000)}
        </text>
        <text x="160" y="228" textAnchor="middle" className={s.handiUnit}>
          কেজি মাংস
        </text>
      </svg>

      <div className={s.ticketWrap}>
        <div key={sold} className={s.ticket}>
          <p className={s.ticketHead}>অর্ডারের টিকিট</p>
          <dl>
            <div>
              <dt>পোলাও × {bnNumber(sold)}</dt>
              <dd>৳{bnNumber(sold * PRICE)}</dd>
            </div>
            <div>
              <dt>প্রতি প্লেটে মাংস</dt>
              <dd>{bnNumber(PLATE_G)} গ্রাম</dd>
            </div>
            <div>
              <dt>স্টক থেকে কাটল</dt>
              <dd>{kg(sold * PLATE_G)}</dd>
            </div>
            <div className={s.ticketTotal}>
              <dt>আর যাবে</dt>
              <dd>{bnNumber(platesLeft)} প্লেট</dd>
            </div>
          </dl>
        </div>
      </div>

      <div className={s.demoControls}>
        <p aria-live="polite" className={left <= LOW_G ? s.demoWarn : s.demoNote}>
          {message}
        </p>
        <div className={s.demoButtons}>
          <button type="button" className={s.btnHaldi} onClick={() => sell(1)} disabled={left === 0}>
            <Plus className="size-5" aria-hidden /> এক প্লেট বেচুন
          </button>
          <button type="button" className={s.btnLine} onClick={() => sell(5)} disabled={left === 0}>
            পাঁচজনের টেবিল
          </button>
          <button type="button" className={s.btnLine} onClick={() => setSold(0)} disabled={sold === 0} aria-label="হাঁড়ি আবার ভরুন">
            <RotateCcw className="size-5" aria-hidden />
          </button>
        </div>
      </div>
    </div>
  );
}
