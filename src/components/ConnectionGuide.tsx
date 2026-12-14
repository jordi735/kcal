import { createContext, type RefObject } from 'preact';
import { useContext, useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import claude from '../assets/claude-color.svg';
import { ArrowLeftIcon, ArrowRightIcon, PlayIcon, PlusIcon, SparklesIcon } from './Icon';
import { ConnectionDemo } from './ConnectionDemo';
import styles from './ConnectionGuide.module.css';

export type ChatApp = 'chatgpt' | 'claude';
// An OAuth sign-in can finish in another tab while a visitor is reading
// either the inline guide or a demo sheet. Preserve just the visible provider.
export const SignedOutGuide = createContext<RefObject<ChatApp | null> | null>(null);

const MCP_URL = 'https://usekcal.com/mcp';
const MCP_SCOPES = 'kcal:read kcal:write';
const CLAUDE_URL = `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=KCAL&connectorUrl=${encodeURIComponent(MCP_URL)}`;
const CHATGPT_URL = 'https://chatgpt.com/plugins';
const FIRST_MESSAGE = 'Show my KCAL totals for today. If my log is empty, ask about my first meal.';
const external = { target: '_blank', rel: 'noopener noreferrer' };

export const guidePath = (app: ChatApp) => `/connect/${app}`;

export function ConnectionCard({ onOpen }: { onOpen: (button: HTMLButtonElement) => void }) {
  return (
    <button
      type="button"
      aria-label="Connect ChatGPT or Claude"
      className={styles.card}
      onClick={(event) => onOpen(event.currentTarget)}
    >
      <span className={styles.cardIcon}><SparklesIcon size={20} /></span>
      <span className={styles.cardText}>
        <span className={styles.cardTitle}>Connect ChatGPT or Claude</span>
        <span className={styles.cardDescription}>Log meal prep, plan meals and chart your weight.</span>
      </span>
      <ArrowRightIcon className={styles.cardArrow} />
    </button>
  );
}

function CopyButton({ value, label, fallback }: { value: string; label: string; fallback: string }) {
  const [state, setState] = useState<'idle' | 'copying' | 'copied' | 'failed'>('idle');

  useEffect(() => {
    if (state !== 'copied') return;
    const timer = window.setTimeout(() => setState('idle'), 2000);
    return () => window.clearTimeout(timer);
  }, [state]);

  async function copy() {
    setState('copying');
    try {
      await navigator.clipboard.writeText(value);
      setState('copied');
    } catch {
      setState('failed');
    }
  }

  return (
    <>
      <button type="button" className={styles.copy} disabled={state === 'copying'} onClick={copy}>
        {state === 'copied' ? 'Copied' : label}
      </button>
      <span role="status" className={state === 'failed' ? styles.failed : 'visually-hidden'}>
        {state === 'failed' ? fallback : state === 'copied' ? 'Copied to clipboard.' : ''}
      </span>
    </>
  );
}

function ServerAddress({ details = false }: { details?: boolean }) {
  return (
    <dl className={styles.fields}>
      {details && <div><dt>Name</dt><dd>KCAL</dd></div>}
      <div>
        <dt>Server URL</dt>
        <dd className={styles.address}>
          <input className="mono" aria-label="Server URL" readOnly value={MCP_URL} onFocus={event => event.currentTarget.select()} />
          <CopyButton label="Copy URL" value={MCP_URL} fallback="Could not copy. Select and copy the URL above." />
        </dd>
      </div>
      {details && <div><dt>Authentication</dt><dd>OAuth</dd></div>}
    </dl>
  );
}

function ChatGPTSteps() {
  return (
    <ol className={styles.steps}>
      <li>
        <p>Choose <strong>+ → Add custom MCP server</strong>.</p>
        <ServerAddress details />
        <details>
          <summary><PlusIcon />Asked for a client ID or scopes?</summary>
          <p>Choose <strong>Dynamic Client Registration (DCR)</strong> if prompted. Leave the client ID and secret blank.</p>
          <p>If you see a <strong>Scopes</strong> field, paste both required scopes.</p>
          <div className={styles.scopes}>
            <code>{MCP_SCOPES}</code>
            <CopyButton label="Copy scopes" value={MCP_SCOPES} fallback="Select and copy the scopes above." />
          </div>
        </details>
      </li>
      <li><p>Review the warning, select <strong>Create as a plugin</strong>, then <strong>Install</strong> KCAL from your personal plugins.</p></li>
      <li><p>Sign in to KCAL with your email code if asked. Review both permissions and choose <strong>Allow read and write</strong> to connect.</p></li>
    </ol>
  );
}

function ClaudeSteps() {
  return (
    <ol className={styles.steps}>
      <li><p>Review KCAL in Claude. Choose <strong>Continue</strong> if shown, then <strong>Add</strong>.</p></li>
      <li><p>Select <strong>Connect</strong> if prompted. Sign in to KCAL with your email code. Review both permissions and choose <strong>Allow read and write</strong>.</p></li>
    </ol>
  );
}

function Help({ app }: { app: ChatApp }) {
  const chatGPT = app === 'chatgpt';
  return (
    <details>
      <summary><PlusIcon />Need help with {chatGPT ? 'ChatGPT' : 'Claude'}?</summary>
      {chatGPT ? <>
        <p><strong>Missing Add custom MCP server?</strong> Use a computer. Your account or workspace may limit custom plugins.</p>
        <p><strong>Entered scopes manually?</strong> Before reconnecting, replace the saved value with both scopes from “Asked for a client ID or scopes?” above.</p>
        <p><strong>Tools out of date?</strong> Open KCAL in Plugins, select <strong>Refresh</strong> and start a new conversation.</p>
      </> : <>
        <p><strong>Asked how to sign in?</strong> Choose <strong>OAuth → Automatic registration (DCR)</strong>. Some dialogs call these <strong>Sign in now</strong> and <strong>Register automatically</strong>.</p>
        <p><strong>Missing Connectors in chat?</strong> Open <strong>+ → Plugins</strong> and turn on KCAL.</p>
        <p><strong>No form?</strong> Open <a href="https://claude.ai/customize/connectors" {...external}>Claude Connectors</a> and choose <strong>+ Add → Add custom connector</strong>. Paste this address.</p>
        <ServerAddress />
        <p>Claude Free allows one custom connector. On a work account an owner may need to add KCAL first.</p>
      </>}
      <p><strong>Can’t log meals?</strong> To update an older connection’s permissions, reconnect KCAL and choose <strong>Allow read and write</strong>.</p>
      <p><strong>Adding a packaged food?</strong> Share a photo of its label and ask for the nutrition per 100 g or ml. Check the values before asking to save it to your KCAL library.</p>
      <a href={chatGPT
        ? 'https://developers.openai.com/api/docs/guides/custom-mcp-server'
        : 'https://claude.com/docs/connectors/custom/add-unlisted'} {...external}>
        {chatGPT ? 'OpenAI’s' : 'Claude’s'} full guide <ArrowRightIcon size={14} />
      </a>
    </details>
  );
}

function Instructions({ app, standalone }: { app: ChatApp; standalone: boolean }) {
  const chatGPT = app === 'chatgpt';
  const [watching, setWatching] = useState(false);
  const guideUrl = new URL(guidePath(app), window.location.origin).href;

  return (
    <>
      {chatGPT ? (
        <div className={`${styles.actions} ${styles.chatgpt}`}>
          <span className={styles.phone}>On a computer, open </span>
          <a className={styles.open} href={CHATGPT_URL} {...external}>
            <span className={styles.desktop}>Open ChatGPT Plugins</span>
            <span className={styles.phone}>chatgpt.com/plugins</span>
            <ArrowRightIcon />
          </a>
          <span className={styles.phone}>. Follow along here.</span>
          <p className={styles.desktop}>Use a computer for setup.</p>
        </div>
      ) : (
        <div className={styles.actions}>
          <a className={styles.open} href={CLAUDE_URL} {...external}>Set up in Claude <ArrowRightIcon /></a>
          <p>KCAL’s details are already filled in.</p>
        </div>
      )}
      <button type="button" className={styles.watch} aria-expanded={watching} onClick={() => setWatching(!watching)}>
        <PlayIcon />{watching ? 'Hide setup demo' : 'Watch setup demo'}
      </button>
      {watching && <ConnectionDemo provider={app} serverUrl={MCP_URL} />}
      {chatGPT ? <ChatGPTSteps /> : <ClaudeSteps />}
      <div className={styles.prompt}>
        <div>
          <strong>{chatGPT ? 'In a new chat, type @ and select KCAL' : 'In chat, turn on KCAL under + → Connectors'}</strong>
          <blockquote>{FIRST_MESSAGE}</blockquote>
        </div>
        <CopyButton label="Copy prompt" value={FIRST_MESSAGE} fallback="Select and copy the message above." />
      </div>
      <Help app={app} />
      <div className={styles.share}>
        {!standalone && <a href={guidePath(app)} {...external}>Open guide in a new tab <ArrowRightIcon size={14} /></a>}
        <CopyButton label="Copy guide link" value={guideUrl} fallback={`Select and copy this link. ${guideUrl}`} />
      </div>
    </>
  );
}

export function ConnectionSteps({ app, onChange, placement = 'sheet' }: {
  app: ChatApp;
  onChange: (provider: ChatApp) => void;
  placement?: 'sheet' | 'inline' | 'standalone';
}) {
  const Heading = placement === 'inline' ? 'h2' : 'h1';
  const activeGuide = useContext(SignedOutGuide);
  useLayoutEffect(() => {
    if (!activeGuide) return;
    activeGuide.current = app;
    return () => { activeGuide.current = null; };
  }, [activeGuide, app]);

  return (
    <div className={styles.guide}>
      <div className={styles.top}>
        <Heading tabIndex={-1} className={styles.title}>Connect KCAL</Heading>
        <div role="group" aria-label="Choose your chat app" className={styles.choices}>
          <button type="button" aria-pressed={app === 'chatgpt'} onClick={() => onChange('chatgpt')}>
            <span className={styles.openai} />ChatGPT
          </button>
          <button type="button" aria-pressed={app === 'claude'} onClick={() => onChange('claude')}>
            <img src={claude} width="21" height="21" alt="" />Claude
          </button>
        </div>
      </div>
      <Instructions key={app} app={app} standalone={placement === 'standalone'} />
    </div>
  );
}

export function ConnectionGuide({ onBack }: { onBack: () => void }) {
  const [app, setApp] = useState<ChatApp>('chatgpt');
  const content = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    content.current?.querySelector('h1')?.focus({ preventScroll: true });
  }, []);

  return (
    <>
      <div className={styles.header}>
        <button type="button" className={styles.back} onClick={onBack}><ArrowLeftIcon /> Back</button>
        <span className={`mono tiny caps ${styles.eyebrow}`}>Connection guide</span>
      </div>
      <div ref={content} data-sheet-scroll className={`no-scroll ${styles.content}`}>
        <ConnectionSteps app={app} onChange={setApp} />
      </div>
    </>
  );
}
