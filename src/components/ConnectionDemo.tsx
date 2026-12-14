import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { observeDemo } from './demoVisibility';
import { ArrowLeftIcon, ArrowRightIcon, CheckCircleIcon, PauseIcon, PlayIcon, PlusIcon } from './Icon';
import styles from './ConnectionDemo.module.css';

type Props = { provider: 'chatgpt' | 'claude'; serverUrl: string };

export function ConnectionDemo({ provider, serverUrl }: Props) {
  const chatGPT = provider === 'chatgpt';
  const title = chatGPT ? 'ChatGPT setup demo' : 'Claude setup demo';
  const steps = [
    chatGPT ? {
      preview: <>
        <strong>Plugins <PlusIcon className={styles.add} size={20} /></strong>
        <span className={styles.target}>Add custom MCP server</span>
      </>,
      caption: 'On a computer, open ChatGPT Plugins and select the plus button.',
    } : {
      preview: <>
        <strong>Add custom connector</strong>
        <span>KCAL</span>
        <span className={styles.url}>{serverUrl}</span>
        <span className={styles.target}>Continue</span>
      </>,
      caption: 'Open the Claude shortcut and check the name and server address.',
    },
    chatGPT ? {
      preview: <>
        <strong>KCAL</strong>
        <span className={styles.url}>{serverUrl}</span>
        <span>Authentication <b>OAuth</b></span>
        <span className={styles.target}>Create as a plugin</span>
      </>,
      caption: 'Review the warning, create the plugin and install KCAL.',
    } : {
      preview: <>
        <strong>KCAL</strong>
        <span>Sign-in method <b>OAuth</b></span>
        <span>Automatic registration (DCR)</span>
        <span className={styles.target}>Add</span>
      </>,
      caption: 'If Claude asks, use automatic registration. Select Connect if shown.',
    },
    {
      preview: <>
        <strong>Connect to KCAL</strong>
        <span><CheckCircleIcon /> Read</span>
        <span><CheckCircleIcon /> Write</span>
        <span className={styles.target}>Allow read and write</span>
      </>,
      caption: 'Sign in and review access. To log meals, look for both Read and Write.',
    },
    {
      preview: <>
        <strong>{chatGPT ? 'New chat' : <><PlusIcon /> Connectors</>}</strong>
        <span className={styles.target}>{chatGPT ? '@KCAL' : <>KCAL <CheckCircleIcon /></>}</span>
        <span>Show my totals for today.</span>
      </>,
      caption: chatGPT
        ? 'Type @ in a new chat and select KCAL. Ask for today’s totals.'
        : 'Turn on KCAL under Connectors in chat. Ask for today’s totals.',
    },
  ];

  const figure = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(false);
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [step, setStep] = useState(0);
  const last = step === steps.length - 1;
  const action = last ? 'Replay' : playing ? 'Pause' : 'Play';

  useEffect(() => {
    const panel = figure.current;
    if (!panel) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const stopMotion = () => { if (reduced.matches) setPlaying(false); };
    const stopObserving = observeDemo(panel, view => setVisible(view === 'visible'));
    panel.scrollIntoView({ block: 'center', behavior: reduced.matches ? 'instant' : 'smooth' });
    reduced.addEventListener('change', stopMotion);
    return () => {
      stopObserving();
      reduced.removeEventListener('change', stopMotion);
    };
  }, []);

  // A pause just before the deadline must cancel the timer before paint.
  useLayoutEffect(() => {
    if (!playing || !visible || last) return;
    const timer = window.setTimeout(() => setStep(step + 1), 4000);
    return () => window.clearTimeout(timer);
  }, [playing, visible, step, last]);

  function move(to: number) {
    setPlaying(false);
    setStep(to);
  }

  function toggle() {
    if (last) setStep(0);
    setPlaying(last || !playing);
  }

  return (
    <figure ref={figure} aria-label={title} className={styles.demo}>
      <div className={`mono tiny caps ${styles.title}`}>{title}</div>
      <div className={styles.frames} aria-live={playing && !last ? 'off' : 'polite'}>
        {steps.map(({ preview, caption }, i) => (
          <div className={styles.frame} key={i} aria-hidden={step !== i}>
            <div className={styles.preview}>{preview}</div>
            <span>{caption}</span>
          </div>
        ))}
      </div>
      <div className={styles.controls}>
        <button type="button" onClick={toggle} aria-label={`${action} setup demo`}>
          {playing && !last ? <PauseIcon /> : <PlayIcon />} {action}
        </button>
        <button type="button" aria-label="Previous setup step" disabled={step === 0} onClick={() => move(step - 1)}>
          <ArrowLeftIcon />
        </button>
        <span className="mono">{step + 1} / {steps.length}</span>
        <button type="button" aria-label="Next setup step" disabled={last} onClick={() => move(step + 1)}>
          <ArrowRightIcon />
        </button>
      </div>
    </figure>
  );
}
