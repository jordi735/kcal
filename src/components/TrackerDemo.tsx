import type { RefObject } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { ChartBarIcon, GroupIcon, PauseIcon, PlayIcon, PlusIcon } from './Icon';
import { observeDemo } from './demoVisibility';
import logVideo from '../assets/log-food.mp4';
import logPoster from '../assets/log-food.webp';
import selectVideo from '../assets/select-foods.mp4';
import selectPoster from '../assets/select-foods.webp';
import groupVideo from '../assets/group-foods.mp4';
import groupPoster from '../assets/group-foods.webp';
import styles from './TrackerDemo.module.css';

const demos = [
  {
    label: 'Log food', Icon: PlusIcon, recording: logVideo, poster: logPoster,
    copy: 'Scan a barcode or pick a favorite. Adjust the portion to see what’s left for the day.',
    description: 'Adding 200 g of Greek yogurt changes the daily total from 1,167 to 1,313 kcal.',
  },
  {
    label: 'Combined macros', Icon: ChartBarIcon, recording: selectVideo, poster: selectPoster,
    copy: 'Press and hold one food, then tap others to see their combined calories and macros.',
    description: 'Selecting overnight oats and an oat latte shows 490 kcal, 20 g of protein, 66 g of carbs and 16 g of fat.',
  },
  {
    label: 'Group foods', Icon: GroupIcon, recording: groupVideo, poster: groupPoster,
    copy: 'Select your oats and latte, then group them as Breakfast. Expand it to see both items.',
    description: 'The two selected foods collapse into one 490 kcal Breakfast row. Expanding it reveals the oats and latte.',
  },
] as const;

type Demo = (typeof demos)[number];
type VideoRef = RefObject<HTMLVideoElement | null>;

export function TrackerDemo({ video }: { video: VideoRef }) {
  const [selected, setSelected] = useState<Demo>(demos[0]);
  const pausedByUser = useRef(false);

  function choose(demo: Demo) {
    // On phones the subtotal and play control can be below the fold.
    const smooth = window.matchMedia('(prefers-reduced-motion: no-preference)').matches;
    video.current?.closest('figure')?.scrollIntoView({ block: 'nearest', behavior: smooth ? 'smooth' : 'instant' });
    setSelected(demo);
  }

  return (
    <>
      <div className={styles.picker}>
        <div className={styles.choices} role="group" aria-label="App demos">
          {demos.map(demo => (
            <button key={demo.label} aria-pressed={demo === selected} onClick={() => choose(demo)}>
              <demo.Icon size={21} />{demo.label}
            </button>
          ))}
        </div>
        <div className={styles.description} aria-live="polite">
          {demos.map(demo => <p key={demo.label} aria-hidden={demo !== selected}>{demo.copy}</p>)}
        </div>
      </div>
      <figure className={styles.demo}>
        <Player key={selected.label} demo={selected} video={video} pausedByUser={pausedByUser} />
      </figure>
    </>
  );
}

function Player({ demo, video, pausedByUser }: {
  demo: Demo;
  video: VideoRef;
  pausedByUser: RefObject<boolean>;
}) {
  const [playing, setPlaying] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    const clip = video.current;
    if (!clip) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    // A jump to the FAQ can briefly put the entire demo on screen. Only
    // start a download when the viewer actually stops at the recording.
    let pendingPlay = 0;
    const playWhenStill = () => {
      const top = clip.getBoundingClientRect().top;
      pendingPlay = window.setTimeout(() => {
        if (!clip.isConnected || document.hidden || !clip.paused || reduced.matches || pausedByUser.current) return;
        if (clip.getBoundingClientRect().top !== top) return playWhenStill();
        void clip.play().catch(() => { /* Some browsers require a tap. */ });
      }, 80);
    };
    const stopObserving = observeDemo(clip, view => {
      clearTimeout(pendingPlay);
      // preload="none" only defers the video. Attach its poster on first entry.
      if (view !== 'hidden' && !clip.poster) clip.poster = demo.poster;
      if (view !== 'visible') {
        clip.pause();
      } else if (clip.paused && !reduced.matches && !pausedByUser.current) {
        playWhenStill();
      }
    });
    const stopMotion = () => { if (reduced.matches) clip.pause(); };
    reduced.addEventListener('change', stopMotion);
    return () => {
      clearTimeout(pendingPlay);
      stopObserving();
      reduced.removeEventListener('change', stopMotion);
      clip.pause();
    };
  }, [demo, video, pausedByUser]);

  function toggle() {
    const clip = video.current;
    if (!clip) return;
    pausedByUser.current = !clip.paused;
    if (clip.paused) void clip.play().catch(() => { /* An interrupted play can be retried. */ });
    else clip.pause();
  }

  return (
    <>
      <div className={styles.phone}>
        <video ref={video} muted playsInline loop preload="none" src={demo.recording}
          width="720" height="1440"
          aria-label={demo.description}
          onPlaying={() => { pausedByUser.current = false; setPlaying(true); }}
          onPause={() => setPlaying(false)}
          onError={() => setUnavailable(true)}
        />
      </div>
      {unavailable
        ? <a href={demo.recording}>Open demo video</a>
        : <button onClick={toggle}>
            {playing ? <PauseIcon /> : <PlayIcon />}
            {playing ? 'Pause demo' : 'Play demo'}
          </button>}
    </>
  );
}
