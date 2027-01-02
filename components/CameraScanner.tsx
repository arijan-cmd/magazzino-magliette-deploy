import React, { useEffect, useRef, useState } from 'react';
import { X } from '@phosphor-icons/react';

interface CameraScannerProps {
  onCode: (text: string) => void;
  onClose: () => void;
}

const SCAN_EVERY_MS = 200;
// La stessa etichetta conta di nuovo solo dopo essere sparita dall'inquadratura per questo tempo.
const REARM_MS = 1500;

export default function CameraScanner({ onCode, onClose }: CameraScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onCodeRef = useRef(onCode);
  onCodeRef.current = onCode;
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const last = { text: '', seenAt: 0 };

    const stop = () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((track) => track.stop());
    };

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Questo dispositivo non permette di usare la fotocamera.');
        return;
      }
      try {
        const [{ default: jsQR }, media] = await Promise.all([
          import('jsqr'),
          navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false }),
        ]);
        stream = media;
        const video = videoRef.current;
        if (stopped || !video) {
          stop();
          return;
        }
        video.srcObject = media;
        await video.play();

        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        const tick = () => {
          if (stopped) return;
          if (ctx && video.videoWidth > 0) {
            const scale = Math.min(1, 640 / video.videoWidth);
            canvas.width = Math.round(video.videoWidth * scale);
            canvas.height = Math.round(video.videoHeight * scale);
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const found = jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' });
            if (found?.data) {
              const now = Date.now();
              const isNew = found.data !== last.text || now - last.seenAt > REARM_MS;
              last.text = found.data;
              last.seenAt = now;
              if (isNew) {
                navigator.vibrate?.(80);
                onCodeRef.current(found.data);
              }
            }
          }
          timer = setTimeout(tick, SCAN_EVERY_MS);
        };
        tick();
      } catch (err) {
        if (stopped) return;
        console.warn('[Fotocamera] Non disponibile:', err);
        setError(
          (err as { name?: string })?.name === 'NotAllowedError'
            ? "Non hai dato il permesso di usare la fotocamera. Consentilo nelle impostazioni del browser e riprova."
            : 'Non riesco ad aprire la fotocamera.'
        );
      }
    };

    void start();
    return stop;
  }, []);

  return (
    <div className="relative bg-night-950 rounded-2xl overflow-hidden">
      {error ? (
        <p className="text-sm font-semibold text-white px-4 py-8 pr-14">{error}</p>
      ) : (
        <>
          <video ref={videoRef} playsInline muted className="w-full max-h-72 object-cover" />
          <p className="text-xs font-bold text-white text-center py-2">Inquadra il QR dell'etichetta</p>
        </>
      )}
      <button
        type="button"
        onClick={onClose}
        aria-label="Chiudi la fotocamera"
        className="absolute top-2 right-2 w-11 h-11 rounded-xl bg-black/60 text-white flex items-center justify-center"
      >
        <X size={20} weight="bold" />
      </button>
    </div>
  );
}
