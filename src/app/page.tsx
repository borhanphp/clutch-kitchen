import type { Metadata } from "next";
import { Anek_Bangla } from "next/font/google";
import Link from "next/link";
import { ArrowDown, ArrowRight, ChefHat, KeyRound } from "lucide-react";
import { getSession } from "@/lib/session";
import { cn } from "@/lib/format";
import { Alpona, RickshawBorder } from "./_landing/art";
import { HandiDemo } from "./_landing/handi-demo";
import { MetaPixel } from "./_landing/meta-pixel";
import { ThemeSwitch } from "./_landing/theme-switch";
import s from "./_landing/landing.module.css";

const anek = Anek_Bangla({ variable: "--font-anek", subsets: ["bengali", "latin"], display: "swap" });

const TITLE = "Clutch Kitchen: রান্না আপনার, হিসাব আমাদের";
const SUMMARY = "রেস্টুরেন্টের অর্ডার, রান্নাঘর, স্টক আর লাভ-ক্ষতির হিসাব, সব এক জায়গায়। পুরোটাই বাংলায়।";

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: SUMMARY,
  openGraph: { title: TITLE, description: SUMMARY, locale: "bn_BD", type: "website" },
};

const RIBBON = [
  "মাংসের হিসাব গ্রামে গ্রামে",
  "বিল কাটুন চোখের পলকে",
  "রান্নাঘরে আর চেঁচামেচি নয়",
  "খাতা নয়, মাথাও নয়, হিসাব থাক সফটওয়্যারে",
  "কত বেচলেন নয়, কত থাকল সেটাই আসল",
];

const QUESTIONS = [
  ["১০ কেজি মাংস কিনলাম, ৩০ প্লেট বেচলাম। বাকি মাংস গেল কই?", "রেসিপি ধরে প্রতিটা প্লেটের মাংস স্টক থেকে কাটে। কত থাকার কথা, সব সময় জানা।"],
  ["চার নম্বর টেবিলের অর্ডারটা কে নিয়েছিল?", "কে অর্ডার নিল, কে বাতিল করল, কেন করল, সব নামসহ লেখা থাকে।"],
  ["বিক্রি তো ভালোই, তাহলে হাতে টাকা নেই কেন?", "খাবারের খরচ, অপচয়, ভাড়া, বেতন বাদ দিয়ে আসল লাভটা দেখায়।"],
] as const;

const DAY = [
  ["সকাল ৮টা", "বাজার এল", "কত কেজি, কত দরে, কার কাছ থেকে: ডেলিভারি তুললেই স্টক বাড়ে, গড় দামও নিজে ঠিক হয়।"],
  ["দুপুর ১টা", "ভিড় জমল", "ট্যাপ করুন, বিল রেডি। নগদ, কার্ড, মোবাইল, এমনকি এক বিল তিনজনে ভাগও হয়।"],
  ["১টা ১ মিনিট", "রান্নাঘর জানল", "অর্ডার নিজেই উঠে যায় রান্নাঘরের পর্দায়। দেরি হলে টিকিট লাল হয়ে ডাকে।"],
  ["রাত ১১টা", "হিসাব মিলল", "ঝাঁপ ফেলার আগেই দিনের লাভ, খরচ আর স্টক, সব চোখের সামনে।"],
] as const;

const LEDGER = [
  ["নিট বিক্রি", "৪৮,৫০০"],
  ["খাবারের খরচ", "− ১৯,২০০"],
  ["অপচয়", "− ৮০০"],
  ["ভাড়া, বেতন, বিল", "− ১১,৫০০"],
] as const;

const KEYS = [
  ["মালিক", "সব দরজার চাবি", "লাভ-ক্ষতি, সেটিংস, কর্মী, কে কী বদলাল: দোকানে না থেকেও পুরো দোকান হাতের মুঠোয়।"],
  ["ম্যানেজার", "ভাঁড়ারের চাবি", "মেনু, স্টক, বাজার, খরচ আর রিপোর্ট। দরকারে অর্ডার বাতিল, সঙ্গে কারণটাও লেখা।"],
  ["ক্যাশিয়ার", "কাউন্টারের চাবি", "বিল কাটা, অর্ডার দেখা, রান্নাঘরের খোঁজ। লাভের অঙ্ক তার পর্দায় আসে না।"],
] as const;

