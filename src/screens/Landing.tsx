import type { ComponentChildren, ComponentType } from 'preact';
import { useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { DemoActions } from '../demo/DemoBar';
import { ArrowRightIcon, CalendarDaysIcon, CheckCircleIcon, PlayIcon, PlusIcon } from '../components/Icon';
import claude from '../assets/claude-color.svg';
import openai from '../assets/openai.svg';
import lunches from '../assets/meal-prep.webp';
import { ChatExamples, mealPrep } from '../components/ChatExamples';
import { ConnectionSteps, guidePath, type ChatApp } from '../components/ConnectionGuide';
import { TrackerDemo } from '../components/TrackerDemo';
import styles from './Landing.module.css';

function Wordmark() {
  return <span className={styles.wordmark}>kcal<span>.</span></span>;
}

function MealPrepExample() {
  return (
    <figure className={styles.lunch} aria-label="Three weighed lunches logged from one saved food">
      <img className={styles.meals} src={lunches} width="1254" height="1254" alt="Three containers of chicken curry and rice" />
      <svg className={styles.rays} aria-hidden="true" viewBox="0 0 80 76" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round">
        <path d="M7 36Q10 19 16 6M28 46Q42 29 59 19M43 66Q57 61 74 61" />
      </svg>
      <span className={styles.prompt}><CalendarDaysIcon /> Log my next three lunches</span>
      <figcaption className={styles.receipt}>
        <div className={styles.receiptTitle}>3 lunches logged <CheckCircleIcon /></div>
        <div className={styles.savedFood}>{mealPrep.food} · From your library</div>
        <dl className={styles.portions}>
          {mealPrep.portions.map(({ day, grams }) => (
            <div key={day}>
              <dt>{day}</dt>
              <dd>{grams} g</dd>
            </div>
          ))}
        </dl>
      </figcaption>
    </figure>
  );
}

function jumpTo(section: HTMLElement | null) {
  section?.focus({ preventScroll: true });
  const smooth = window.matchMedia('(prefers-reduced-motion: no-preference)').matches;
  section?.scrollIntoView({ block: 'start', behavior: smooth ? 'smooth' : 'instant' });
}

function Question({ title, children }: { title: string; children: ComponentChildren }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className={styles.question}>
      <h3>
        <button aria-controls={id} aria-expanded={open} onClick={() => setOpen(value => !value)}>
          {title}<PlusIcon />
        </button>
      </h3>
      <div id={id} className={styles.disclosure} inert={!open}>
        <div>{children}</div>
      </div>
    </div>
  );
}

function Questions({ setup }: { setup: (app: ChatApp) => void }) {
  return (
    <div className={styles.questions}>
      <Question title="Is KCAL really free?">
        <p>Yes. Everything in KCAL is free and will stay free. ChatGPT and Claude have their own plans and rules for custom connections.</p>
      </Question>
      <Question title="Do I need a chat app?">
        <p>No. You can log meals, scan barcodes, set your own goals and track your weight in KCAL. Connect a chat app whenever you like.</p>
      </Question>
      <Question title="How do I connect ChatGPT or Claude?">
        <p>
          Choose <button onClick={() => setup('chatgpt')}>ChatGPT</button> or{' '}
          <button onClick={() => setup('claude')}>Claude</button> for step-by-step instructions.
          You can sign in to KCAL during setup.
        </p>
      </Question>
      <Question title="What can my chat app change?">
        <p>
          When you connect, your chat app can view your food log, saved foods, goals and weigh-ins.
          It can add, edit and delete food entries, groups and saved or temporary foods.
          You can change goals and weigh-ins only in KCAL.
        </p>
      </Question>
      <Question title="Where do the nutrition numbers come from?">
        <p>
          KCAL uses the nutrition values in your food library and the portions you enter.
          Weigh out three lunches and tell your chat app the grams for each day. KCAL calculates each portion separately.
        </p>
        <p>
          For packaged foods, a chat app with web search can look up nutrition facts online.
          Check the product and serving size against the label before saving.
        </p>
      </Question>
    </div>
  );
}

export function ConnectionPage({ initialApp }: { initialApp: ChatApp }) {
  const [app, setApp] = useState(initialApp);

  // A sign-in in another tab can bring us here from a guide at /.
  useLayoutEffect(() => {
    history.replaceState(null, '', guidePath(app));
  }, [app]);

  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <Wordmark />
        <a className={styles.signIn} href="/">Open KCAL <ArrowRightIcon /></a>
      </header>
      <main className={styles.standalone}>
        <div className={styles.guide}><ConnectionSteps placement="standalone" app={app} onChange={setApp} /></div>
      </main>
    </div>
  );
}

