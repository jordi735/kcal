// Barcode scanner modal — live camera viewfinder decoded by @zxing/browser.

import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { IScannerControls } from '@zxing/browser';
import { useFadeClose } from '../hooks/useFadeClose';
import styles from './BarcodeScanner.module.css';

type BarcodeScannerProps = {
  onDetect: (barcode: string) => void;
  onCloseStart: () => void;
  onClose: () => void;
};

export function BarcodeScanner({ onDetect, onCloseStart, onClose }: BarcodeScannerProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const closingRef = useRef(false);
  const onDetectRef = useRef(onDetect);
  onDetectRef.current = onDetect;
  const controlsRef = useRef<IScannerControls | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { closing, requestClose } = useFadeClose(onClose);

  const stopCamera = () => {
    controlsRef.current?.stop();
    controlsRef.current = null;
  };

  const closeNow = () => {
    if (closingRef.current) return;
    closingRef.current = true;
    onCloseStart();
    stopCamera();
    requestClose();
  };

  // A session replacement can unmount the scanner before passive cleanup.
  useLayoutEffect(() => () => {
    closingRef.current = true;
    stopCamera();
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (video === null || closingRef.current) return;
    let detected = false;

    async function startCamera(video: HTMLVideoElement) {
      // Keep the decoder out of the initial app bundle. The user may close
      // the scanner while the module loads, before we request camera access.
      const decoder = await import('./barcodeReader').catch(() => null);
      if (closingRef.current) return;
      if (decoder === null) {
        setError('Could not load the scanner. Reload the app and try again.');
        return;
      }

      const reader = decoder.createBarcodeReader();
      const controls = await reader.decodeFromConstraints(
        { video: { facingMode: 'environment' } },
        video,
        (result, _err, activeControls) => {
          if (closingRef.current || detected || result === undefined) return;
          detected = true;
          activeControls.stop();
          controlsRef.current = null;
          onDetectRef.current(result.getText());
        },
      );
      // Acquisition can finish after cancellation or even the first result.
      if (closingRef.current || detected) controls.stop();
      else controlsRef.current = controls;
    }

    void startCamera(video).catch((err: unknown) => {
      if (closingRef.current || detected) return;
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        setError('Camera access denied.');
      } else if (name === 'NotFoundError' || name === 'OverconstrainedError') {
        setError('No camera available.');
      } else {
        setError('Camera could not be started.');
      }
    });
  }, []);

  return (
    <>
      <div
        className={`overlay ${styles.overlayDark}${closing ? ' exiting' : ''}`}
        onClick={closeNow}
      />
      <div className={`${styles.shell}${closing ? ' fullscreen-exit' : ''}`}>
        <div className={styles.topbar}>
          <span className={`mono caps ${styles.topbarTitle}`}>SCAN BARCODE</span>
          <button onClick={closeNow} className={styles.closeBtn}>×</button>
        </div>

        <div className={styles.viewfinder}>
          {error === null && (
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              className={styles.video}
            />
          )}
          {error === null ? (
            <div className={styles.scanbox}>
              <div className="scan-corner scan-corner--tl" />
              <div className="scan-corner scan-corner--tr" />
              <div className="scan-corner scan-corner--bl" />
              <div className="scan-corner scan-corner--br" />
              <div className={styles.scanline} />
            </div>
          ) : (
            <div className={styles.errorBox}>
              <div className={`mono tiny caps ${styles.errorTitle}`}>Scanner unavailable</div>
              <div className={styles.errorMsg}>{error}</div>
              <button
                onClick={closeNow}
                className={`mono tiny caps ${styles.errorCloseBtn}`}
              >
                Close
              </button>
            </div>
          )}
        </div>

        {error === null && (
          <div className={styles.bottom}>
            <div className={`mono tiny caps ${styles.bottomLabel}`}>Searching...</div>
            Point camera at the barcode.<br />Auto-detects.
          </div>
        )}
      </div>
    </>
  );
}
