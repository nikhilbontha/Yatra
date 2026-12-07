'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, Upload, X } from 'lucide-react';

interface CameraCaptureModalProps {
  isOpen: boolean;
  onCaptureDataUrl: (dataUrl: string, file?: File) => void;
  onClose: () => void;
}

export const CameraCaptureModal: React.FC<CameraCaptureModalProps> = ({
  isOpen,
  onCaptureDataUrl,
  onClose,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileFallbackRef = useRef<HTMLInputElement>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);

  const stopStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  useEffect(() => {
    if (!isOpen) {
      stopStream();
      return;
    }
    let cancelled = false;
    const startCamera = async () => {
      setCameraError(null);
      stopStream();
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setCameraError('Live camera preview unavailable. Use Native Camera / Gallery below.');
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } catch {
        if (!cancelled) {
          setCameraError('Camera permission denied or unavailable. Use Native Camera below.');
        }
      }
    };
    startCamera();
    return () => {
      cancelled = true;
      stopStream();
    };
  }, [isOpen, facingMode]);

  if (!isOpen) return null;

  const handleSnap = () => {
    const video = videoRef.current;
    if (!video) return;
    const w = video.videoWidth || 1280;
    const h = video.videoHeight || 720;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, w, h);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    stopStream();
    onCaptureDataUrl(dataUrl);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-[#0B3528] text-white rounded-3xl max-w-md w-full overflow-hidden border border-[#D4AF37]/40 shadow-2xl">
        <div className="p-4 flex items-center justify-between border-b border-white/10">
          <h3 className="text-sm font-black flex items-center gap-1.5">
            <Camera className="w-4 h-4 text-amber-300" />
            <span>NIKDHARA Camera</span>
          </h3>
          <button
            type="button"
            onClick={() => {
              stopStream();
              onClose();
            }}
            className="w-7 h-7 rounded-full bg-white/15 flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          {cameraError ? (
            <div className="h-56 rounded-2xl bg-black/40 border border-white/15 flex flex-col items-center justify-center p-4 text-center space-y-3">
              <Camera className="w-8 h-8 text-amber-300" />
              <p className="text-xs text-emerald-100">{cameraError}</p>
            </div>
          ) : (
            <div className="relative rounded-2xl overflow-hidden bg-black aspect-[4/3]">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover"
              />
            </div>
          )}

          <input
            ref={fileFallbackRef}
            type="file"
            accept="image/*,video/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              const reader = new FileReader();
              reader.onload = () => {
                if (typeof reader.result === 'string') {
                  onCaptureDataUrl(reader.result, file);
                  onClose();
                }
              };
              reader.readAsDataURL(file);
            }}
          />

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setFacingMode((p) => (p === 'environment' ? 'user' : 'environment'))}
              className="px-3 py-2 rounded-xl bg-white/15 text-xs font-bold flex items-center gap-1"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Flip</span>
            </button>

            {!cameraError && (
              <button
                type="button"
                onClick={handleSnap}
                className="flex-1 py-2.5 rounded-xl bg-amber-400 text-[#0B3528] text-xs font-black flex items-center justify-center gap-1.5"
              >
                <Camera className="w-4 h-4" />
                <span>Capture Photo</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => fileFallbackRef.current?.click()}
              className="px-3 py-2 rounded-xl bg-white/15 text-xs font-bold flex items-center gap-1"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Native Cam</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CameraCaptureModal;
