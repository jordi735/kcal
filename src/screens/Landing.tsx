import type { ComponentChildren, RefObject } from 'preact';
import { useId, useImperativeHandle, useRef, useState } from 'preact/hooks';
import { ArrowRightIcon, CalendarDaysIcon, CheckCircleIcon, PlayIcon, PlusIcon } from '../components/Icon';
import claude from '../assets/claude-color.svg';
import openai from '../assets/openai.svg';
import lunches from '../assets/meal-prep.webp';
import { ChatExamples, mealPrep } from '../components/ChatExamples';
import { McpServerUrl } from '../components/ChatGPTGuide';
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

type RevealQuestion = RefObject<(() => void) | null>;

function Question({ title, reveal, children }: {
  title: string;
  reveal?: RevealQuestion;
  children: ComponentChildren;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);

  // The setup shortcut always opens the answer. Its heading stays put as the body grows.
  useImperativeHandle(reveal, () => () => {
    setOpen(true);
    jumpTo(button.current);
  }, []);

  return (
    <div className={styles.question}>
      <h3>
        <button ref={button} aria-controls={id} aria-expanded={open} onClick={() => setOpen(value => !value)}>
          {title}<PlusIcon />
        </button>
      </h3>
      <div id={id} className={styles.answer} inert={!open}>
        <div>{children}</div>
      </div>
    </div>
  );
}

function Questions({ setup }: { setup: RevealQuestion }) {
  return (
    <div className={styles.questions}>
      <Question title="Is KCAL really free?">
        <p>Yes. Everything in KCAL is free and will stay free. ChatGPT and Claude have their own plans and rules for custom connections.</p>
      </Question>
      <Question title="Do I need a chat app?">
        <p>No. You can log meals, scan barcodes, set your own goals and track your weight in KCAL. Connect a chat app whenever you like.</p>
      </Question>
      <Question title="How do I connect ChatGPT or Claude?" reveal={setup}>
        <p>
          Add KCAL as a custom MCP server in{' '}
          <a href="https://developers.openai.com/api/docs/guides/custom-mcp-server" target="_blank" rel="noopener noreferrer">ChatGPT</a> or{' '}
          <a href="https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp" target="_blank" rel="noopener noreferrer">Claude</a> using this URL.
        </p>
        <div className={styles.server}><McpServerUrl /></div>
        <p>
          Choose OAuth and automatic registration, then sign in to KCAL.
          Read access is enough for charts. To log meals, check that the connection requests both read and write access.
          If asked for scopes, enter <code>kcal:read kcal:write</code>.
        </p>
      </Question>
      <Question title="What can my chat app change?">
        <p>
          Read access lets it see your food log, saved foods, goals and weigh-ins.
          With read and write access it can also add, edit and delete meals and saved foods.
          You edit goals and weigh-ins in KCAL.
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

export function Landing({ children }: { children: ComponentChildren }) {
  const top = useRef<HTMLElement>(null);
  const examples = useRef<HTMLElement>(null);
  const tracker = useRef<HTMLElement>(null);
  const faq = useRef<HTMLElement>(null);
  const setup = useRef<(() => void) | null>(null);
  const signIn = useRef<HTMLElement>(null);
  const video = useRef<HTMLVideoElement>(null);

  function start() {
    // The form stays mounted so returning here can resume an in-progress code.
    const field = signIn.current?.querySelector('input');
    field?.focus({ preventScroll: true });
    signIn.current?.scrollIntoView({ block: 'start' });
    // On short screens the section heading and the code may not fit together.
    field?.scrollIntoView({ block: 'nearest' });
  }

  function watch() {
    const demo = video.current;
    if (demo) {
      tracker.current?.focus({ preventScroll: true });
      demo.scrollIntoView({ block: 'center' });
      demo.currentTime = 0;
      void demo.play().catch(() => { /* The play control stays available. */ });
    }
  }

  return (
    <div className={styles.page}>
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
              <button onClick={start} className={styles.primary}>Get started <ArrowRightIcon size={20} /></button>
              <button onClick={watch} className={styles.watch}><span><PlayIcon size={15} /></span> Watch app demo</button>
            </div>
          </div>
          <MealPrepExample />
        </div>

        <section ref={examples} tabIndex={-1} className={styles.examples} aria-labelledby="chat-heading">
          <div className={styles.wrap}>
            <div className={styles.sectionTitle}>
              <p className={styles.kicker}>Example chats</p>
              <h2 id="chat-heading">What can I ask?</h2>
              <p>Connect KCAL to ChatGPT or Claude through MCP. You weigh the portions. Your chat app does the math and updates your log.</p>
            </div>
            <ChatExamples />
            <button className={styles.setup} onClick={() => setup.current?.()}>How to connect KCAL <ArrowRightIcon /></button>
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
          <Questions setup={setup} />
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
}