export default async function LandingPage() {
  // A public page must load even when the database is down.
  const session = await getSession().catch(() => null);
  const cta = session ? { href: "/dashboard", text: "ড্যাশবোর্ডে যান" } : { href: "/login", text: "লগইন করুন" };

  return (
    <div lang="bn" className={cn(anek.variable, s.page)}>
      <MetaPixel />
      <a href="#main" className={s.skip}>
        মূল লেখায় যান
      </a>

      <div className={s.hero}>
        <Alpona className={s.heroAlpona} />
        <header className={cn(s.wrap, s.nav)}>
          <Link href="/" className={s.brand}>
            <span className={s.brandMark}>
              <ChefHat className="size-5" aria-hidden />
            </span>
            Clutch Kitchen
          </Link>
          <nav aria-label="প্রধান মেনু" className={s.navLinks}>
            <a href="#day">সারা দিন</a>
            <a href="#features">কী কী আছে</a>
            <a href="#profit">লাভের খাতা</a>
            <a href="#keys">কার কী কাজ</a>
          </nav>
          <div className={s.navEnd}>
            <ThemeSwitch className={s.iconBtn} />
            <Link href={cta.href} className={s.navLogin}>
              {cta.text}
            </Link>
          </div>
        </header>

        <main id="main" className={cn(s.wrap, s.heroGrid)}>
          <div className={s.heroText}>
            <h1>
              রান্না আপনার, <em>হিসাব আমাদের।</em>
            </h1>
            <p className={s.lead}>
              কত কেজি মাংস ঢুকল, কত প্লেট গেল, দিন শেষে পকেটে কত থাকল: রেস্টুরেন্টের সব হিসাব এক জায়গায়। খাতা উল্টানোর দিন শেষ।
            </p>
            <div className={s.heroCtas}>
              <Link href={cta.href} className={s.btnHaldi}>
                {cta.text} <ArrowRight className="size-5" aria-hidden />
              </Link>
              <a href="#demo" className={s.btnLine}>
                হাঁড়িটা চালিয়ে দেখুন <ArrowDown className="size-5" aria-hidden />
              </a>
            </div>
          </div>
          <HandiDemo />
        </main>
      </div>

      <div className={s.ribbon}>
        <div className={s.ribbonTrack}>
          {[0, 1].map((copy) => (
            <ul key={copy} aria-hidden={copy === 1}>
              {RIBBON.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          ))}
        </div>
      </div>

      <section className={cn(s.wrap, s.section)}>
        <h2 className={s.h2}>খাতা বলে এক কথা, হাঁড়ি বলে আরেক।</h2>
        <p className={s.sub}>রাতে দোকান বন্ধ করে যে তিনটা প্রশ্ন ঘুমাতে দেয় না, তার উত্তর এখানে।</p>
        <ul className={s.chits}>
          {QUESTIONS.map(([q, a]) => (
            <li key={q} className={s.chit}>
              <p className={s.chitQ}>“{q}”</p>
              <p className={s.chitA}>{a}</p>
            </li>
          ))}
        </ul>
      </section>

      <RickshawBorder id="rickshaw-a" className={s.border} />

      <section id="day" className={s.dayBand}>
        <div className={cn(s.wrap, s.section)}>
          <h2 className={s.h2}>চুলা ধরানো থেকে ঝাঁপ ফেলা, পুরো দিনটা এক সুতোয়।</h2>
          <ol className={s.day}>
            {DAY.map(([time, title, body]) => (
              <li key={time}>
                <p className={s.dayTime}>{time}</p>
                <h3>{title}</h3>
                <p>{body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section id="features" className={cn(s.wrap, s.section)}>
        <h2 className={s.h2}>যা যা লাগে, সব এক পাতে।</h2>
        <div className={s.bento}>
          <article className={cn(s.cell, s.cellPos)}>
            <div>
              <h3>বিল ভাগ হোক, বন্ধুত্ব নয়</h3>
              <p>ছাড়, টিপস, ফেরত টাকা, ভাগাভাগি বিল: কাউন্টারে আর ক্যালকুলেটর খুঁজতে হয় না।</p>
            </div>
            <dl className={s.bill}>
              <div>
                <dt>টেবিল ৪, মোট বিল</dt>
                <dd>৳১,২৪০</dd>
              </div>
              <div>
                <dt>কার্ডে দিলেন একজন</dt>
                <dd>৳৬২০</dd>
              </div>
              <div>
                <dt>নগদে দিলেন আরেকজন</dt>
                <dd>৳৬২০</dd>
              </div>
              <div className={s.billDone}>
                <dt>মিলেছে</dt>
                <dd>বাকি ৳০</dd>
              </div>
            </dl>
          </article>

          <article className={cn(s.cell, s.cellKitchen)}>
            <div>
              <h3>“মামা, আমারটা কই?” বন্ধ</h3>
              <p>রান্নাঘরের পর্দায় টিকিট রং বদলায়। কে কতক্ষণ বসে আছে, বাবুর্চি নিজেই দেখে।</p>
            </div>
            <ul className={s.kots}>
              <li data-tone="ok">
                <b>#১০৯১</b> কাচ্চি × ২ <span>৪ মিনিট</span>
              </li>
              <li data-tone="warn">
                <b>#১০৮৯</b> পোলাও × ৫ <span>১২ মিনিট</span>
              </li>
              <li data-tone="late">
                <b>#১০৮৬</b> চিকেন গ্রিল × ১ <span>২২ মিনিট</span>
              </li>
            </ul>
          </article>

          <article className={cn(s.cell, s.cellRecipe)}>
            <h3>এক প্লেটে কী কী, সফটওয়্যার জানে</h3>
            <p className={s.recipe}>
              <b>১ প্লেট পোলাও</b>
              <span>মাংস ২৫০ গ্রাম</span>
              <span>চাল ২০০ গ্রাম</span>
              <span>ঘি ২০ গ্রাম</span>
            </p>
            <p>একবার রেসিপি বসান, তারপর প্রতি বিক্রিতে স্টক নিজেই কমে।</p>
          </article>

          <article className={cn(s.cell, s.cellAudit)}>
            <h3>দেয়ালেরও কান আছে, সফটওয়্যারেরও</h3>
            <p>দাম বদল, স্টক সমন্বয়, অর্ডার বাতিল: কে, কখন, কেন, সব লেখা থাকে অডিট লগে।</p>
            <ul className={s.log}>
              <li>
                <time>রাত ৯:১২</time> পোলাওয়ের দাম বদলালেন ম্যানেজার
              </li>
              <li>
                <time>রাত ৯:৪০</time> অর্ডার #১০৭২ বাতিল: “খাবার ঠান্ডা ছিল”
              </li>
            </ul>
          </article>

          <article className={cn(s.cell, s.cellBangla)}>
            <h3>কথা বলে আপনার ভাষায়</h3>
            <p>মেনু থেকে রসিদ, সব বাংলায়। আর রাতের শিফটে চোখের আরামে:</p>
            <ThemeSwitch labelled className={s.btnInk} />
          </article>
        </div>
      </section>

      <section id="profit" className={s.profitBand}>
        <div className={cn(s.wrap, s.section, s.profit)}>
          <div>
            <h2 className={s.h2}>বিক্রি দেখে খুশি, লাভ দেখে নিশ্চিন্ত।</h2>
            <p className={s.sub}>
              ক্যাশবাক্স ভরা মানেই লাভ নয়। খাবারের খরচ, অপচয়, ভাড়া আর বেতন বাদ দিয়ে যেটুকু সত্যিই আপনার, সেটাই দেখায় নতুন দিনের হালখাতা।
            </p>
            <p className={s.sub}>আজ, এই সপ্তাহ, এই মাস, যে সময়েরই চান, এক ক্লিকে। এক্সেলে নামিয়েও রাখা যায়।</p>
          </div>
          <div className={s.khata}>
            <Alpona className={s.khataAlpona} />
            <div className={s.khataPage}>
              <p className={s.khataTitle}>
                আজকের হিসাব <span>নমুনা</span>
              </p>
              <dl>
                {LEDGER.map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
                <div className={s.khataTotal}>
                  <dt>আপনার লাভ</dt>
                  <dd>৳১৭,০০০</dd>
                </div>
              </dl>
            </div>
          </div>
        </div>
      </section>

      <section id="keys" className={cn(s.wrap, s.section)}>
        <h2 className={s.h2}>যার যা কাজ, তার হাতে ততটুকু চাবি।</h2>
        <ul className={s.keys}>
          {KEYS.map(([who, key, body]) => (
            <li key={who}>
              <KeyRound className={s.keyIcon} aria-hidden />
              <h3>{who}</h3>
              <p className={s.keyName}>{key}</p>
              <p>{body}</p>
            </li>
          ))}
        </ul>
      </section>

      <RickshawBorder id="rickshaw-b" className={s.border} />

      <section className={s.final}>
        <Alpona className={s.finalAlpona} />
        <div className={cn(s.wrap, s.finalInner)}>
          <h2>চুলা জ্বলুক, হিসাব চলুক।</h2>
          <p>আপনি স্বাদটা সামলান। বাকিটা আমরা দেখছি।</p>
          <Link href={cta.href} className={s.btnHaldi}>
            {cta.text} <ArrowRight className="size-5" aria-hidden />
          </Link>
        </div>
        <footer className={cn(s.wrap, s.footer)}>
          <span>Clutch Kitchen</span>
          <span>রান্না আপনার, হিসাব আমাদের।</span>
        </footer>
      </section>
    </div>
  );
}
