import { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';

const BinaryBackgroundContext = createContext({ error: false, setError: () => {} });

export function BinaryBackgroundProvider({ children }) {
  const [error, setError] = useState(false);
  const timeoutRef = useRef(null);

  const triggerError = useCallback((duration = 2000) => {
    setError(true);
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => setError(false), duration);
  }, []);

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  return (
    <BinaryBackgroundContext.Provider value={{ error, setError: triggerError }}>
      {children}
    </BinaryBackgroundContext.Provider>
  );
}

export function useBinaryBackground() {
  const context = useContext(BinaryBackgroundContext);
  if (!context) {
    throw new Error('useBinaryBackground must be used within BinaryBackgroundProvider');
  }
  return context;
}

export default function BinaryBackground() {
  const canvasRef = useRef(null);
  const { error } = useBinaryBackground();
  const [isError, setIsError] = useState(false);

  useEffect(() => {
    if (error !== isError) {
      setIsError(error);
    }
  }, [error]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let columns = 0;
    let drops = [];
    const fontSize = 16;

    function resize() {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      columns = Math.floor(canvas.width / fontSize);
      drops = new Array(columns).fill(0).map(() =>
        Math.floor((Math.random() * canvas.height) / fontSize)
      );
    }

    resize();
    window.addEventListener('resize', resize);

    let raf = 0;
    let lastTime = 0;
    const interval = 90;

    // Error animation state
    let errorPhase = 0;
    const errorDuration = 2000; // ms
    let errorStartTime = 0;

    function draw(time) {
      raf = requestAnimationFrame(draw);
      if (time - lastTime < interval) return;
      lastTime = time;

      // Fade previous frame for trail effect
      ctx.fillStyle = 'rgba(10, 15, 13, 0.12)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.font = `${fontSize}px "Courier New", monospace`;

      // Handle error animation
      if (isError) {
        if (errorPhase === 0) {
          errorStartTime = time;
          errorPhase = 1;
        }
        const elapsed = time - errorStartTime;
        const progress = Math.min(elapsed / errorDuration, 1);
        
        if (progress >= 1) {
          errorPhase = 0;
          setIsError(false);
        }
      }

      for (let i = 0; i < drops.length; i++) {
        const char = Math.random() > 0.5 ? '1' : '0';
        const x = i * fontSize;
        const y = drops[i] * fontSize;

        // Color based on error state
        if (isError && errorPhase > 0) {
          const progress = Math.min((time - errorStartTime) / errorDuration, 1);
          // progress: 0 = full red, 1 = full green (easing out)
          const easedProgress = progress * progress * progress; // cubic ease out
          
          // Interpolate from red to green
          // Red: rgb(255, 60, 60) -> Green: rgb(37, 211, 102)
          const r = Math.round(255 - (255 - 37) * easedProgress);
          const g = Math.round(60 + (211 - 60) * easedProgress);
          const b = Math.round(60 + (102 - 60) * easedProgress);
          
          // Highlight color (bright red -> bright green)
          const highlightR = Math.round(255 - (255 - 139) * easedProgress);
          const highlightG = Math.round(60 + (255 - 60) * easedProgress);
          const highlightB = Math.round(60 + (176 - 60) * easedProgress);
          
          // Stronger alpha for better visibility
          const baseAlpha = 0.5 + 0.3 * (1 - easedProgress); // 0.8 -> 0.5
          const highlightAlpha = 1;
          
          if (Math.random() > 0.95) { // More frequent highlights during error
            ctx.fillStyle = `rgba(${highlightR}, ${highlightG}, ${highlightB}, ${highlightAlpha})`;
            ctx.shadowColor = `rgba(${r}, ${g}, ${b}, 0.9)`;
            ctx.shadowBlur = 12;
          } else {
            ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${baseAlpha})`;
            ctx.shadowBlur = 4;
          }
        } else {
          // Normal green colors - more visible
          if (Math.random() > 0.975) {
            ctx.fillStyle = '#8bffb0';
            ctx.shadowColor = '#25D366';
            ctx.shadowBlur = 8;
          } else {
            ctx.fillStyle = 'rgba(37, 211, 102, 0.5)';
            ctx.shadowBlur = 0;
          }
        }

        ctx.fillText(char, x, y);

        if (y > canvas.height && Math.random() > 0.975) {
          drops[i] = 0;
        }
        drops[i]++;
      }
      ctx.shadowBlur = 0;
    }

    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [isError]);

  return <canvas ref={canvasRef} className="binary-canvas" aria-hidden="true" />;
}