export function Landing({ children, Demo }: {
  children: ComponentChildren;
  Demo: ComponentType<DemoActions>;
}) {
  // Keep the selected instructions in place while the guide collapses.
  const [guide, setGuide] = useState<ChatApp | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [demoOpen, setDemoOpen] = useState(false);
  const demoButton = useRef<HTMLButtonElement>(null);
  const returnTo = useRef<'demo' | 'login' | null>(null);
  const top = useRef<HTMLElement>(null);
  const examples = useRef<HTMLElement>(null);
  const tracker = useRef<HTMLElement>(null);
  const faq = useRef<HTMLElement>(null);
  const setup = useRef<HTMLDivElement>(null);
  const guideId = useId();
  const signIn = useRef<HTMLElement>(null);
  const video = useRef<HTMLVideoElement>(null);

  // Focus the newly revealed section at commit. A later animation frame
  // could steal focus from a visitor who already moved on to sign-in.
  useLayoutEffect(() => {
    if (guideOpen) jumpTo(setup.current);
  }, [guideOpen]);

  function showGuide(app: ChatApp) {
    setGuide(app);
    if (guideOpen) jumpTo(setup.current);
    else setGuideOpen(true);
  }

  function start() {
    // The form stays mounted so returning here can resume an in-progress code.
    const field = signIn.current?.querySelector('input');
    field?.focus({ preventScroll: true });
    signIn.current?.scrollIntoView({ block: 'start' });
    // On short screens the section heading and the code may not fit together.
    field?.scrollIntoView({ block: 'nearest' });
  }

  function leaveDemo(target: 'demo' | 'login') {
    returnTo.current = target;
    setDemoOpen(false);
  }

  useLayoutEffect(() => {
    if (demoOpen) return;
    if (returnTo.current === 'login') start();
    if (returnTo.current === 'demo') demoButton.current?.focus();
    returnTo.current = null;
  }, [demoOpen]);

  function watch() {
    const demo = video.current;
    if (demo) {
      tracker.current?.focus({ preventScroll: true });
      demo.scrollIntoView({ block: 'center' });
      demo.currentTime = 0;
      void demo.play().catch(() => { /* The play control stays available. */ });
    }
  }

  const landing = (
    <div className={styles.page} hidden={demoOpen} inert={demoOpen}>
      <header ref={top} tabIndex={-1} className={styles.header}>
        <Wordmark />
        <nav aria-label="Explore KCAL">
          <button onClick={() => jumpTo(examples.current)}>How it works</button>
          <button onClick={() => jumpTo(tracker.current)}>The app</button>
          <button onClick={() => jumpTo(faq.current)}>FAQ</button>
        </nav>
        <button className={styles.signIn} onClick={start}>Sign in <ArrowRightIcon size={18} /></button>
      </header>
      <main>
        <div className={styles.hero}>
          <div className={styles.intro}>
            <p className={styles.connections}>
              Works with
              <strong><img src={openai} width="23" height="23" alt="" />ChatGPT</strong>
              <strong><img src={claude} width="23" height="23" alt="" />Claude</strong>
            </p>
            <h1>
              Track macros.<br />
              <span>Right in <em>chat.
                <svg aria-hidden="true" viewBox="0 0 213 19" fill="currentColor" preserveAspectRatio="none">
                  <path d="M3 13C40 1 159 -3 207 6Q215 8 210 12C137 8 72 10 5 18Q-2 18 3 13Z" />
                </svg>
              </em></span>
            </h1>
            <p className={styles.lead}>
              Log three days of meal prep in one message, adjust your usual shake to hit today’s macros, or chart your weight over time.
              <strong>KCAL is free forever.</strong>
            </p>
            <div className={styles.actions}>
              <button ref={demoButton} onClick={() => setDemoOpen(true)} className={styles.primary}>
                Try demo <ArrowRightIcon size={20} />
              </button>
              <button onClick={watch} className={styles.watch}><span><PlayIcon size={15} /></span> Watch app demo</button>
            </div>
            <p className={styles.demoHint}>Edit a sample food log. No email needed.</p>
          </div>
          <MealPrepExample />
        </div>

        <section ref={examples} tabIndex={-1} className={styles.examples} aria-labelledby="chat-heading">
          <div className={styles.wrap}>
            <div className={styles.sectionTitle}>
              <p className={styles.kicker}>Example chats</p>
              <h2 id="chat-heading">What can I ask?</h2>
              <p>Connect KCAL to ChatGPT or Claude. You weigh the portions. Your chat app does the math and updates your log.</p>
            </div>
            <ChatExamples />
            <button className={styles.setup} aria-controls={guideId} aria-expanded={guideOpen}
              onClick={() => guideOpen ? setGuideOpen(false) : showGuide(guide ?? 'chatgpt')}>
              {guideOpen ? 'Hide connection guide' : 'How to connect KCAL'} <ArrowRightIcon />
            </button>
            <div id={guideId} ref={setup} inert={!guideOpen} tabIndex={-1}
              className={styles.disclosure} role="region" aria-label="Connection guide">
              <div>
                {!demoOpen && guide !== null && (
                  <div className={styles.guide}>
                    <ConnectionSteps placement="inline" app={guide} onChange={setGuide} active={guideOpen} />
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        <section ref={tracker} tabIndex={-1} className={styles.tracker} aria-labelledby="app-heading">
          <div className={styles.trackerCopy}>
            <p className={styles.kicker}>The app</p>
            <h2 id="app-heading">Four numbers.<br />No noise.</h2>
            <p>Set your own targets for calories, protein, carbs and fat. Skip the intake questionnaire and get straight to your food log.</p>
          </div>
          <TrackerDemo video={video} />
          <button onClick={start} className={styles.primary}>Get started <ArrowRightIcon size={20} /></button>
        </section>

        <section ref={faq} tabIndex={-1} className={styles.faq} aria-labelledby="faq-heading">
          <h2 id="faq-heading">FAQ</h2>
          <Questions setup={showGuide} />
        </section>

        <section className={styles.join} ref={signIn} aria-labelledby="join-heading">
          <div className={styles.joinInner}>
            <div>
              <h2 id="join-heading">Free forever.</h2>
              <p>Sign in or create your KCAL account with an email code.</p>
            </div>
            {children}
          </div>
        </section>
      </main>
      <footer className={styles.footer}>
        <Wordmark />
        <button onClick={() => jumpTo(top.current)}>Back to top <ArrowRightIcon /></button>
      </footer>
    </div>
  );
  return (
    <>
      {landing}
      {demoOpen && <Demo onExit={() => leaveDemo('demo')} onStart={() => leaveDemo('login')} />}
    </>
  );
}
