import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { CalendarDaysIcon, ChartBarIcon, CheckCircleIcon, MagnifyingGlassIcon, PencilIcon, SparklesIcon } from './Icon';
import { MACRO_KEYS, MACRO_META } from '../macros';
import { cssVars } from '../styles';
import sauce from '../assets/tomato-basil.webp';
import styles from './ChatExamples.module.css';

export const mealPrep = {
  food: 'Chicken curry & rice',
  kcalPer100: 140,
  portions: [
    { day: 'Mon', grams: 420 },
    { day: 'Tue', grams: 385 },
    { day: 'Wed', grams: 405 },
  ],
};

function Lunches() {
  return (
    <div className={styles.result}>
      <span className={styles.caption}>From your library · {mealPrep.kcalPer100} kcal per 100 g</span>
      <strong>{mealPrep.food}</strong>
      <dl className={styles.lunches}>
        {mealPrep.portions.map(({ day, grams }) => (
          <div key={day}>
            <dt>{day} · 12:30</dt>
            <dd>{grams} g</dd>
            <dd>{grams * mealPrep.kcalPer100 / 100} kcal</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

const targets = { protein: 130, carbs: 242, fat: 68 };
const shake = { protein: 40, carbs: 42, fat: 8 };

function ShakeTotals() {
  return (
    <div className={styles.result}>
      <span className={styles.caption}>After your evening shake</span>
      <strong>2,100 / 2,100 kcal</strong>
      <dl className={styles.targets}>
        {MACRO_KEYS.map(key => (
          <div key={key} style={cssVars({
            '--color': MACRO_META[key].color,
            '--before': 1 - shake[key] / targets[key],
          })}>
            <dt>{MACRO_META[key].label}</dt>
            <dd>{targets[key]} / {targets[key]} g</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

const weeklyWeight = [73.4, 73.5, 73.7, 73.6, 73.8, 73.9, 74.0, 74.2];
const weeklyIntake = [2250, 2290, 2380, 2260, 2350, 2400, 2420, 2460];

function Trend({ label, values }: { label: string; values: number[] }) {
  const low = Math.min(...values);
  const range = Math.max(...values) - low;
  const points = values.map((value, i) => ({
    x: 18 + i * 40,
    y: 62 - (value - low) * 36 / range,
    value,
  }));
  return (
    <div className={styles.trend}>
      <span>{label}</span>
      <svg viewBox="0 0 316 73" role="img" aria-label={`${label} by week: ${values.join(', ')}`}>
        <polyline pathLength="1" points={points.map(({ x, y }) => `${x},${y}`).join(' ')} />
        {points.map(({ x, y, value }) => (
          <g key={x}>
            <circle cx={x} cy={y} r="4" />
            <text x={x} y={y - 10} text-anchor="middle">{value}</text>
          </g>
        ))}
      </svg>
    </div>
  );
}

function WeightChart() {
  return (
    <div className={`${styles.result} ${styles.chart}`}>
      <span className={styles.caption}>Weekly averages · Last 8 weeks</span>
      <Trend label="Weight (kg)" values={weeklyWeight} />
      <Trend label="Daily intake (kcal)" values={weeklyIntake} />
      <div className={styles.weeks}><span>Week 1</span><span>Week 8</span></div>
    </div>
  );
}

function PizzaNight() {
  return (
    <div className={styles.result}>
      <span className={styles.caption}>Today · 2,100 kcal target</span>
      <strong>Room for pizza</strong>
      <dl>
        <div><dt>Oats &amp; oat latte</dt><dd>490 kcal</dd></div>
        <div><dt>Chicken wrap</dt><dd>564 kcal</dd></div>
        <div><dt>Greek yogurt</dt><dd>146 kcal</dd></div>
      </dl>
      <div className={styles.total}><span>Left for dinner</span>900 kcal</div>
    </div>
  );
}

function SaucePhoto() {
  return <img className={styles.sauce} src={sauce} alt="Front of a 500 g bottle of Orlino Tomato & Basil sauce" loading="lazy" width="800" height="800" />;
}

const examples = [
  {
    label: 'Meal prep', Icon: CalendarDaysIcon, Visual: Lunches,
    question: 'I weighed out three portions of my chicken curry and rice. Log 420 g, 385 g and 405 g for lunch at 12:30 for the next three days.',
    answer: 'I used Chicken curry & rice from your KCAL library and logged one portion each for Monday, Tuesday and Wednesday.',
    reply: 'How much protein is in each lunch?',
    result: '42 g on Monday, 38.5 g on Tuesday and 40.5 g on Wednesday.',
  },
  {
    label: 'Daily shake', Icon: SparklesIcon, Visual: ShakeTotals,
    question: 'I’ve got 400 calories left. Can you adjust my usual protein shake to get me as close as possible to today’s macro goals?',
    answer: 'You’ve got 40 g of protein, 42 g of carbs and 8 g of fat left. Blend 250 ml of milk, 40 g of whey and 110 g of banana.',
    reply: 'Perfect. Log it as my evening shake.',
    result: 'Logged all three ingredients together. That brings you to 2,100 kcal for the day.',
  },
  {
    label: 'Weight trends', Icon: ChartBarIcon, Visual: WeightChart,
    question: 'Plot my weight against my average daily calories for the last eight weeks. Am I gaining weight consistently?',
    answer: 'Your weekly average rose from 73.4 kg to 74.2 kg. It went up every week except one.',
    reply: 'When did it dip?',
    result: 'In week 4, your average weight fell by 0.1 kg. You also logged 120 fewer calories per day than in week 3.',
  },
  {
    label: 'Pizza night', Icon: PencilIcon, Visual: PizzaNight,
    question: 'I’m having pizza tonight. Help me plan breakfast and lunch around it using foods from my library.',
    answer: 'How much of your 2,100 kcal target should I leave for pizza?',
    reply: 'Save 900 calories for dinner. Replace my toast and log both meals.',
    result: 'I swapped the toast for overnight oats and an oat latte, then added a chicken wrap and Greek yogurt for lunch.',
  },
  {
    label: 'Look up food', Icon: MagnifyingGlassIcon, Visual: SaucePhoto,
    question: 'Look up this sauce’s nutrition facts online. Save it to my KCAL library and log 120 g for today.',
    answer: 'Orlino’s site lists 65 kcal, 2 g of protein, 7.5 g of carbs and 3 g of fat per 100 g. Is yours the Tomato & Basil sauce?',
    reply: 'Yes, that’s the one.',
    result: 'Saved the sauce to your library and logged 120 g for today. That’s 78 kcal.',
  },
] as const;

type Example = (typeof examples)[number];

export function ChatExamples() {
  const [selected, setSelected] = useState<Example>(examples[0]);
  const card = useRef<HTMLDivElement>(null);
  const previousHeight = useRef(0);

  function choose(example: Example) {
    if (example === selected) return;
    // Measure mid-transition too, so another tap continues from the visible height.
    previousHeight.current = card.current?.getBoundingClientRect().height ?? 0;
    setSelected(example);
  }

  useLayoutEffect(() => {
    const panel = card.current;
    const from = previousHeight.current;
    if (!panel || !from) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (reduced.matches) return;
    const to = panel.getBoundingClientRect().height;
    if (Math.abs(to - from) < 1) return;
    const resize = panel.animate({ height: [`${from}px`, `${to}px`] }, { duration: 240, easing: 'ease-out' });
    const cancel = () => resize.cancel();
    reduced.addEventListener('change', cancel, { once: true });
    return () => {
      reduced.removeEventListener('change', cancel);
      cancel();
    };
  }, [selected]);

  return (
    <>
      <div className={styles.choices} role="group" aria-label="Example conversations">
        {examples.map(example => (
          <button key={example.label} aria-pressed={example === selected} onClick={() => choose(example)}>
            <example.Icon size={19} />{example.label}
          </button>
        ))}
      </div>
      <div className={styles.example} ref={card} aria-live="polite" aria-atomic="true">
        <div className={styles.content} key={selected.label}>
          <selected.Visual />
          <div className={styles.conversation}>
            <p className={styles.question}>{selected.question}</p>
            <p>{selected.answer}</p>
            <p className={styles.question}>{selected.reply}</p>
            <p className={styles.answer}><CheckCircleIcon size={20} />{selected.result}</p>
          </div>
        </div>
      </div>
    </>
  );
}
